"use client";

import { Lock, LockOpen, MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, DropdownMenu, EmptyState, Input, Modal, Tag, useToast, type DropdownItem } from "@/components/ui";
import { api, ApiError, isFullPost, THREAD_TITLE_MAX, type GetThread, type MemberRole, type PostOrPartial } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { useSession } from "@/lib/auth/session";
import { milestoneRange, reachedLabel } from "@/lib/clubs/milestones";
import { usePeople } from "@/lib/clubs/people";
import { PostEditor } from "./post-editor";
import { PostItem, type PostContext } from "./post-item";
import { ReportModal } from "./report-modal";
import { RoomPage } from "./room-page";
import { useClubRoom } from "./room-provider";

/** 03 Bosqich muhokamasi (K-Thread). */
export function ThreadPage({ threadId }: { threadId: number }) {
  const room = useClubRoom();
  return (
    <RoomPage back={{ href: `/davra/${room.clubId}/muhokamalar`, label: "Muhokamalar" }} width="narrow">
      {room.canView && <Thread threadId={threadId} />}
    </RoomPage>
  );
}

function Thread({ threadId }: { threadId: number }) {
  const room = useClubRoom();
  const router = useRouter();
  const toast = useToast();
  const { user } = useSession();
  const thread = useQuery(
    () => (Number.isFinite(threadId) ? api.threads.get(room.clubId, threadId, room.read?.session.id) : Promise.reject(new ApiError(404, "Not found"))),
    [room.clubId, threadId],
  );
  const t = thread.data;
  const posts = useQuery(() => (t ? api.threads.posts(t, room.clubId) : Promise.resolve([] as PostOrPartial[])), [t?.id ?? 0, room.clubId, room.progress?.milestone_id ?? null, room.progress?.is_finished ?? false]);
  const members = useQuery(() => api.clubs.members(room.clubId).catch(() => []), [room.clubId]);
  const list = posts.data ?? [];
  const name = usePeople([t?.created_by_id, ...list.map((p) => p.author_id)]);

  const [body, setBody] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  const [sending, setSending] = useState(false);
  const [reaching, setReaching] = useState(false);
  const [reportPost, setReportPost] = useState<PostOrPartial | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  if (thread.error && !t) {
    return (
      <EmptyState
        title="Mavzu topilmadi"
        description="U o'chirilgan yoki boshqa klubga tegishli bo'lishi mumkin."
        action={
          <Button variant="soft" onClick={() => router.push(`/davra/${room.clubId}/muhokamalar`)}>
            Muhokamalarga qaytish
          </Button>
        }
      />
    );
  }
  if (!t) {
    return (
      <div role="status" className="flex flex-col gap-4">
        <span className="sr-only">Yuklanmoqda…</span>
        <div className="mx-auto h-12 w-3/4 animate-pulse rounded-full bg-surface-sunken" />
        <div className="h-32 animate-pulse rounded-card bg-surface shadow-card" />
      </div>
    );
  }

  const milestones = room.read?.milestones ?? [];
  const milestone = t.milestone_id != null ? milestones.find((m) => m.id === t.milestone_id) ?? null : null;
  const open = room.isOpen(t.milestone_id);
  const mine = room.position.index >= 0 && !room.position.finished ? milestones[room.position.index] : null;
  const roleOf = (userId: number | null): MemberRole | null => members.data?.find((m) => m.user_id === userId)?.role ?? null;
  const top = list.filter((p) => p.parent_post_id == null || !list.some((x) => x.id === p.parent_post_id));
  const repliesOf = (id: number) => list.filter((p) => p.parent_post_id === id);
  const replyCount = Math.max(0, list.filter((p) => !p.deleted_at).length - 1);

  const ctx: PostContext = {
    thread: t,
    clubId: room.clubId,
    open,
    canModerate: room.isManager,
    locked: t.is_locked,
    readOnly: !room.isMember,
    roleOf,
    name: (id, username) => name(id, username),
    reload: posts.reload,
    report: setReportPost,
  };

  async function send() {
    if (!t) return;
    setSending(true);
    try {
      // [pending backend] posts still need a title; the opening post repeats the thread title, replies send "".
      await api.threads.createPost(t, room.clubId, { title: list.length === 0 ? t.title : "", body: body.trim(), is_spoiler: spoiler });
      setBody("");
      setSpoiler(false);
      posts.reload();
    } catch (e) {
      toast.error("Yuborilmadi", e instanceof ApiError && e.status === 409 ? "Mavzu yopilgan." : authErrorMessage(e));
    } finally {
      setSending(false);
    }
  }

  async function reach() {
    if (!milestone || !room.read) return;
    setReaching(true);
    try {
      await api.sessions.setProgress(room.clubId, room.read.session.id, { milestoneId: milestone.id });
      toast.success(`${milestone.label} ochildi`, "Xatcho'pingiz yangilandi.");
      room.reload();
    } catch (e) {
      toast.error("Saqlanmadi", authErrorMessage(e));
    } finally {
      setReaching(false);
    }
  }

  async function moderate(action: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await action();
      toast.success(done);
      thread.reload();
    } catch (e) {
      toast.error("Bajarilmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function removeThread(target: GetThread) {
    setBusy(true);
    try {
      await api.threads.remove(target, room.clubId);
      toast.success("Mavzu o'chirildi");
      router.push(`/davra/${room.clubId}/muhokamalar`);
    } catch (e) {
      toast.error("O'chirib bo'lmadi", authErrorMessage(e));
      setBusy(false);
    }
  }

  const ownThread = user?.id != null && t.created_by_id === user.id;
  const menu: DropdownItem[] = [];
  if (ownThread || room.isManager) {
    menu.push({
      label: "Sarlavhani o'zgartirish",
      icon: <Pencil className="size-4" />,
      onSelect: () => {
        setTitle(t.title);
        setRenaming(true);
      },
    });
  }
  if (room.isManager) {
    menu.push(
      t.is_pinned
        ? { label: "Qadashni olib tashlash", icon: <PinOff className="size-4" />, onSelect: () => moderate(() => api.threads.setPinned(t, room.clubId, false), "Qadash olib tashlandi") }
        : { label: "Yuqoriga qadash", icon: <Pin className="size-4" />, onSelect: () => moderate(() => api.threads.setPinned(t, room.clubId, true), "Mavzu qadaldi") },
      t.is_locked
        ? { label: "Mavzuni ochish", icon: <LockOpen className="size-4" />, onSelect: () => moderate(() => api.threads.setLocked(t, room.clubId, false), "Mavzu ochildi") }
        : { label: "Mavzuni yopish", icon: <Lock className="size-4" />, onSelect: () => moderate(() => api.threads.setLocked(t, room.clubId, true), "Mavzu yopildi") },
    );
  }
  if (ownThread || room.isManager) {
    menu.push({ type: "separator" }, { label: "Mavzuni o'chirish", icon: <Trash2 className="size-4" />, danger: true, onSelect: () => setConfirmDelete(true) });
  }

  return (
    <>
      {/* stage strip: where I am vs where the thread is */}
      <div className="flex items-center justify-center gap-3">
        {milestone ? (
          <>
            {mine && (
              <Tag tone="primary-solid" size="sm">
                Siz · {mine.label}
              </Tag>
            )}
            {room.position.finished && (
              <Tag tone="primary-solid" size="sm">
                Siz · tugatgansiz
              </Tag>
            )}
            {(mine || room.position.finished) && <span aria-hidden className="w-10 border-t-2 border-dashed border-border-strong sm:w-16" />}
            <Tag tone="outline" size="sm" icon={!open ? <Lock className="size-3" /> : undefined}>
              Mavzu · {milestone.label}
            </Tag>
          </>
        ) : (
          <Tag tone="neutral" size="sm">
            Umumiy · spoylersiz
          </Tag>
        )}
      </div>

      <div className="mt-5 flex items-start justify-center gap-2">
        <h1 className="text-center text-3xl leading-tight font-bold tracking-tight text-ink sm:text-5xl">
          {t.is_pinned && <Pin className="mr-2 inline size-6 align-baseline text-primary" aria-label="Qadalgan" />}
          {t.title}
        </h1>
        {menu.length > 0 && (
          <DropdownMenu
            items={menu}
            trigger={(props) => (
              <Button {...props} variant="secondary" size="icon-sm" aria-label="Mavzu amallari" className="mt-1 shrink-0" loading={busy}>
                {!busy && <MoreHorizontal className="size-4" />}
              </Button>
            )}
          />
        )}
      </div>
      <p className="mt-3 text-center text-sm text-muted">
        {[milestone ? milestoneRange(milestones, milestone) : null, `${name(t.created_by_id, t.created_by_username)} boshlagan`, `${replyCount} javob`]
          .filter(Boolean)
          .join(" · ")}
        {t.is_locked && " · yopilgan"}
      </p>

      {!open && milestone && (
        <Card padding="md" className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-ink">Hali bu sahifalarga yetmadingiz</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Do&apos;stlaringiz fikrlari sizni kutib turibdi. {milestone.boundary_type === "page" ? `${milestone.boundary_value}-betga` : `${milestone.label}ga`}{" "}
              yetganingizda hammasi ochiladi — yoki istalganini hozir ochib ko&apos;ring, xatcho&apos;pingiz joyidan siljimaydi.
            </p>
          </div>
          <Button size="lg" loading={reaching} onClick={reach} className="shrink-0">
            {reachedLabel(milestone)}
          </Button>
        </Card>
      )}

      <div className="mt-8 flex flex-col gap-7">
        {posts.loading && !posts.data
          ? Array.from({ length: 3 }, (_, i) => <div key={i} className="h-20 animate-pulse rounded-card bg-surface-sunken/60" />)
          : top.map((p) => <PostItem key={p.id} post={p} ctx={ctx} replies={repliesOf(p.id)} />)}
        {posts.data && list.length === 0 && <p className="rounded-card bg-surface-muted px-5 py-6 text-center text-sm text-muted">Hali hech kim yozmagan. Birinchi fikrni siz qoldiring.</p>}
      </div>

      {room.isMember && (
      <Card padding="md" className="mt-8">
        {t.is_locked ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Lock className="size-4" aria-hidden /> Mavzu moderator tomonidan yopilgan — yangi javob yozib bo&apos;lmaydi.
          </p>
        ) : (
          <PostEditor
            label="Fikringiz"
            rows={3}
            disabled={!open}
            placeholder={open ? "Fikringizni yozing…" : `${milestone?.label ?? "Bu bosqich"}ga yetganingizda yozishingiz mumkin`}
            value={body}
            onChange={setBody}
            spoiler={spoiler}
            onSpoiler={setSpoiler}
            actions={
              open && (
                <Button loading={sending} disabled={!body.trim() || body.length > 2048} onClick={send}>
                  Yuborish
                </Button>
              )
            }
          />
        )}
      </Card>
      )}

      <ReportModal
        open={reportPost !== null}
        onClose={() => setReportPost(null)}
        target={
          reportPost
            ? {
                type: "post",
                id: reportPost.id,
                label: `${name(reportPost.author_id, reportPost.author_username)} xabari${isFullPost(reportPost) ? "" : " (yopiq)"}`,
              }
            : null
        }
      />

      <Modal
        open={renaming}
        onClose={() => setRenaming(false)}
        title="Sarlavhani o'zgartirish"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenaming(false)}>
              Bekor qilish
            </Button>
            <Button
              loading={busy}
              disabled={!title.trim()}
              onClick={async () => {
                await moderate(() => api.threads.rename(t, room.clubId, title), "Sarlavha saqlandi");
                setRenaming(false);
              }}
            >
              Saqlash
            </Button>
          </>
        }
      >
        <Input label="Sarlavha" value={title} maxLength={THREAD_TITLE_MAX} showCount onChange={(e) => setTitle(e.target.value)} hint="Sarlavhada spoyler bo'lmasin — u hammaga ko'rinadi." />
      </Modal>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        size="sm"
        title="Mavzuni o'chirasizmi?"
        description="Mavzu va undagi barcha javoblar o'chiriladi."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
              Bekor qilish
            </Button>
            <Button variant="danger" loading={busy} onClick={() => removeThread(t)}>
              O&apos;chirish
            </Button>
          </>
        }
      />
    </>
  );
}
