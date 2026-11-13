"use client";

import { useState } from "react";
import { useToast } from "@/components/ui";
import { api, type GetEventRSVP, type RSVPStatus } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { useSession } from "@/lib/auth/session";
import { cn } from "@/lib/cn";

export const RSVP_OPTIONS: { value: RSVPStatus; label: string }[] = [
  { value: "yes", label: "Boraman" },
  { value: "maybe", label: "Balki" },
  { value: "no", label: "Yo'q" },
];

/** RSVPs of an event plus the current user's answer, with an optimistic setter. */
export function useRsvps(clubId: number, eventId: number) {
  const { user } = useSession();
  const toast = useToast();
  const list = useQuery(() => api.activities.rsvps(clubId, eventId), [clubId, eventId]);
  const [pending, setPending] = useState<RSVPStatus | null>(null);

  const rows: GetEventRSVP[] = list.data ?? [];
  const mine = pending ?? rows.find((r) => r.user_id === user?.id)?.response ?? null;
  const others = rows.filter((r) => r.user_id !== user?.id);
  const countOf = (s: RSVPStatus) => others.filter((r) => r.response === s).length + (mine === s ? 1 : 0);

  async function answer(status: RSVPStatus) {
    setPending(status);
    try {
      await api.activities.rsvp(clubId, eventId, status);
      list.reload();
    } catch (e) {
      toast.error("Javob saqlanmadi", authErrorMessage(e));
    } finally {
      setPending(null);
    }
  }

  return { rows, others, mine, countOf, answer, loading: list.loading && !list.data };
}

/** "Boraman · Balki · Yo'q" pills (the chosen one is dark). */
export function RsvpButtons({ value, onChange, disabled, className, size = "md" }: { value: RSVPStatus | null; onChange(v: RSVPStatus): void; disabled?: boolean; className?: string; size?: "sm" | "md" }) {
  return (
    <div role="radiogroup" aria-label="Borasizmi?" className={cn("flex gap-2", className)}>
      {RSVP_OPTIONS.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex-1 rounded-full font-semibold transition-colors disabled:opacity-60",
              size === "sm" ? "h-9 px-3 text-[0.8125rem] sm:h-10 sm:px-4 sm:text-sm" : "h-10 px-4 text-sm sm:flex-none sm:px-5",
              active ? "bg-dark text-on-dark" : "bg-surface text-ink shadow-card hover:bg-surface-muted",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
