"use client";

import Link from "next/link";
import { useState } from "react";
import { Avatar, Button, Card, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import type { FollowRequest } from "@/lib/api/types";
import { useQuery } from "@/lib/api/use-query";
import { formatRelative } from "@/lib/format";
import { paths } from "@/lib/social/paths";

/** "Kuzatish so'rovlari": people waiting for the user's approval. Hidden when there are none. */
export function FollowRequests() {
  const requests = useQuery(() => api.social.requests(), []);
  const list = requests.data ?? [];
  if (!list.length) return null;
  return (
    <Card id="sorovlar" padding="none" className="mt-6 scroll-mt-24">
      <h2 className="px-5 pt-5 text-lg font-semibold text-ink sm:px-6">
        Kuzatish so&apos;rovlari <span className="text-muted">· {list.length}</span>
      </h2>
      <ul className="mt-2 divide-y divide-border">
        {list.map((r) => (
          <RequestRow key={r.id} request={r} onDone={requests.reload} />
        ))}
      </ul>
    </Card>
  );
}

function RequestRow({ request: r, onDone }: { request: FollowRequest; onDone(): void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<null | "approve" | "decline">(null);
  const name = r.fullname || r.username || "Kitobxon";
  const href = paths.profile({ id: r.user_id, username: r.username });

  async function act(kind: "approve" | "decline") {
    setBusy(kind);
    try {
      if (kind === "approve") await api.social.approveRequest(r.id);
      else await api.social.declineRequest(r.id);
      toast.success(kind === "approve" ? `${name} endi sizni kuzatadi` : "So'rov rad etildi");
      onDone();
    } catch {
      toast.error("Bajarib bo'lmadi. Qayta urinib ko'ring.");
      setBusy(null);
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-4 sm:flex-nowrap sm:px-6">
      <Link href={href} className="shrink-0">
        <Avatar name={name} size="md" />
      </Link>
      <div className="min-w-0 flex-1">
        <p className="text-[0.9375rem] text-ink">
          <Link href={href} className="font-semibold hover:text-primary">
            {name}
          </Link>{" "}
          sizni kuzatmoqchi
        </p>
        <p className="text-[0.8125rem] text-muted">
          {r.username ? `@${r.username} · ` : ""}
          {formatRelative(r.created_at)}
        </p>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" loading={busy === "decline"} disabled={!!busy} onClick={() => act("decline")}>
          Rad etish
        </Button>
        <Button size="sm" loading={busy === "approve"} disabled={!!busy} onClick={() => act("approve")}>
          Tasdiqlash
        </Button>
      </div>
    </li>
  );
}
