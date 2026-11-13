import type { Metadata } from "next";
import { AccountSettings } from "@/components/account/account-settings";

export const metadata: Metadata = { title: "Sozlamalar · Akkaunt va parol" };

export default function Page() {
  return <AccountSettings />;
}
