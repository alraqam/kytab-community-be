import type { Metadata } from "next";
import { ClubPage } from "@/components/clubs/room/club-page";

export const metadata: Metadata = { title: "Klub" };

/** 02 Klub sahifasi (K-Club). The club comes from the layout's ClubRoomProvider. */
export default function Page() {
  return <ClubPage />;
}
