import type {
  ChangeUserPassword,
  DataExport,
  GetBlocked,
  GetSession,
  ProfileVisibility,
  TwoFactorRecoveryCodes,
  TwoFactorSetup,
  UpdateProfile,
  UpdateUser,
} from "./types";

/** Account settings (Phase 8): /auth, /profile, /session, /2fa, /block, /export. */
export interface AccountApi {
  /** PUT /auth/info. The backend allows a username change once every 30 days. */
  updateInfo(body: UpdateUser): Promise<void>;
  changePassword(body: ChangeUserPassword): Promise<void>;
  /** Soft delete with a 30-day grace period; signing in again restores the account. Clears local tokens. */
  deleteAccount(): Promise<void>;

  updateProfile(userId: number, body: UpdateProfile): Promise<void>;
  updateVisibility(userId: number, visibility: ProfileVisibility): Promise<void>;
  uploadAvatar(userId: number, file: File): Promise<void>;

  sessions(): Promise<GetSession[]>;
  /** Session id of this browser, when known. */
  currentSessionId(): number | null;
  revokeSession(sessionId: number): Promise<void>;

  twoFactorSetup(): Promise<TwoFactorSetup>;
  /** Confirms the pending secret with a TOTP code; returns one-time recovery codes. */
  twoFactorEnable(code: string): Promise<TwoFactorRecoveryCodes>;
  twoFactorDisable(password: string): Promise<void>;

  blocked(): Promise<GetBlocked[]>;
  block(userId: number): Promise<GetBlocked>;
  unblock(blockId: number): Promise<void>;

  exportData(): Promise<DataExport>;
}
