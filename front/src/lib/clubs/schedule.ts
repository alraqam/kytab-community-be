import type { ISODate } from "@/lib/api";

export interface DraftMilestone {
  label: string;
  /** Last page of the stage. */
  endPage: number;
  /** Day the stage should be finished by (YYYY-MM-DD). */
  date: ISODate;
}

/** Adds days to a YYYY-MM-DD date without time-zone drift. */
export function addDays(date: ISODate, days: number): ISODate {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

/** Today in Tashkent as YYYY-MM-DD. */
export function todayISO(): ISODate {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date());
}

/**
 * Splits a book into equal stages: 368 pages / 4 → 92, 184, 276, 368,
 * each due `cadenceDays` after the previous one.
 */
export function buildSchedule(totalPages: number, stages: number, start: ISODate, cadenceDays: number): DraftMilestone[] {
  const n = Math.max(1, Math.min(stages, totalPages));
  return Array.from({ length: n }, (_, i) => ({
    label: `${i + 1}-bosqich`,
    endPage: i === n - 1 ? totalPages : Math.round((totalPages * (i + 1)) / n),
    date: addDays(start, cadenceDays * (i + 1)),
  }));
}

/** Problems that block saving, or null. */
export function scheduleError(rows: DraftMilestone[], totalPages: number): string | null {
  if (totalPages <= 0) return "Kitobning betlar sonini kiriting";
  for (let i = 0; i < rows.length; i++) {
    const prevPage = i === 0 ? 0 : rows[i - 1].endPage;
    if (!Number.isFinite(rows[i].endPage) || rows[i].endPage <= prevPage) return `${rows[i].label}: oxirgi bet oldingisidan katta bo'lsin`;
    if (rows[i].endPage > totalPages) return `${rows[i].label}: kitobda ${totalPages} bet bor`;
    if (i > 0 && rows[i].date < rows[i - 1].date) return `${rows[i].label}: sana oldingi bosqichdan keyin bo'lsin`;
  }
  if (rows.length && rows[rows.length - 1].endPage !== totalPages) return "Oxirgi bosqich kitob oxirigacha bo'lsin";
  return null;
}
