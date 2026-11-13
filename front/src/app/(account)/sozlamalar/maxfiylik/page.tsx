import type { Metadata } from "next";
import { PrivacySettings } from "@/components/account/privacy-settings";

export const metadata: Metadata = { title: "Sozlamalar · Maxfiylik" };

export default function Page() {
  return <PrivacySettings />;
}
