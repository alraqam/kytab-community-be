/**
 * Uzbek (Latin) date and time formatting.
 *
 * All dates are shown in Tashkent time so that server and browser renders
 * agree. Intl has no reliable "uz-Latn" month names in every runtime, so the
 * names are listed here.
 */

export const APP_TIME_ZONE = "Asia/Tashkent";

export const MONTHS = [
  "yanvar",
  "fevral",
  "mart",
  "aprel",
  "may",
  "iyun",
  "iyul",
  "avgust",
  "sentyabr",
  "oktyabr",
  "noyabr",
  "dekabr",
] as const;

export const MONTHS_SHORT = [
  "yan",
  "fev",
  "mar",
  "apr",
  "may",
  "iyun",
  "iyul",
  "avg",
  "sen",
  "okt",
  "noy",
  "dek",
] as const;

/** Monday first, matching how weeks are read in Uzbekistan. */
export const WEEKDAYS = [
  "Dushanba",
  "Seshanba",
  "Chorshanba",
  "Payshanba",
  "Juma",
  "Shanba",
  "Yakshanba",
] as const;

export type DateInput = Date | string | number;

type Parts = {
  year: number;
  month: number; // 0-11
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0 = Dushanba … 6 = Yakshanba
};

const partsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  weekday: "short",
  hourCycle: "h23",
});

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

export function toDate(input: DateInput): Date {
  if (input instanceof Date) return input;
  // Plain "YYYY-MM-DD" (backend `date` fields) is a calendar day, not UTC midnight.
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return new Date(`${input}T12:00:00+05:00`);
  }
  return new Date(input);
}

export function getParts(input: DateInput): Parts {
  const map: Record<string, string> = {};
  for (const p of partsFormatter.formatToParts(toDate(input))) map[p.type] = p.value;
  return {
    year: Number(map.year),
    month: Number(map.month) - 1,
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    weekday: WEEKDAY_INDEX[map.weekday] ?? 0,
  };
}

/** Days between two calendar days in Tashkent (b - a). */
function calendarDayDiff(a: DateInput, b: DateInput): number {
  const pa = getParts(a);
  const pb = getParts(b);
  return Math.round(
    (Date.UTC(pb.year, pb.month, pb.day) - Date.UTC(pa.year, pa.month, pa.day)) / 86_400_000,
  );
}

/** "10-noyabr"; adds the year when it is not the current one: "10-noyabr, 2025". */
export function formatDate(input: DateInput, now: DateInput = new Date()): string {
  const p = getParts(input);
  const base = `${p.day}-${MONTHS[p.month]}`;
  return p.year === getParts(now).year ? base : `${base}, ${p.year}`;
}

/** "23.03.2024" */
export function formatFullDate(input: DateInput): string {
  const p = getParts(input);
  return `${String(p.day).padStart(2, "0")}.${String(p.month + 1).padStart(2, "0")}.${p.year}`;
}

/** "27-okt" (used in compact meta lines). */
export function formatDateShort(input: DateInput): string {
  const p = getParts(input);
  return `${p.day}-${MONTHS_SHORT[p.month]}`;
}

/** "20-noyabrgacha" (deadline badges). */
export function formatUntil(input: DateInput): string {
  const p = getParts(input);
  return `${p.day}-${MONTHS[p.month]}gacha`;
}

/** "20:00" */
export function formatTime(input: DateInput): string {
  const p = getParts(input);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

/** "Yakshanba" */
export function formatWeekday(input: DateInput): string {
  return WEEKDAYS[getParts(input).weekday];
}

/** "Yakshanba, 20:00" */
export function formatWeekdayTime(input: DateInput): string {
  return `${formatWeekday(input)}, ${formatTime(input)}`;
}

/** Day number and short month for date tiles: { day: "16", month: "NOY" }. */
export function dateTile(input: DateInput): { day: string; month: string } {
  const p = getParts(input);
  return { day: String(p.day), month: MONTHS_SHORT[p.month].toUpperCase() };
}

/**
 * Relative time for activity: "hozirgina", "40 daqiqa oldin", "2 soat oldin",
 * "kecha", "3 kun oldin", "2 hafta oldin", then the full date ("23.03.2024").
 * Future dates: "bugun", "ertaga", "5 kundan keyin", then a date.
 */
export function formatRelative(input: DateInput, now: DateInput = new Date()): string {
  const date = toDate(input);
  const nowDate = toDate(now);
  const diffMs = nowDate.getTime() - date.getTime();
  const days = calendarDayDiff(date, nowDate);

  if (diffMs < 0) {
    if (days === 0) return "bugun";
    if (days === -1) return "ertaga";
    if (days >= -6) return `${-days} kundan keyin`;
    return formatDate(date, nowDate);
  }

  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "hozirgina";
  if (minutes < 60) return `${minutes} daqiqa oldin`;
  const hours = Math.floor(minutes / 60);
  if (days === 0) return `${hours} soat oldin`;
  if (days === 1) return "kecha";
  if (days < 7) return `${days} kun oldin`;
  if (days < 30) return `${Math.floor(days / 7)} hafta oldin`;
  return formatFullDate(date);
}

/** "bugun" / "ertaga" / "kecha" or a short date, for schedule milestones. */
export function formatDayLabel(input: DateInput, now: DateInput = new Date()): string {
  const days = calendarDayDiff(now, input);
  if (days === 0) return "bugun";
  if (days === 1) return "ertaga";
  if (days === -1) return "kecha";
  return formatDateShort(input);
}

/** Whole days from now until `input` (0 = later today; negative = past). */
export function daysUntil(input: DateInput, now: DateInput = new Date()): number {
  return Math.ceil((toDate(input).getTime() - toDate(now).getTime()) / 86_400_000);
}

/**
 * True when a row was changed after it was created. The backend fills `updated_at`
 * on insert too (a microsecond after `created_at`), so small gaps do not count.
 */
export function wasEdited(createdAt: string | null | undefined, updatedAt: string | null | undefined): boolean {
  if (!createdAt || !updatedAt) return false;
  return toDate(updatedAt).getTime() - toDate(createdAt).getTime() > 60_000;
}
