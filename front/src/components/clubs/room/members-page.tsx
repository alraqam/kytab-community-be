"use client";

import { Ban, Link2, MoreHorizontal, Search, ShieldCheck, ShieldOff, UserMinus, Users } from "lucide-react";
import { useState } from "react";
import { Button, Card, DropdownMenu, EmptyState, Input, Modal, Tag, useToast, type DropdownItem } from "@/components/ui";
import { api, type GetMembership, type MemberRole } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { useSession } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { scheduledIndex } from "@/lib/clubs/milestones";
import { usePeople } from "@/lib/clubs/people";
import { todayISO } from "@/lib/clubs/schedule";
import { formatRelative, getParts, MONTHS_SHORT } from "@/lib/format";
import { InviteModal } from "./invite-modal";
import { ManageShell } from "./manage-shell";
import { useClubRoom } from "./room-provider";
import { UserAvatar } from "@/components/social/user-avatar";

const ROLE_TAG: Record<MemberRole, { label: string; tone: "dark" | "primary" | "neutral" }> = {
  club_owner: { label: "Egasi", tone: "dark" },
  club_moderator: { label: "Moderator", tone: "primary" },
  member: { label: "A'zo", tone: "neutral" },
};

const ROLE_ORDER: Record<MemberRole, number> = { club_owner: 0, club_moderator: 1, member: 2 };
const PAGE = 8;

type Tab = "all" | "mods" | "behind";
type Confirm = { kind: "kick" | "block"; member: GetMembership } | null;

/** 13 A'zolar (K-Members): join requests, roles, kick, ban/unban. No mute or warn. */
export function MembersPage() {
  return (
    <ManageShell>
      <Members />
    </ManageShell>
  );
}

