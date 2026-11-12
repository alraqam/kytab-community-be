/**
 * Event times: stored with their time zone (backend `timezone`), shown in
 * the viewer's local zone (SRS FR-CLB-18).
 */

export const EVENT_ZONES = [
  { value: "Asia/Tashkent", label: "Toshkent (GMT+5)" },
  { value: "Asia/Almaty", label: "Olmaota (GMT+5)" },
  { value: "Europe/Moscow", label: "Moskva (GMT+3)" },
  { value: "Europe/Istanbul", label: "Istanbul (GMT+3)" },
  { value: "Asia/Seoul", label: "Seul (GMT+9)" },
  { value: "Europe/London", label: "London" },
  { value: "America/New_York", label: "Nyu-York" },
];

export function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Tashkent";
  } catch {
    return "Asia/Tashkent";
  }
}

function parts(date: Date, timeZone: string) {
  const map: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)) {
    map[p.type] = p.value;
  }
  return map;
}

/** Offset of a zone at an instant, in minutes (Tashkent → 300). */
function offsetMinutes(date: Date, timeZone: string): number {
  const p = parts(date, timeZone);
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  return Math.round((asUtc - Math.floor(date.getTime() / 60_000) * 60_000) / 60_000);
}

/** "2026-11-15" + "20:00" in `timeZone` → ISO string with that zone's offset. */
export function zonedToISO(date: string, time: string, timeZone: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const off = offsetMinutes(new Date(guess.getTime() - offsetMinutes(guess, timeZone) * 60_000), timeZone);
  const sign = off >= 0 ? "+" : "-";
  const abs = Math.abs(off);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date}T${pad(hh)}:${pad(mm)}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** ISO instant → { date: "YYYY-MM-DD", time: "HH:MM" } in `timeZone` (for editing). */
export function isoToZoned(iso: string, timeZone: string): { date: string; time: string } {
  const p = parts(new Date(iso), timeZone);
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** "20:00" in the viewer's zone. */
export function localTime(iso: string, timeZone = browserZone()): string {
  const p = parts(new Date(iso), timeZone);
  return `${p.hour}:${p.minute}`;
}

/** "GMT+5" for a zone at an instant. */
export function gmtLabel(iso: string, timeZone: string): string {
  const off = offsetMinutes(new Date(iso), timeZone);
  const h = Math.trunc(off / 60);
  const m = Math.abs(off % 60);
  return `GMT${off >= 0 ? "+" : "-"}${Math.abs(h)}${m ? `:${String(m).padStart(2, "0")}` : ""}`;
}

export function zoneLabel(timeZone: string): string {
  return EVENT_ZONES.find((z) => z.value === timeZone)?.label.replace(/ \(.*\)$/, "") ?? timeZone.split("/").pop()?.replace(/_/g, " ") ?? timeZone;
}
