import Link from "next/link";
import type { ComponentProps } from "react";
import { Avatar } from "@/components/ui";
import { cn } from "@/lib/cn";
import { paths } from "@/lib/social/paths";

type AvatarProps = ComponentProps<typeof Avatar>;

/**
 * A person's avatar that opens their profile. Falls back to a plain avatar
 * when neither id nor username is known.
 */
export function UserAvatar({
  userId,
  username,
  className,
  ...avatar
}: AvatarProps & { userId?: number | null; username?: string | null }) {
  if (userId == null && !username) return <Avatar className={className} {...avatar} />;
  return (
    <Link
      href={paths.profile({ id: userId, username })}
      aria-label={`${avatar.name}: profil`}
      className="shrink-0 rounded-full transition-opacity hover:opacity-85 focus-visible:ring-4 focus-visible:ring-[var(--c-focus)] focus-visible:outline-none"
    >
      <Avatar className={cn(className)} {...avatar} />
    </Link>
  );
}
