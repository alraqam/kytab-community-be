import type { Metadata } from "next";
import { LegalSettings } from "@/components/account/legal-settings";

export const metadata: Metadata = { title: "Sozlamalar · Huquqiy hujjatlar" };

export default function Page() {
  return <LegalSettings />;
}
