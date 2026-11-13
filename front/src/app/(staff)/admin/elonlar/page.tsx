import type { Metadata } from "next";
import { AnnouncementsPage } from "@/components/staff/announcements-page";

export const metadata: Metadata = { title: "Boshqaruv · E'lonlar" };

export default function Page() {
  return <AnnouncementsPage />;
}
