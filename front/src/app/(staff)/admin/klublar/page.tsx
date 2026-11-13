import type { Metadata } from "next";
import { ClubsPage } from "@/components/staff/clubs-page";

export const metadata: Metadata = { title: "Boshqaruv · Klublar" };

export default function Page() {
  return <ClubsPage />;
}
