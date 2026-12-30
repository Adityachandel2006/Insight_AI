import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  timeout: 15000,
  withCredentials: true, // Sends HttpOnly auth cookie securely without storing JWT in localStorage
  headers: {
    'Content-Type': 'application/json',
  },
});

export default api;