function Members() {
  const room = useClubRoom();
  const toast = useToast();
  const { user } = useSession();
  const members = useQuery(() => api.clubs.members(room.clubId), [room.clubId]);
  const requests = useQuery(() => api.clubAdmin.joinRequests(room.clubId), [room.clubId]);
  const blocked = useQuery(() => api.clubAdmin.blocked(room.clubId), [room.clubId]);
  const progress = useQuery(
    () => (room.read ? api.sessions.membersProgress(room.clubId, room.read.session.id).catch(() => []) : Promise.resolve([])),
    [room.clubId, room.read?.session.id ?? 0],
  );
  const list = members.data ?? [];
  const name = usePeople([...list.map((m) => m.user_id), ...(requests.data ?? []).map((r) => r.user_id)]);

  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [invite, setInvite] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // "Ortda qolganlar": no marker, or a marker before the stage the schedule expects.
  const stones = room.read?.milestones ?? [];
  const expected = stones.length ? scheduledIndex(stones, todayISO()) : -1;
  const behind = (userId: number) => {
    if (expected < 0) return false;
    const p = progress.data?.find((x) => x.user_id === userId);
    if (!p) return true;
    if (p.is_finished) return false;
    return stones.findIndex((m) => m.id === p.milestone_id) < expected;
  };

  const mods = list.filter((m) => m.role !== "member");
  const term = query.trim().toLowerCase().replace(/^@/, "");
  const filtered = list
    .filter((m) => (tab === "mods" ? m.role !== "member" : tab === "behind" ? m.role === "member" && behind(m.user_id) : true))
    .filter((m) => !term || name(m.user_id, m.username).toLowerCase().includes(term) || (m.username ?? "").toLowerCase().includes(term))
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.created_at.localeCompare(b.created_at));
  const shown = filtered.slice(0, limit);
  const behindCount = list.filter((m) => m.role === "member" && behind(m.user_id)).length;

  async function run(key: string, action: () => Promise<unknown>, done: string, reload: (() => void)[]) {
    setBusy(key);
    try {
      await action();
      toast.success(done);
      reload.forEach((fn) => fn());
      return true;
    } catch (e) {
      toast.error("Bajarilmadi", authErrorMessage(e));
      return false;
    } finally {
      setBusy(null);
    }
  }

  function menuFor(m: GetMembership): DropdownItem[] {
    if (m.role === "club_owner" || m.user_id === user?.id) return [];
    const items: DropdownItem[] = [];
    if (room.isOwner) {
      items.push(
        m.role === "club_moderator"
          ? {
              label: "Moderatorlikdan olish",
              icon: <ShieldOff className="size-4" />,
              onSelect: () => run(`role-${m.id}`, () => api.clubAdmin.setModerator(room.clubId, m.user_id, false), "Moderatorlik olib tashlandi", [members.reload]),
            }
          : {
              label: "Moderator qilish",
              icon: <ShieldCheck className="size-4" />,
              onSelect: () => run(`role-${m.id}`, () => api.clubAdmin.setModerator(room.clubId, m.user_id, true), "Moderator tayinlandi", [members.reload]),
            },
        { type: "separator" },
      );
    }
    if (m.role === "member" || room.isOwner) {
      items.push(
        { label: "Klubdan chiqarish", icon: <UserMinus className="size-4" />, danger: true, onSelect: () => setConfirm({ kind: "kick", member: m }) },
        { label: "Bloklash", icon: <Ban className="size-4" />, danger: true, onSelect: () => setConfirm({ kind: "block", member: m }) },
      );
    }
    return items;
  }

  async function confirmAction() {
    if (!confirm) return;
    const { kind, member } = confirm;
    const ok =
      kind === "kick"
        ? await run("confirm", () => api.clubAdmin.kick(room.clubId, member.user_id), "A'zo klubdan chiqarildi", [members.reload, room.reload])
        : await run("confirm", () => api.clubAdmin.block(room.clubId, member.user_id), "Foydalanuvchi bloklandi", [members.reload, blocked.reload, room.reload]);
    if (ok) setConfirm(null);
  }

  const pending = requests.data ?? [];
  const confirmName = confirm ? name(confirm.member.user_id, confirm.member.username) : "";

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-ink sm:text-5xl">A&apos;zolar</h1>
          <p className="mt-2 text-[0.9375rem] text-muted">
            {list.length || room.club.member_count} a&apos;zo, {Math.max(0, mods.length - 1)} moderator. Moderatorlar so&apos;rovlarni ko&apos;rib chiqadi va muhokamalarni tartibga soladi.
          </p>
        </div>
        <Button variant="soft" leftIcon={<Link2 className="size-4" />} onClick={() => setInvite(true)} className="self-start sm:self-auto">
          Taklif havolasi
        </Button>
      </div>

      {pending.length > 0 && (
        <section className="mt-8" aria-labelledby="join-requests">
          <h2 id="join-requests" className="mb-4 flex items-center gap-2 text-xl font-semibold text-ink">
            Qo&apos;shilish so&apos;rovlari
            <Tag size="xs" tone="violet">
              {pending.length} yangi
            </Tag>
          </h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {pending.map((r) => (
              <Card key={r.id} padding="md" className="flex flex-col">
                <div className="flex items-center gap-3">
                  <UserAvatar userId={r.user_id} username={r.username} name={name(r.user_id, r.username)} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{name(r.user_id, r.username)}</p>
                    <p className="truncate text-xs text-muted">
                      {r.username ? `@${r.username} · ` : ""}
                      {formatRelative(r.created_at)}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex-1 rounded-2xl bg-surface-muted px-4 py-3">
                  <p className="text-[0.6875rem] font-bold tracking-wider text-muted uppercase">Javobi</p>
                  <p className="mt-1 text-sm leading-relaxed text-text">{r.answer || "Savol berilmagan yoki javob yozilmagan."}</p>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Button
                    loading={busy === `req-${r.id}-y`}
                    disabled={busy !== null}
                    onClick={() => run(`req-${r.id}-y`, () => api.clubAdmin.reviewJoinRequest(r.id, true), "Qabul qilindi", [requests.reload, members.reload, room.reload])}
                  >
                    Qabul qilish
                  </Button>
                  <Button
                    variant="secondary"
                    loading={busy === `req-${r.id}-n`}
                    disabled={busy !== null}
                    onClick={() => run(`req-${r.id}-n`, () => api.clubAdmin.reviewJoinRequest(r.id, false), "So'rov rad etildi", [requests.reload])}
                  >
                    Rad etish
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      <Card padding="md" className="mt-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <h2 className="text-xl font-semibold text-ink">Klub a&apos;zolari</h2>
            <div role="tablist" aria-label="A'zolarni saralash" className="flex flex-wrap gap-1">
              {(
                [
                  ["all", `Hammasi · ${list.length}`],
                  ["mods", `Moderatorlar · ${mods.length}`],
                  ["behind", `Ortda qolganlar · ${behindCount}`],
                ] as [Tab, string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={tab === value}
                  onClick={() => {
                    setTab(value);
                    setLimit(PAGE);
                  }}
                  className={cn("h-9 rounded-full px-4 text-sm font-semibold transition-colors", tab === value ? "bg-primary-soft text-primary" : "text-ink hover:bg-surface-muted")}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <Input leftIcon={<Search className="size-4" />} placeholder="Ism yoki @username" aria-label="A'zo qidirish" value={query} onChange={(e) => setQuery(e.target.value)} className="lg:w-72" />
        </div>

        <div className="mt-5 hidden grid-cols-[minmax(0,1fr)_9rem_8rem_2.5rem] gap-4 border-b border-border px-3 pb-2 text-[0.6875rem] font-bold tracking-wider text-muted uppercase sm:grid">
          <span>A&apos;zo</span>
          <span>Rol</span>
          <span>Qo&apos;shilgan</span>
          <span className="sr-only">Amallar</span>
        </div>
        <ul className="mt-1 flex flex-col">
          {members.loading && !members.data
            ? Array.from({ length: 5 }, (_, i) => <li key={i} className="my-1 h-14 animate-pulse rounded-2xl bg-surface-muted" />)
            : shown.map((m) => {
                const items = menuFor(m);
                const p = getParts(m.created_at);
                const isMe = m.user_id === user?.id;
                return (
                  <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto_2.5rem] items-center gap-3 rounded-2xl px-3 py-2.5 hover:bg-surface-muted sm:grid-cols-[minmax(0,1fr)_9rem_8rem_2.5rem] sm:gap-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar userId={m.user_id} username={m.username} name={name(m.user_id, m.username)} variant={isMe ? "solid" : "soft"} />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{name(m.user_id, m.username)}</p>
                        <p className="truncate text-xs text-muted">
                          {m.username ? `@${m.username}` : ""}
                          {isMe && " · siz"}
                          {tab !== "behind" && m.role === "member" && behind(m.user_id) && " · ortda"}
                        </p>
                      </div>
                    </div>
                    <span>
                      <Tag size="xs" tone={ROLE_TAG[m.role].tone}>
                        {ROLE_TAG[m.role].label}
                      </Tag>
                    </span>
                    <span className="hidden text-sm text-muted sm:block">
                      {MONTHS_SHORT[p.month]} {p.year}
                    </span>
                    <span className="flex justify-end">
                      {items.length > 0 && (
                        <DropdownMenu
                          items={items}
                          trigger={(props) => (
                            <button {...props} type="button" aria-label={`${name(m.user_id, m.username)}: amallar`} className="inline-flex size-9 items-center justify-center rounded-full text-ink hover:bg-surface">
                              <MoreHorizontal className="size-4" />
                            </button>
                          )}
                        />
                      )}
                    </span>
                  </li>
                );
              })}
        </ul>
        {members.data && filtered.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted">Hech kim topilmadi.</p>}
        {filtered.length > limit && (
          <button type="button" onClick={() => setLimit((l) => l + PAGE * 2)} className="mx-auto mt-4 block text-sm font-semibold text-primary hover:underline">
            Yana {filtered.length - limit} a&apos;zoni ko&apos;rsatish
          </button>
        )}
      </Card>

      <Card padding="md" className="mt-6 flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="lg:w-72">
          <h2 className="font-semibold text-ink">Bloklanganlar</h2>
          <p className="mt-1 text-sm text-muted">Bloklangan foydalanuvchi klubni topa olmaydi va qayta so&apos;rov yubora olmaydi.</p>
        </div>
        <ul className="flex flex-1 flex-col gap-2">
          {(blocked.data ?? []).map((b) => (
            <li key={b.id} className="flex items-center gap-3 rounded-2xl bg-surface-muted px-4 py-3">
              <UserAvatar userId={b.user_id} username={b.username} name={b.username ?? "?"} size="sm" />
              <p className="min-w-0 flex-1 truncate font-semibold text-ink">@{b.username ?? b.user_id}</p>
              <Button
                size="sm"
                variant="white"
                loading={busy === `unblock-${b.id}`}
                onClick={() => run(`unblock-${b.id}`, () => api.clubAdmin.unblock(room.clubId, b.id), "Blokdan chiqarildi", [blocked.reload])}
              >
                Blokdan chiqarish
              </Button>
            </li>
          ))}
          {blocked.data && blocked.data.length === 0 && <li className="text-sm text-muted">Hech kim bloklanmagan.</li>}
        </ul>
      </Card>

      {list.length === 0 && members.data && <EmptyState className="mt-6" icon={<Users />} title="A'zolar yo'q" />}

      <InviteModal open={invite} onClose={() => setInvite(false)} clubId={room.clubId} clubName={room.club.name} />
      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        size="sm"
        title={confirm?.kind === "block" ? `${confirmName}ni bloklaysizmi?` : `${confirmName}ni klubdan chiqarasizmi?`}
        description={
          confirm?.kind === "block"
            ? "U klubdan chiqariladi va hech qanday taklif havolasi orqali qayta qo'shila olmaydi. Postlari qoladi."
            : "U klubdan chiqariladi, lekin keyin yana qo'shilishi mumkin. Postlari qoladi."
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Bekor qilish
            </Button>
            <Button variant="danger" loading={busy === "confirm"} onClick={confirmAction}>
              {confirm?.kind === "block" ? "Bloklash" : "Chiqarish"}
            </Button>
          </>
        }
      />
    </>
  );
}
