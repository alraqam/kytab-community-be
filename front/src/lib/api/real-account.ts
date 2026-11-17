import type { AccountApi } from "./contract-account";
import { request, tokens } from "./http";
import type { GetBlocked, GetSession, TwoFactorRecoveryCodes, TwoFactorSetup } from "./types";

/** Account settings against the FastAPI backend. */
export const realAccountApi: AccountApi = {
  updateInfo: (body) => request("/auth/info", { method: "PUT", body }),
  // The backend signs out every other session; session_id keeps this device signed in.
  changePassword: (body) =>
    request("/auth/password", { method: "PUT", body: { ...body, session_id: tokens.sessionId } }),
  async deleteAccount() {
    await request("/auth/delete", { method: "DELETE" });
    tokens.clear();
  },

  updateProfile: (userId, body) => request(`/profile/${userId}/profile`, { method: "PUT", body }),
  updateVisibility: (userId, visibility) => request(`/profile/${userId}/visibility`, { method: "PUT", body: { visibility } }),
  async uploadAvatar(userId, file) {
    const form = new FormData();
    form.append("avatar", file);
    await request(`/profile/${userId}/avatar`, { method: "PUT", body: form });
  },

  sessions: () => request<GetSession[]>("/session/"),
  currentSessionId: () => tokens.sessionId,
  revokeSession: (sessionId) => request(`/session/${sessionId}`, { method: "DELETE" }),

  twoFactorSetup: () => request<TwoFactorSetup>("/2fa/setup", { method: "POST" }),
  twoFactorEnable: (code) => request<TwoFactorRecoveryCodes>("/2fa/enable", { method: "POST", body: { code } }),
  twoFactorDisable: (password) => request("/2fa/disable", { method: "POST", body: { password } }),

  blocked: () => request<GetBlocked[]>("/block/"),
  block: (userId) => request<GetBlocked>("/block/", { method: "POST", body: { blocked_id: userId } }),
  unblock: (blockId) => request("/block/", { method: "DELETE", query: { block_id: blockId } }),

  async exportData() {
    const blob = await request<Blob>("/export/me", { blob: true });
    return { blob, filename: "kytab-davra-malumotlarim.zip" };
  },
};
