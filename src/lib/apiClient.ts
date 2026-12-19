// In-memory Admin session Bearer token (never persisted to localStorage or sessionStorage)
let adminToken: string | null = null;

export function setAdminToken(token: string | null): void {
  adminToken = token && token.trim() ? token.trim() : null;
}

export function getAdminToken(): string | null {
  return adminToken;
}

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (adminToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${adminToken}`);
  }
  return fetch(input, { ...init, headers });
}
