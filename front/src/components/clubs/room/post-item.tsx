"use client";

import { Flag, MoreHorizontal, Pencil, Reply, SmilePlus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, DropdownMenu, Modal, SpoilerBlock, useToast, type DropdownItem } from "@/components/ui";
import { api, isFullPost, type GetPostReaction, type GetThread, type MemberRole, type PostOrPartial } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { useSession } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { formatRelative } from "@/lib/format";
import { Markup } from "./markup";
import { PostEditor } from "./post-editor";
import { UserAvatar } from "@/components/social/user-avatar";

export const REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🔥"];

const ROLE_NOTE: Partial<Record<MemberRole, string>> = { club_owner: "egasi", club_moderator: "moderator" };

export interface PostContext {
  thread: GetThread;
  clubId: number;
  /** The reader has reached the thread's milestone. */
  open: boolean;
  canModerate: boolean;
  /** Locked threads take no new posts or edits. */
  locked: boolean;
  /** Staff reading a club they are not in: reactions and replies are shown but can't be added. */
  readOnly?: boolean;
  roleOf(userId: number | null): MemberRole | null;
  name(userId: number | null, username: string | null): string;
  reload(): void;
  report(post: PostOrPartial): void;
}

interface PostItemProps {
  post: PostOrPartial;
  ctx: PostContext;
  replies?: PostOrPartial[];
  depth?: 0 | 1;
}

