import { ApiError } from "@/lib/api";

/** Uzbek message for library / catalog errors (the backend sends English `detail`). */
export function libraryErrorMessage(error: unknown, fallback = "Amalni bajarib bo'lmadi. Qayta urinib ko'ring."): string {
  if (!(error instanceof ApiError)) return "Server bilan aloqa yo'q. Internetni tekshirib, qayta urinib ko'ring.";
  const d = error.detail.toLowerCase();
  if (error.status === 401) return "Avval akkauntingizga kiring.";
  if (error.status === 429) return "Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring.";
  if (error.status >= 500 || error.status === 503) return "Serverda xatolik. Birozdan keyin qayta urinib ko'ring.";
  if (d.includes("shelf with this name")) return "Bu nomli javon allaqachon bor.";
  if (d.includes("default shelves")) return "Asosiy javonlarni o'zgartirib bo'lmaydi.";
  if (d.includes("already added")) return "Kitob bu javonda allaqachon bor.";
  if (d.includes("either rating or text")) return "Baho qo'ying yoki fikr yozing.";
  if (d.includes("increments of 0.5")) return "Baho 0,5 qadam bilan bo'lishi kerak.";
  if (d.includes("pages must be greater")) return "Sahifa avvalgi qaydingizdan katta bo'lishi kerak.";
  if (d.includes("already finished")) return "Bu o'qish allaqachon yakunlangan.";
  if (d.includes("active reading period")) return "Bu kitobni allaqachon o'qiyapsiz.";
  if (d.includes("invalid goodreads") || d.includes("csv")) return "Fayl Goodreads eksportiga o'xshamaydi. \"Export Library\" CSV faylini tanlang.";
  if (d.includes("already submitted") || d.includes("already exists")) return "Bu allaqachon yuborilgan.";
  if (error.status === 403) return "Bunga ruxsatingiz yo'q.";
  if (error.status === 404) return "Topilmadi. Sahifani yangilab ko'ring.";
  return fallback;
}
