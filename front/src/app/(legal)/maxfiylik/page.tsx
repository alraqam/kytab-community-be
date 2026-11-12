import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal-document";

export const metadata: Metadata = { title: "Maxfiylik siyosati" };

export default function Page() {
  return <LegalDocument type="privacy_policy" path="/maxfiylik" />;
}
