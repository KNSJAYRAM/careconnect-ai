import axios from 'axios';

const API_BASE_URL = import.meta?.env?.VITE_API_BASE_URL || '/api';

/**
 * CareConnect AI Centralized Axios Instance:
 * - 10-second default request timeout.
 * - Automatic Authorization header injection from localStorage token.
 * - Global 401 interception: cleans up stale tokens and navigates to /login?expired=true.
 * - Standardized helper `getApiErrorMessage` to extract user-friendly error messages from backend responses.
 */
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Interceptor to attach JWT token and ensure FormData uses browser-generated multipart boundary
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('careconnect_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      delete config.headers['Content-Type'];
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor to handle 401 Unauthorized and timeout errors globally
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // 1. Handle Request Timeout (ECONNABORTED)
    if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
      error.isTimeout = true;
      error.userFriendlyMessage = 'Request timed out after 10 seconds. Please check your connection and try again.';
    }

    // 2. Handle 401 Unauthorized globally
    if (error.response && error.response.status === 401) {
      const requestUrl = error.config?.url || '';
      const isAuthEndpoint = requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');

      if (!isAuthEndpoint) {
        // Clear stale token and redirect to login if session has expired
        localStorage.removeItem('careconnect_token');
        const currentPath = window.location.pathname;
        if (currentPath !== '/login' && currentPath !== '/register' && currentPath !== '/') {
          window.location.href = '/login?expired=true';
        }
      }
    }
    return Promise.reject(error);
  }
);

/**
 * Extracts a clear, user-friendly error message from an Axios error object.
 * Catches timeouts (ECONNABORTED), backend JSON messages, and network failures.
 */
export const getApiErrorMessage = (error, defaultMessage = 'An unexpected error occurred') => {
  if (error?.code === 'ECONNABORTED' || error?.isTimeout) {
    return error.userFriendlyMessage || 'Request timed out. Please check your network and retry.';
  }
  if (error?.response?.data?.message) {
    return error.response.data.message;
  }
  if (error?.message) {
    return error.message;
  }
  return defaultMessage;
};

export default api;
