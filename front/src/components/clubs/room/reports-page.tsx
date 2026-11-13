"use client";

import { ArrowUpRight, Flag, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button, Card, EmptyState, Modal, Segmented, Tag, useToast } from "@/components/ui";
import { api, type ComplaintObjectType, type ComplaintStatus, type GetClubComplaint } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { usePeople } from "@/lib/clubs/people";
import { formatRelative } from "@/lib/format";
import { ManageShell } from "./manage-shell";
import { COMPLAINT_CATEGORY_LABEL } from "./report-modal";
import { useClubRoom } from "./room-provider";
import { UserAvatar } from "@/components/social/user-avatar";

const OBJECT_LABEL: Record<ComplaintObjectType, string> = {
  post: "Xabar",
  comment: "Izoh",
  review: "Taqriz",
  club: "Klub",
  user: "Foydalanuvchi",
};

const STATUS_TAG: Record<ComplaintStatus, { label: string; tone: "warning" | "success" | "neutral" }> = {
  pending: { label: "Ko'rib chiqilmoqda", tone: "warning" },
  reviewed: { label: "Ko'rib chiqilgan", tone: "success" },
  dismissed: { label: "Rad etilgan", tone: "neutral" },
};

type Filter = "open" | "escalated" | "all";

/** Club reports for owner/moderators, with escalation to platform moderation (our design). */
export function ReportsPage() {
  return (
    <ManageShell>
      <Reports />
    </ManageShell>
  );
}

function Reports() {
  const room = useClubRoom();
  const toast = useToast();
  const complaints = useQuery(() => api.clubAdmin.complaints(room.clubId), [room.clubId]);
  const summary = useQuery(() => api.clubAdmin.moderationSummary(room.clubId).catch(() => null), [room.clubId]);
  const list = complaints.data ?? [];
  const name = usePeople(list.map((c) => c.reporter_id));
  const [filter, setFilter] = useState<Filter>("open");
  const [escalating, setEscalating] = useState<GetClubComplaint | null>(null);
  const [busy, setBusy] = useState(false);

  const shown = list.filter((c) => (filter === "open" ? c.status === "pending" && !c.is_escalated : filter === "escalated" ? c.is_escalated : true));

  async function escalate() {
    if (!escalating) return;
    setBusy(true);
    try {
      await api.clubAdmin.escalate(room.clubId, escalating.id);
      toast.success("Platforma moderatorlariga yuborildi");
      setEscalating(null);
      complaints.reload();
      summary.reload();
    } catch (e) {
      toast.error("Yuborilmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const stats = [
    { label: "ochiq shikoyat", value: summary.data?.pending_complaints },
    { label: "jami shikoyat", value: summary.data?.total_complaints },
    { label: "qo'shilish so'rovi", value: summary.data?.pending_join_requests },
  ];

  return (
    <>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-ink sm:text-5xl">Shikoyatlar</h1>
          <p className="mt-2 max-w-xl text-[0.9375rem] text-muted">
            A&apos;zolar klubdagi xabarlar va foydalanuvchilar ustidan yuborgan shikoyatlar. Jiddiy holatlarni platforma moderatorlariga yuboring.
          </p>
        </div>
        <div className="flex gap-2.5">
          {stats.map((s) => (
            <div key={s.label} className="rounded-2xl bg-surface px-4 py-2.5 text-center shadow-card">
              <p className="text-xl font-bold text-ink">{s.value ?? "…"}</p>
              <p className="text-xs text-muted">{s.label}</p>
            </div>
          ))}
        </div>
      </div>

      <Segmented
        className="mt-6"
        size="sm"
        label="Shikoyatlarni saralash"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "open", label: "Ochiq" },
          { value: "escalated", label: "Platformaga yuborilgan" },
          { value: "all", label: "Hammasi", count: list.length },
        ]}
      />

      <ul className="mt-5 flex flex-col gap-3">
        {complaints.loading && !complaints.data
          ? Array.from({ length: 2 }, (_, i) => <li key={i} className="h-32 animate-pulse rounded-card bg-surface shadow-card" />)
          : shown.map((c) => {
              const st = STATUS_TAG[c.status];
              return (
                <li key={c.id}>
                  <Card padding="md" className="flex flex-col gap-4 sm:flex-row sm:items-start">
                    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger">
                      <Flag className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-semibold text-ink">{COMPLAINT_CATEGORY_LABEL[c.category]}</h2>
                        <Tag size="xs" tone="outline">
                          {OBJECT_LABEL[c.object_type]} #{c.object_id}
                        </Tag>
                        <Tag size="xs" tone={st.tone}>
                          {st.label}
                        </Tag>
                        {c.is_escalated && (
                          <Tag size="xs" tone="violet">
                            Platformada
                          </Tag>
                        )}
                      </div>
                      {c.comment && <p className="mt-2 text-[0.9375rem] leading-relaxed text-text">{c.comment}</p>}
                      <p className="mt-3 flex items-center gap-2 text-xs text-muted">
                        <UserAvatar userId={c.reporter_id} username={c.reporter_username} name={name(c.reporter_id, c.reporter_username)} size="xs" />
                        {name(c.reporter_id, c.reporter_username)} · {formatRelative(c.created_at)}
                      </p>
                    </div>
                    {!c.is_escalated && c.status === "pending" && (
                      <Button variant="soft" size="sm" leftIcon={<ArrowUpRight className="size-4" />} onClick={() => setEscalating(c)} className="self-start">
                        Platformaga yuborish
                      </Button>
                    )}
                  </Card>
                </li>
              );
            })}
      </ul>
      {complaints.data && shown.length === 0 && (
        <EmptyState
          icon={<ShieldCheck />}
          title={filter === "open" ? "Ochiq shikoyat yo'q" : "Bu yerda hech narsa yo'q"}
          description="Xabarni o'chirish yoki a'zoni chiqarish kerak bo'lsa, buni muhokamada yoki A'zolar bo'limida qiling."
        />
      )}

      <Modal
        open={escalating !== null}
        onClose={() => setEscalating(null)}
        size="sm"
        title="Platforma moderatorlariga yuborasizmi?"
        description="Ular shikoyatni ko'rib chiqadi va kerak bo'lsa, ogohlantirish, bloklash yoki kontentni o'chirish choralarini ko'radi."
        footer={
          <>
            <Button variant="secondary" onClick={() => setEscalating(null)}>
              Bekor qilish
            </Button>
            <Button loading={busy} onClick={escalate}>
              Yuborish
            </Button>
          </>
        }
      />
    </>
  );
}
