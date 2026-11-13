import type { Metadata } from "next";
import { EntityPage } from "@/components/staff/entity-page";

export const metadata: Metadata = { title: "Kutubxonachi · Turkumlar" };

export default function Page() {
  return <EntityPage kind="series" />;
}
