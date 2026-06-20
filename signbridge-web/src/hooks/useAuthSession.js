import { useEffect, useMemo, useState } from 'react';
import { apiService } from '../services/api';

export const useAuthSession = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(localStorage.getItem('signbridge_token')));
  const [operator, setOperator] = useState(() => localStorage.getItem('signbridge_operator') || '');
  const [sessionStartedAt] = useState(() => new Date().toLocaleString('es-BO'));

  useEffect(() => {
    if (!localStorage.getItem('signbridge_token')) return undefined;
    let cancelled = false;

    apiService.getOperatorProfile()
      .then((profile) => {
        if (cancelled) return;
        const currentOperator = profile.operator || profile.username || localStorage.getItem('signbridge_operator') || 'admin';
        localStorage.setItem('signbridge_operator', currentOperator);
        setOperator(currentOperator);
        setIsAuthenticated(true);
      })
      .catch(() => {
        if (cancelled) return;
        localStorage.removeItem('signbridge_token');
        localStorage.removeItem('signbridge_operator');
        setOperator('');
        setIsAuthenticated(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogin = (loggedOperator) => {
    setOperator(loggedOperator);
    setIsAuthenticated(true);
  };

  const handleLogout = () => {
    localStorage.removeItem('signbridge_token');
    localStorage.removeItem('signbridge_operator');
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
