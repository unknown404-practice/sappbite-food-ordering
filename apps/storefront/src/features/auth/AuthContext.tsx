import type {
  AuthSessionData,
  LoginRequest,
  LogoutData,
  RegisterRequest,
  UserDto,
} from '@sappbite/contracts';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ApiClientError,
  apiRequest,
  refreshAccessSession,
  setAccessToken,
} from '../../lib/api-client';
import { AuthContext, type AuthContextValue, type AuthStatus } from './auth-context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<UserDto | null>(null);
  const sessionEpochRef = useRef(0);

  const clearSessionOnServer = useCallback(async (): Promise<void> => {
    setAccessToken(null);
    try {
      await apiRequest<LogoutData>('/auth/logout', {
        method: 'POST',
        auth: false,
        retryOnUnauthorized: false,
      });
    } catch {
      // Ignore network errors while clearing unauthorized session
    } finally {
      setAccessToken(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const effectEpoch = sessionEpochRef.current;

    void refreshAccessSession()
      .then(async (session) => {
        if (!active || sessionEpochRef.current !== effectEpoch) return;
        if (session && session.user.role === 'customer') {
          setUser(session.user);
          setStatus('authenticated');
        } else {
          if (session) {
            await clearSessionOnServer();
          } else {
            setAccessToken(null);
          }
          if (!active || sessionEpochRef.current !== effectEpoch) return;
          setUser(null);
          setStatus('unauthenticated');
        }
      })
      .catch(() => {
        if (!active || sessionEpochRef.current !== effectEpoch) return;
        setAccessToken(null);
        setUser(null);
        setStatus('unauthenticated');
      });

    return () => {
      active = false;
    };
  }, [clearSessionOnServer]);

  const login = useCallback(
    async (input: LoginRequest): Promise<UserDto> => {
      const startEpoch = sessionEpochRef.current;
      const data = await apiRequest<AuthSessionData>('/auth/login', {
        method: 'POST',
        body: input,
        auth: false,
        retryOnUnauthorized: false,
      });
      if (sessionEpochRef.current !== startEpoch) {
        await clearSessionOnServer();
        return data.user;
      }
      if (data.user.role !== 'customer') {
        sessionEpochRef.current += 1;
        await clearSessionOnServer();
        setUser(null);
        setStatus('unauthenticated');
        throw new ApiClientError(
          403,
          'ROLE_MISMATCH',
          'Admin accounts cannot sign in to the Storefront. Please use the Admin Console.',
        );
      }
      sessionEpochRef.current += 1;
      setAccessToken(data.accessToken);
      setUser(data.user);
      setStatus('authenticated');
      return data.user;
    },
    [clearSessionOnServer],
  );

  const register = useCallback(
    async (input: RegisterRequest): Promise<UserDto> => {
      const startEpoch = sessionEpochRef.current;
      const data = await apiRequest<AuthSessionData>('/auth/register', {
        method: 'POST',
        body: input,
        auth: false,
        retryOnUnauthorized: false,
      });
      if (sessionEpochRef.current !== startEpoch) {
        await clearSessionOnServer();
        return data.user;
      }
      if (data.user.role !== 'customer') {
        sessionEpochRef.current += 1;
        await clearSessionOnServer();
        setUser(null);
        setStatus('unauthenticated');
        throw new ApiClientError(
          403,
          'ROLE_MISMATCH',
          'Admin accounts cannot sign in to the Storefront. Please use the Admin Console.',
        );
      }
      sessionEpochRef.current += 1;
      setAccessToken(data.accessToken);
      setUser(data.user);
      setStatus('authenticated');
      return data.user;
    },
    [clearSessionOnServer],
  );

  const logout = useCallback(async (): Promise<void> => {
    sessionEpochRef.current += 1;
    setAccessToken(null);
    setUser(null);
    setStatus('unauthenticated');
    try {
      await apiRequest<LogoutData>('/auth/logout', {
        method: 'POST',
        auth: false,
        retryOnUnauthorized: false,
      });
    } catch {
      // Local session is already cleared; ignore transient logout network errors.
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, login, register, logout }),
    [status, user, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
