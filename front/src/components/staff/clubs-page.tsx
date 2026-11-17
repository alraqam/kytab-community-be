"use client";

import { Archive, ArchiveRestore, Building2, ExternalLink, Shuffle, UserCog } from "lucide-react";
import { useState } from "react";
import { Button, Card, ClubAvatar, ConfirmModal, EmptyState, Pagination, Select, Tag, useToast } from "@/components/ui";
import { api, type ClubType, type GetAdminClub } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { isAdmin } from "@/lib/auth/roles";
import { useSession } from "@/lib/auth/session";
import { CLUB_TYPE_LABEL } from "@/lib/clubs/labels";
import { formatDateShort } from "@/lib/format";
import { staffErrorMessage } from "@/lib/staff/labels";
import { useDebounced } from "@/lib/use-debounced";
import { FilterRow, FilterSearch, FilterSelect, ListSkeleton, LoadError, PAGE_SIZE, usePageFor, RowMenu, StaffHeading } from "./staff-ui";

type StatusFilter = "" | "active" | "archived";

/** Clubs for staff. Admins see every club and assign platform moderators; moderators see their assigned clubs. */
export function ClubsPage() {
  const { user } = useSession();
  const admin = isAdmin(user?.role);
  const toast = useToast();
  const [q, setQ] = useState("");
  const [type, setType] = useState<ClubType | "">("");
  const [status, setStatus] = useState<StatusFilter>("active");
  const [manager, setManager] = useState<string>("");
  const search = useDebounced(q.trim());
  const [page, setPage] = usePageFor([search, type, status, manager].join("|"));
  const clubs = useQuery(
    () =>
      api.staff.clubs.list({
        q: search || undefined,
        club_type: type || undefined,
        is_archived: status === "" ? undefined : status === "archived",
        platform_manager_id: manager && manager !== "none" ? Number(manager) : undefined,
        platform_manager_id__isnull: manager === "none" ? true : undefined,
        page,
        size: PAGE_SIZE,
      }),
    [search, type, status, manager, page],
  );
  // Active clubs without a platform moderator (only the total is needed).
  const unassignedCount = useQuery(
    () => (admin ? api.staff.clubs.list({ is_archived: false, platform_manager_id__isnull: true, size: 1 }).then((r) => r.total_items) : Promise.resolve(0)),
    [admin],
  );
  const managers = useQuery(() => (admin ? api.staff.clubs.managers() : Promise.resolve([])), [admin]);
  const [archiving, setArchiving] = useState<GetAdminClub | null>(null);
  const [assigning, setAssigning] = useState<GetAdminClub | null>(null);
  const [pick, setPick] = useState("");
  const [distributing, setDistributing] = useState(false);

  const list = clubs.data?.items ?? [];
  const unassigned = unassignedCount.data ?? 0;

  function reload() {
    clubs.reload();
    managers.reload();
    unassignedCount.reload();
  }

  async function act(fn: () => Promise<void>, done: string) {
    try {
      await fn();
      toast.success(done);
      reload();
    } catch (e) {
      toast.error("Bajarilmadi", staffErrorMessage(e));
      throw e;
    }
  }

  async function distribute() {
    setDistributing(true);
    try {
      const n = await api.staff.clubs.assignUnassigned();
      toast.success(n ? `${n} ta klub taqsimlandi` : "Taqsimlanadigan klub yo'q", n ? "Eng kam yuklangan moderatorlarga biriktirildi." : undefined);
      reload();
    } catch (e) {
      toast.error("Bajarilmadi", staffErrorMessage(e));
    } finally {
      setDistributing(false);
    }
  }

  return (
    <>
      <StaffHeading
        title={admin ? "Klublar" : "Menga biriktirilgan klublar"}
        description={
          admin
            ? "Har bir faol klubga bitta platforma moderatori javob beradi. Arxivlangan klub yashiriladi va moderatordan olinadi."
            : "Siz javob beradigan klublar. Qoidalarni buzgan klubni arxivlashingiz mumkin."
        }
      />

      {admin && (
        <Card padding="md" className="mt-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-ink">Moderatorlar yuklamasi</h3>
              <p className="mt-0.5 text-[0.875rem] text-muted">Faol klublar soni. Yangi klub eng kam yuklangan moderatorga beriladi.</p>
            </div>
            <Button size="sm" variant="soft" leftIcon={<Shuffle className="size-4" />} loading={distributing} onClick={distribute} disabled={!unassigned}>
              Biriktirilmaganlarni taqsimlash{unassigned ? ` (${unassigned})` : ""}
            </Button>
          </div>
          {managers.data && managers.data.length === 0 ? (
            <p className="mt-4 text-[0.875rem] text-muted">Faol platforma moderatori yo&apos;q. Foydalanuvchilar bo&apos;limida rol bering.</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-2.5">
              {(managers.data ?? []).map((m) => {
                const max = Math.max(1, ...(managers.data ?? []).map((x) => x.active_clubs));
                return (
                  <li key={m.manager_id} className="grid grid-cols-[7.5rem_1fr_2rem] items-center gap-3 text-[0.875rem]">
                    <span className="truncate font-medium text-ink">@{m.username}</span>
                    <span className="h-2.5 overflow-hidden rounded-full bg-surface-muted">
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${(m.active_clubs / max) * 100}%` }} />
                    </span>
                    <span className="text-right font-semibold text-ink tabular-nums">{m.active_clubs}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      <FilterRow>
        <FilterSearch value={q} onChange={setQ} label="Klubni qidirish" placeholder="Klub nomi yoki tavsifi" />
        <FilterSelect
          label="Klub turi"
          value={type}
          onChange={setType}
          options={[{ value: "", label: "Barcha turlar" }, ...(Object.entries(CLUB_TYPE_LABEL) as [ClubType, string][]).map(([value, label]) => ({ value, label }))]}
        />
        <FilterSelect
          label="Holat"
          value={status}
          onChange={setStatus}
          options={[
            { value: "active", label: "Faol" },
            { value: "archived", label: "Arxivda" },
            { value: "", label: "Hammasi" },
          ]}
        />
        {admin && (
          <FilterSelect
            label="Moderator"
            value={manager}
            onChange={setManager}
            options={[
              { value: "", label: "Har qanday moderator" },
              { value: "none", label: "Biriktirilmagan" },
              ...(managers.data ?? []).map((m) => ({ value: String(m.manager_id), label: `@${m.username}` })),
            ]}
          />
        )}
      </FilterRow>

      <div className="mt-5">
        {clubs.error && !clubs.data ? (
          <LoadError error={clubs.error} onRetry={clubs.reload} />
        ) : !clubs.data ? (
          <ListSkeleton rows={4} height="h-20" />
        ) : list.length === 0 ? (
          <EmptyState icon={<Building2 />} title="Klub topilmadi" description={admin ? "Filtrlarni o'zgartirib ko'ring." : "Sizga hali klub biriktirilmagan."} />
        ) : (
          <Card padding="none" className="overflow-hidden">
            <ul className="divide-y divide-border">
              {list.map((c) => (
                <li key={c.id} className="flex items-center gap-3.5 px-4 py-3.5 sm:px-5">
                  <ClubAvatar name={c.name} src={c.cover} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold text-ink">{c.name}</span>
                      <Tag size="xs" tone={c.club_type === "secret" ? "dark" : "outline"}>
                        {CLUB_TYPE_LABEL[c.club_type]}
                      </Tag>
                      {c.is_archived && (
                        <Tag size="xs" tone="warning">
                          Arxivda
                        </Tag>
                      )}
                      {!c.is_archived && c.platform_manager_id == null && (
                        <Tag size="xs" tone="danger">
                          Moderatorsiz
                        </Tag>
                      )}
                    </p>
                    <p className="mt-0.5 truncate text-[0.8125rem] text-muted">
                      {c.member_count} a&apos;zo · egasi @{c.owner_username ?? c.owner_id}
                      {c.platform_manager_username && ` · moderator @${c.platform_manager_username}`} · {formatDateShort(c.created_at)}
                    </p>
                    {c.opening_reason && <p className="mt-1 text-[0.8125rem] text-muted italic">Ochilish sababi: {c.opening_reason}</p>}
                  </div>
                  <RowMenu
                    label={`${c.name}: amallar`}
                    items={[
                      { label: "Klubni ochish", icon: <ExternalLink className="size-4" />, href: `/davra/${c.id}` },
                      ...(admin && !c.is_archived
                        ? [
                            {
                              label: "Moderator biriktirish",
                              icon: <UserCog className="size-4" />,
                              onSelect: () => {
                                setPick(c.platform_manager_id ? String(c.platform_manager_id) : "");
                                setAssigning(c);
                              },
                            },
                          ]
                        : []),
                      { type: "separator" as const },
                      c.is_archived
                        ? { label: "Arxivdan chiqarish", icon: <ArchiveRestore className="size-4" />, onSelect: () => act(() => api.staff.clubs.unarchive(c.id), "Klub arxivdan chiqarildi").catch(() => {}) }
                        : { label: "Arxivlash", icon: <Archive className="size-4" />, danger: true, onSelect: () => setArchiving(c) },
                    ]}
                  />
                </li>
              ))}
            </ul>
          </Card>
        )}
        {clubs.data && <Pagination className="mt-5" page={clubs.data.page} totalPages={clubs.data.total_pages} onChange={setPage} />}
      </div>

      <ConfirmModal
        open={archiving !== null}
        onClose={() => setArchiving(null)}
        title={`«${archiving?.name ?? ""}» arxivlansinmi?`}
        description="Klub katalogdan yashiriladi, a'zolar yozolmaydi. Arxivdan chiqarilganda oldingi moderatoriga (yoki eng kam yuklanganiga) qaytadi."
        confirmLabel="Arxivlash"
        danger
        onConfirm={() => act(() => api.staff.clubs.archive(archiving!.id), "Klub arxivlandi")}
      />

      <ConfirmModal
        open={assigning !== null}
        onClose={() => setAssigning(null)}
        title="Moderator biriktirish"
        description={`«${assigning?.name ?? ""}» klubiga javobgar platforma moderatori.`}
        confirmLabel="Biriktirish"
        canConfirm={pick !== "" && Number(pick) !== assigning?.platform_manager_id}
        onConfirm={() => act(() => api.staff.clubs.setManager(assigning!.id, Number(pick)), "Moderator biriktirildi")}
      >
        <Select
          label="Platforma moderatori"
          value={pick}
          onChange={(e) => setPick(e.target.value)}
          placeholder="Tanlang"
          options={(managers.data ?? []).map((m) => ({ value: String(m.manager_id), label: `@${m.username} · ${m.active_clubs} ta klub` }))}
        />
      </ConfirmModal>
    </>
  );
}
