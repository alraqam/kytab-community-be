"use client";

import { Check, Eye, EyeOff } from "lucide-react";
import { useId, useState, type ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { Field } from "./field";

interface PasswordInputProps extends Omit<ComponentProps<"input">, "type"> {
  label?: string;
  hint?: string;
  error?: string;
  /** Live checklist under the field (register, reset). */
  rules?: { id: string; label: string; test(value: string): boolean }[];
  className?: string;
}

/** Password field with a show/hide toggle and an optional rule checklist. */
export function PasswordInput({ label, hint, error, rules, className, value, ...rest }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const rulesId = useId();
  const text = String(value ?? "");
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {({ id, describedBy, invalid }) => (
        <>
          <div className="relative">
            <input
              id={id}
              type={visible ? "text" : "password"}
              value={value}
              aria-describedby={[describedBy, rules ? rulesId : undefined].filter(Boolean).join(" ") || undefined}
              aria-invalid={invalid || undefined}
              className={cn(
                "h-12 w-full rounded-field border border-transparent bg-surface-muted pr-12 pl-4 text-[0.9375rem] text-ink placeholder:text-subtle",
                "transition-colors hover:bg-surface-sunken focus:border-primary focus:bg-surface focus:outline-none",
                "aria-invalid:border-danger aria-invalid:bg-danger-soft/40",
              )}
              {...rest}
            />
            <button
              type="button"
              onClick={() => setVisible((v) => !v)}
              aria-label={visible ? "Parolni yashirish" : "Parolni ko'rsatish"}
              aria-pressed={visible}
              className="absolute inset-y-0 right-1.5 my-auto inline-flex size-9 items-center justify-center rounded-full text-muted hover:bg-surface-sunken hover:text-ink"
            >
              {visible ? <EyeOff className="size-4.5" /> : <Eye className="size-4.5" />}
            </button>
          </div>
          {rules && (
            <ul id={rulesId} aria-label="Parol talablari" className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-[0.8125rem] xs:grid-cols-2">
              {rules.map((r) => {
                const ok = r.test(text);
                return (
                  <li key={r.id} className={cn("flex items-center gap-2", ok ? "text-success" : "text-muted")}>
                    <span
                      aria-hidden
                      className={cn(
                        "inline-flex size-4 shrink-0 items-center justify-center rounded-full",
                        ok ? "bg-success text-white" : "border border-border-strong",
                      )}
                    >
                      {ok && <Check className="size-3" strokeWidth={3} />}
                    </span>
                    {r.label}
                    <span className="sr-only">{ok ? " — bajarildi" : " — bajarilmagan"}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </Field>
  );
}
