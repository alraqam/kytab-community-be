"use client";

import { Ban, ExternalLink, ShieldPlus, UserCheck, UserX, Users } from "lucide-react";
import { useState } from "react";
import { Avatar, Card, ConfirmModal, EmptyState, Pagination, RadioCards, Tag, useToast } from "@/components/ui";
import { api, type GetAdminUser, type UserRole } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { isAdmin, ROLE_LABEL } from "@/lib/auth/roles";
import { useSession } from "@/lib/auth/session";
import { formatDateShort } from "@/lib/format";
import { paths } from "@/lib/social/paths";
import { ROLE_OPTIONS, staffErrorMessage } from "@/lib/staff/labels";
import { useDebounced } from "@/lib/use-debounced";
import { FilterRow, FilterSearch, FilterSelect, ListSkeleton, LoadError, PAGE_SIZE, usePageFor, RowMenu, StaffHeading } from "./staff-ui";

type StatusFilter = "" | "active" | "suspended";

const ROLE_TONE: Record<UserRole, "neutral" | "violet" | "primary" | "success"> = {
  user: "neutral",
  admin: "violet",
  moderator: "primary",
  librarian: "success",
};

const ROLE_HINT: Record<UserRole, string> = {
  user: "Oddiy kitobxon, xodim huquqlarisiz.",
  moderator: "Shikoyatlar, biriktirilgan klublar, foydalanuvchilarni to'xtatish va e'lonlar.",
  librarian: "Takliflar navbati va katalogni tahrirlash.",
  admin: "Hamma narsa: rollar, bayroqlar, audit jurnali.",
};

