import type { Metadata } from "next";
import { HistoryPage } from "@/components/clubs/room/history-page";

export const metadata: Metadata = { title: "O'qilgan kitoblar" };

/** 12 O'qilgan kitoblar (K-History). */
export default function Page() {
  return <HistoryPage />;
}
