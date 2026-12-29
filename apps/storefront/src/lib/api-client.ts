import {
  apiErrorResponseSchema,
  authSessionResponseSchema,
  type ApiSuccessResponse,
  type AuthSessionData,
} from '@sappbite/contracts';
import { API_BASE_URL } from './env';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly fields?: Record<string, string[]>;

  constructor(status: number, code: string, message: string, fields?: Record<string, string[]>) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    if (fields !== undefined) {
      this.fields = fields;
    }
  }
}

let inMemoryAccessToken: string | null = null;
let authEpoch = 0;
let refreshInFlight: Promise<AuthSessionData | null> | null = null;
let lastCrossTabSession: { data: AuthSessionData; receivedAt: number } | null = null;

const PORTAL_CHANNEL_NAME = 'sappbite_auth_storefront';
const PORTAL_LOCK_NAME = 'sappbite_refresh_storefront';

const authChannel: BroadcastChannel | null =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(PORTAL_CHANNEL_NAME) : null;

if (authChannel) {
  authChannel.addEventListener('message', (event: MessageEvent) => {
    const msg = event.data as { type?: string; data?: AuthSessionData } | null;
    if (!msg || typeof msg !== 'object') {
      return;
    }
    if (msg.type === 'SESSION_REFRESHED' && msg.data?.accessToken) {
      inMemoryAccessToken = msg.data.accessToken;
      lastCrossTabSession = { data: msg.data, receivedAt: Date.now() };
    } else if (msg.type === 'SESSION_CLEARED') {
      inMemoryAccessToken = null;
      lastCrossTabSession = null;
    }
  });
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setAccessToken(token: string | null): void {
  authEpoch += 1;
  refreshInFlight = null;
  inMemoryAccessToken = token;
  if (token === null) {
    lastCrossTabSession = null;
    authChannel?.postMessage({ type: 'SESSION_CLEARED' });
  }
}

function isValidAuthSessionPayload(raw: unknown): raw is ApiSuccessResponse<AuthSessionData> {
  return authSessionResponseSchema.safeParse(raw).success;
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  try {
    const raw: unknown = await response.json();
    const parsed = apiErrorResponseSchema.safeParse(raw);
    if (parsed.success) {
      return new ApiClientError(
        response.status,
        parsed.data.error.code,
        parsed.data.error.message,
        parsed.data.error.fields,
      );
    }
  } catch {
    // Fall through to generic HTTP error
  }
  return new ApiClientError(
    response.status,
    'HTTP_ERROR',
    `Request failed with status ${response.status}.`,
  );
}

export async function refreshAccessSession(): Promise<AuthSessionData | null> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  const startEpoch = authEpoch;
  const runRefresh = async (): Promise<AuthSessionData | null> => {
    if (
      authEpoch === startEpoch &&
      lastCrossTabSession &&
      Date.now() - lastCrossTabSession.receivedAt < 5_000
    ) {
      inMemoryAccessToken = lastCrossTabSession.data.accessToken;
      return lastCrossTabSession.data;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          'X-SappBite-Portal': 'storefront',
        },
      });

      if (!response.ok) {
        if (authEpoch === startEpoch) {
          inMemoryAccessToken = null;
        }
        return null;
      }

      const payload: unknown = await response.json();
      if (!isValidAuthSessionPayload(payload)) {
        if (authEpoch === startEpoch) {
          inMemoryAccessToken = null;
        }
        return null;
      }

      if (authEpoch !== startEpoch) {
        return null;
      }

      inMemoryAccessToken = payload.data.accessToken;
      lastCrossTabSession = { data: payload.data, receivedAt: Date.now() };
      authChannel?.postMessage({ type: 'SESSION_REFRESHED', data: payload.data });
      return payload.data;
    } catch {
      if (authEpoch === startEpoch) {
        inMemoryAccessToken = null;
      }
      return null;
    }
  };

  let currentRefresh: Promise<AuthSessionData | null> | null = null;
  currentRefresh = (async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.locks?.request) {
        return await navigator.locks.request(PORTAL_LOCK_NAME, runRefresh);
      }
      return await runRefresh();
    } finally {
      if (refreshInFlight === currentRefresh) {
        refreshInFlight = null;
      }
    }
  })();

  refreshInFlight = currentRefresh;
  return currentRefresh;
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  auth?: boolean;
  retryOnUnauthorized?: boolean;
  signal?: AbortSignal;
}

export async function apiRequest<TData>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<TData> {
  const {
    method = 'GET',
    body,
    headers: customHeaders,
    auth = false,
    retryOnUnauthorized = auth,
    signal,
  } = options;

  const execute = async (): Promise<Response> => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-SappBite-Portal': 'storefront',
      ...customHeaders,
    };

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    if (auth && inMemoryAccessToken) {
      headers['Authorization'] = `Bearer ${inMemoryAccessToken}`;
    }

    return fetch(`${API_BASE_URL}${path}`, {
      method,
      credentials: 'include',
      headers,
      ...(signal ? { signal } : {}),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  };

  let didPreemptiveRefresh = false;
  if (auth && !inMemoryAccessToken && retryOnUnauthorized) {
    didPreemptiveRefresh = true;
    await refreshAccessSession();
  }

  let response = await execute();

  if (response.status === 401 && retryOnUnauthorized && !didPreemptiveRefresh) {
    const refreshed = await refreshAccessSession();
    if (refreshed) {
      response = await execute();
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  try {
    const payload: unknown = await response.json();
    if (
      typeof payload !== 'object' ||
      payload === null ||
      (payload as { success?: unknown }).success !== true ||
      !('data' in payload)
    ) {
      throw new Error('Malformed API success envelope.');
    }
    return (payload as ApiSuccessResponse<TData>).data;
  } catch {
    throw new ApiClientError(
      response.status,
      'INVALID_RESPONSE',
      'Received an invalid response from the server.',
    );
  }
}
