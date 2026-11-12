import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal-document";

export const metadata: Metadata = { title: "Hamjamiyat qoidalari" };

export default function Page() {
  return <LegalDocument type="community_guidelines" path="/qoidalar" />;
}
