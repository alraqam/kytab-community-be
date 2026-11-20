"use client";

import { Heart, MessageCircle, MoreHorizontal, Pencil, Send, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Avatar, Button, ButtonLink, Card, Chip, ConfirmModal, DropdownMenu, Segmented, SpoilerBlock, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import type { GetReview, GetReviewComment, RatingSummary, ReviewSort, ReviewView } from "@/lib/api/types";
import { useQuery } from "@/lib/api/use-query";
import { loginUrl } from "@/lib/auth/redirect";
import { useSession } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { formatNumber, formatRelative, wasEdited } from "@/lib/format";
import { libraryErrorMessage } from "@/lib/library/errors";
import { formatRating } from "@/lib/library/labels";
import { paths } from "@/lib/social/paths";
import { ReviewText } from "./review-text";
import { Stars } from "./stars";
import { UserAvatar } from "@/components/social/user-avatar";

interface ReviewsProps {
  workId: number;
  summary: RatingSummary;
  myReview: GetReview | null;
  /** Opens the write / edit modal. */
  onWrite(): void;
  /** Bumped by the parent after a review is saved, to reload the list. */
  version: number;
  onChanged(): void;
}

/** "Kitobxonlar fikrlari" on K-Book. */
export function Reviews({ workId, summary, myReview, onWrite, version, onChanged }: ReviewsProps) {
  const { status } = useSession();
  const pathname = usePathname();
  const [sort, setSort] = useState<ReviewSort>("newest");
  const [stars, setStars] = useState<number | null>(null);
  const list = useQuery(() => api.library.reviews.list(workId, { sort, stars }), [workId, sort, stars, version]);
  const reviews = list.data ?? [];
  const maxBucket = Math.max(1, ...summary.distribution);

  const writeButton =
    status === "guest" ? (
      <ButtonLink href={loginUrl(pathname)} variant="soft" size="sm" leftIcon={<Pencil className="size-4" />}>
        Fikr yozish
      </ButtonLink>
    ) : (
      <Button variant="soft" size="sm" leftIcon={<Pencil className="size-4" />} onClick={onWrite}>
        {myReview ? "Fikrimni tahrirlash" : "Fikr yozish"}
      </Button>
    );

  return (
    <Card padding="md" id="fikrlar">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-ink sm:text-2xl">Kitobxonlar fikrlari</h2>
        {writeButton}
      </div>

      {summary.count > 0 && (
        <div className="mt-5 grid gap-5 rounded-panel bg-surface-muted p-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:gap-8 sm:p-5">
          <div className="text-center sm:px-3">
            <p className="text-4xl font-bold text-ink">{formatRating(summary.average)}</p>
            <Stars value={summary.average ?? 0} size="md" className="mt-1" />
            <p className="mt-1 text-sm text-muted">{formatNumber(summary.count)} baho</p>
          </div>
          <ul className="space-y-1.5" aria-label="Baholar taqsimoti">
            {[5, 4, 3, 2, 1].map((n) => {
              const c = summary.distribution[n - 1];
              const active = stars === n;
              return (
                <li key={n}>
                  <button
                    type="button"
                    onClick={() => setStars(active ? null : n)}
                    aria-pressed={active}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-2 py-1 text-sm transition-colors hover:bg-surface",
                      active && "bg-surface shadow-card",
                    )}
                  >
                    <span className="w-16 shrink-0 text-left font-semibold whitespace-nowrap text-ink">{n} yulduz</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                      <span className="block h-full rounded-full bg-star" style={{ width: `${(c / maxBucket) * 100}%` }} />
                    </span>
                    <span className="w-10 shrink-0 text-right text-muted">{c}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Segmented
          size="sm"
          label="Fikrlarni saralash"
          value={sort}
          onChange={setSort}
          options={[
            { value: "newest", label: "Yangi" },
            { value: "most_liked", label: "Eng ko'p yoqqan" },
          ]}
        />
        {stars && (
          <Chip size="sm" selected onClick={() => setStars(null)}>
            {stars} yulduz ✕
          </Chip>
        )}
      </div>

      {list.loading && !list.data ? (
        <div className="mt-6 space-y-4" aria-hidden>
          {[0, 1].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-panel bg-surface-muted" />
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <p className="mt-6 text-[0.9375rem] text-muted">
          {stars ? "Bu bahoda fikr yo'q." : "Hali hech kim fikr yozmagan. Birinchi bo'ling!"}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {reviews.map((r) => (
            <ReviewItem key={r.id} review={r} workId={workId} onEdit={onWrite} onChanged={onChanged} reload={list.reload} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function ReviewItem({
  review,
  workId,
  onEdit,
  onChanged,
  reload,
}: {
  review: ReviewView;
  workId: number;
  onEdit(): void;
  onChanged(): void;
  reload(): void;
}) {
  const { user, status } = useSession();
  const pathname = usePathname();
  const toast = useToast();
  const mine = user?.id === review.user_id;
  const [revealed, setRevealed] = useState(mine || !review.contains_spoiler);
  const [liked, setLiked] = useState(review.liked_by_me);
  const [likes, setLikes] = useState(review.likes_count);
  const [showComments, setShowComments] = useState(false);
  const [commentCount, setCommentCount] = useState(review.comments_count);
  const [confirm, setConfirm] = useState(false);
  const name = review.username ?? "Kitobxon";

  async function toggleLike() {
    const next = !liked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    try {
      if (next) await api.library.reviews.like(workId, review.id);
      else await api.library.reviews.unlike(workId, review.id);
    } catch (e) {
      setLiked(!next);
      setLikes((n) => n + (next ? -1 : 1));
      toast.error(libraryErrorMessage(e));
    }
  }

  return (
    <li id={`fikr-${review.id}`} className="scroll-mt-24 py-5 first:pt-4 last:pb-0">
      <div className="flex gap-3">
        <Link href={paths.profile({ id: review.user_id, username: review.username })} className="shrink-0">
          <Avatar name={name} size="md" />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link href={paths.profile({ id: review.user_id, username: review.username })} className="font-semibold text-ink hover:text-primary">
              {name}
            </Link>
            {review.rating != null && <Stars value={review.rating} size="sm" />}
            <span className="text-[0.8125rem] text-muted">
              {formatRelative(review.created_at)}
              {wasEdited(review.created_at, review.updated_at) && " · tahrirlangan"}
            </span>
            {mine && (
              <DropdownMenu
                className="ml-auto"
                items={[
                  { label: "Tahrirlash", icon: <Pencil />, onSelect: onEdit },
                  { label: "O'chirish", icon: <Trash2 />, danger: true, onSelect: () => setConfirm(true) },
                ]}
                trigger={(props) => (
                  <button {...props} type="button" aria-label="Fikr amallari" className="rounded-full p-1.5 text-muted hover:bg-surface-muted hover:text-ink">
                    <MoreHorizontal className="size-4.5" />
                  </button>
                )}
              />
            )}
          </div>

          {review.text &&
            (revealed ? (
              <ReviewText text={review.text} className="mt-2" />
            ) : (
              <SpoilerBlock className="mt-3" revealed={false} onReveal={() => setRevealed(true)} revealLabel="Spoyler — ochish" />
            ))}

          <div className="mt-3 flex items-center gap-1">
            {status === "guest" ? (
              <Link href={loginUrl(pathname)} className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-sm font-medium text-muted hover:bg-surface-muted">
                <Heart className="size-4" aria-hidden />
                {likes > 0 && likes}
                <span className="sr-only">Yoqdi</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={toggleLike}
                disabled={mine}
                aria-pressed={liked}
                title={mine ? "O'z fikringizni yoqtira olmaysiz" : undefined}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-sm font-medium transition-colors hover:bg-surface-muted disabled:opacity-60 disabled:hover:bg-transparent",
                  liked ? "text-danger" : "text-muted",
                )}
              >
                <Heart className={cn("size-4", liked && "fill-current")} aria-hidden />
                {likes > 0 && likes}
                <span className="sr-only">{liked ? "Yoqdi (bekor qilish)" : "Yoqdi"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowComments((s) => !s)}
              aria-expanded={showComments}
              className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-sm font-medium text-muted transition-colors hover:bg-surface-muted"
            >
              <MessageCircle className="size-4" aria-hidden />
              {commentCount > 0 ? `${commentCount} izoh` : "Izoh"}
            </button>
          </div>

          {showComments && <Comments workId={workId} reviewId={review.id} onCount={setCommentCount} />}
        </div>
      </div>

      <ConfirmModal
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Fikrni o'chirasizmi?"
        description="Baho va matn butunlay o'chadi."
        confirmLabel="O'chirish"
        danger
        onConfirm={async () => {
          try {
            await api.library.reviews.remove(workId, review.id);
            toast.success("Fikr o'chirildi");
            onChanged();
            reload();
          } catch (e) {
            toast.error(libraryErrorMessage(e));
            throw e;
          }
        }}
      />
    </li>
  );
}

function Comments({ workId, reviewId, onCount }: { workId: number; reviewId: number; onCount(n: number): void }) {
  const { user, status } = useSession();
  const pathname = usePathname();
  const toast = useToast();
  const comments = useQuery(() => api.library.reviews.comments(workId, reviewId), [workId, reviewId]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const list = comments.data ?? [];
  // One comment per person: once written, it is edited from its "…" menu.
  const mine = list.find((c) => c.user_id === user?.id) ?? null;

  async function add() {
    const t = text.trim();
    if (!t) return;
    setBusy(true);
    try {
      await api.library.reviews.addComment(workId, reviewId, t);
      setText("");
      onCount(list.length + 1);
      comments.reload();
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 rounded-panel bg-surface-muted p-3 sm:p-4">
      {comments.loading && !comments.data ? (
        <div className="h-10 animate-pulse rounded-lg bg-surface-sunken" aria-hidden />
      ) : (
        <ul className="space-y-3">
          {list.map((c) => (
            <CommentItem
              key={c.id}
              comment={c}
              workId={workId}
              mine={c.user_id === user?.id}
              onChanged={(removed) => {
                if (removed) onCount(Math.max(0, list.length - 1));
                comments.reload();
              }}
            />
          ))}
          {list.length === 0 && <li className="text-sm text-muted">Hali izoh yo&apos;q.</li>}
        </ul>
      )}
      {status === "authenticated" ? (
        !mine &&
        comments.data && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
            className="mt-3 flex items-center gap-2"
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1000}
              placeholder="Izoh yozing…"
              aria-label="Izoh"
              className="h-10 min-w-0 flex-1 rounded-full border border-border bg-surface px-4 text-sm text-ink placeholder:text-subtle focus:border-primary focus:outline-none"
            />
            <Button type="submit" size="icon-sm" aria-label="Yuborish" loading={busy} disabled={!text.trim()}>
              {!busy && <Send className="size-4" />}
            </Button>
          </form>
        )
      ) : (
        <p className="mt-3 text-sm text-muted">
          <Link href={loginUrl(pathname)} className="font-semibold text-primary hover:underline">
            Kiring
          </Link>
          , izoh yozish uchun.
        </p>
      )}
    </div>
  );
}

function CommentItem({
  comment: c,
  workId,
  mine,
  onChanged,
}: {
  comment: GetReviewComment;
  workId: number;
  mine: boolean;
  onChanged(removed: boolean): void;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(c.text);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const edited = wasEdited(c.created_at, c.updated_at);

  async function save() {
    const t = draft.trim();
    if (!t || t === c.text) return setEditing(false);
    setBusy(true);
    try {
      await api.library.reviews.updateComment(workId, c.review_id, c.id, t);
      setEditing(false);
      onChanged(false);
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex gap-2.5">
      <UserAvatar userId={c.user_id} username={c.username} name={c.username ?? "?"} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <Link href={paths.profile({ id: c.user_id, username: c.username })} className="font-semibold text-ink hover:text-primary">
            {c.username ?? "Kitobxon"}
          </Link>{" "}
          <span className="text-muted">
            · {formatRelative(c.created_at)}
            {edited && " · tahrirlangan"}
          </span>
        </p>
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
            className="mt-1.5 space-y-2"
          >
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={1000}
              rows={2}
              autoFocus
              aria-label="Izohni tahrirlash"
              className="w-full resize-y rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setDraft(c.text);
                  setEditing(false);
                }}
              >
                Bekor qilish
              </Button>
              <Button size="sm" type="submit" loading={busy} disabled={!draft.trim()}>
                Saqlash
              </Button>
            </div>
          </form>
        ) : (
          <p className="mt-0.5 text-sm break-words whitespace-pre-line text-text">{c.text}</p>
        )}
      </div>
      {mine && !editing && (
        <DropdownMenu
          className="self-start"
          items={[
            { label: "Tahrirlash", icon: <Pencil />, onSelect: () => setEditing(true) },
            { label: "O'chirish", icon: <Trash2 />, danger: true, onSelect: () => setConfirm(true) },
          ]}
          trigger={(props) => (
            <button {...props} type="button" aria-label="Izoh amallari" className="rounded-full p-1.5 text-muted hover:bg-surface hover:text-ink">
              <MoreHorizontal className="size-4" />
            </button>
          )}
        />
      )}
      <ConfirmModal
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Izohni o'chirasizmi?"
        confirmLabel="O'chirish"
        danger
        onConfirm={async () => {
          try {
            await api.library.reviews.removeComment(workId, c.review_id, c.id);
            onChanged(true);
          } catch (e) {
            toast.error(libraryErrorMessage(e));
            throw e;
          }
        }}
      />
    </li>
  );
}
