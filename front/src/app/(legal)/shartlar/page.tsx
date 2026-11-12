import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal-document";

export const metadata: Metadata = { title: "Foydalanish shartlari" };

export default function Page() {
  return <LegalDocument type="terms_of_service" path="/shartlar" />;
}
