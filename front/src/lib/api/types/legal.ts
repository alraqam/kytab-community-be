/** trust_safety/consent schemas */
import type { ISODateTime } from "./common";

export type DocumentType = "terms_of_service" | "privacy_policy" | "community_guidelines";

export interface GetLegalDocument {
  id: number;
  document_type: DocumentType;
  document_version: string;
  is_current: boolean;
  content: string;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface GetConsent {
  id: number;
  user_id: number | null;
  username: string | null;
  document_id: number;
  document_type: DocumentType | null;
  document_version: string | null;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}
