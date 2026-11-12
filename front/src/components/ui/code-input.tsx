"use client";

import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";

interface CodeInputProps {
  value: string;
  onChange(value: string): void;
  /** Called once all digits are filled. */
  onComplete?(value: string): void;
  length?: number;
  label: string;
  invalid?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
}

/** One box per digit (2FA codes). Supports paste, backspace and arrow keys. */
export function CodeInput({ value, onChange, onComplete, length = 6, label, invalid, disabled, autoFocus, className }: CodeInputProps) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  // The value is always a gap-free digit string; box i shows value[i].
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");
  const focus = (i: number) => refs.current[Math.max(0, Math.min(i, length - 1))]?.focus();

  function commit(next: string) {
    const clean = next.replace(/\D/g, "").slice(0, length);
    onChange(clean);
    if (clean.length === length) onComplete?.(clean);
  }

  /** Writes `text` starting at box `index` (never past the first empty box). */
  function insert(index: number, text: string) {
    const at = Math.min(index, value.length);
    commit(value.slice(0, at) + text + value.slice(at + text.length));
    focus(at + text.length);
  }

  function onInput(index: number, raw: string) {
    // The box may already hold a digit; keep only what was just typed.
    const typed = raw.replace(/\D/g, "");
    if (!typed) return;
    insert(index, typed.length > 1 && digits[index] ? typed.replace(digits[index], "") || typed : typed);
  }

  function onPaste(e: ClipboardEvent, index: number) {
    const text = e.clipboardData.getData("text").replace(/\D/g, "");
    if (!text) return;
    e.preventDefault();
    insert(index, text);
  }

  function onKeyDown(e: KeyboardEvent, index: number) {
    if (e.key === "Backspace") {
      e.preventDefault();
      const target = digits[index] ? index : index - 1;
      if (target < 0) return;
      commit(value.slice(0, target) + value.slice(target + 1));
      focus(target);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focus(index - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      focus(Math.min(index + 1, value.length));
    }
  }

  return (
    <div role="group" aria-label={label} className={cn("flex justify-center gap-2 sm:gap-3", className)}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={d}
          onChange={(e) => onInput(i, e.target.value)}
          onKeyDown={(e) => onKeyDown(e, i)}
          onPaste={(e) => onPaste(e, i)}
          onFocus={(e) => e.target.select()}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          autoFocus={autoFocus && i === 0}
          maxLength={length}
          disabled={disabled}
          aria-label={`${i + 1}-raqam`}
          aria-invalid={invalid || undefined}
          className={cn(
            "h-14 w-11 rounded-field border-2 bg-surface-muted text-center text-2xl font-bold text-ink transition-colors sm:h-16 sm:w-13",
            "focus:border-primary focus:bg-surface focus:outline-none disabled:opacity-60",
            invalid ? "border-danger bg-danger-soft/40" : "border-transparent",
          )}
        />
      ))}
    </div>
  );
}