/** User lookup for staff: suspend / reactivate; admins also change roles and delete accounts. */
export function UsersPage() {
  const { user: me } = useSession();
  const admin = isAdmin(me?.role);
  const toast = useToast();
  const [q, setQ] = useState("");
  const [role, setRole] = useState<UserRole | "">("");
  const [status, setStatus] = useState<StatusFilter>("");
  const search = useDebounced(q.trim());
  const [page, setPage] = usePageFor([search, role, status].join("|"));
  const users = useQuery(
    () => api.staff.users.list({ q: search || undefined, role: role || undefined, is_active: status === "" ? undefined : status === "active", page, size: PAGE_SIZE }),
    [search, role, status, page],
  );
  const [roleFor, setRoleFor] = useState<GetAdminUser | null>(null);
  const [newRole, setNewRole] = useState<UserRole>("user");
  const [confirm, setConfirm] = useState<{ user: GetAdminUser; kind: "suspend" | "activate" | "delete" } | null>(null);

  const list = users.data?.items ?? [];

  async function act(fn: () => Promise<void>, done: string) {
    try {
      await fn();
      toast.success(done);
      users.reload();
    } catch (e) {
      toast.error("Bajarilmadi", staffErrorMessage(e));
      throw e;
    }
  }

  return (
    <>
      <StaffHeading
        title="Foydalanuvchilar"
        description={
          admin
            ? "Akkauntlarni qidiring, to'xtating, rolini o'zgartiring. Platforma moderatorini faqat shu yerda tayinlash mumkin."
            : "Akkauntlarni qidiring va qoidabuzarlarni to'xtating. Xodimlar akkauntiga chora qo'llab bo'lmaydi."
        }
      />

      <FilterRow>
        <FilterSearch value={q} onChange={setQ} label="Foydalanuvchini qidirish" placeholder="@username, email yoki ID" />
        <FilterSelect label="Rol" value={role} onChange={setRole} options={[{ value: "", label: "Barcha rollar" }, ...ROLE_OPTIONS]} />
        <FilterSelect
          label="Holat"
          value={status}
          onChange={setStatus}
          options={[
            { value: "", label: "Har qanday holat" },
            { value: "active", label: "Faol" },
            { value: "suspended", label: "To'xtatilgan" },
          ]}
        />
      </FilterRow>

      <div className="mt-5">
        {users.error && !users.data ? (
          <LoadError error={users.error} onRetry={users.reload} />
        ) : !users.data ? (
          <ListSkeleton rows={5} height="h-20" />
        ) : list.length === 0 ? (
          <EmptyState icon={<Users />} title="Hech kim topilmadi" description="Qidiruv yoki filtrlarni o'zgartirib ko'ring." />
        ) : (
          <Card padding="none" className="overflow-hidden">
            <p className="border-b border-border px-5 py-3 text-[0.8125rem] text-muted">{users.data.total_items} ta akkaunt</p>
            <ul className="divide-y divide-border">
              {list.map((u) => {
                const self = u.id === me?.id;
                const staffTarget = u.role !== "user";
                const canSuspend = !self && !u.is_deleted && (admin || !staffTarget);
                return (
                  <li key={u.id} className="flex items-center gap-3.5 px-4 py-3.5 sm:px-5">
                    <Avatar name={u.fullname || u.username} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold text-ink">@{u.username}</span>
                        {u.role !== "user" && (
                          <Tag size="xs" tone={ROLE_TONE[u.role]}>
                            {ROLE_LABEL[u.role]}
                          </Tag>
                        )}
                        {u.is_deleted ? (
                          <Tag size="xs" tone="danger">
                            O&apos;chirilgan
                          </Tag>
                        ) : (
                          !u.is_active && (
                            <Tag size="xs" tone="warning">
                              To&apos;xtatilgan
                            </Tag>
                          )
                        )}
                        {!u.is_verified && (
                          <Tag size="xs" tone="outline">
                            Tasdiqlanmagan
                          </Tag>
                        )}
                        {self && (
                          <Tag size="xs" tone="primary">
                            Siz
                          </Tag>
                        )}
                      </p>
                      <p className="mt-0.5 truncate text-[0.8125rem] text-muted">
                        {u.fullname ? `${u.fullname} · ` : ""}{u.email} · #{u.id}
                        {u.created_at && ` · ${formatDateShort(u.created_at)} dan`}
                      </p>
                    </div>
                    <RowMenu
                      label={`@${u.username}: amallar`}
                      items={[
                        { label: "Profilni ochish", icon: <ExternalLink className="size-4" />, href: paths.profile({ id: u.id, username: u.username }) },
                        ...(admin
                          ? [
                              {
                                label: "Rolni o'zgartirish",
                                icon: <ShieldPlus className="size-4" />,
                                disabled: self || u.is_deleted,
                                onSelect: () => {
                                  setNewRole(u.role);
                                  setRoleFor(u);
                                },
                              },
                            ]
                          : []),
                        u.is_active
                          ? { label: "To'xtatish", icon: <UserX className="size-4" />, disabled: !canSuspend, onSelect: () => setConfirm({ user: u, kind: "suspend" }) }
                          : { label: "Faollashtirish", icon: <UserCheck className="size-4" />, disabled: !canSuspend, onSelect: () => setConfirm({ user: u, kind: "activate" }) },
                        ...(admin
                          ? [
                              { type: "separator" as const },
                              { label: "Akkauntni o'chirish", icon: <Ban className="size-4" />, danger: true, disabled: self || u.is_deleted, onSelect: () => setConfirm({ user: u, kind: "delete" }) },
                            ]
                          : []),
                      ]}
                    />
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
        {users.data && <Pagination className="mt-5" page={users.data.page} totalPages={users.data.total_pages} onChange={setPage} />}
      </div>

      <ConfirmModal
        open={roleFor !== null}
        onClose={() => setRoleFor(null)}
        title={`@${roleFor?.username ?? ""} roli`}
        description="Yangi rol darhol kuchga kiradi. Moderator tayinlansa, unga yangi klublar avtomatik biriktira boshlanadi."
        confirmLabel="Saqlash"
        canConfirm={!!roleFor && newRole !== roleFor.role}
        onConfirm={() => act(() => api.staff.users.setRole(roleFor!.id, newRole), "Rol o'zgartirildi")}
      >
        <RadioCards
          label="Rol"
          value={newRole}
          onChange={(v) => setNewRole(v as UserRole)}
          options={ROLE_OPTIONS.map((o) => ({ value: o.value, label: o.label, description: ROLE_HINT[o.value] }))}
        />
      </ConfirmModal>

      <ConfirmModal
        open={confirm?.kind === "suspend"}
        onClose={() => setConfirm(null)}
        title={`@${confirm?.user.username ?? ""} to'xtatilsinmi?`}
        description="Akkaunt faol emas deb belgilanadi. Istalgan vaqtda qayta faollashtirish mumkin."
        confirmLabel="To'xtatish"
        danger
        onConfirm={() => act(() => api.staff.users.setActive(confirm!.user.id, false), "Akkaunt to'xtatildi")}
      />
      <ConfirmModal
        open={confirm?.kind === "activate"}
        onClose={() => setConfirm(null)}
        title={`@${confirm?.user.username ?? ""} qayta faollashtirilsinmi?`}
        confirmLabel="Faollashtirish"
        onConfirm={() => act(() => api.staff.users.setActive(confirm!.user.id, true), "Akkaunt faollashtirildi")}
      />
      <ConfirmModal
        open={confirm?.kind === "delete"}
        onClose={() => setConfirm(null)}
        title={`@${confirm?.user.username ?? ""} akkaunti o'chirilsinmi?`}
        description="Akkaunt butunlay o'chiriladi. Bu amalni ortga qaytarib bo'lmaydi."
        confirmLabel="O'chirish"
        danger
        onConfirm={() => act(() => api.staff.users.remove(confirm!.user.id), "Akkaunt o'chirildi")}
      />
    </>
  );
}
