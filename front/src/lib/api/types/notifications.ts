/** notifications/schemas/notification.py */
import type { ISODateTime } from "./common";

export type NotificationCategory =
  | "club_invite"
  | "join_approval"
  | "mention"
  | "event_reminder"
  | "poll_opening"
  | "poll_closing"
  | "milestone_date_reached"
  | "discussion_prompt"
  | "reply"
  | "milestone_opened"
  | "join_request"
  | "general";

export type NotificationObjectType =
  | "club"
  | "invitation"
  | "join_request"
  | "post"
  | "comment"
  | "poll"
  | "event"
  | "milestone"
  | "discussion_prompt"
  | "complaint"
  /** A catalog book (an approved submission, a merge). */
  | "work";

export type DigestFrequency = "none" | "daily" | "weekly";

export interface GetNotification {
  id: number;
  user_id: number;
  username: string | null;
  club_id: number | null;
  club_name: string | null;
  category: NotificationCategory;
  /** Message kind and parameters; the text is built from them (lib/notifications/messages.ts). */
  kind?: string | null;
  params?: Record<string, string | number | null> | null;
  /** Rendered text, shown for older notifications without a kind. */
  title: string;
  body: string | null;
  object_type: NotificationObjectType | null;
  object_id: number | null;
  is_read: boolean;
  created_at: ISODateTime;
}

export interface GetNotificationPreference {
  id: number;
  user_id: number;
  username: string | null;
  club_id: number | null;
  club_name: string | null;
  category: NotificationCategory;
  in_app_enabled: boolean;
  email_enabled: boolean;
  push_enabled: boolean;
  digest_frequency: DigestFrequency;
  is_muted: boolean;
  created_at: ISODateTime;
  updated_at: ISODateTime | null;
}
