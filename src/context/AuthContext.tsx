import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { setAuthToken, apiRequest } from '../services/api.ts';
import { signOutFirebase } from '../lib/firebase.ts';
import type { UserProfile } from '../types/models.ts';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  setSession: (token: string, profile: UserProfile) => void;
  updateUser: (profile: UserProfile) => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (tone: ToastMessage['tone'], text: string) => void;
  dismissToast: (id: string) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (tone: ToastMessage['tone'], text: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
      setTimeout(() => dismissToast(id), 4500);
    },
    [dismissToast],
  );

  const setSession = useCallback((token: string, profile: UserProfile) => {
    setAuthToken(token);
    setUser(profile);
  }, []);

  const updateUser = useCallback((profile: UserProfile) => {
    setUser(profile);
  }, []);

  const refreshUser = useCallback(async () => {
    const res = await apiRequest<{ user: UserProfile }>('/api/auth/me');
    setUser(res.user);
  }, []);

  const logout = useCallback(async () => {
    setAuthToken(null);
    setUser(null);
    try {
      await signOutFirebase();
    } catch {
      // Ignore if not signed in via Firebase
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        setSession,
        updateUser,
        logout,
        refreshUser,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
