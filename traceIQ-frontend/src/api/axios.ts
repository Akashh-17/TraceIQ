import axios from 'axios';
import { useAuthStore } from '../store/auth.store';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
});

// Refresh tokens are single-use (rotated on every refresh). Two refreshes at once would
// send the same token twice, and the second gets 401, so everyone shares one request.
let refreshPromise: Promise<string> | null = null;

// Gets a new access token from the refresh cookie and saves it — together with the user
// as the server sees them NOW, so a role an admin changed shows up here too (otherwise
// the screen would keep showing controls for the old role until the next sign-in).
export function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post(`${API_URL}/api/v1/auth/refresh`, {}, { withCredentials: true })
      .then(({ data }) => {
        const accessToken = data.data.accessToken as string;
        const user = data.data.user ?? useAuthStore.getState().user;
        if (user) useAuthStore.getState().setAuth(accessToken, user);
        return accessToken;
      })
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    
    // Prevent retry loop for login and refresh endpoints
    const isAuthEndpoint = originalRequest.url?.includes('/auth/login') || originalRequest.url?.includes('/auth/refresh');

    if (error.response?.status === 401 && !originalRequest._retry && !isAuthEndpoint) {
      originalRequest._retry = true;
      try {
        const accessToken = await refreshAccessToken(); // also saves the token and fresh user
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        useAuthStore.getState().logout();
        return Promise.reject(refreshError);
      }
    }
    return Promise.reject(error);
  }
);
