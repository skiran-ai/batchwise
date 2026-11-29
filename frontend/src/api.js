import axios from 'axios';

const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000/api').replace(/\/+$/, '');

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Attach signed-in user's DRF Token dynamically
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('batchwise_token');
  if (token) {
    config.headers.Authorization = `Token ${token}`;
  }
  return config;
});

// If token is invalid/revoked on non-auth calls, notify listeners cleanly
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error.config?.url || '';
    const isAuthCall = url.includes('/accounts/login/') || url.includes('/accounts/register/');
    if (error.response?.status === 401 && !isAuthCall) {
      localStorage.removeItem('batchwise_token');
      localStorage.removeItem('batchwise_user');
      window.dispatchEvent(new Event('batchwise:unauthorized'));
    }
    return Promise.reject(error);
  }
);

export default api;
