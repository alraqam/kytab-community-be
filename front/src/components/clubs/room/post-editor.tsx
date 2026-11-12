"use client";

import { Bold, Eye, Italic, Link2, Quote } from "lucide-react";
import { useId, useRef, type ReactNode } from "react";
import { POST_BODY_MAX } from "@/lib/api";
import { cn } from "@/lib/cn";

interface PostEditorProps {
  value: string;
  onChange(value: string): void;
  spoiler: boolean;
  onSpoiler(value: boolean): void;
  label?: string;
  placeholder?: string;
  rows?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  error?: string | null;
  /** Hide the visible label (still read by screen readers). */
  hideLabel?: boolean;
  /** Buttons under the editor (right side). */
  actions?: ReactNode;
}

/**
 * Post text area with the K-NewThread toolbar: bold, italic, quote, link and
 * "Spoyler belgisi" (marks the whole post as a spoiler; readers open it).
 */
export function PostEditor({ value, onChange, spoiler, onSpoiler, label = "Fikringiz", placeholder, rows = 6, disabled, autoFocus, error, hideLabel, actions }: PostEditorProps) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);

  function wrap(kind: "bold" | "italic" | "quote" | "link") {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const sel = value.slice(a, b);
    let insert: string;
    let caret: [number, number];
    if (kind === "bold" || kind === "italic") {
      const mark = kind === "bold" ? "**" : "*";
      const text = sel || (kind === "bold" ? "qalin matn" : "kursiv matn");
      insert = `${mark}${text}${mark}`;
      caret = [a + mark.length, a + mark.length + text.length];
    } else if (kind === "quote") {
      const text = (sel || "iqtibos").split("\n").map((l) => `> ${l}`).join("\n");
      const before = a > 0 && value[a - 1] !== "\n" ? "\n\n" : "";
      insert = `${before}${text}\n\n`;
      caret = [a + before.length + 2, a + before.length + text.length];
    } else {
      const text = sel || "havola matni";
      insert = `[${text}](https://)`;
      const urlStart = a + text.length + 3;
      caret = [urlStart, urlStart + 8];
    }
    const next = value.slice(0, a) + insert + value.slice(b);
    onChange(next.slice(0, POST_BODY_MAX));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret[0], caret[1]);
    });
  }

  const tool = "inline-flex size-8 items-center justify-center rounded-lg text-ink transition-colors hover:bg-surface disabled:opacity-50";
  const over = value.length > POST_BODY_MAX;

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className={cn("text-sm font-semibold text-ink", hideLabel && "sr-only")}>
        {label}
      </label>
      <div
        className={cn(
          "overflow-hidden rounded-field border border-transparent bg-surface-muted transition-colors focus-within:border-primary focus-within:bg-surface",
          (error || over) && "border-danger",
          disabled && "opacity-60",
        )}
      >
        <div role="toolbar" aria-label="Formatlash" className="flex flex-wrap items-center gap-1 border-b border-border px-2 py-1.5">
          <button type="button" className={tool} disabled={disabled} onClick={() => wrap("bold")} aria-label="Qalin" title="Qalin">
            <Bold className="size-4" />
          </button>
          <button type="button" className={tool} disabled={disabled} onClick={() => wrap("italic")} aria-label="Kursiv" title="Kursiv">
            <Italic className="size-4" />
          </button>
          <button type="button" className={tool} disabled={disabled} onClick={() => wrap("quote")} aria-label="Iqtibos" title="Iqtibos">
            <Quote className="size-4" />
          </button>
          <button type="button" className={tool} disabled={disabled} onClick={() => wrap("link")} aria-label="Havola" title="Havola">
            <Link2 className="size-4" />
          </button>
          <span aria-hidden className="mx-1 h-5 w-px bg-border" />
          <button
            type="button"
            disabled={disabled}
            aria-pressed={spoiler}
            onClick={() => onSpoiler(!spoiler)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[0.8125rem] font-semibold transition-colors",
              spoiler ? "bg-primary text-on-dark" : "text-primary hover:bg-surface",
            )}
          >
            <Eye className="size-4" aria-hidden />
            Spoyler belgisi
          </button>
        </div>
        <textarea
          id={id}
          ref={ref}
          rows={rows}
          value={value}
          disabled={disabled}
          autoFocus={autoFocus}
          placeholder={placeholder}
          aria-invalid={!!error || over || undefined}
          aria-describedby={`${id}-note`}
          onChange={(e) => onChange(e.target.value)}
          className="block w-full resize-y bg-transparent px-4 py-3 text-[0.9375rem] leading-relaxed text-ink placeholder:text-subtle focus:outline-none disabled:cursor-not-allowed"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <p id={`${id}-note`} className={cn("min-w-0 flex-1 text-xs", error || over ? "text-danger" : "text-muted")}>
          {error ?? (spoiler ? "Spoyler: matn o'quvchi ochmaguncha yopiq turadi." : "**qalin**, *kursiv*, > iqtibos")}
          <span className={cn("ml-2", over ? "text-danger" : "text-subtle")}>
            {value.length} / {POST_BODY_MAX}
          </span>
        </p>
        {actions}
      </div>
    </div>
  );
}
