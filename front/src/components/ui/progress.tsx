import { cn } from "@/lib/cn";

const barTones = {
  primary: "bg-primary",
  violet: "bg-violet",
  "violet-muted": "bg-violet-muted",
  success: "bg-success",
} as const;

interface ProgressBarProps {
  value: number;
  max?: number;
  tone?: keyof typeof barTones;
  size?: "sm" | "md";
  label: string;
  className?: string;
}

export function ProgressBar({ value, max = 100, tone = "primary", size = "md", label, className }: ProgressBarProps) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn("w-full overflow-hidden rounded-full bg-surface-sunken", size === "md" ? "h-2.5" : "h-1.5", className)}
    >
      <div className={cn("h-full rounded-full transition-[width] duration-500", barTones[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}

interface ProgressRingProps {
  value: number;
  max?: number;
  size?: number;
  stroke?: number;
  label: string;
  /** Center content; defaults to the percentage. */
  children?: React.ReactNode;
  className?: string;
}

/** Circular progress (reading goal, book progress). */
export function ProgressRing({ value, max = 100, size = 96, stroke = 9, label, children, className }: ProgressRingProps) {
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-surface-sunken" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          className="stroke-primary transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center text-center font-bold text-ink">
        {children ?? `${Math.round(pct * 100)}%`}
      </span>
    </div>
  );
}