/** One post in K-Thread: author line, gated or spoiler body with per-post reveal, reactions, reply and menu. */
export function PostItem({ post, ctx, replies = [], depth = 0 }: PostItemProps) {
  const { user } = useSession();
  const toast = useToast();
  const own = user?.id != null && post.author_id === user.id;
  const author = ctx.name(post.author_id, post.author_username);
  const role = ctx.roleOf(post.author_id);

  // Body: from the list when open, or fetched on reveal (does not move the marker).
  const [revealed, setRevealed] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const body = isFullPost(post) ? post.body : revealed;
  const gated = !isFullPost(post);
  const hidden = (gated || post.is_spoiler) && !shown;

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftSpoiler, setDraftSpoiler] = useState(false);
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState("");
  const [replySpoiler, setReplySpoiler] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function reveal() {
    if (body != null) {
      setShown(true);
      return;
    }
    setRevealing(true);
    try {
      const full = await api.threads.revealPost(ctx.thread, ctx.clubId, post.id);
      setRevealed(full.body);
      setShown(true);
    } catch (e) {
      toast.error("Ochib bo'lmadi", authErrorMessage(e));
    } finally {
      setRevealing(false);
    }
  }

  async function saveEdit() {
    setBusy(true);
    try {
      await api.threads.updatePost(ctx.thread, ctx.clubId, post.id, { body: draft.trim(), is_spoiler: draftSpoiler });
      setEditing(false);
      ctx.reload();
    } catch (e) {
      toast.error("Saqlanmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function sendReply() {
    setBusy(true);
    try {
      await api.threads.createPost(ctx.thread, ctx.clubId, { parent_post_id: post.id, title: "", body: reply.trim(), is_spoiler: replySpoiler });
      setReply("");
      setReplySpoiler(false);
      setReplying(false);
      ctx.reload();
    } catch (e) {
      toast.error("Javob yuborilmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api.threads.deletePost(ctx.thread, ctx.clubId, post.id);
      setConfirmDelete(false);
      toast.success("Xabar o'chirildi");
      ctx.reload();
    } catch (e) {
      toast.error("O'chirib bo'lmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const menu: DropdownItem[] = [];
  if (own && body != null && !post.deleted_at && !ctx.locked) {
    menu.push({
      label: "Tahrirlash",
      icon: <Pencil className="size-4" />,
      onSelect: () => {
        setDraft(body);
        setDraftSpoiler(post.is_spoiler);
        setEditing(true);
      },
    });
  }
  if (!own && !post.deleted_at) menu.push({ label: "Shikoyat qilish", icon: <Flag className="size-4" />, onSelect: () => ctx.report(post) });
  if ((own || ctx.canModerate) && !post.deleted_at) {
    menu.push({ label: own ? "O'chirish" : "Moderator sifatida o'chirish", icon: <Trash2 className="size-4" />, danger: true, onSelect: () => setConfirmDelete(true) });
  }

  return (
    <article className={cn("flex gap-3 sm:gap-4", depth === 1 && "mt-4")} aria-label={`${author} xabari`}>
      <UserAvatar userId={post.author_id} username={post.author_username} name={author} size={depth ? "sm" : "md"} />
      <div className="min-w-0 flex-1">
        <header className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 pt-1 text-[0.8125rem] text-muted">
            <span className="text-[0.9375rem] font-semibold text-ink">{author}</span>
            {role && ROLE_NOTE[role] && <span>{ROLE_NOTE[role]} ·</span>}
            <time dateTime={post.created_at}>{formatRelative(post.created_at)}</time>
            {post.edited_at && !post.deleted_at && <span title={formatRelative(post.edited_at)}>· tahrirlangan</span>}
            {post.is_spoiler && !post.deleted_at && <span className="font-semibold text-warning">· spoyler</span>}
          </div>
          {menu.length > 0 && (
            <DropdownMenu
              className="shrink-0"
              items={menu}
              trigger={(props) => (
                <button {...props} type="button" aria-label="Xabar amallari" className="inline-flex size-8 items-center justify-center rounded-full text-muted hover:bg-surface-muted hover:text-ink">
                  <MoreHorizontal className="size-4" />
                </button>
              )}
            />
          )}
        </header>

        <div className="mt-2">
          {post.deleted_at ? (
            <p className="text-[0.9375rem] text-subtle italic">Bu xabar o&apos;chirilgan.</p>
          ) : editing ? (
            <PostEditor
              hideLabel
              label="Xabarni tahrirlash"
              rows={4}
              value={draft}
              onChange={setDraft}
              spoiler={draftSpoiler}
              onSpoiler={setDraftSpoiler}
              actions={
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditing(false)}>
                    Bekor qilish
                  </Button>
                  <Button size="sm" loading={busy} disabled={!draft.trim()} onClick={saveEdit}>
                    Saqlash
                  </Button>
                </div>
              }
            />
          ) : (
            <SpoilerBlock
              revealed={!hidden}
              loading={revealing}
              onReveal={reveal}
              onHide={gated || post.is_spoiler ? () => setShown(false) : undefined}
              revealLabel={gated ? "Ochib o'qish" : "Spoylerni ochish"}
            >
              {body != null && <Markup text={body} className="text-[0.9375rem] leading-relaxed text-text sm:text-base" />}
            </SpoilerBlock>
          )}
        </div>

        {!post.deleted_at && !hidden && !editing && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Reactions ctx={ctx} postId={post.id} />
            {depth === 0 && !ctx.locked && ctx.open && !ctx.readOnly && (
              <button
                type="button"
                onClick={() => setReplying((v) => !v)}
                className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-semibold text-primary hover:bg-primary-soft"
              >
                <Reply className="size-3.5" aria-hidden />
                Javob berish
              </button>
            )}
          </div>
        )}

        {replies.length > 0 && (
          <div className="mt-2 border-l-2 border-border pl-4 sm:pl-5">
            {replies.map((r) => (
              <PostItem key={r.id} post={r} ctx={ctx} depth={1} />
            ))}
          </div>
        )}

        {replying && (
          <div className="mt-4">
            <PostEditor
              label={`${author}ga javob`}
              rows={3}
              autoFocus
              value={reply}
              onChange={setReply}
              spoiler={replySpoiler}
              onSpoiler={setReplySpoiler}
              actions={
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setReplying(false)}>
                    Bekor qilish
                  </Button>
                  <Button size="sm" loading={busy} disabled={!reply.trim()} onClick={sendReply}>
                    Yuborish
                  </Button>
                </div>
              }
            />
          </div>
        )}
      </div>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        size="sm"
        title="Xabarni o'chirasizmi?"
        description={own ? "Bu amalni ortga qaytarib bo'lmaydi." : `${author} xabari klubdan olib tashlanadi.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
              Bekor qilish
            </Button>
            <Button variant="danger" loading={busy} onClick={remove}>
              O&apos;chirish
            </Button>
          </>
        }
      />
    </article>
  );
}

/** Emoji reactions under a post: counts per emoji, the user's own highlighted, "+" to add. */
function Reactions({ ctx, postId }: { ctx: PostContext; postId: number }) {
  const { user } = useSession();
  const toast = useToast();
  const list = useQuery(() => api.threads.reactions(ctx.thread, ctx.clubId, postId), [ctx.thread.id, ctx.clubId, postId]);
  const [optimistic, setOptimistic] = useState<GetPostReaction[] | null>(null);
  const [picker, setPicker] = useState(false);
  const rows = optimistic ?? list.data ?? [];

  const groups = REACTIONS.map((emoji) => {
    const of = rows.filter((r) => r.emoji === emoji);
    return { emoji, count: of.length, mine: of.find((r) => r.user_id === user?.id) };
  }).filter((g) => g.count > 0);

  async function toggle(emoji: string) {
    setPicker(false);
    const mine = rows.find((r) => r.emoji === emoji && r.user_id === user?.id);
    const base = list.data ?? [];
    setOptimistic(
      mine
        ? base.filter((r) => r.id !== mine.id)
        : [...base, { id: -1, post_id: postId, user_id: user?.id ?? null, username: user?.username ?? null, emoji }],
    );
    try {
      if (mine) await api.threads.unreact(ctx.thread, ctx.clubId, postId, mine.id);
      else await api.threads.react(ctx.thread, ctx.clubId, postId, emoji);
    } catch (e) {
      toast.error("Reaksiya saqlanmadi", authErrorMessage(e));
    } finally {
      list.reload();
      setOptimistic(null);
    }
  }

  return (
    <div className="relative flex flex-wrap items-center gap-1.5">
      {groups.map((g) => (
        <button
          key={g.emoji}
          type="button"
          aria-pressed={!!g.mine}
          aria-label={`${g.emoji} ${g.count}`}
          onClick={() => toggle(g.emoji)}
          disabled={ctx.readOnly}
          className={cn(
            "inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-sm transition-colors",
            g.mine ? "bg-primary-soft font-semibold text-primary ring-1 ring-primary/30" : "bg-surface-muted text-ink hover:bg-surface-sunken",
          )}
        >
          <span aria-hidden>{g.emoji}</span>
          {g.count}
        </button>
      ))}
      {!ctx.readOnly && (
      <button
        type="button"
        aria-label="Reaksiya qo'shish"
        aria-expanded={picker}
        onClick={() => setPicker((v) => !v)}
        className="inline-flex size-8 items-center justify-center rounded-full text-muted hover:bg-surface-muted hover:text-ink"
      >
        <SmilePlus className="size-4" />
      </button>
      )}
      {picker && !ctx.readOnly && (
        <div role="menu" aria-label="Reaksiyalar" className="absolute bottom-full left-0 z-20 mb-2 flex gap-1 rounded-full bg-surface p-1.5 shadow-pop">
          {REACTIONS.map((e) => (
            <button key={e} type="button" role="menuitem" onClick={() => toggle(e)} className="inline-flex size-9 items-center justify-center rounded-full text-lg hover:bg-surface-muted">
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
