"use client";

import { BellOff, Check, Settings } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Container, PageShell } from "@/components/layout";
import { ItemSkeleton } from "@/components/social/bits";
import { Alert, Button, EmptyState, Segmented, useToast } from "@/components/ui";
import { api, type NotificationCategory, type NotificationView } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { getParts } from "@/lib/format";
import { notifyNotificationsChanged } from "@/lib/social/events";
import { paths } from "@/lib/social/paths";
import { FollowRequests } from "./follow-requests";
import { NotificationItem } from "./notification-item";

type Tab = "all" | "unread" | "invites" | "mentions" | "events";

const TAB_CATEGORIES: Partial<Record<Tab, NotificationCategory[]>> = {
  invites: ["club_invite", "join_approval", "join_request"],
  mentions: ["mention", "reply"],
  events: ["event_reminder"],
};

/** Bugun / Kecha / Shu hafta / Oldinroq by Tashkent calendar day. */
function groupOf(iso: string, now: Date): string {
  const a = getParts(iso);
  const b = getParts(now);
  const days = Math.round((Date.UTC(b.year, b.month, b.day) - Date.UTC(a.year, a.month, a.day)) / 86_400_000);
  if (days <= 0) return "Bugun";
  if (days === 1) return "Kecha";
  if (days < 7) return "Shu hafta";
  return "Oldinroq";
}

/** 17 Bildirishnomalar (K-Notifications). */
export function NotificationsPage() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("all");
  const list = useQuery(() => api.notifications.list(), []);
  const [readIds, setReadIds] = useState<Set<number>>(new Set());
  const [allRead, setAllRead] = useState(false);
  const [marking, setMarking] = useState(false);

  const items = useMemo<NotificationView[]>(
    () => (list.data ?? []).map((n) => (allRead || readIds.has(n.id) ? { ...n, is_read: true } : n)),
    [list.data, readIds, allRead],
  );
  const unread = items.filter((n) => !n.is_read).length;

  const visible = items.filter((n) => {
    if (tab === "unread") return !n.is_read;
    const cats = TAB_CATEGORIES[tab];
    return cats ? cats.includes(n.category) : true;
  });

  const groups = useMemo(() => {
    const now = new Date();
    const map = new Map<string, NotificationView[]>();
    for (const n of visible) {
      const g = groupOf(n.created_at, now);
      map.set(g, [...(map.get(g) ?? []), n]);
    }
    return [...map.entries()];
  }, [visible]);

  async function markRead(id: number) {
    setReadIds((s) => new Set(s).add(id));
    try {
      await api.notifications.markRead(id);
      notifyNotificationsChanged();
    } catch {
      setReadIds((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      });
    }
  }

  async function markAll() {
    setMarking(true);
    try {
      await api.notifications.markAllRead();
      setAllRead(true);
      notifyNotificationsChanged();
    } catch {
      toast.error("Belgilab bo'lmadi", "Birozdan so'ng qayta urinib ko'ring.");
    } finally {
      setMarking(false);
    }
  }

  const tabs: { value: Tab; label: string }[] = [
    { value: "all", label: "Hammasi" },
    { value: "unread", label: unread ? `O'qilmagan · ${unread}` : "O'qilmagan" },
    { value: "invites", label: "Takliflar" },
    { value: "mentions", label: "Eslatib o'tishlar" },
    { value: "events", label: "Uchrashuvlar" },
  ];

  return (
    <PageShell>
      <Container width="narrow" className="pt-4 sm:pt-8">
        <h1 className="text-[2rem] leading-tight font-bold tracking-tight text-ink sm:text-[2.75rem]">Bildirishnomalar</h1>
        <p className="mt-2 text-[0.9375rem] text-muted sm:text-base">
          Spoyler himoyasi bu yerda ham ishlaydi: siz yetmagan bosqich matni yashirin keladi.
        </p>

        <FollowRequests />

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Segmented label="Bildirishnoma turi" options={tabs} value={tab} onChange={setTab} size="sm" className="min-w-0" />
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="white"
              size="sm"
              className="h-11 px-4 text-ink sm:px-5"
              leftIcon={<Check className="size-4" />}
              loading={marking}
              disabled={unread === 0}
              onClick={markAll}
            >
              Hammasi o&apos;qildi
            </Button>
            <Link
              href={paths.notificationSettings}
              aria-label="Bildirishnoma sozlamalari"
              title="Sozlamalar"
              className="inline-flex size-11 items-center justify-center rounded-full bg-surface text-ink shadow-card hover:bg-primary-soft hover:text-primary"
            >
              <Settings className="size-5" />
            </Link>
          </div>
        </div>

        {list.error && !list.data && (
          <Alert tone="error" title="Bildirishnomalar yuklanmadi" className="mt-6" action={<Button size="sm" variant="secondary" onClick={list.reload}>Qayta urinish</Button>}>
            Internet aloqasini tekshirib, qayta urinib ko&apos;ring.
          </Alert>
        )}

        <div className="mt-6 flex flex-col gap-3">
          {list.loading && !list.data && [0, 1, 2, 3].map((i) => <ItemSkeleton key={i} />)}
          {list.data &&
            groups.map(([label, rows]) => (
              <section key={label} aria-label={label} className="flex flex-col gap-3">
                <h2 className="mt-2 px-1 text-[0.9375rem] font-semibold text-text">{label}</h2>
                {rows.map((n) => (
                  <NotificationItem key={n.id} n={n} onRead={markRead} />
                ))}
              </section>
            ))}
          {list.data && visible.length === 0 && (
            <EmptyState
              icon={<BellOff />}
              title={tab === "unread" ? "Hammasi o'qilgan" : "Bildirishnoma yo'q"}
              description={
                tab === "all"
                  ? "Klubdagi takliflar, eslatib o'tishlar va uchrashuvlar shu yerda chiqadi."
                  : "Bu turdagi yangi bildirishnomalar paydo bo'lganda shu yerda ko'rasiz."
              }
            />
          )}
        </div>
      </Container>
    </PageShell>
  );
}
