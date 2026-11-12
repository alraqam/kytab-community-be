"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export type DropdownItem =
  | { type?: "item"; label: string; icon?: ReactNode; onSelect?: () => void; href?: string; danger?: boolean; disabled?: boolean }
  | { type: "separator" };

interface DropdownMenuProps {
  /** Renders the trigger; spread `props` onto a button. */
  trigger(props: {
    ref: (el: HTMLButtonElement | null) => void;
    onClick: () => void;
    "aria-haspopup": "menu";
    "aria-expanded": boolean;
    "aria-controls": string;
  }): ReactNode;
  items: DropdownItem[];
  align?: "start" | "end";
  header?: ReactNode;
  className?: string;
}

/** Menu button: click or Enter opens, arrows move, Esc closes, outside click closes. */
export function DropdownMenu({ trigger, items, align = "end", header, className }: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const [triggerEl, setTriggerEl] = useState<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const focusItem = (index: number) => {
    const els = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])');
    if (!els?.length) return;
    els[(index + els.length) % els.length].focus();
  };

  useEffect(() => {
    if (!open) return;
    focusItem(0);
    function onDown(e: MouseEvent) {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !triggerEl?.contains(t)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, triggerEl]);

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) triggerEl?.focus();
  }

  function onKeyDown(e: KeyboardEvent) {
    const els = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? []);
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusItem(i + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusItem(i - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusItem(0);
    } else if (e.key === "End") {
      e.preventDefault();
      focusItem(-1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  }

  const itemClass = (danger?: boolean) =>
    cn(
      "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[0.9375rem] font-medium transition-colors focus:outline-none",
      danger ? "text-danger hover:bg-danger-soft focus:bg-danger-soft" : "text-ink hover:bg-surface-muted focus:bg-surface-muted",
      "aria-disabled:pointer-events-none aria-disabled:opacity-50",
    );

  return (
    <div className={cn("relative inline-flex", className)}>
      {trigger({
        ref: setTriggerEl,
        onClick: () => setOpen((o) => !o),
        "aria-haspopup": "menu",
        "aria-expanded": open,
        "aria-controls": menuId,
      })}
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          onKeyDown={onKeyDown}
          className={cn(
            "absolute top-full z-40 mt-2 min-w-56 rounded-panel border border-border bg-surface p-1.5 shadow-pop",
            "motion-safe:animate-[fade-in_120ms_ease-out]",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          {header && <div className="border-b border-border px-3 pt-2 pb-3 mb-1.5">{header}</div>}
          {items.map((item, i) => {
            if (item.type === "separator") return <div key={i} role="separator" className="my-1.5 h-px bg-border" />;
            const content = (
              <>
                {item.icon && <span className="text-muted [&>svg]:size-4">{item.icon}</span>}
                {item.label}
              </>
            );
            if (item.href) {
              return (
                <Link
                  key={i}
                  href={item.href}
                  role="menuitem"
                  tabIndex={-1}
                  aria-disabled={item.disabled || undefined}
                  className={itemClass(item.danger)}
                  onClick={() => close(false)}
                >
                  {content}
                </Link>
              );
            }
            return (
              <button
                key={i}
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-disabled={item.disabled || undefined}
                className={itemClass(item.danger)}
                onClick={() => {
                  close();
                  item.onSelect?.();
                }}
              >
                {content}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
