"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Inline spoiler: grey bar until clicked. */
function InlineSpoiler({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (open) return <mark className="rounded bg-surface-sunken px-0.5 text-ink">{children}</mark>;
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className="mx-0.5 inline-flex h-[1.35em] items-center rounded bg-border-strong/70 px-2 align-middle text-xs font-semibold text-transparent transition-colors hover:bg-border-strong"
      title="Spoylerni ochish"
    >
      <span className="text-muted">spoyler</span>
      <span className="sr-only">: ochish uchun bosing</span>
    </button>
  );
}

/** **bold** and _italic_ inside one line. */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|_(.+?)_/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(m[1] ? <strong key={`${key}-${i++}`}>{m[1]}</strong> : <em key={`${key}-${i++}`}>{m[2]}</em>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * Review body with basic formatting: paragraphs, **qalin**, _kursiv_ and
 * inline spoilers written as ||matn||.
 */
export function ReviewText({ text, className }: { text: string; className?: string }) {
  const paragraphs = text.split(/\n{2,}/);
  return (
    <div className={cn("space-y-3 text-[0.9375rem] leading-relaxed text-text", className)}>
      {paragraphs.map((p, pi) => (
        <p key={pi} className="break-words whitespace-pre-line">
          {p.split(/\|\|([\s\S]+?)\|\|/).map((part, i) =>
            i % 2 === 1 ? <InlineSpoiler key={i}>{inline(part, `${pi}-${i}`)}</InlineSpoiler> : inline(part, `${pi}-${i}`),
          )}
        </p>
      ))}
    </div>
  );
}
