"use client";

import { ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { ButtonLink, EmptyState } from "@/components/ui";
import type { UserRole } from "@/lib/api";
import { RequireAuth } from "./guards";
import { useSession } from "./session";

/**
 * Signed-in users whose role passes `allow` see the children; others get a
 * "no access" card (the backend enforces the same rule on every request).
 * Uses URL hooks through RequireAuth, so place it inside <Suspense>.
 */
export function RequireRole({ allow, children }: { allow(role: UserRole): boolean; children: ReactNode }) {
  return (
    <RequireAuth>
      <RoleCheck allow={allow}>{children}</RoleCheck>
    </RequireAuth>
  );
}

function RoleCheck({ allow, children }: { allow(role: UserRole): boolean; children: ReactNode }) {
  const { user } = useSession();
  if (user && allow(user.role)) return children;
  return (
    <EmptyState
      icon={<ShieldAlert />}
      title="Bu bo'limga ruxsat yo'q"
      description="Sahifa faqat platforma xodimlari uchun. Ruxsat kerak bo'lsa, administratorga murojaat qiling."
      action={<ButtonLink href="/" variant="soft">Bosh sahifaga</ButtonLink>}
    />
  );
}
