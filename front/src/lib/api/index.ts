import { env } from "@/lib/env";
import { mockApi } from "@/lib/mocks/adapter";
import type { Api } from "./contract";
import { realApi } from "./real";

/**
 * The API used by the app. NEXT_PUBLIC_USE_MOCKS=true switches to the
 * in-browser mock adapter; screens import `api` and never pick an adapter.
 */
export const api: Api = env.useMocks ? mockApi : realApi;

export type { Api } from "./contract";
export { ApiError } from "./http";
export * from "./types";
