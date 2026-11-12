/** Where to go after signing in when no `next` is given. */
export const AFTER_LOGIN = "/";
export const LOGIN_PATH = "/kirish";

/** Accepts only same-site paths, so `?next=` cannot send users to another site. */
export function safeNext(next: string | null | undefined, fallback = AFTER_LOGIN): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

/** "/kirish?next=%2Fjavon" */
export function loginUrl(next?: string | null): string {
  const target = safeNext(next, "");
  return target && target !== "/" ? `${LOGIN_PATH}?next=${encodeURIComponent(target)}` : LOGIN_PATH;
}

/** Keeps the `next` param when moving between auth pages. */
export function withNext(path: string, next: string | null): string {
  const target = safeNext(next, "");
  return target && target !== "/" ? `${path}?next=${encodeURIComponent(target)}` : path;
}

/** One-time values passed between auth screens (kept out of the URL). */
export const authHandoff = {
  set(key: "preAuth" | "registeredEmail", value: string) {
    try {
      sessionStorage.setItem(`kd.${key}`, value);
    } catch {
      /* storage unavailable */
    }
  },
  get(key: "preAuth" | "registeredEmail"): string | null {
    try {
      return sessionStorage.getItem(`kd.${key}`);
    } catch {
      return null;
    }
  },
  clear(key: "preAuth" | "registeredEmail") {
    try {
      sessionStorage.removeItem(`kd.${key}`);
    } catch {
      /* storage unavailable */
    }
  },
};
