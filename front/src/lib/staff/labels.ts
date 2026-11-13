import { ApiError, type AuditLogAction, type ComplaintCategory, type ComplaintObjectType, type ComplaintStatus, type UserRole } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";

export const COMPLAINT_OBJECT_LABEL: Record<ComplaintObjectType, string> = {
  post: "Muhokama xabari",
  comment: "Izoh",
  review: "Taqriz",
  club: "Klub",
  user: "Foydalanuvchi",
};

export const COMPLAINT_CATEGORY_LABEL: Record<ComplaintCategory, string> = {
  spam: "Spam yoki reklama",
  abuse: "Haqorat yoki tahdid",
  inappropriate: "Nomaqbul kontent",
  other: "Boshqa",
};

export const COMPLAINT_STATUS: Record<ComplaintStatus, { label: string; tone: "warning" | "success" | "neutral" }> = {
  pending: { label: "Kutilmoqda", tone: "warning" },
  reviewed: { label: "Chora ko'rilgan", tone: "success" },
  dismissed: { label: "Rad etilgan", tone: "neutral" },
};

export const ROLE_OPTIONS: { value: UserRole; label: string }[] = [
  { value: "user", label: "Kitobxon" },
  { value: "moderator", label: "Platforma moderatori" },
  { value: "librarian", label: "Kutubxonachi" },
  { value: "admin", label: "Administrator" },
];

export const LANGUAGE_OPTIONS = [
  { value: "uz", label: "O'zbekcha" },
  { value: "ru", label: "Ruscha" },
  { value: "en", label: "Inglizcha" },
  { value: "tr", label: "Turkcha" },
  { value: "other", label: "Boshqa" },
];

export function languageLabel(code: string | null | undefined): string {
  if (!code) return "—";
  return LANGUAGE_OPTIONS.find((o) => o.value === code)?.label ?? code.toUpperCase();
}

export const AUDIT_ACTION_LABEL: Record<AuditLogAction, string> = {
  complaint_resolved: "Shikoyat bo'yicha chora ko'rildi",
  complaint_dismissed: "Shikoyat rad etildi",
  complaint_content_removed: "Kontent o'chirildi",
  complaint_target_warned: "Ogohlantirish yuborildi",
  complaint_target_suspended: "Foydalanuvchi to'xtatildi",
  complaint_target_banned: "Foydalanuvchi bloklandi",
  complaint_escalated: "Shikoyat platformaga yuborildi",
  club_archived: "Klub arxivlandi",
  club_unarchived: "Klub arxivdan chiqarildi",
  club_content_viewed: "Klub kontenti ko'rildi",
  club_manager_assigned: "Klubga moderator biriktirildi",
  announcement_created: "E'lon yaratildi",
  announcement_updated: "E'lon tahrirlandi",
  announcement_published: "E'lon e'lon qilindi",
  announcement_unpublished: "E'lon olib tashlandi",
  announcement_deleted: "E'lon o'chirildi",
  feature_flag_created: "Funksiya bayrog'i yaratildi",
  feature_flag_updated: "Funksiya bayrog'i tahrirlandi",
  feature_flag_enabled: "Funksiya yoqildi",
  feature_flag_disabled: "Funksiya o'chirildi",
  feature_flag_deleted: "Funksiya bayrog'i o'chirildi",
  user_role_updated: "Foydalanuvchi roli o'zgartirildi",
  user_activity_updated: "Foydalanuvchi holati o'zgartirildi",
  user_deleted: "Foydalanuvchi o'chirildi",
};

export const AUDIT_OBJECT_LABEL: Record<string, string> = {
  complaint: "Shikoyat",
  club: "Klub",
  user: "Foydalanuvchi",
  announcement: "E'lon",
  feature_flag: "Bayroq",
};

/** Uzbek text for errors from the staff endpoints (backend sends English details). */
export function staffErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const d = error.detail.toLowerCase();
    if (d.includes("complaint status")) return "Bu shikoyat allaqachon ko'rib chiqilgan.";
    if (d.includes("staff account")) return "Platforma moderatorlari xodimlar akkauntiga chora qo'llay olmaydi.";
    if (d.includes("cannot be removed") || d.includes("content removal")) return "Bu turdagi shikoyatda kontentni o'chirib bo'lmaydi.";
    if (d.includes("target user")) return "Shikoyat qilingan foydalanuvchi topilmadi.";
    if (d.includes("pending status")) return "Bu taklif allaqachon ko'rib chiqilgan.";
    if (d.includes("approved submissions")) return "Avval taklifni tasdiqlang.";
    if (d.includes("merge a work into itself")) return "Asarni o'ziga birlashtirib bo'lmaydi.";
    if (d.includes("already linked") || d.includes("already in")) return "Bu bog'lanish allaqachon bor.";
    if (d.includes("slug")) return "Bu slug band. Boshqasini kiriting.";
    if (d.includes("key already")) return "Bu kalit bilan bayroq allaqachon bor.";
    if (d.includes("platform moderator")) return "Faqat faol platforma moderatorini biriktirish mumkin.";
    if (d.includes("already archived")) return "Klub allaqachon arxivda.";
    if (d.includes("not archived")) return "Klub arxivda emas.";
    if (error.status === 404) return "Topilmadi. Ro'yxatni yangilab ko'ring.";
  }
  return authErrorMessage(error);
}
