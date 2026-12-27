import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_BASE_URL } from "./config";
import { strings } from "./strings";

const ACCESS_KEY = "retail.accessToken";
const REFRESH_KEY = "retail.refreshToken";

export type ApiError = { code: string; message: string };

async function parseResponse(response: Response) {
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body?.error?.message ?? "Request failed") as Error & ApiError;
    error.code = body?.error?.code ?? "INTERNAL_ERROR";
    throw error;
  }
  return body;
}

export async function saveTokens(accessToken: string, refreshToken: string) {
  await AsyncStorage.multiSet([
    [ACCESS_KEY, accessToken],
    [REFRESH_KEY, refreshToken],
  ]);
}

export async function clearTokens() {
  await AsyncStorage.multiRemove([ACCESS_KEY, REFRESH_KEY]);
}

export async function getAccessToken() {
  return AsyncStorage.getItem(ACCESS_KEY);
}

export async function api<T>(path: string, options: RequestInit = {}, auth = true): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...((options.headers as Record<string, string> | undefined) ?? {}),
  };
  if (auth) {
    const token = await getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch {
    const error = new Error(strings.offline) as Error & ApiError;
    error.code = "NETWORK_ERROR";
    throw error;
  }
  if (response.status === 401 && auth) {
    const refreshed = await refreshSession();
    if (refreshed) {
      headers.Authorization = `Bearer ${refreshed}`;
      const retry = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
      const retried = await parseResponse(retry);
      return retried.data as T;
    }
  }
  const body = await parseResponse(response);
  return body.data as T;
}

export async function apiPage<T>(
  path: string,
  options: RequestInit = {},
  auth = true,
): Promise<{ data: T; meta: { page?: number; limit?: number; total?: number } }> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...((options.headers as Record<string, string> | undefined) ?? {}),
  };
  if (auth) {
    const token = await getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch {
    const error = new Error(strings.offline) as Error & ApiError;
    error.code = "NETWORK_ERROR";
    throw error;
  }
  if (response.status === 401 && auth) {
    const refreshed = await refreshSession();
    if (refreshed) {
      headers.Authorization = `Bearer ${refreshed}`;
      const retry = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
      const retried = await parseResponse(retry);
      return { data: retried.data as T, meta: retried.meta ?? {} };
    }
  }
  const body = await parseResponse(response);
  return { data: body.data as T, meta: body.meta ?? {} };
}

async function refreshSession() {
  const refreshToken = await AsyncStorage.getItem(REFRESH_KEY);
  if (!refreshToken) return null;
  try {
    const data = await api<{ tokens: { accessToken: string; refreshToken: string } }>(
      "/api/v1/auth/refresh",
      { method: "POST", body: JSON.stringify({ refreshToken }) },
      false,
    );
    await saveTokens(data.tokens.accessToken, data.tokens.refreshToken);
    return data.tokens.accessToken;
  } catch {
    await clearTokens();
    return null;
  }
}
