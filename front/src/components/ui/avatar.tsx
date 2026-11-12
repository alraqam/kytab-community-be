/* eslint-disable @next/next/no-img-element */
import { cn } from "@/lib/cn";
import { initials } from "@/lib/format";
import { AVATAR_TONES, gradientStyle, GRADIENTS, toneFor } from "./palette";

const avatarSizes = {
  xs: "size-6 text-[0.625rem]",
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-lg",
  xl: "size-24 text-3xl",
} as const;

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: keyof typeof avatarSizes;
  /** "solid": blue circle with white letter (header). */
  variant?: "soft" | "solid" | "white";
  className?: string;
}

/** Person avatar: photo, or a single initial on a soft color picked from the name. */
export function Avatar({ name, src, size = "md", variant = "soft", className }: AvatarProps) {
  const tone = toneFor(name, AVATAR_TONES);
  const base = cn(
    "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold select-none",
    avatarSizes[size],
    className,
  );
  if (src) return <img src={src} alt={name} className={cn(base, "object-cover")} />;

  const style =
    variant === "soft"
      ? { backgroundColor: `var(--c-avatar-${tone}-bg)`, color: `var(--c-avatar-${tone}-fg)` }
      : undefined;
  return (
    <span
      role="img"
      aria-label={name}
      style={style}
      className={cn(
        base,
        variant === "solid" && "bg-primary text-on-dark",
        variant === "white" && "bg-surface text-primary",
      )}
    >
      {initials(name, 1)}
    </span>
  );
}

/** Overlapping row of small avatars ("A N 18"). */
export function AvatarStack({
  names,
  max = 3,
  size = "sm",
  className,
}: {
  names: string[];
  max?: number;
  size?: keyof typeof avatarSizes;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center", className)}>
      {names.slice(0, max).map((n, i) => (
        <Avatar key={`${n}-${i}`} name={n} size={size} className={cn("ring-2 ring-surface", i > 0 && "-ml-2")} />
      ))}
    </span>
  );
}

const clubSizes = {
  sm: { box: "size-10 rounded-xl text-sm", blob: "size-6 -top-2 -right-2" },
  md: { box: "size-14 rounded-2xl text-xl", blob: "size-9 -top-3 -right-3" },
  lg: { box: "size-24 rounded-[1.6rem] text-3xl", blob: "size-14 -top-4 -right-4" },
  xl: { box: "size-32 rounded-[2rem] text-4xl", blob: "size-20 -top-5 -right-5" },
} as const;

interface ClubAvatarProps {
  name: string;
  src?: string | null;
  /** Gradient 1–8; defaults to a stable pick from the name. */
  tone?: number;
  size?: keyof typeof clubSizes;
  className?: string;
}

/** Club mark: initials bottom-left on a gradient with a soft circle top-right ("QD"). */
export function ClubAvatar({ name, src, tone, size = "md", className }: ClubAvatarProps) {
  const s = clubSizes[size];
  const t = tone ?? toneFor(name, GRADIENTS);
  if (src) {
    return <img src={src} alt={name} className={cn("shrink-0 object-cover", s.box, className)} />;
  }
  return (
    <span
      role="img"
      aria-label={name}
      style={gradientStyle(t)}
      className={cn("relative inline-flex shrink-0 overflow-hidden font-extrabold text-on-dark select-none", s.box, className)}
    >
      <span aria-hidden className={cn("absolute rounded-full bg-white/18", s.blob)} />
      <span aria-hidden className="absolute bottom-[10%] left-[12%] leading-none tracking-tight">
        {initials(name)}
      </span>
    </span>
  );
}
