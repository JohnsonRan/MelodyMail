import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { AUTH_CACHE_TTL_MS, api, clearAuthStateCache, routeAuthState } from "../src/api";

// Unit tests for the route auth-state cache (web/src/api.ts): stale in-flight responses must not
// undo an invalidation (logout, 401 or socket close), and positive answers expire after TTL.

const realFetch = globalThis.fetch;
const realNow = Date.now;

beforeEach(() => {
  clearAuthStateCache();
});

afterEach(() => {
  globalThis.fetch = realFetch;
  Date.now = realNow;
  clearAuthStateCache();
});

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

describe("routeAuthState cache", () => {
  test("discards a delayed positive /auth/state response after logout invalidation", async () => {
    let resolveState!: (res: Response) => void;
    let stateCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/auth/state") {
        stateCalls++;
        if (stateCalls === 1) {
          return await new Promise<Response>((r) => {
            resolveState = r;
          });
        }
        return jsonResponse({ initialized: true, authenticated: false });
      }
      if (url === "/api/auth/logout") return jsonResponse({ ok: true });
      throw new Error(`unexpected fetch ${url}`);
    }) as typeof fetch;

    const pending = routeAuthState();
    await api("POST", "/auth/logout", {});
    resolveState(jsonResponse({ initialized: true, authenticated: true }));
    expect(await pending).toEqual({ initialized: true, authenticated: false });

    const after = await routeAuthState();
    expect(stateCalls).toBe(3);
    expect(after).toEqual({ initialized: true, authenticated: false });
  });

  test("discards a /auth/state response started during an in-flight logout", async () => {
    let resolveLogout!: (res: Response) => void;
    let resolveState!: (res: Response) => void;
    let stateCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/auth/logout") {
        return await new Promise<Response>((r) => {
          resolveLogout = r;
        });
      }
      if (url === "/api/auth/state") {
        stateCalls++;
        if (stateCalls === 1) {
          return await new Promise<Response>((r) => {
            resolveState = r;
          });
        }
        return jsonResponse({ initialized: true, authenticated: false });
      }
      throw new Error(`unexpected fetch ${url}`);
    }) as typeof fetch;

    const logout = api("POST", "/auth/logout", {});
    const pending = routeAuthState();
    resolveLogout(jsonResponse({ ok: true }));
    await logout;
    resolveState(jsonResponse({ initialized: true, authenticated: true }));

    expect(await pending).toEqual({ initialized: true, authenticated: false });
    expect(await routeAuthState()).toEqual({ initialized: true, authenticated: false });
    expect(stateCalls).toBe(3);
  });

  test("expires a cached positive answer after AUTH_CACHE_TTL_MS", async () => {
    let now = 1_000_000;
    let stateCalls = 0;
    Date.now = () => now;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      if (String(input) === "/api/auth/state") {
        stateCalls++;
        return jsonResponse({ initialized: true, authenticated: stateCalls === 1 });
      }
      throw new Error(`unexpected fetch ${String(input)}`);
    }) as typeof fetch;

    expect(await routeAuthState()).toEqual({ initialized: true, authenticated: true });
    now += AUTH_CACHE_TTL_MS - 1;
    expect(await routeAuthState()).toEqual({ initialized: true, authenticated: true });
    expect(stateCalls).toBe(1);

    now += 1;
    expect(await routeAuthState()).toEqual({ initialized: true, authenticated: false });
    expect(stateCalls).toBe(2);
  });

  test("clears cached positive state when an API call answers 401", async () => {
    let stateCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/auth/state") {
        stateCalls++;
        return jsonResponse({ initialized: true, authenticated: stateCalls === 1 });
      }
      if (url === "/api/counts") return jsonResponse({ error: "unauthorized" }, 401);
      throw new Error(`unexpected fetch ${url}`);
    }) as typeof fetch;

    expect(await routeAuthState()).toEqual({ initialized: true, authenticated: true });
    await expect(api("GET", "/counts")).rejects.toThrow("unauthorized");
    expect(await routeAuthState()).toEqual({ initialized: true, authenticated: false });
    expect(stateCalls).toBe(2);
  });
});
