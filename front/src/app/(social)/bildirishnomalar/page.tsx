import type { Metadata } from "next";
import { Suspense } from "react";
import { NotificationsPage } from "@/components/notifications/notifications-page";
import { FullPageSpinner, RequireAuth } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Bildirishnomalar" };

export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <RequireAuth>
        <NotificationsPage />
      </RequireAuth>
    </Suspense>
  );
}
