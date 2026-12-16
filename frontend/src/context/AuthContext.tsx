import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { apiRequest } from '../lib/api';

export type StaffRole =
  | 'platform_admin'
  | 'restaurant_owner'
  | 'restaurant_admin'
  | 'waiter'
  | 'kitchen';

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
}

export interface AuthRestaurant {
  id: string;
  name: string;
  status: string;
  role: StaffRole;
}

interface AuthContextValue {
  user: AuthUser | null;
  restaurant: AuthRestaurant | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<AuthRestaurant>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [restaurant, setRestaurant] = useState<AuthRestaurant | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    try {
      const data = await apiRequest<{ user: AuthUser; restaurant: AuthRestaurant }>(
        '/api/auth/me'
      );
      setUser(data.user);
      setRestaurant(data.restaurant);
    } catch {
      setUser(null);
      setRestaurant(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const login = async (identifier: string, password: string) => {
    const data = await apiRequest<{ user: AuthUser; restaurant: AuthRestaurant }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      }
    );
    setUser(data.user);
    setRestaurant(data.restaurant);
    return data.restaurant;
  };

  const logout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
    setRestaurant(null);
  };

  return (
    <AuthContext.Provider value={{ user, restaurant, loading, login, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
