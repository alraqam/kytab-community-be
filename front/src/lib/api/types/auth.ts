/** identity/auth/schemas/auth.py, identity/users/schemas/user.py */
import type { ISODateTime } from "./common";

export type UserRole = "user" | "admin" | "moderator" | "librarian";
export type OAuthProvider = "google" | "apple";

export interface Token {
  access_token: string;
  refresh_token: string;
  session_id: number;
  token_type: string;
}

/** POST /auth/login answers with this instead of Token when 2FA is on. */
export interface TwoFactorRequired {
  two_factor_required: true;
  pre_auth_token: string;
}

export type LoginResult = Token | TwoFactorRequired;

/** OAuth2 password form: `username` accepts the email or username. */
export interface LoginCredentials {
  username: string;
  password: string;
}

export interface UserRegister {
  username: string;
  email: string;
  password: string;
  fullname: string;
}

export interface ChangeUserPassword {
  /** Omitted when the user has no password yet (Google/Apple sign-up). */
  old_password?: string | null;
  new_password: string;
}

export interface ForgotPassword {
  email: string;
}

export interface ResetPassword {
  token: string;
  new_password: string;
}

export interface UpdateUser {
  username: string;
  email: string;
}

export interface TwoFactorSetup {
  secret: string;
  provisioning_uri: string;
}

export interface TwoFactorVerify {
  pre_auth_token: string;
  code: string;
}

export interface TwoFactorRecoveryCodes {
  recovery_codes: string[];
}

/** GET /auth/me returns the User row (minus secrets). */
export interface AuthUser {
  id: number;
  email: string;
  username: string;
  role: UserRole;
  is_active: boolean;
  is_verified: boolean;
  is_2fa_enabled: boolean;
  /** false = signed up with Google/Apple and never set a password. */
  has_password?: boolean;
  username_changed_at?: ISODateTime | null;
  created_at?: ISODateTime | null;
  updated_at?: ISODateTime | null;
}

export interface GetSession {
  id: number;
  user_id: number;
  username: string | null;
  device_label: string;
  ip_address: string;
  last_active_at: ISODateTime;
  expires_at: ISODateTime;
}

export interface GetAdminUser {
  id: number;
  email: string;
  username: string;
  fullname?: string | null;
  role: UserRole;
  is_active: boolean;
  is_verified: boolean;
  is_deleted: boolean;
  deleted_at: ISODateTime | null;
  created_at: ISODateTime | null;
}
