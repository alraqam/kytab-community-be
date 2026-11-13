import type { Metadata } from "next";
import { AuditPage } from "@/components/staff/audit-page";

export const metadata: Metadata = { title: "Boshqaruv · Audit jurnali" };

export default function Page() {
  return <AuditPage />;
}
