"use client";

import { Check, ChevronDown } from "lucide-react";
import type { ComponentType } from "react";
import { DropdownMenu } from "./dropdown";

export interface SectionLink {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  danger?: boolean;
}

/**
 * Phone version of a section sidebar (Sozlamalar, staff tools): one full-width button
 * showing the current section that opens the list — instead of a pill row to scroll.
 */
export function SectionSelect({ links, active, label }: { links: SectionLink[]; active: string | null; label: string }) {
  const current = links.find((l) => l.href === active) ?? links[0];
  if (!current) return null;
  const Icon = current.icon;
  return (
    <DropdownMenu
      align="start"
      className="w-full"
      items={links.map((l) => ({
        label: l.label,
        href: l.href,
        danger: l.danger,
        icon: l.href === current.href ? <Check /> : <l.icon />,
      }))}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          aria-label={`${label}: ${current.label}`}
          className="flex h-12 w-full items-center gap-2.5 rounded-xl px-3.5 text-left text-[0.9375rem] font-semibold text-ink hover:bg-surface-muted"
        >
          <Icon className="size-4.5 shrink-0 text-primary" />
          <span className="min-w-0 flex-1 truncate">{current.label}</span>
          <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden />
        </button>
      )}
    />
  );
}
