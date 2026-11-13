import type { Metadata } from "next";
import { ComplaintsPage } from "@/components/staff/complaints-page";

export const metadata: Metadata = { title: "Boshqaruv · Shikoyatlar" };

export default function Page() {
  return <ComplaintsPage />;
}
