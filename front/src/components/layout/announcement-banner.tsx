"use client";

import { Megaphone, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type GetAnnouncement } from "@/lib/api";
import { cn } from "@/lib/cn";

const DISMISSED_KEY = "kd.announcements.dismissed";

function readDismissed(): number[] {
  try {
    return JSON.parse(window.localStorage.getItem(DISMISSED_KEY) ?? "[]") as number[];
  } catch {
    return [];
  }
}

/** The strip itself (also used as the preview in the staff editor). */
export function AnnouncementBannerView({ title, body, onDismiss, className }: { title: string; body: string; onDismiss?: () => void; className?: string }) {
  return (
    <div role="region" aria-label="E'lon" className={cn("bg-dark text-on-dark", className)}>
      <div className="mx-auto flex w-full max-w-[82rem] items-start gap-3 px-4 py-2.5 sm:items-center sm:px-6 lg:px-8">
        <Megaphone className="mt-0.5 size-4 shrink-0 opacity-80 sm:mt-0" aria-hidden />
        <p className="min-w-0 flex-1 text-[0.875rem] leading-snug">
          <span className="font-semibold">{title}</span>
          <span className="opacity-80"> — {body}</span>
        </p>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="E'lonni yopish"
            className="-my-1 inline-flex size-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white/15"
          >
            <X className="size-4" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Newest published announcement the visitor has not closed, above the header on every page. */
export function AnnouncementBanner() {
  const [current, setCurrent] = useState<GetAnnouncement | null>(null);

  useEffect(() => {
    let alive = true;
    api.platform
      .announcements()
      .then((list) => {
        if (!alive) return;
        const dismissed = readDismissed();
        setCurrent(list.find((a) => !dismissed.includes(a.id)) ?? null);
      })
      .catch(() => {
        /* the banner is optional */
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!current) return null;
  return (
    <AnnouncementBannerView
      title={current.title}
      body={current.body}
      onDismiss={() => {
        try {
          window.localStorage.setItem(DISMISSED_KEY, JSON.stringify([...readDismissed(), current.id].slice(-50)));
        } catch {
          /* storage unavailable: hide for this page only */
        }
        setCurrent(null);
      }}
    />
  );
}
