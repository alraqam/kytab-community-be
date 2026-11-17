"use client";

import { ArrowRight, Building2, Flag, Megaphone } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Card, CardHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { isAdmin, ROLE_LABEL } from "@/lib/auth/roles";
import { useSession } from "@/lib/auth/session";
import { formatNumber } from "@/lib/format";
import { MonthBars } from "./month-bars";
import { StaffHeading, StatTile } from "./staff-ui";

const n = (v: number | undefined) => (v === undefined ? undefined : formatNumber(v));

/** Staff home: platform numbers, monthly charts, and what needs attention now (our design). */
export function OverviewPage() {
  const { user } = useSession();
  const admin = isAdmin(user?.role);
  const users = useQuery(() => api.staff.analytics.users(), []);
  const clubs = useQuery(() => api.staff.analytics.clubs(), []);
  // Counters ask only for the total (size 1).
  const complaints = useQuery(
    () =>
      Promise.all([api.staff.complaints.list({ status: "pending", size: 1 }), api.staff.complaints.list({ status: "pending", is_escalated: true, size: 1 })]).then(
        ([pending, escalated]) => ({ pending: pending.total_items, escalated: escalated.total_items }),
      ),
    [],
  );
  const myClubs = useQuery(() => (admin ? Promise.resolve([]) : api.staff.clubs.assigned()), [admin]);
  // Admins: active clubs without a platform moderator (only the total is needed).
  const unassignedCount = useQuery(
    () => (admin ? api.staff.clubs.list({ is_archived: false, platform_manager_id__isnull: true, size: 1 }).then((r) => r.total_items) : Promise.resolve(0)),
    [admin],
  );
  const drafts = useQuery(() => api.staff.announcements.list({ is_published: false }), []);

  const u = users.data;
  const c = clubs.data;
  const unassigned = unassignedCount.data ?? 0;

  return (
    <>
      <StaffHeading title="Umumiy ko'rinish" description={`Xush kelibsiz, @${user?.username}. Siz — ${user ? ROLE_LABEL[user.role].toLowerCase() : ""}.`} />

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <AttentionCard
          href="/admin/shikoyatlar"
          icon={<Flag className="size-4" />}
          tone="danger"
          value={complaints.data?.pending}
          label="ochiq shikoyat"
          hint={complaints.data?.escalated ? `${complaints.data.escalated} tasi klublardan yuborilgan` : "Navbatni ko'rish"}
        />
        <AttentionCard
          href="/admin/klublar"
          icon={<Building2 className="size-4" />}
          tone="primary"
          value={admin ? unassigned : myClubs.data?.length}
          label={admin ? "moderatorsiz klub" : "menga biriktirilgan klub"}
          hint={admin ? "Moderator biriktirish" : "Klublar ro'yxati"}
        />
        <AttentionCard href="/admin/elonlar" icon={<Megaphone className="size-4" />} tone="violet" value={drafts.data?.length} label="qoralama e'lon" hint="E'lonlarni boshqarish" />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Foydalanuvchilar" value={n(u?.total_users)} hint={u ? `${formatNumber(u.verified_users)} tasdiqlangan` : undefined} />
        <StatTile label="Haftalik faol" value={n(u?.weekly_active_users)} hint={u ? `oylik: ${formatNumber(u.monthly_active_users)}` : undefined} />
        <StatTile label="Faol klublar" value={n(c?.active_clubs)} hint={c ? `${c.archived_clubs} arxivda` : undefined} />
        <StatTile label="A'zoliklar" value={n(c?.total_memberships)} hint={c && c.active_clubs ? `klubda o'rtacha ${Math.round(c.total_memberships / Math.max(1, c.total_clubs))}` : undefined} />
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-2">
        <Card padding="md">
          <CardHeader title="Ro'yxatdan o'tishlar" description="So'nggi 6 oy, oyma-oy" />
          <div>
            {u ? <MonthBars data={u.signups_by_month.map((m) => ({ month: m.month, count: m.signups }))} label="Oylik ro'yxatdan o'tishlar" unit="Yangi foydalanuvchilar" /> : <ChartSkeleton />}
          </div>
        </Card>
        <Card padding="md">
          <CardHeader title="Yangi klublar" description="So'nggi 6 oy, oyma-oy" />
          <div>{c ? <MonthBars data={c.clubs_created_by_month} label="Oylik yaratilgan klublar" unit="Yangi klublar" /> : <ChartSkeleton />}</div>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <Card padding="md">
          <CardHeader title="Xodimlar" />
          <Breakdown
            rows={
              u
                ? [
                    { label: "Administratorlar", value: u.admin_count },
                    { label: "Platforma moderatorlari", value: u.moderator_count },
                    { label: "Kutubxonachilar", value: u.librarian_count },
                  ]
                : null
            }
          />
        </Card>
        <Card padding="md">
          <CardHeader title="Klub turlari" />
          <Breakdown
            rows={
              c
                ? [
                    { label: "Ochiq", value: c.public_clubs },
                    { label: "Yopiq", value: c.private_clubs },
                    { label: "Maxfiy", value: c.secret_clubs },
                  ]
                : null
            }
          />
        </Card>
      </div>
    </>
  );
}

function AttentionCard({ href, icon, tone, value, label, hint }: { href: string; icon: ReactNode; tone: "danger" | "primary" | "violet"; value?: number; label: string; hint: string }) {
  const toneCls = tone === "danger" ? "bg-danger-soft text-danger" : tone === "violet" ? "bg-violet-soft text-violet" : "bg-primary-soft text-primary";
  return (
    <Link href={href} className="group rounded-card bg-surface p-5 shadow-card transition-shadow hover:shadow-pop focus-visible:ring-4 focus-visible:ring-[var(--c-focus)] focus-visible:outline-none">
      <span className={`inline-flex size-9 items-center justify-center rounded-full ${toneCls}`} aria-hidden>
        {icon}
      </span>
      <p className="mt-3 text-[1.75rem] leading-none font-bold text-ink tabular-nums">{value ?? "…"}</p>
      <p className="mt-1 text-[0.9375rem] font-medium text-ink">{label}</p>
      <p className="mt-2 flex items-center gap-1 text-[0.8125rem] text-primary">
        {hint}
        <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </p>
    </Link>
  );
}

function Breakdown({ rows }: { rows: { label: string; value: number }[] | null }) {
  if (!rows) return <div className="h-24 animate-pulse rounded-xl bg-surface-muted" />;
  const total = Math.max(1, rows.reduce((a, r) => a + r.value, 0));
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between text-[0.9375rem]">
            <span className="text-text">{r.label}</span>
            <span className="font-semibold text-ink tabular-nums">{r.value}</span>
          </div>
          <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-surface-muted" aria-hidden>
            <span className="block h-full rounded-full bg-primary" style={{ width: `${(r.value / total) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function ChartSkeleton() {
  return <div className="h-[164px] animate-pulse rounded-xl bg-surface-muted" />;
}
