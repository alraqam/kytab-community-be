/** identity/blocked_users and identity/profile (visibility) schemas. Phase 8: account settings. */
import type { ProfileVisibility } from "./profile";

export interface CreateBlock {
  blocked_id: number;
}

export interface GetBlocked {
  id: number;
  blocker_id: number;
  blocker_username: string | null;
  blocked_id: number;
  blocked_username: string | null;
}

export interface UpdateProfileVisibility {
  visibility: ProfileVisibility;
}

/** The data export: a ZIP from the backend (JSON in mock mode). */
export interface DataExport {
  blob: Blob;
  filename: string;
}
