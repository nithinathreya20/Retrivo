import { createContext, useContext } from 'react';

/**
 * { status: 'loading' | 'authenticated' | 'anonymous', user, endedBy, notice,
 *   login, register, logout, clearNotice }
 */
export const AuthContext = createContext(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
