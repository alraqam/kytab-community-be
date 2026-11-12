"use client";

import { X } from "lucide-react";
import { useEffect, useEffectEvent, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

interface ModalProps {
  open: boolean;
  onClose(): void;
  title: ReactNode;
  description?: ReactNode;
  /** Shown left of the title (e.g. a small book cover). */
  media?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  /** false: no close button, Esc and overlay clicks do nothing (blocking decisions). */
  dismissible?: boolean;
  children?: ReactNode;
}

const widths = { sm: "max-w-md", md: "max-w-lg", lg: "max-w-2xl" } as const;

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Dialog with overlay. Closes on Esc and overlay click, traps Tab inside,
 * locks page scroll and returns focus to the opener. On phones it becomes
 * a bottom sheet.
 */
export function Modal({ open, onClose, title, description, media, footer, size = "md", dismissible = true, children }: ModalProps) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const requestClose = useEffectEvent(() => {
    if (dismissible) onClose();
  });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panel)?.focus();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        requestClose();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const firstEl = items[0];
      const lastEl = items[items.length - 1];
      if (e.shiftKey && document.activeElement === firstEl) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault();
        firstEl.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      opener?.focus?.();
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div
        aria-hidden
        onClick={dismissible ? onClose : undefined}
        className="absolute inset-0 bg-overlay backdrop-blur-[2px] motion-safe:animate-[fade-in_150ms_ease-out]"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cn(
          "relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-card bg-surface shadow-pop focus:outline-none sm:rounded-card",
          "motion-safe:animate-[modal-in_180ms_ease-out]",
          widths[size],
        )}
      >
        <div className="flex items-start gap-4 px-5 pt-6 sm:px-7 sm:pt-7">
          {media}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-xl font-semibold text-ink sm:text-[1.375rem]">
              {title}
            </h2>
            {description && (
              <p id={descId} className="mt-1 text-[0.9375rem] text-muted">
                {description}
              </p>
            )}
          </div>
          {dismissible && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Yopish"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-ink transition-colors hover:bg-surface-sunken"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7">{children}</div>
        {footer && (
          <div className="flex flex-wrap justify-end gap-3 px-5 pb-6 sm:px-7 sm:pb-7">{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}
