import { api, type ClubType, type GetClub } from "@/lib/api";
import { LANGUAGES } from "./labels";
import type { DraftMilestone } from "./schedule";

export interface ClubDraft {
  name: string;
  description: string;
  language: string; // language code
  genreIds: number[];
  privacy: ClubType;
  /** Gradient 1–5 for the club mark when no image is uploaded. */
  tone: number;
  book: { workId: number; title: string; author: string | null; pages: number } | null;
  /** True when the user chose to pick the book later (steps 2–3 skipped). */
  skipBook: boolean;
  schedule: { start: string; stages: number; cadenceDays: number; rows: DraftMilestone[] };
}

export const NAME_MAX = 60;
export const DESCRIPTION_MAX = 1024;

export interface CreateResult {
  club: GetClub;
  /** Steps that failed after the club itself was created. */
  warnings: string[];
}

/**
 * Creates the club and everything the wizard collected. The club is created
 * first; later steps (cover, genres, schedule) report warnings instead of
 * failing, so the user is never left without the club they just made.
 */
export async function createClub(draft: ClubDraft, cover: File | null): Promise<CreateResult> {
  const club = await api.clubs.create({ name: draft.name.trim(), description: draft.description.trim() || null });
  const warnings: string[] = [];
  const attempt = async (label: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch {
      warnings.push(label);
    }
  };

  const language = LANGUAGES.find((l) => l.code === draft.language)?.label ?? null;
  await attempt("maxfiylik va til", () => api.clubs.update(club.id, { club_type: draft.privacy, language }));
  if (draft.genreIds.length) await attempt("janrlar", () => api.clubs.setGenres(club.id, draft.genreIds));
  if (cover) await attempt("muqova", () => api.clubs.uploadCover(club.id, cover));
  else await attempt("muqova rangi", () => api.clubs.setCoverTone(club.id, draft.tone));

  if (draft.book && !draft.skipBook && draft.schedule.rows.length) {
    const rows = draft.schedule.rows;
    await attempt("o'qish jadvali", async () => {
      const last = rows[rows.length - 1].date;
      const session = await api.sessions.create(club.id, { work_id: draft.book!.workId, deadline: `${last}T20:00:00+05:00` });
      for (const [i, m] of rows.entries()) {
        await api.sessions.createMilestone(club.id, session.id, {
          label: m.label,
          boundary_type: "page",
          boundary_value: m.endPage,
          target_date: m.date,
          order_index: i,
        });
      }
    });
  }
  return { club, warnings };
}
