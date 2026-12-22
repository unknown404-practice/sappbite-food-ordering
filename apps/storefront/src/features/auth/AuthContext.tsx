import type {
  AuthSessionData,
  LoginRequest,
  LogoutData,
  RegisterRequest,
  UserDto,
} from '@sappbite/contracts';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiRequest, refreshAccessSession, setAccessToken } from '../../lib/api-client';
import { AuthContext, type AuthContextValue, type AuthStatus } from './auth-context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<UserDto | null>(null);

  useEffect(() => {
    let active = true;

    void refreshAccessSession()
      .then((session) => {
        if (!active) return;
        if (session) {
          setUser(session.user);
          setStatus('authenticated');
        } else {
          setUser(null);
          setStatus('unauthenticated');
        }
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
  }, []);

  const login = useCallback(async (input: LoginRequest): Promise<UserDto> => {
    const data = await apiRequest<AuthSessionData>('/auth/login', {
      method: 'POST',
      body: input,
      auth: false,
      retryOnUnauthorized: false,
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    setStatus('authenticated');
    return data.user;
  }, []);

  const register = useCallback(async (input: RegisterRequest): Promise<UserDto> => {
    const data = await apiRequest<AuthSessionData>('/auth/register', {
      method: 'POST',
      body: input,
      auth: false,
      retryOnUnauthorized: false,
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    setStatus('authenticated');
    return data.user;
  }, []);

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

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, login, register, logout }),
    [status, user, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
