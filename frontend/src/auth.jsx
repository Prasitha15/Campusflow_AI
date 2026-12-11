import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api from './api';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!localStorage.getItem('cf_token'));

  useEffect(() => {
    if (!localStorage.getItem('cf_token')) return;
    api.get('/auth/me').then((r) => setUser(r.data.user)).catch(() => localStorage.removeItem('cf_token')).finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email, password) => {
    const r = await api.post('/auth/login', { email, password });
    localStorage.setItem('cf_token', r.data.token); setUser(r.data.user); return r.data.user;
  }, []);
  const register = useCallback(async (payload) => {
    const r = await api.post('/auth/register', payload);
    localStorage.setItem('cf_token', r.data.token); setUser(r.data.user); return r.data.user;
  }, []);
  const logout = useCallback(() => { localStorage.removeItem('cf_token'); setUser(null); }, []);

  return <Ctx.Provider value={{ user, setUser, loading, login, register, logout }}>{children}</Ctx.Provider>;
}
