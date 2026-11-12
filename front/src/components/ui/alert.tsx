import { CheckCircle2, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const tones = {
  info: { box: "bg-primary-soft text-primary", icon: Info },
  success: { box: "bg-success-soft text-success", icon: CheckCircle2 },
  warning: { box: "bg-warning-soft text-warning", icon: TriangleAlert },
  error: { box: "bg-danger-soft text-danger", icon: TriangleAlert },
} as const;

interface AlertProps {
  tone?: keyof typeof tones;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Inline message box (form errors, sync hints like "Kytab ilovasida siz 197-betdasiz"). */
export function Alert({ tone = "info", title, children, action, className }: AlertProps) {
  const { box, icon: Icon } = tones[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("flex flex-wrap items-start gap-3 rounded-panel px-4 py-3.5 text-sm sm:flex-nowrap", box, className)}
    >
      <Icon className="mt-0.5 size-4.5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 leading-relaxed">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn(title && "mt-0.5", "text-text")}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
