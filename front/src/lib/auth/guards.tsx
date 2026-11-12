"use client";

import { Loader2 } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { loginUrl, safeNext } from "./redirect";
import { useSession } from "./session";

function FullPageSpinner() {
  return (
    <div role="status" className="flex flex-1 items-center justify-center py-24 text-muted">
      <Loader2 className="size-6 animate-spin" aria-hidden />
      <span className="sr-only">Yuklanmoqda…</span>
    </div>
  );
}

/**
 * Renders children only for signed-in users; guests go to /kirish?next=<here>.
 * Uses URL hooks, so place it inside <Suspense>.
 */
export function RequireAuth({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  const { status } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    if (status === "guest") router.replace(loginUrl(search ? `${pathname}?${search}` : pathname));
  }, [status, router, pathname, search]);

  if (status !== "authenticated") return fallback ?? <FullPageSpinner />;
  return children;
}

/**
 * Renders children only for guests; signed-in users go to `?next=` or home.
 * Uses URL hooks, so place it inside <Suspense>.
 */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const router = useRouter();
  const next = useSearchParams().get("next");

  useEffect(() => {
    if (status === "authenticated") router.replace(safeNext(next));
  }, [status, router, next]);

  if (status !== "guest") return <FullPageSpinner />;
  return children;
}

export { FullPageSpinner };
