import { ApiError } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";

/** Uzbek messages for account-settings errors (the backend sends English `detail`). */
export function accountErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status < 500 && error.status !== 429) {
    const d = error.detail.toLowerCase();
    if (d.includes("username or password")) return "Joriy parol noto'g'ri.";
    if (d.includes("once every 30 days")) return "Foydalanuvchi nomini 30 kunda faqat bir marta o'zgartirish mumkin.";
    if (d.includes("username already")) return "Bu foydalanuvchi nomi band. Boshqasini tanlang.";
    if (d.includes("email already")) return "Bu elektron pochta boshqa akkauntga biriktirilgan.";
    if (d.includes("username")) return "Foydalanuvchi nomi noto'g'ri.";
    if (d.includes("differ") || d.includes("same")) return "Yangi parol joriy paroldan farq qilishi kerak.";
    if (d.includes("two-factor code") || d.includes("invalid code")) return "Kod noto'g'ri. Ilovadagi yangi kodni kiriting.";
    if (d.includes("already enabled")) return "Ikki bosqichli himoya allaqachon yoqilgan.";
    if (d.includes("not enabled")) return "Ikki bosqichli himoya yoqilmagan.";
    if (d.includes("setup")) return "Sozlash vaqti tugadi. Qaytadan boshlang.";
    if (d.includes("password must")) return "Parol talablarga javob bermaydi.";
    if (d.includes("password")) return "Parol noto'g'ri.";
    if (d.includes("image") || d.includes("avatar")) return "Rasmni yuklab bo'lmadi. JPG yoki PNG tanlang.";
    if (error.status === 404) return "Topilmadi. Sahifani yangilab ko'ring.";
  }
  return authErrorMessage(error);
}
