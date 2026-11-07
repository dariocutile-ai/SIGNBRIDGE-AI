import { useMemo, useState } from 'react';
import { apiService } from '../services/api';
import { useAppStore } from '../store/appStore';

export const useAuthSession = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [operator, setOperator] = useState('');
  const [sessionStartedAt, setSessionStartedAt] = useState('');

  const handleLogin = (loggedOperator, token) => {
    apiService.setSessionToken(token);
    setOperator(loggedOperator);
    setSessionStartedAt(new Date().toLocaleString());
    setIsAuthenticated(true);
    // El rol decide qué botones se muestran; el servidor sigue siendo quien autoriza cada acción.
    apiService.getOperatorProfile()
      .then((profile) => useAppStore.getState().setOperatorRole(profile?.role ?? null))
      .catch(() => useAppStore.getState().setOperatorRole(null));
  };

  const handleLogout = () => {
    apiService.clearSession();
    useAppStore.getState().setOperatorRole(null);
    setOperator('');
    setIsAuthenticated(false);
  };

  return useMemo(() => ({
    isAuthenticated,
    operator,
    sessionStartedAt,
    handleLogin,
    handleLogout,
  }), [isAuthenticated, operator, sessionStartedAt]);
};
