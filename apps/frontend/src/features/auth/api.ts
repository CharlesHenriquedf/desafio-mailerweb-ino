import { apiClient } from "../../shared/lib/http/api-client";

export type AuthUser = {
  id: string;
  email: string;
};

type LoginResponsePayload = {
  access_token: string;
  token_type: string;
  user: AuthUser;
};

export type AuthSession = {
  accessToken: string;
  user: AuthUser;
};

export async function login(email: string, password: string): Promise<AuthSession> {
  const payload = await apiClient.post<LoginResponsePayload>("/auth/login", {
    body: { email, password },
  });

  return {
    accessToken: payload.access_token,
    user: payload.user,
  };
}

// sessao atual
export function getCurrentUser(token: string) {
  return apiClient.get<AuthUser>("/auth/me", {
    authenticated: true,
    token,
  });
}
