"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Container, PageShell } from "@/components/layout";
import {
  api,
  ApiError,
  type ClubCard,
  type GetMilestone,
  type GetMilestoneProgress,
  type GetReadingSession,
  type GetWork,
  type MemberRole,
} from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { useSession } from "@/lib/auth/session";
import { isMilestoneOpen, readerPosition, type ReaderPosition } from "@/lib/clubs/milestones";
import { ClubNotFound } from "../club-not-found";
import { ProgressModal } from "./progress-modal";

export interface ReadInfo {
  session: GetReadingSession;
  milestones: GetMilestone[];
  work: GetWork | null;
  /** Page count of the primary edition, when known. */
  /** Book page count; 0 when the edition has none (backend `pages_count` is nullable). */
  pages: number;
}

export interface ClubRoomValue {
  clubId: number;
  club: ClubCard;
  role: MemberRole | null;
  isMember: boolean;
  isManager: boolean;
  isOwner: boolean;
  /** Current read (active session) with its schedule; null when the club is between books. */
  read: ReadInfo | null;
  progress: GetMilestoneProgress | null;
  position: ReaderPosition;
  /** Spoiler gate for a milestone (null = general, always open). */
  isOpen(milestoneId: number | null): boolean;
  /** Re-fetch the club, the read and the reader's progress. */
  reload(): void;
  openProgress(): void;
}

const RoomContext = createContext<ClubRoomValue | null>(null);

export function useClubRoom(): ClubRoomValue {
  const ctx = useContext(RoomContext);
  if (!ctx) throw new Error("useClubRoom must be used inside ClubRoomProvider");
  return ctx;
}

async function loadRead(clubId: number): Promise<{ read: ReadInfo | null; progress: GetMilestoneProgress | null }> {
  const session = await api.sessions.active(clubId);
  if (!session) return { read: null, progress: null };
  const [milestones, progress, work, editions] = await Promise.all([
    api.sessions.milestones(clubId, session.id),
    api.sessions.myProgress(clubId, session.id).catch(() => null),
    api.works.get(session.work_id).catch(() => null),
    api.works.editions(session.work_id).catch(() => []),
  ]);
  const edition = editions.find((e) => e.is_primary) ?? editions[0];
  return { read: { session, milestones, work, pages: edition?.pages_count ?? 0 }, progress };
}

/**
 * Club context for /davra/[clubId]/…: the club, the user's role, the current
 * read with its milestones and the reader's progress marker. Renders
 * "Klub topilmadi" for unknown and hidden (secret) clubs.
 */
export function ClubRoomProvider({ clubId, children }: { clubId: number; children: ReactNode }) {
  const { status, user } = useSession();
  const [progressOpen, setProgressOpen] = useState(false);

  const club = useQuery(
    () => (Number.isFinite(clubId) ? api.clubs.get(clubId) : Promise.reject(new ApiError(404, "Club not found"))),
    [clubId, status],
  );
  const membership = useQuery(
    () => (status === "authenticated" ? api.clubs.myMemberships().then((list) => list.find((m) => m.club_id === clubId) ?? null) : Promise.resolve(null)),
    [clubId, status, user?.id],
  );
  const role = membership.data?.role ?? null;
  const read = useQuery(() => (role ? loadRead(clubId) : Promise.resolve({ read: null, progress: null })), [clubId, role]);

  const reloadClub = club.reload;
  const reloadMembership = membership.reload;
  const reloadRead = read.reload;
  const reload = useCallback(() => {
    reloadClub();
    reloadMembership();
    reloadRead();
  }, [reloadClub, reloadMembership, reloadRead]);

  const value = useMemo<ClubRoomValue | null>(() => {
    if (!club.data) return null;
    const r = read.data?.read ?? null;
    const progress = read.data?.progress ?? null;
    const position = readerPosition(r?.milestones ?? [], progress);
    return {
      clubId,
      club: club.data,
      role,
      isMember: role !== null,
      isManager: role === "club_owner" || role === "club_moderator",
      isOwner: role === "club_owner",
      read: r,
      progress,
      position,
      isOpen: (milestoneId) => isMilestoneOpen(r?.milestones ?? [], position, milestoneId),
      reload,
      openProgress: () => setProgressOpen(true),
    };
  }, [club.data, read.data, role, clubId, reload]);

  const waitingForRole = status === "loading" || (status === "authenticated" && membership.loading && membership.data === undefined);
  const waitingForRead = role !== null && read.loading && read.data === undefined;

  if ((club.loading && !club.data) || waitingForRole || waitingForRead) {
    return (
      <PageShell>
        <Container className="pt-10">
          <div role="status" className="flex flex-col gap-4">
            <span className="sr-only">Yuklanmoqda…</span>
            <div className="h-10 w-64 animate-pulse rounded-full bg-surface-sunken" />
            <div className="h-40 animate-pulse rounded-card bg-surface-sunken/70" />
            <div className="h-64 animate-pulse rounded-card bg-surface-sunken/50" />
          </div>
        </Container>
      </PageShell>
    );
  }

  if (!value) {
    return (
      <PageShell>
        <Container className="pt-6 sm:pt-10">
          <ClubNotFound />
        </Container>
      </PageShell>
    );
  }

  return (
    <RoomContext.Provider value={value}>
      {children}
      {value.read && value.isMember && (
        <ProgressModal
          open={progressOpen}
          onClose={() => setProgressOpen(false)}
          clubId={clubId}
          read={value.read}
          progress={value.progress}
          onSaved={() => {
            setProgressOpen(false);
            reloadRead();
          }}
        />
      )}
    </RoomContext.Provider>
  );
}
