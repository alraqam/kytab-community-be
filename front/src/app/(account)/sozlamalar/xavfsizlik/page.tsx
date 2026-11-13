import type { Metadata } from "next";
import { SessionsSettings } from "@/components/account/sessions-settings";
import { TwoFactorSettings } from "@/components/account/two-factor-settings";

export const metadata: Metadata = { title: "Sozlamalar · Xavfsizlik" };

export default function Page() {
  return (
    <>
      <TwoFactorSettings />
      <SessionsSettings />
    </>
  );
}
