import type { Metadata } from "next";
import { WorksPage } from "@/components/staff/works-page";

export const metadata: Metadata = { title: "Kutubxonachi · Asarlar" };

export default function Page() {
  return <WorksPage />;
}
