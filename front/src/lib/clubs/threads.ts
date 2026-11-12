import { api, isFullPost, type GetMilestone, type GetThread, type PostOrPartial } from "@/lib/api";

export interface ThreadSummary {
  thread: GetThread;
  /** null for general (Umumiy) threads. */
  milestone: GetMilestone | null;
  /** Position of the milestone in the schedule; -1 for general threads. */
  milestoneIndex: number;
  /** Spoiler gate: the reader has reached the milestone. */
  open: boolean;
  /** Opening post (body only when open). */
  firstPost: PostOrPartial | null;
  replies: number;
  lastActivity: string;
  /** Distinct authors of the replies, newest first. */
  participants: { id: number | null; username: string | null }[];
}

interface LoadOptions {
  clubId: number;
  sessionId: number | null;
  milestones: GetMilestone[];
  isOpen(milestoneId: number | null): boolean;
  /** Only these milestones (ids); null = all. */
  only?: number[] | null;
  includeGeneral?: boolean;
}

/** Threads of the club (general + every milestone of the read) with post counts and the opening post. */
export async function loadThreadSummaries({ clubId, sessionId, milestones, isOpen, only = null, includeGeneral = true }: LoadOptions): Promise<ThreadSummary[]> {
  const stones = only ? milestones.filter((m) => only.includes(m.id)) : milestones;
  const [general, ...perMilestone] = await Promise.all([
    includeGeneral ? api.threads.general(clubId) : Promise.resolve([] as GetThread[]),
    ...(sessionId == null ? [] : stones.map((m) => api.threads.forMilestone(clubId, sessionId, m.id).catch(() => [] as GetThread[]))),
  ]);
  const threads = [...general, ...perMilestone.flat()];
  const posts = await Promise.all(threads.map((t) => api.threads.posts(t, clubId).catch(() => [] as PostOrPartial[])));

  const summaries = threads.map<ThreadSummary>((thread, i) => {
    const list = [...posts[i]].sort((a, b) => a.created_at.localeCompare(b.created_at));
    const milestoneIndex = thread.milestone_id == null ? -1 : milestones.findIndex((m) => m.id === thread.milestone_id);
    const replies = list.slice(1).filter((p) => !p.deleted_at);
    const seen = new Set<string>();
    const participants = [...replies]
      .reverse()
      .filter((p) => {
        const key = String(p.author_id ?? p.author_username);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((p) => ({ id: p.author_id, username: p.author_username }));
    return {
      thread,
      milestone: milestoneIndex >= 0 ? milestones[milestoneIndex] : null,
      milestoneIndex,
      open: isOpen(thread.milestone_id),
      firstPost: list[0] ?? null,
      replies: replies.length,
      lastActivity: list.length ? list[list.length - 1].created_at : thread.created_at,
      participants,
    };
  });

  return summaries.sort((a, b) => Number(b.thread.is_pinned) - Number(a.thread.is_pinned) || b.lastActivity.localeCompare(a.lastActivity));
}

/** Preview text of the opening post, or null when gated. */
export function previewOf(s: ThreadSummary): string | null {
  const p = s.firstPost;
  if (!p || !s.open || !isFullPost(p) || p.is_spoiler || p.deleted_at) return null;
  return p.body;
}
