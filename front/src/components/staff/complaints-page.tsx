"use client";

import { Ban, Check, ExternalLink, EyeOff, Flag, MessageSquareWarning, ShieldCheck, Trash2, UserX, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, Card, ConfirmModal, EmptyState, Pagination, Segmented, Tag, Textarea, useToast } from "@/components/ui";
import { UserAvatar } from "@/components/social/user-avatar";
import { api, type ComplaintCategory, type ComplaintFilter, type ComplaintObjectType, type GetComplaint } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { formatRelative } from "@/lib/format";
import { COMPLAINT_CATEGORY_LABEL, COMPLAINT_OBJECT_LABEL, COMPLAINT_STATUS, staffErrorMessage } from "@/lib/staff/labels";
import { useDebounced } from "@/lib/use-debounced";
import { FilterRow, FilterSearch, FilterSelect, ListSkeleton, LoadError, PAGE_SIZE, usePageFor, RowMenu, StaffHeading, StatTile } from "./staff-ui";

type Tab = "pending" | "escalated" | "closed" | "all";
type Action = "resolve" | "dismiss" | "remove" | "warn" | "suspend" | "ban";

const REMOVABLE: ComplaintObjectType[] = ["post", "comment", "review"];

/** Platform moderation queue: every complaint, with resolve / dismiss / remove / warn / suspend / ban (our design). */
export function ComplaintsPage() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("pending");
  const [type, setType] = useState<ComplaintObjectType | "">("");
  const [category, setCategory] = useState<ComplaintCategory | "">("");
  const [q, setQ] = useState("");
  // ?klub=<id>: complaints about one club and the posts in its threads.
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const club = params.get("klub") ?? "";
  const setClub = (v: string) => router.replace(v ? `${pathname}?klub=${v}` : pathname, { scroll: false });
  const search = useDebounced(q.trim());
  const [page, setPage] = usePageFor([club, tab, type, category, search].join("|"));
  const scope: ComplaintFilter = club ? { club_id: Number(club) } : {};
  const byTab: ComplaintFilter =
    tab === "pending" ? { status: "pending" } : tab === "escalated" ? { status: "pending", is_escalated: true } : tab === "closed" ? { status__in: ["reviewed", "dismissed"] } : {};
  const all = useQuery(
    () =>
      api.staff.complaints.list({
        ...scope,
        ...byTab,
        object_type: type || undefined,
        category: category || undefined,
        q: search || undefined,
        page,
        size: PAGE_SIZE,
      }),
    [club, tab, type, category, search, page],
  );
  // Counters ask only for the total (size 1).
  const startOfToday = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  const counts = useQuery(
    () =>
      Promise.all([
        api.staff.complaints.list({ ...scope, status: "pending", size: 1 }),
        api.staff.complaints.list({ ...scope, status: "pending", is_escalated: true, size: 1 }),
        api.staff.complaints.list({ ...scope, created_at__gte: startOfToday, size: 1 }),
      ]).then(([pending, escalated, today]) => ({ pending: pending.total_items, escalated: escalated.total_items, today: today.total_items })),
    [club],
  );
  const clubs = useQuery(() => api.staff.clubs.list({ is_archived: false, size: 200 }).then((r) => r.items), []);
  const [acting, setActing] = useState<{ complaint: GetComplaint; action: Action } | null>(null);
  const [message, setMessage] = useState("");

  const shown = all.data?.items ?? [];
  const clubName = clubs.data?.find((c) => String(c.id) === club)?.name;
  const reload = () => {
    all.reload();
    counts.reload();
  };

  async function run(c: GetComplaint, action: Action, text?: string) {
    const s = api.staff.complaints;
    try {
      if (action === "resolve") await s.resolve(c.id);
      if (action === "dismiss") await s.dismiss(c.id);
      if (action === "remove") await s.removeContent(c.id);
      if (action === "warn") await s.warn(c.id, text ?? "");
      if (action === "suspend") await s.suspend(c.id);
      if (action === "ban") await s.ban(c.id);
      const done: Record<Action, string> = {
        resolve: "Shikoyat yopildi",
        dismiss: "Shikoyat rad etildi",
        remove: "Kontent o'chirildi",
        warn: "Ogohlantirish yuborildi",
        suspend: "Foydalanuvchi to'xtatildi",
        ban: "Akkaunt o'chirildi",
      };
      toast.success(done[action], action === "warn" ? "Shikoyat ochiq qoladi: endi uni yoping yoki boshqa chora ko'ring." : undefined);
      reload();
    } catch (e) {
      toast.error("Bajarilmadi", staffErrorMessage(e));
      throw e;
    }
  }

  return (
    <>
      <StaffHeading
        title="Shikoyatlar"
        description="Butun platformadagi shikoyatlar. Klub moderatorlari platformaga yuborganlari belgilangan. Platforma moderatori faqat o'ziga biriktirilgan klublar shikoyatlarini hal qila oladi."
      />

      <div className="mt-6 grid grid-cols-3 gap-3">
        <StatTile label="Kutilmoqda" value={counts.data?.pending} tone={counts.data?.pending ? "warning" : "default"} />
        <StatTile label="Klublardan yuborilgan" value={counts.data?.escalated} />
        <StatTile label="Bugun kelgan" value={counts.data?.today} />
      </div>

      <Segmented
        className="mt-6"
        size="sm"
        label="Shikoyatlar holati"
        value={tab}
        onChange={setTab}
        options={[
          { value: "pending", label: "Kutilmoqda", count: counts.data?.pending },
          { value: "escalated", label: "Klublardan" },
          { value: "closed", label: "Hal qilingan" },
          { value: "all", label: "Hammasi" },
        ]}
      />

      <FilterRow>
        <FilterSearch value={q} onChange={setQ} label="Shikoyatlarni qidirish" placeholder="Izoh, shikoyatchi yoki ID" />
        <FilterSelect
          label="Obyekt turi"
          value={type}
          onChange={setType}
          options={[{ value: "", label: "Barcha obyektlar" }, ...Object.entries(COMPLAINT_OBJECT_LABEL).map(([value, label]) => ({ value: value as ComplaintObjectType, label }))]}
        />
        <FilterSelect
          label="Sabab"
          value={category}
          onChange={setCategory}
          options={[{ value: "", label: "Barcha sabablar" }, ...Object.entries(COMPLAINT_CATEGORY_LABEL).map(([value, label]) => ({ value: value as ComplaintCategory, label }))]}
        />
        <FilterSelect
          label="Klub"
          value={club}
          onChange={setClub}
          options={[
            { value: "", label: "Barcha klublar" },
            ...(clubs.data ?? []).map((c) => ({ value: String(c.id), label: c.name })),
            ...(club && !clubs.data?.some((c) => String(c.id) === club) ? [{ value: club, label: `Klub #${club}` }] : []),
          ]}
        />
      </FilterRow>
      {club && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-[0.875rem] text-muted">
          <Tag size="sm" tone="primary">
            {clubName ?? `Klub #${club}`}
            <button type="button" onClick={() => setClub("")} aria-label="Klub filtrini olib tashlash" className="-mr-1 ml-0.5 inline-flex size-5 items-center justify-center rounded-full hover:bg-primary/15">
              <X className="size-3" />
            </button>
          </Tag>
          klub va uning muhokamalaridagi xabarlar haqidagi shikoyatlar
        </p>
      )}

      <div className="mt-5">
        {all.error && !all.data ? (
          <LoadError error={all.error} onRetry={all.reload} />
        ) : !all.data || (all.loading && club !== "") ? (
          <ListSkeleton rows={3} height="h-44" />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck />}
            title={tab === "pending" ? "Navbat bo'sh" : "Hech narsa topilmadi"}
            description={tab === "pending" ? "Hozircha ko'rib chiqiladigan shikoyat yo'q." : "Filtrlarni o'zgartirib ko'ring."}
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {shown.map((c) => (
              <li key={c.id}>
                <ComplaintCard complaint={c} onAction={(action) => (action === "resolve" || action === "dismiss" ? run(c, action).catch(() => {}) : setActing({ complaint: c, action }))} />
              </li>
            ))}
          </ul>
        )}
        {all.data && <Pagination className="mt-5" page={all.data.page} totalPages={all.data.total_pages} onChange={setPage} />}
      </div>

      <ConfirmModal
        open={acting?.action === "remove"}
        onClose={() => setActing(null)}
        title="Kontentni o'chirasizmi?"
        description="Xabar, izoh yoki taqriz butunlay o'chiriladi va shikoyat yopiladi. Muallifga bildirishnoma boradi."
        confirmLabel="O'chirish"
        danger
        onConfirm={() => run(acting!.complaint, "remove")}
      />
      <ConfirmModal
        open={acting?.action === "warn"}
        onClose={() => {
          setActing(null);
          setMessage("");
        }}
        title="Ogohlantirish yuborish"
        description="Foydalanuvchi bu matnni bildirishnoma sifatida oladi. Shikoyat ochiq qoladi."
        confirmLabel="Yuborish"
        canConfirm={message.trim().length > 0}
        onConfirm={async () => {
          await run(acting!.complaint, "warn", message.trim());
          setMessage("");
        }}
      >
        <Textarea
          label="Xabar"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={500}
          showCount
          rows={4}
          placeholder="Masalan: Muhokamalarda reklama havolalarini joylash qoidalarga zid. Takrorlansa, akkauntingiz to'xtatiladi."
        />
      </ConfirmModal>
      <ConfirmModal
        open={acting?.action === "suspend"}
        onClose={() => setActing(null)}
        title="Foydalanuvchini to'xtatasizmi?"
        description="Akkaunt faol emas deb belgilanadi va shikoyat yopiladi. Keyin Foydalanuvchilar bo'limida qayta faollashtirish mumkin."
        confirmLabel="To'xtatish"
        danger
        onConfirm={() => run(acting!.complaint, "suspend")}
      />
      <ConfirmModal
        open={acting?.action === "ban"}
        onClose={() => setActing(null)}
        title="Akkauntni o'chirasizmi?"
        description="Bu eng qattiq chora: foydalanuvchi akkaunti o'chiriladi va shikoyat yopiladi. Odatda avval ogohlantirish yoki to'xtatish qo'llanadi."
        confirmLabel="Akkauntni o'chirish"
        danger
        onConfirm={() => run(acting!.complaint, "ban")}
      />
    </>
  );
}

