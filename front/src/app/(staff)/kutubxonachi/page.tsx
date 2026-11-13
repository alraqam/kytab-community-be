import type { Metadata } from "next";
import { SubmissionsPage } from "@/components/staff/submissions-page";

export const metadata: Metadata = { title: "Kutubxonachi · Takliflar" };

export default function Page() {
  return <SubmissionsPage />;
}
