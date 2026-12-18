import React, { useCallback, useEffect, useState } from 'react';
import { api, getToken, setToken } from '../api/client';
import { AuthContext } from './authStore';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [branding, setBranding] = useState({
    businessName: 'Samartha Bricks',
    servingSince: '',
  });

  const refreshBranding = useCallback(async () => {
    try {
      const b = await api.get('/auth/branding');
      if (b?.businessName) {
        setBranding({
          businessName: b.businessName,
          servingSince: b.servingSince || '',
        });
      }
    } catch {
      // Keep fallback branding
    }
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
    };
    window.addEventListener('smartbrick-unauthorized', onUnauthorized);

    async function init() {
      refreshBranding();
      const token = getToken();
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const res = await api.get('/auth/me');
        setUser(res.user);
      } catch {
        setToken(null);
        setUser(null);
      } finally {
        setLoading(false);
      }
    }
    init();

    return () => window.removeEventListener('smartbrick-unauthorized', onUnauthorized);
  }, [refreshBranding]);

  async function login(email, password) {
    const res = await api.post('/auth/login', { email, password });
    setToken(res.token);
    setUser(res.user);
    refreshBranding();
    return res.user;
  }

  function logout() {
    setToken(null);
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, branding, refreshBranding }}>
      {children}
    </AuthContext.Provider>
  );
}
