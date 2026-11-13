"use client";

import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import { buttonClasses, DropdownMenu, useToast } from "@/components/ui";
import { api, type ClubNotifyLevel } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";

const LEVELS: { value: ClubNotifyLevel; short: string; label: string }[] = [
  { value: "all", short: "hammasi", label: "Hammasi — har bir yangilik" },
  { value: "weekly", short: "haftalik", label: "Haftalik jamlanma" },
  { value: "important", short: "muhimlari", label: "Faqat muhimlari (uchrashuv, so'rovnoma)" },
];

/** "Xabarlar: haftalik" on the club hero: the member's notification level for this club. [pending backend] */
export function NotifyMenu({ clubId }: { clubId: number }) {
  const toast = useToast();
  const level = useQuery(() => api.clubAdmin.notifyLevel(clubId), [clubId]);
  const [override, setOverride] = useState<ClubNotifyLevel | null>(null);
  const current = override ?? level.data ?? "all";

  async function choose(value: ClubNotifyLevel) {
    const prev = current;
    setOverride(value);
    try {
      await api.clubAdmin.setNotifyLevel(clubId, value);
    } catch {
      setOverride(prev);
      toast.error("Saqlanmadi", "Qayta urinib ko'ring.");
    }
  }

  return (
    <DropdownMenu
      header={<p className="px-3 pt-1 pb-2 text-xs font-semibold text-muted uppercase">Bu klubdan xabarlar</p>}
      items={LEVELS.map((l) => ({
        label: l.label,
        icon: <Check className={l.value === current ? "size-4 text-primary" : "size-4 opacity-0"} />,
        onSelect: () => choose(l.value),
      }))}
      trigger={(props) => (
        <button type="button" {...props} aria-label={`Xabarlar: ${LEVELS.find((l) => l.value === current)?.short}`} className={buttonClasses({ variant: "hero", size: "lg", className: "h-11 px-4 text-sm sm:h-14 sm:px-7 sm:text-base" })}>
          <span>
            Xabarlar<span className="hidden sm:inline">: {LEVELS.find((l) => l.value === current)?.short}</span>
          </span>
          <ChevronDown className="size-4" aria-hidden />
        </button>
      )}
    />
  );
}