function ComplaintCard({ complaint: c, onAction }: { complaint: GetComplaint; onAction(action: Action): void }) {
  const target = useQuery(() => api.staff.complaints.target(c), [c.id, c.object_type, c.object_id]);
  const st = COMPLAINT_STATUS[c.status];
  const t = target.data;
  const open = c.status === "pending";
  const canPunish = c.object_type !== "club" || t?.user_id != null;

  return (
    <Card padding="md" className="flex flex-col gap-4">
      <div className="flex items-start gap-3.5">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger">
          <Flag className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-ink">{COMPLAINT_CATEGORY_LABEL[c.category]}</h3>
            <Tag size="xs" tone="outline">
              {COMPLAINT_OBJECT_LABEL[c.object_type]} #{c.object_id}
            </Tag>
            <Tag size="xs" tone={st.tone}>
              {st.label}
            </Tag>
            {c.is_escalated && (
              <Tag size="xs" tone="violet">
                Klubdan yuborilgan
              </Tag>
            )}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
            <span>#{c.id}</span>·<span>@{c.reporter_username ?? c.reporter_id} shikoyat qildi</span>·<span>{formatRelative(c.created_at)}</span>
          </p>
        </div>
        {open && (
          <RowMenu
            label={`Shikoyat #${c.id}: boshqa choralar`}
            items={[
              ...(REMOVABLE.includes(c.object_type) ? [{ label: "Kontentni o'chirish", icon: <Trash2 className="size-4" />, onSelect: () => onAction("remove") }] : []),
              { label: "Ogohlantirish", icon: <MessageSquareWarning className="size-4" />, onSelect: () => onAction("warn"), disabled: !canPunish },
              { label: "To'xtatish", icon: <UserX className="size-4" />, onSelect: () => onAction("suspend"), disabled: !canPunish },
              { type: "separator" as const },
              { label: "Akkauntni o'chirish", icon: <Ban className="size-4" />, onSelect: () => onAction("ban"), danger: true, disabled: !canPunish },
            ]}
          />
        )}
      </div>

      {c.comment && <p className="text-[0.9375rem] leading-relaxed text-text">&ldquo;{c.comment}&rdquo;</p>}

      <div className="rounded-2xl bg-surface-muted p-4">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Shikoyat qilingan</p>
        {target.loading && !t ? (
          <div className="mt-2 h-10 animate-pulse rounded-xl bg-surface-sunken" />
        ) : t && (t.excerpt || t.username || t.club_name) ? (
          <div className="mt-2 flex flex-col gap-2">
            {t.excerpt && <p className="line-clamp-3 text-[0.9375rem] text-ink">{t.excerpt.replace(/\|\|/g, "")}</p>}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.8125rem] text-muted">
              {t.username && (
                <span className="flex items-center gap-1.5">
                  <UserAvatar userId={t.user_id} username={t.username} name={t.username} size="xs" />@{t.username}
                </span>
              )}
              {t.club_name && t.club_id && (
                <Link href={`/davra/${t.club_id}`} className="font-medium text-primary hover:underline">
                  {t.club_name}
                </Link>
              )}
              {t.href && (
                <Link href={t.href} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                  Ochish <ExternalLink className="size-3.5" aria-hidden />
                </Link>
              )}
            </div>
          </div>
        ) : (
          <p className="mt-2 flex items-center gap-2 text-[0.875rem] text-muted">
            <EyeOff className="size-4" aria-hidden />
            Kontent topilmadi yoki allaqachon o&apos;chirilgan.
          </p>
        )}
      </div>

      {open ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" leftIcon={<Check className="size-4" />} onClick={() => onAction("resolve")}>
            Ko&apos;rib chiqildi
          </Button>
          <Button size="sm" variant="secondary" leftIcon={<X className="size-4" />} onClick={() => onAction("dismiss")}>
            Rad etish
          </Button>
        </div>
      ) : (
        <p className="text-[0.8125rem] text-muted">
          {c.status === "dismissed" ? "Rad etdi" : "Hal qildi"}: @{c.resolved_by_username ?? "—"}
          {c.resolved_at && ` · ${formatRelative(c.resolved_at)}`}
        </p>
      )}
    </Card>
  );
}
