"use client";

import { Check, ChevronDown, Plus } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ButtonLink, DropdownMenu, useToast, type DropdownItem } from "@/components/ui";
import type { ShelfDefault } from "@/lib/api/types";
import { useSession } from "@/lib/auth/session";
import { loginUrl } from "@/lib/auth/redirect";
import { cn } from "@/lib/cn";
import { libraryErrorMessage } from "@/lib/library/errors";
import { STATUS_LABEL, STATUS_ORDER } from "@/lib/library/labels";

interface StatusMenuProps {
  status: ShelfDefault | null;
  /** Saves the new status; may throw (shown as a toast). */
  onChange(status: ShelfDefault | null): Promise<unknown>;
  size?: "sm" | "md";
  block?: boolean;
  /** Solid blue button while the book has no status (K-Book header). */
  emphasis?: boolean;
  /** Extra menu entries after the statuses (e.g. "Javonlarimga qo'shish…"). */
  extraItems?: DropdownItem[];
  className?: string;
}

/**
 * "+ Javonga qo'shish" button with the status menu (K-Books card). Shows
 * "✓ O'qiyapman" once the book has a status. Guests are sent to sign in.
 */
export function StatusMenu({ status, onChange, size = "sm", block, emphasis, extraItems = [], className }: StatusMenuProps) {
  const { status: session } = useSession();
  const pathname = usePathname();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const height = size === "sm" ? "h-10 text-sm" : "h-11 text-[0.9375rem]";

  if (session === "guest") {
    return (
      <ButtonLink href={loginUrl(pathname)} variant="soft" size={size} block={block} className={className} leftIcon={<Plus className="size-4" />}>
        Javonga qo&apos;shish
      </ButtonLink>
    );
  }

  async function choose(next: ShelfDefault | null) {
    setBusy(true);
    try {
      await onChange(next);
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const items: DropdownItem[] = STATUS_ORDER.map((s) => ({
    label: STATUS_LABEL[s],
    icon: s === status ? <Check /> : undefined,
    onSelect: () => s !== status && choose(s),
  }));
  if (extraItems.length) items.push({ type: "separator" }, ...extraItems);
  if (status) items.push({ type: "separator" }, { label: "Javondan olib tashlash", danger: true, onSelect: () => choose(null) });

  return (
    <DropdownMenu
      align="start"
      className={cn(block && "flex w-full", className)}
      items={items}
      trigger={(props) => (
        <button
          {...props}
          type="button"
          disabled={busy || session === "loading"}
          aria-label={status ? `Holat: ${STATUS_LABEL[status]}. O'zgartirish` : "Javonga qo'shish"}
          className={cn(
            "inline-flex items-center justify-center gap-1.5 rounded-full px-4 font-semibold whitespace-nowrap transition-colors disabled:opacity-60",
            height,
            block && "w-full",
            status
              ? "bg-success-soft text-success hover:bg-success-soft/70"
              : emphasis
                ? "bg-primary text-on-dark hover:bg-primary-hover"
                : "bg-primary-soft text-primary hover:bg-primary-soft-hover",
          )}
        >
          {status ? <Check className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />}
          {status ? STATUS_LABEL[status] : "Javonga qo'shish"}
          {(status || extraItems.length > 0) && <ChevronDown className="size-3.5 opacity-70" aria-hidden />}
        </button>
      )}
    />
  );
}
