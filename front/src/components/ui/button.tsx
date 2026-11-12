import Link from "next/link";
import { Loader2 } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant =
  | "primary"
  | "soft"
  | "dark"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger"
  | "danger-soft"
  | "white"
  | "hero";
export type ButtonSize = "sm" | "md" | "lg" | "icon" | "icon-sm";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-dark hover:bg-primary-hover",
  soft: "bg-primary-soft text-primary hover:bg-primary-soft-hover",
  dark: "bg-dark text-on-dark hover:bg-dark-hover",
  secondary: "bg-surface-muted text-ink hover:bg-surface-sunken",
  outline: "bg-surface text-ink border border-border hover:border-border-strong hover:bg-surface-muted",
  ghost: "bg-transparent text-primary hover:bg-primary-soft",
  danger: "bg-danger text-on-dark hover:bg-danger-hover",
  "danger-soft": "bg-danger-soft text-danger hover:bg-danger/15",
  white: "bg-surface text-primary shadow-card hover:bg-primary-soft",
  hero: "bg-on-hero-soft text-on-dark hover:bg-on-hero-soft-hover backdrop-blur-sm",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-9 px-4 text-sm gap-1.5",
  md: "h-11 px-5 text-[0.9375rem] gap-2",
  lg: "h-14 px-7 text-base gap-2",
  icon: "h-11 w-11 p-0",
  "icon-sm": "h-9 w-9 p-0",
};

interface BaseProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  className?: string;
  children?: ReactNode;
}

export function buttonClasses({
  variant = "primary",
  size = "md",
  block,
  className,
}: Pick<BaseProps, "variant" | "size" | "block" | "className">) {
  return cn(
    "inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold whitespace-nowrap",
    "transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50",
    variants[variant],
    sizes[size],
    block && "w-full",
    className,
  );
}

type ButtonProps = BaseProps & Omit<ComponentProps<"button">, keyof BaseProps>;

export function Button({
  variant,
  size,
  block,
  loading,
  leftIcon,
  rightIcon,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, block, className })}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : leftIcon}
      {children}
      {rightIcon}
    </button>
  );
}

type ButtonLinkProps = BaseProps & Omit<ComponentProps<typeof Link>, keyof BaseProps>;

/** A link that looks like a button. */
export function ButtonLink({ variant, size, block, leftIcon, rightIcon, className, children, ...rest }: ButtonLinkProps) {
  return (
    <Link className={buttonClasses({ variant, size, block, className })} {...rest}>
      {leftIcon}
      {children}
      {rightIcon}
    </Link>
  );
}
