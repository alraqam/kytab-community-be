import type { Metadata } from "next";
import { OverviewPage } from "@/components/staff/overview-page";

export const metadata: Metadata = { title: "Boshqaruv · Umumiy ko'rinish" };

export default function Page() {
  return <OverviewPage />;
}
