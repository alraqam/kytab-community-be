"use client";

import { ScrollText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Avatar, Card, EmptyState, Pagination } from "@/components/ui";
import { api, type AuditLogAction, type GetAuditLog } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { formatDateShort, formatTime } from "@/lib/format";
import { AUDIT_ACTION_LABEL, AUDIT_OBJECT_LABEL } from "@/lib/staff/labels";
import { FilterRow, FilterSelect, ListSkeleton, LoadError, PAGE_SIZE, usePageFor, StaffHeading } from "./staff-ui";
import { RequireRole } from "./staff-shell";

/** Audit log (admin only): every staff action with who, what and when (our design). */
export function AuditPage() {
  return (
    <RequireRole need="admin">
      <Audit />
    </RequireRole>
  );
}

function objectHref(e: GetAuditLog): string | null {
  if (e.object_type === "club") return `/davra/${e.object_id}`;
  if (e.object_type === "user") return `/profil/${e.object_id}`;
  return null;
}

function Audit() {
  const [action, setAction] = useState<AuditLogAction | "">("");
  const [objectType, setObjectType] = useState("");
  const [actor, setActor] = useState("");
  const [page, setPage] = usePageFor([action, objectType, actor].join("|"));
  const log = useQuery(
    () => api.staff.audit.list({ action: action || undefined, object_type: objectType || undefined, actor_id: actor ? Number(actor) : undefined, page, size: PAGE_SIZE }),
    [action, objectType, actor, page],
  );
  const staff = useQuery(
    () =>
      Promise.all([api.staff.users.list({ role: "admin", size: 200 }), api.staff.users.list({ role: "moderator", size: 200 })]).then(([admins, moderators]) => [
        ...admins.items,
        ...moderators.items,
      ]),
    [],
  );

  // Group by day for scanning.
  const groups: { day: string; items: GetAuditLog[] }[] = [];
  for (const e of log.data?.items ?? []) {
    const day = formatDateShort(e.created_at);
    const last = groups.at(-1);
    if (last?.day === day) last.items.push(e);
    else groups.push({ day, items: [e] });
  }

  return (
    <>
      <StaffHeading title="Audit jurnali" description="Xodimlarning har bir amali yoziladi: kim, nima qildi va qachon. Jurnalni tahrirlab yoki o'chirib bo'lmaydi." />
      <FilterRow>
        <FilterSelect
          label="Amal"
          value={action}
          onChange={setAction}
          options={[{ value: "", label: "Barcha amallar" }, ...(Object.entries(AUDIT_ACTION_LABEL) as [AuditLogAction, string][]).map(([value, label]) => ({ value, label }))]}
        />
        <FilterSelect
          label="Obyekt"
          value={objectType}
          onChange={setObjectType}
          options={[{ value: "", label: "Barcha obyektlar" }, ...Object.entries(AUDIT_OBJECT_LABEL).map(([value, label]) => ({ value, label }))]}
        />
        <FilterSelect
          label="Xodim"
          value={actor}
          onChange={setActor}
          options={[{ value: "", label: "Barcha xodimlar" }, ...(staff.data ?? []).map((u) => ({ value: String(u.id), label: `@${u.username}` }))]}
        />
      </FilterRow>

      <div className="mt-5">
        {log.error && !log.data ? (
          <LoadError error={log.error} onRetry={log.reload} />
        ) : !log.data ? (
          <ListSkeleton rows={4} height="h-16" />
        ) : groups.length === 0 ? (
          <EmptyState icon={<ScrollText />} title="Yozuv yo'q" description="Tanlangan filtrlar bo'yicha amal topilmadi." />
        ) : (
          <div className="flex flex-col gap-5">
            {groups.map((g) => (
              <section key={g.day} aria-label={g.day}>
                <h3 className="mb-2 px-1 text-xs font-semibold tracking-wide text-muted uppercase">{g.day}</h3>
                <Card padding="none" className="overflow-hidden">
                  <ul className="divide-y divide-border">
                    {g.items.map((e) => {
                      const href = objectHref(e);
                      const obj = `${AUDIT_OBJECT_LABEL[e.object_type] ?? e.object_type} #${e.object_id}`;
                      return (
                        <li key={e.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                          <Avatar name={e.actor_username ?? "?"} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="text-[0.9375rem] text-ink">
                              <span className="font-semibold">@{e.actor_username ?? "tizim"}</span> · {AUDIT_ACTION_LABEL[e.action] ?? e.action}
                            </p>
                            <p className="mt-0.5 text-[0.8125rem] text-muted">
                              {href ? (
                                <Link href={href} className="font-medium text-primary hover:underline">
                                  {obj}
                                </Link>
                              ) : (
                                obj
                              )}
                              {e.details && <> · {e.details}</>}
                            </p>
                          </div>
                          <time dateTime={e.created_at} className="shrink-0 text-[0.8125rem] text-muted tabular-nums">
                            {formatTime(e.created_at)}
                          </time>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              </section>
            ))}
          </div>
        )}
        {log.data && <Pagination className="mt-5" page={log.data.page} totalPages={log.data.total_pages} onChange={setPage} />}
      </div>
    </>
  );
}
