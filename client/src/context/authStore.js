import { createContext, useContext } from 'react';

export const AuthContext = createContext({
  user: null,
  loading: true,
  branding: { businessName: 'Samartha Bricks', servingSince: '' },
  login: async () => {},
  logout: () => {},
  refreshBranding: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}
