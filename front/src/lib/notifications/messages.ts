import type { GetNotification } from "@/lib/api/types";

/**
 * Notification texts, built from the notification's `kind` and `params` (backend: notifications/messages.py).
 *
 * Keys and placeholders mirror the backend catalog. For another language, add a catalog with the same
 * keys and pick it by the user's language. Notifications without a kind (older ones) show their stored title.
 */

type Template = { title: string; body?: string };

const UZ: Record<string, Template> = {
  club_invite: { title: "Sizni «{club}» klubiga taklif qilishdi", body: "{user} sizni «{club}» klubiga taklif qildi" },
  invite_accepted: { title: "{user} «{club}» klubiga taklifingizni qabul qildi" },
  join_requested: { title: "{user} «{club}» klubiga qo'shilmoqchi" },
  join_approved: { title: "«{club}» klubiga qo'shilish so'rovingiz qabul qilindi" },
  join_declined: { title: "«{club}» klubiga qo'shilish so'rovingiz rad etildi" },
  member_removed: { title: "Siz «{club}» klubidan chiqarildingiz" },
  moderator_assigned: { title: "Siz «{club}» klubida moderator etib tayinlandingiz" },
  moderator_removed: { title: "Siz endi «{club}» klubida moderator emassiz" },
  milestone_added: { title: "«{club}» klubida o'qish jadvali yangilandi: «{stage}» bosqichi qo'shildi" },
  milestone_changed: { title: "«{club}» klubida o'qish jadvali yangilandi: «{stage}» bosqichi o'zgartirildi" },
  milestone_removed: { title: "«{club}» klubida o'qish jadvali yangilandi: «{stage}» bosqichi olib tashlandi" },
  milestone_opened: { title: "Yangi bosqich boshlandi: {stage} ({club})" },
  milestone_ending: { title: "«{club}» klubida «{stage}» bosqichi ertaga tugaydi" },
  prompt_unlocked: { title: "Muhokama savoli ochildi: «{stage}»", body: "{prompt}" },
  poll_opened: { title: "«{club}» klubida yangi so'rovnoma ochildi" },
  poll_closed: { title: "«{club}» klubidagi so'rovnoma yopildi" },
  event_created: { title: "«{club}» klubida yangi tadbir: «{event}»" },
  event_updated: { title: "«{club}» klubida tadbir o'zgardi: «{event}»" },
  event_in_days: { title: "«{club}» klubida {days} kundan keyin tadbir: «{event}», boshlanishi {start}" },
  event_starts_soon: { title: "«{event}» {minutes} daqiqadan keyin boshlanadi" },
  event_rsvp: { title: "{user} «{event}» tadbiriga javob berdi: {rsvp}" },
  mentioned: { title: "{user} sizni «{club}» klubida eslatdi", body: "{post}" },
  replied: { title: "{user} «{club}» klubida sizga javob yozdi" },
  post_reaction: { title: "{user} postingizga {emoji} bilan munosabat bildirdi" },
  follow_requested: { title: "{user} sizni kuzatmoqchi" },
  follow_accepted: { title: "{user} kuzatish so'rovingizni qabul qildi" },
  review_liked: { title: "{user} fikringizni yoqtirdi" },
  review_commented: { title: "{user} fikringizga izoh yozdi" },
  submission_approved: { title: "«{book}» katalogga qo'shildi" },
  submission_rejected: { title: "«{book}» katalogga qo'shilmadi" },
  works_merged: {
    title: "«{source}» kitobi «{target}» bilan birlashtirildi",
    body: "Ikkala kitobga ham fikr yozgan edingiz; keyinroq yozilgan fikringiz saqlandi.",
  },
  moderation_warning: { title: "Moderatordan ogohlantirish oldingiz", body: "{message}" },
  report_reviewed: { title: "Shikoyatingiz ko'rib chiqildi" },
  report_dismissed: { title: "Shikoyatingiz rad etildi" },
};

/** Parameter values that are words themselves (stored language-neutral). */
const UZ_VALUES: Record<string, Record<string, string>> = {
  rsvp: { yes: "boraman", no: "bormayman", maybe: "balki" },
};

type Notice = Pick<GetNotification, "kind" | "params" | "title" | "body"> & { actor_fullname?: string | null };

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

/** Title and body to show for a notification, in Uzbek. */
export function notificationText(n: Notice): { title: string; body: string | null } {
  const template = n.kind ? UZ[n.kind] : undefined;
  if (!template) return { title: n.title, body: n.body };
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(n.params ?? {})) {
    const text = value == null ? "" : String(value);
    values[key] = UZ_VALUES[key]?.[text] ?? text;
  }
  // The actor's full name reads better than the username the backend stores.
  if (n.actor_fullname && "user" in values) values.user = n.actor_fullname;
  const body = template.body ? fill(template.body, values) : "";
  return { title: fill(template.title, values), body: body || null };
}
