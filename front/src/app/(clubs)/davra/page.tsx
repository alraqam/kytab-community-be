import type { Metadata } from "next";
import { DiscoverClubs } from "@/components/clubs/discover";

export const metadata: Metadata = { title: "Klublar" };

export default function Page() {
  return <DiscoverClubs />;
}
