import type { Metadata } from "next";
import { PollPage } from "@/components/clubs/room/poll-page";

export const metadata: Metadata = { title: "So'rovnoma" };

/** 09 So'rovnoma (K-Poll). */
export default function Page() {
  return <PollPage />;
}
