import type { GetMilestone, GetMilestoneProgress, MilestoneBoundaryType } from "@/lib/api";
import { formatDateShort } from "@/lib/format";

const UNIT: Record<MilestoneBoundaryType, (from: number, to: number) => string> = {
  page: (from, to) => `${from}–${to}-bet`,
  chapter: (from, to) => (from === to ? `${to}-bob` : `${from}–${to}-bob`),
  percent: (from, to) => `${from}–${to}%`,
};

/** "93–184-bet" for the stage (starts after the previous boundary). */
export function milestoneRange(milestones: GetMilestone[], m: GetMilestone): string {
  const i = milestones.findIndex((x) => x.id === m.id);
  const prev = i > 0 ? milestones[i - 1].boundary_value : 0;
  const from = m.boundary_type === "percent" ? prev : prev + 1;
  return UNIT[m.boundary_type](from, m.boundary_value);
}

/** "93–184-bet · 3-noy" */
export function milestoneMeta(milestones: GetMilestone[], m: GetMilestone): string {
  return `${milestoneRange(milestones, m)} · ${formatDateShort(m.target_date)}`;
}

/** Short boundary for a "reached" button: "276-betga yetdim". */
export function reachedLabel(m: GetMilestone): string {
  if (m.boundary_type === "page") return `${m.boundary_value}-betga yetdim`;
  if (m.boundary_type === "chapter") return `${m.boundary_value}-bobga yetdim`;
  return `${m.boundary_value}% ga yetdim`;
}

/** Where the reader stands: index of the reached milestone (-1 = not set) and whether they finished. */
export interface ReaderPosition {
  index: number;
  finished: boolean;
}

export function readerPosition(milestones: GetMilestone[], progress: GetMilestoneProgress | null): ReaderPosition {
  if (!progress) return { index: -1, finished: false };
  const index = milestones.findIndex((m) => m.id === progress.milestone_id);
  return { index, finished: progress.is_finished };
}

/** Backend gate: a milestone is open when the reader finished or has reached it. General threads are always open. */
export function isMilestoneOpen(milestones: GetMilestone[], pos: ReaderPosition, milestoneId: number | null): boolean {
  if (milestoneId == null) return true;
  if (pos.finished) return true;
  const i = milestones.findIndex((m) => m.id === milestoneId);
  return i === -1 || i <= pos.index;
}

/** Index of the milestone the schedule expects today (first one not yet due). */
export function scheduledIndex(milestones: GetMilestone[], today: string): number {
  const i = milestones.findIndex((m) => m.target_date >= today);
  return i === -1 ? milestones.length - 1 : i;
}

/** The page the reader's personal progress points at → milestone index it falls in. */
export function milestoneForPage(milestones: GetMilestone[], page: number): number {
  const i = milestones.findIndex((m) => m.boundary_type === "page" && page <= m.boundary_value);
  return i === -1 ? milestones.length - 1 : i;
}
