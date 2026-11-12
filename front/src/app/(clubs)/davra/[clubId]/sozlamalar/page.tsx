import type { Metadata } from "next";
import { Suspense } from "react";
import { SettingsPage } from "@/components/clubs/room/settings-page";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Klub sozlamalari" };

/** 15 Klub sozlamalari (K-Settings). */
export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <SettingsPage />
    </Suspense>
  );
}
