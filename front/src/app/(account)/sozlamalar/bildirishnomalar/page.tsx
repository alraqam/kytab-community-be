import type { Metadata } from "next";
import { NotificationSettingsPanel } from "@/components/notifications/settings-page";

export const metadata: Metadata = { title: "Sozlamalar · Bildirishnomalar" };

/** 18 Bildirishnoma sozlamalari (K-NotifSettings) inside the settings layout. */
export default function Page() {
  return <NotificationSettingsPanel />;
}
