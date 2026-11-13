"use client";

import { Lock, UserRoundX, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BackLink, Container, PageShell } from "@/components/layout";
import { Alert, Avatar, Button, Card, EmptyState } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { FollowUser } from "@/lib/api/types";
import { useQuery } from "@/lib/api/use-query";
import { useSession } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { paths } from "@/lib/social/paths";
import { FollowButton } from "./follow-button";

type Kind = "followers" | "following";

/** "Kuzatuvchilar" / "Kuzatilayotganlar" of a profile (ours). */
export function FollowListPage({ handle, kind }: { handle: string; kind: Kind }) {
  const name = decodeURIComponent(handle);
  const resolved = useQuery(() => api.social.resolveUser(name), [name]);
  const userId = resolved.data;
  const profile = useQuery(() => (userId ? api.profile.get(userId) : Promise.resolve(null)), [userId]);
  const list = useQuery(
    () => (userId ? (kind === "followers" ? api.social.followers(userId) : api.social.following(userId)) : Promise.resolve([])),
    [userId, kind],
  );
  const display = profile.data?.fullname || profile.data?.username || name;
  const forbidden = list.error instanceof ApiError && list.error.status === 403;
  const missing = resolved.error instanceof ApiError && resolved.error.status === 404;

  return (
    <PageShell>
      <Container width="narrow" className="pt-4 sm:pt-6">
        <BackLink href={`/profil/${handle}`}>{display}</BackLink>
        <h1 className="mt-6 text-3xl font-bold tracking-tight text-ink sm:text-5xl">{kind === "followers" ? "Kuzatuvchilar" : "Kuzatilayotganlar"}</h1>
        <TabLinks handle={handle} kind={kind} />

        <div className="mt-6">
          {missing ? (
            <EmptyState icon={<UserRoundX />} title="Foydalanuvchi topilmadi" />
          ) : forbidden ? (
            <EmptyState icon={<Lock />} title="Ro'yxat yopiq" description="Bu profil faqat kuzatuvchilarga yoki faqat egasiga ochiq." />
          ) : (list.error || resolved.error) && !list.data ? (
            <Alert tone="error" action={<Button size="sm" variant="outline" onClick={list.reload}>Qayta urinish</Button>}>
              Ro&apos;yxatni yuklab bo&apos;lmadi.
            </Alert>
          ) : !list.data || (userId === undefined && resolved.loading) ? (
            <div className="h-48 animate-pulse rounded-card bg-surface shadow-card" aria-hidden />
          ) : list.data.length === 0 ? (
            <EmptyState icon={<Users />} title={kind === "followers" ? "Hali kuzatuvchi yo'q" : "Hali hech kimni kuzatmayapti"} />
          ) : (
            <Card padding="none">
              <ul className="divide-y divide-border">
                {list.data.map((u) => (
                  <PersonRow key={u.user_id} person={u} />
                ))}
              </ul>
            </Card>
          )}
        </div>
      </Container>
    </PageShell>
  );
}

/** Pill tabs like <Segmented>, but links, so each list has its own URL. */
function TabLinks({ handle, kind }: { handle: string; kind: Kind }) {
  const tabs = [
    { kind: "followers" as Kind, href: paths.followers(handle), label: "Kuzatuvchilar" },
    { kind: "following" as Kind, href: paths.following(handle), label: "Kuzatmoqda" },
  ];
  return (
    <nav aria-label="Ro'yxatlar" className="mt-6 inline-flex gap-1 rounded-full bg-surface p-1.5 shadow-card">
      {tabs.map((t) => (
        <Link
          key={t.kind}
          href={t.href}
          replace
          aria-current={t.kind === kind ? "page" : undefined}
          className={cn(
            "inline-flex h-10 items-center rounded-full px-5 text-[0.9375rem] font-semibold transition-colors",
            t.kind === kind ? "bg-primary-soft text-primary" : "text-ink hover:bg-surface-muted",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

function PersonRow({ person }: { person: FollowUser }) {
  const { user } = useSession();
  const [state, setState] = useState(person.follow_state);
  const self = user?.id === person.user_id;
  const name = person.fullname || person.username || "Kitobxon";
  const href = paths.profile({ id: person.user_id, username: person.username });

  return (
    <li className="flex items-center gap-3 px-4 py-4 sm:px-6">
      <Link href={href} className="shrink-0">
        <Avatar name={name} size="md" />
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={href} className="block truncate font-semibold text-ink hover:text-primary">
          {name}
        </Link>
        <p className="truncate text-sm text-muted">{[person.username ? `@${person.username}` : null, person.bio].filter(Boolean).join(" · ")}</p>
      </div>
      {!self && <FollowButton userId={person.user_id} name={name} state={state} onChange={setState} size="sm" />}
    </li>
  );
}
