import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/auth.store';
import { api } from '../../api/axios';

// Signs out: ends the session on the server, forgets the user, and clears cached data
// so the next person to sign in on this browser never sees it.
export function useSignOut() {
  const logout = useAuthStore(state => state.logout);
  const navigate = useNavigate();
  const qc = useQueryClient();

  return async () => {
    try {
      await api.post('/api/v1/auth/logout');
    } catch {
      // Already signed out on the server (e.g. session expired) — carry on.
    }
    logout();
    qc.clear();
    navigate('/login');
  };
}
