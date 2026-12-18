import axios from "axios";

const api = axios.create({
  baseURL: "https://siteflow-backend-7znj.onrender.com/api",
  headers: {
    "Content-Type": "application/json",
  },
});

// The SiteFlow login page stores its token in sessionStorage.
api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem("sf_auth_token");
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;
