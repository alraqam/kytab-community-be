"use client";

import { Lock, LockKeyhole, Pin } from "lucide-react";
import Link from "next/link";
import { AvatarStack, Tag } from "@/components/ui";
import { cn } from "@/lib/cn";
import { usePeople } from "@/lib/clubs/people";
import { previewOf, type ThreadSummary } from "@/lib/clubs/threads";
import { formatRelative } from "@/lib/format";
import { plainText } from "./markup";
import { UserAvatar } from "@/components/social/user-avatar";

/** Stage tag: "2-bosqich", "Umumiy", "3-bosqich · oldinda". */
export function StageTag({ summary, className }: { summary: Pick<ThreadSummary, "milestone" | "open">; className?: string }) {
  if (!summary.milestone) {
    return (
      <Tag size="xs" tone="neutral" className={className}>
        Umumiy
      </Tag>
    );
  }
  if (!summary.open) {
    return (
      <Tag size="xs" tone="outline" className={className}>
        {summary.milestone.label} · oldinda
      </Tag>
    );
  }
  return (
    <Tag size="xs" tone="primary" className={className}>
      {summary.milestone.label}
    </Tag>
  );
}

interface ThreadCardProps {
  summary: ThreadSummary;
  clubId: number;
  /** "row": K-Discussions (count on the right). "card": K-Club preview (count under the title). */
  variant?: "row" | "card";
}

export function ThreadCard({ summary, clubId, variant = "row" }: ThreadCardProps) {
  const { thread, open, replies, participants } = summary;
  const name = usePeople([thread.created_by_id, ...participants.map((p) => p.id)]);
  const author = name(thread.created_by_id, thread.created_by_username);
  const preview = previewOf(summary);
  const href = `/davra/${clubId}/muhokamalar/${thread.id}`;
  // Rendered from fetched data only (after mount), so reading the clock is safe.
  const when = formatRelative(summary.lastActivity);

  const lead = open ? (
    <UserAvatar userId={thread.created_by_id} username={thread.created_by_username} name={author} size="md" />
  ) : (
    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-muted text-muted" aria-hidden>
      <LockKeyhole className="size-4" />
    </span>
  );

  return (
    <Link
      href={href}
      className={cn(
        "group flex gap-4 rounded-card bg-surface p-4 shadow-card transition-shadow hover:shadow-pop sm:p-5",
        variant === "row" && "items-center",
      )}
    >
      {lead}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted">
          {thread.is_pinned && <Pin className="size-3.5 text-primary" aria-label="Qadalgan" />}
          {thread.is_locked && <Lock className="size-3.5" aria-label="Yopilgan" />}
          {open && <span className="font-semibold text-ink">{author}</span>}
          <StageTag summary={summary} />
          {thread.is_final && (
            <Tag size="xs" tone="violet">
              Yakuniy
            </Tag>
          )}
          {when && <span>{when}</span>}
          {variant === "card" && !open && <span>{replies} javob</span>}
        </div>
        <h3 className="mt-1.5 text-base font-semibold text-ink group-hover:text-primary sm:text-[1.0625rem]">{thread.title}</h3>
        {preview && <p className="mt-1 line-clamp-1 text-sm text-muted">{plainText(preview)}</p>}
        {variant === "card" && !open && <p className="mt-1 text-sm text-muted">Siz yetib kelguningizcha yopiq turadi</p>}
        {variant === "card" && open && (
          <p className="mt-3 flex items-center gap-2 text-[0.8125rem] text-muted">
            {participants.length > 0 && <AvatarStack names={participants.map((p) => name(p.id, p.username))} size="xs" />}
            {replies} javob
          </p>
        )}
      </div>
      {variant === "row" && (
        <div className="shrink-0 text-center">
          <div className="text-lg font-bold text-ink">{replies || (open ? 0 : "—")}</div>
          <div className="text-xs text-muted">javob</div>
        </div>
      )}
    </Link>
  );
}
