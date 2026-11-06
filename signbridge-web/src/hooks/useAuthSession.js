import { useMemo, useState } from 'react';
import { apiService } from '../services/api';

export const useAuthSession = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [operator, setOperator] = useState('');
  const [sessionStartedAt, setSessionStartedAt] = useState('');

  const handleLogin = (loggedOperator, token) => {
    apiService.setSessionToken(token);
    setOperator(loggedOperator);
    setSessionStartedAt(new Date().toLocaleString());
    setIsAuthenticated(true);
  };

  const handleLogout = () => {
    apiService.clearSession();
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
