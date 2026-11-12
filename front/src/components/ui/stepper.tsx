import { Check } from "lucide-react";
import { Fragment } from "react";
import { cn } from "@/lib/cn";

interface StepperProps {
  steps: string[];
  /** 0-based index of the current step. */
  current: number;
  /** Lets users jump back to finished steps. */
  onStepClick?(index: number): void;
  className?: string;
}

/** "1-qadam Klub — 2-qadam Kitob — …". On phones only the current label is shown. */
export function Stepper({ steps, current, onStepClick, className }: StepperProps) {
  return (
    <nav aria-label="Qadamlar" className={cn("rounded-card bg-surface px-4 py-4 shadow-card sm:px-6 sm:py-5", className)}>
      <ol className="flex items-center gap-2 sm:gap-3">
        {steps.map((label, i) => {
          const done = i < current;
          const active = i === current;
          const clickable = done && !!onStepClick;
          const Inner = clickable ? "button" : "span";
          return (
            <Fragment key={label}>
              {i > 0 && <li aria-hidden className={cn("h-px min-w-3 flex-1", done || active ? "bg-primary/40" : "bg-border")} />}
              <li className={cn("flex items-center", active ? "shrink-0" : "shrink-0 sm:shrink")}>
                <Inner
                  {...(clickable ? { type: "button" as const, onClick: () => onStepClick!(i) } : {})}
                  aria-current={active ? "step" : undefined}
                  className="flex items-center gap-2.5 text-left"
                >
                  <span
                    className={cn(
                      "inline-flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                      active && "bg-dark text-on-dark",
                      done && "bg-primary text-on-dark",
                      !active && !done && "bg-surface-muted text-muted",
                    )}
                  >
                    {done ? <Check className="size-4" strokeWidth={3} /> : i + 1}
                  </span>
                  <span className={cn("leading-tight", !active && "hidden md:block")}>
                    <span className="block text-[0.6875rem] text-muted">{i + 1}-qadam</span>
                    <span className={cn("block text-[0.9375rem] font-semibold", active || done ? "text-ink" : "text-muted")}>
                      {label}
                    </span>
                  </span>
                </Inner>
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
