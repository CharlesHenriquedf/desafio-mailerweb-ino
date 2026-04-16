import { ApiError } from "./api-error";

type RequestOptions = {
  authenticated?: boolean;
  body?: unknown;
  headers?: HeadersInit;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  signal?: AbortSignal;
  token?: string | null;
};

type UnauthorizedHandler = (() => void) | null;

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000").replace(/\/+$/, "");
let unauthorizedHandler: UnauthorizedHandler = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler) {
  unauthorizedHandler = handler;
}

async function parsePayload(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    return response.json().catch(() => null);
  }

  const text = await response.text().catch(() => "");
  return text || null;
}

async function request<T>(path: string, options: RequestOptions = {}) {
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");

  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  if (options.token) {
    headers.set("Authorization", `Bearer ${options.token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    headers,
    method: options.method ?? "GET",
    signal: options.signal,
  });

  const payload = await parsePayload(response);

  if (!response.ok) {
    if (response.status === 401 && options.authenticated) {
      unauthorizedHandler?.();
    }

    throw new ApiError(response.status, payload);
  }

  return payload as T;
}

export const apiClient = {
  baseUrl: API_BASE_URL,
  get<T>(path: string, options: Omit<RequestOptions, "body" | "method"> = {}) {
    return request<T>(path, { ...options, method: "GET" });
  },
  post<T>(path: string, options: Omit<RequestOptions, "method"> = {}) {
    return request<T>(path, { ...options, method: "POST" });
  },
  put<T>(path: string, options: Omit<RequestOptions, "method"> = {}) {
    return request<T>(path, { ...options, method: "PUT" });
  },
};
