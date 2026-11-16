import { ApiError } from "@/lib/api";

/**
 * Turns backend auth errors into Uzbek messages. The backend sends English
 * `detail` strings, so known ones are matched by status and text.
 */
export function authErrorMessage(error: unknown, context: "login" | "register" | "twoFactor" | "reset" | "verify" | "generic" = "generic"): string {
  if (!(error instanceof ApiError)) {
    return "Server bilan aloqa yo'q. Internetni tekshirib, qayta urinib ko'ring.";
  }
  const detail = error.detail.toLowerCase();

  if (error.status === 429) return "Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring.";
  if (error.status >= 500) return "Serverda xatolik. Birozdan keyin qayta urinib ko'ring.";
  if (error.status === 403 && detail.includes("suspended")) return "Akkauntingiz bloklangan. Batafsil ma'lumot uchun qo'llab-quvvatlash xizmatiga yozing.";

  switch (context) {
    case "login":
      if (error.status === 403) return "Elektron pochtangiz hali tasdiqlanmagan. Pochtangizdagi havolani oching.";
      if (error.status === 401) return "Login yoki parol noto'g'ri.";
      break;
    case "register":
      if (detail.includes("username")) return "Bu foydalanuvchi nomi band. Boshqasini tanlang.";
      if (detail.includes("email")) return "Bu elektron pochta bilan akkaunt allaqachon bor.";
      if (detail.includes("password")) return "Parol talablarga javob bermaydi.";
      break;
    case "twoFactor":
      if (detail.includes("token")) return "Kirish sessiyasi muddati tugadi. Qaytadan kiring.";
      if (error.status === 401) return "Kod noto'g'ri. Qayta tekshirib ko'ring.";
      break;
    case "reset":
      if (error.status === 401 || detail.includes("token")) return "Havola yaroqsiz yoki muddati o'tgan. Yangi havola so'rang.";
      if (detail.includes("password")) return "Parol talablarga javob bermaydi.";
      break;
    case "verify":
      if (detail.includes("expired")) return "Havolaning muddati o'tgan.";
      return "Havola yaroqsiz.";
  }
  if (error.status === 401) return "Sessiya tugadi. Qaytadan kiring.";
  if (error.status === 403) return "Bu amal uchun ruxsat yo'q.";
  return "Xatolik yuz berdi. Qayta urinib ko'ring.";
}
