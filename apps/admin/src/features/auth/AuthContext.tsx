import type { AuthSessionData, LoginRequest, LogoutData, UserDto } from '@sappbite/contracts';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ApiClientError,
  apiRequest,
  refreshAccessSession,
  setAccessToken,
} from '../../lib/api-client';
import { AdminAuthContext, type AdminAuthContextValue, type AdminAuthStatus } from './auth-context';

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AdminAuthStatus>('loading');
  const [user, setUser] = useState<UserDto | null>(null);

  const clearSessionOnServer = useCallback(async (): Promise<void> => {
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

    void refreshAccessSession()
      .then(async (session) => {
        if (!active) return;
        if (!session) {
          setUser(null);
          setStatus('unauthenticated');
          return;
        }
        if (session.user.role !== 'admin') {
          await clearSessionOnServer();
          if (!active) return;
          setUser(null);
          setStatus('forbidden');
          return;
        }
        setUser(session.user);
        setStatus('authenticated');
      })
      .catch(() => {
        if (!active) return;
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
      const data = await apiRequest<AuthSessionData>('/auth/login', {
        method: 'POST',
        body: input,
        auth: false,
        retryOnUnauthorized: false,
      });

      if (data.user.role !== 'admin') {
        await clearSessionOnServer();
        setUser(null);
        setStatus('forbidden');
        throw new ApiClientError(
          403,
          'ADMIN_ROLE_REQUIRED',
          'Administrator access is required. Customer accounts cannot sign in here.',
        );
      }

      setAccessToken(data.accessToken);
      setUser(data.user);
      setStatus('authenticated');
      return data.user;
    },
    [clearSessionOnServer],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiRequest<LogoutData>('/auth/logout', {
        method: 'POST',
        auth: false,
        retryOnUnauthorized: false,
      });
    } finally {
      setAccessToken(null);
      setUser(null);
      setStatus('unauthenticated');
    }
  }, []);

  const value = useMemo<AdminAuthContextValue>(
    () => ({ status, user, login, logout }),
    [status, user, login, logout],
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}
