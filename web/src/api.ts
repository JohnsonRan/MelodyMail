import { reportNetwork } from "./network";

/** An error answer from the API: `code` is the `error` field, or "network" when none arrived. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly retryAfter?: number,
  ) {
    super(code);
  }
}

/** Short positive cache lifetime so a revoked session without a socket signal still rechecks. */
export const AUTH_CACHE_TTL_MS = 60_000;

let authenticatedCache: { state: AuthState; expiresAt: number } | null = null;
let authCacheEpoch = 0;

/** Drops the in-memory authenticated cache so the next route guard checks the Worker again. */
export function clearAuthStateCache(): void {
  authCacheEpoch++;
  authenticatedCache = null;
}

export async function api<T = Record<string, unknown>>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const isAuthMutation = method !== "GET" && path.startsWith("/auth/");
  if (isAuthMutation) clearAuthStateCache();
  try {
    let res: Response;
    try {
      res = await fetch(`/api${path}`, {
        method,
        credentials: "same-origin",
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      reportNetwork(false);
      throw new ApiError("network", 0);
    }
    reportNetwork(true);
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      if (res.status === 401) clearAuthStateCache();
      const retryAfter = typeof data.retryAfter === "number" ? data.retryAfter : undefined;
      throw new ApiError(
        typeof data.error === "string" ? data.error : "internal",
        res.status,
        retryAfter,
      );
    }
    return data as T;
  } finally {
    if (isAuthMutation) clearAuthStateCache();
  }
}

export type AuthState = { initialized: boolean; authenticated: boolean };

export async function getAuthState(): Promise<AuthState> {
  for (;;) {
    const epoch = authCacheEpoch;
    const state = await api<AuthState>("GET", "/auth/state");
    // Discard a response that started before a logout, 401 or socket-close invalidation,
    // and re-read so a pending navigation never decides on pre-invalidation state.
    if (epoch !== authCacheEpoch) continue;
    authenticatedCache =
      state.initialized && state.authenticated
        ? { state, expiresAt: Date.now() + AUTH_CACHE_TTL_MS }
        : null;
    return state;
  }
}

/**
 * The auth state for a route guard, or null when the Worker cannot be reached. Offline, the page
 * opens from the cached shell and shows the offline state instead of an error. An authenticated
 * answer is kept in memory for AUTH_CACHE_TTL_MS across in-app navigations and cleared on 401,
 * auth mutations or a session-ended socket close.
 */
export async function routeAuthState(): Promise<AuthState | null> {
  if (authenticatedCache && Date.now() < authenticatedCache.expiresAt) {
    return authenticatedCache.state;
  }
  authenticatedCache = null;
  try {
    return await getAuthState();
  } catch (err) {
    if (err instanceof ApiError && err.code === "network") return null;
    throw err;
  }
}
