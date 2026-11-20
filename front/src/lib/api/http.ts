import { env } from "@/lib/env";
import type { Token } from "./types";

/** Error thrown for any non-2xx response. `detail` is the backend ErrorResponse text. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public detail: string,
  ) {
    super(detail);
    this.name = "ApiError";
  }
}

/* ---------- token storage ---------- */

const ACCESS_KEY = "kd.access";
const REFRESH_KEY = "kd.refresh";
const SESSION_KEY = "kd.session";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export const tokens = {
  get access() {
    return storage()?.getItem(ACCESS_KEY) ?? null;
  },
  get refresh() {
    return storage()?.getItem(REFRESH_KEY) ?? null;
  },
  /** Session behind the stored tokens (marks "this device" in Sozlamalar → Xavfsizlik). */
  get sessionId(): number | null {
    const raw = storage()?.getItem(SESSION_KEY);
    return raw ? Number(raw) : null;
  },
  set(t: Pick<Token, "access_token" | "refresh_token"> & { session_id?: number }) {
    storage()?.setItem(ACCESS_KEY, t.access_token);
    storage()?.setItem(REFRESH_KEY, t.refresh_token);
    if (t.session_id != null) storage()?.setItem(SESSION_KEY, String(t.session_id));
  },
  clear() {
    storage()?.removeItem(ACCESS_KEY);
    storage()?.removeItem(REFRESH_KEY);
    storage()?.removeItem(SESSION_KEY);
  },
};

/* ---------- request ---------- */

type Query = Record<string, string | number | boolean | null | undefined>;

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Query;
  /** JSON body, or a URLSearchParams / FormData sent as is. */
  body?: unknown;
  /** Send the access token (default true). */
  auth?: boolean;
  signal?: AbortSignal;
  /** Resolve with the body as a Blob (file downloads) instead of parsing JSON. */
  blob?: boolean;
}

function buildUrl(path: string, query?: Query): string {
  const url = new URL(env.apiUrl.replace(/\/$/, "") + path);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
}

let refreshing: Promise<boolean> | null = null;

/** Exchanges the refresh token once; concurrent 401s share the same attempt. */
async function refreshTokens(): Promise<boolean> {
  const refresh = tokens.refresh;
  if (!refresh) return false;
  refreshing ??= (async () => {
    try {
      const res = await fetch(buildUrl("/auth/refresh"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refresh }),
      });
      if (!res.ok) {
        tokens.clear();
        return false;
      }
      tokens.set((await res.json()) as Token);
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function readError(res: Response): Promise<ApiError> {
  let detail = res.statusText || "Xatolik yuz berdi";
  try {
    const data = await res.json();
    if (typeof data?.detail === "string") detail = data.detail;
    else if (Array.isArray(data?.detail)) detail = data.detail.map((d: { msg?: string }) => d.msg).join("; ");
  } catch {
    /* body was not JSON */
  }
  return new ApiError(res.status, detail);
}

export async function request<T>(path: string, opts: RequestOptions = {}, retried = false): Promise<T> {
  const { method = "GET", query, body, auth = true, signal, blob } = opts;
  const headers: Record<string, string> = { Accept: "application/json" };
  let payload: BodyInit | undefined;

  if (body instanceof URLSearchParams || body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  const access = auth ? tokens.access : null;
  if (access) headers.Authorization = `Bearer ${access}`;

  const res = await fetch(buildUrl(path, query), { method, headers, body: payload, signal });

  if (res.status === 401 && auth && !retried && (await refreshTokens())) {
    return request<T>(path, opts, true);
  }
  if (!res.ok) throw await readError(res);
  if (res.status === 204) return undefined as T;
  if (blob) return (await res.blob()) as T;

  const text = await res.text();
  return (text ? JSON.parse(text, utcReviver) : undefined) as T;
}

/** "2026-11-24T15:00:00" (no offset). Date-only values like "2026-10-27" do not match. */
const NAIVE_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

/**
 * Some backend columns (session deadline, poll closes_at, invite expires_at, post edited_at…)
 * are stored as UTC without a time zone and come back without an offset; `new Date()` would
 * read them as local time. Mark them as UTC.
 */
function utcReviver(_key: string, value: unknown): unknown {
  return typeof value === "string" && NAIVE_DATETIME.test(value) ? `${value}Z` : value;
}
