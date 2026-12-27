import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

const ACCESS_KEY = "retail.accessToken";
const REFRESH_KEY = "retail.refreshToken";

export type ApiErrorBody = {
  error?: { code?: string; message?: string; details?: unknown };
};

export const api = axios.create({
  baseURL: "/api/v1",
  timeout: 20000,
});

export function getAccessToken() {
  return localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_KEY);
}

function notifySessionChanged() {
  window.dispatchEvent(new Event("retail:session-changed"));
}

export function saveTokens(accessToken: string, refreshToken: string) {
  localStorage.setItem(ACCESS_KEY, accessToken);
  localStorage.setItem(REFRESH_KEY, refreshToken);
  notifySessionChanged();
}

export function clearTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  notifySessionChanged();
}

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken() {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;
  const response = await axios.post("/api/v1/auth/refresh", { refreshToken });
  const tokens = response.data?.data?.tokens as { accessToken: string; refreshToken: string } | undefined;
  if (!tokens) return null;
  saveTokens(tokens.accessToken, tokens.refreshToken);
  return tokens.accessToken;
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorBody>) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (error.response?.status === 401 && original && !original._retry && !original.url?.includes("/auth/")) {
      original._retry = true;
      refreshPromise ??= refreshAccessToken().finally(() => {
        refreshPromise = null;
      });
      const nextToken = await refreshPromise;
      if (nextToken) {
        original.headers.Authorization = `Bearer ${nextToken}`;
        return api(original);
      }
      clearTokens();
      window.dispatchEvent(new Event("retail:session-expired"));
    }
    return Promise.reject(error);
  },
);

export function apiMessage(error: unknown) {
  if (axios.isAxiosError<ApiErrorBody>(error)) {
    if (!error.response) return "Network error. Check that the API is running.";
    return error.response.data?.error?.message ?? error.message;
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong";
}

export async function apiGet<T>(url: string, params?: Record<string, string | undefined>) {
  const response = await api.get<{ data: T }>(url, { params });
  return response.data.data;
}

export async function apiGetPage<T>(url: string, params?: Record<string, string | undefined>) {
  const response = await api.get<{ data: T; meta: { page?: number; limit?: number; total?: number } }>(url, { params });
  return { data: response.data.data, meta: response.data.meta };
}

export async function apiSend<T>(method: "post" | "patch" | "put", url: string, body?: unknown) {
  const response = await api.request<{ data: T }>({ method, url, data: body });
  return response.data.data;
}

export async function apiUpload<T>(url: string, file: File, field = "file") {
  const form = new FormData();
  form.append(field, file);
  const response = await api.post<{ data: T }>(url, form);
  return response.data.data;
}
