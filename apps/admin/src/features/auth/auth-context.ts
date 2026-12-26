import type { AdminRegisterRequest, LoginRequest, UserDto } from '@sappbite/contracts';
import { createContext, useContext } from 'react';

export type AdminAuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'forbidden';

export interface AdminAuthContextValue {
  status: AdminAuthStatus;
  user: UserDto | null;
  login: (input: LoginRequest) => Promise<UserDto>;
  register: (input: AdminRegisterRequest) => Promise<UserDto>;
  logout: () => Promise<void>;
}

export const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used inside an AdminAuthProvider.');
  }
  return ctx;
}
