import type { Metadata } from "next";
import { EntityPage } from "@/components/staff/entity-page";

export const metadata: Metadata = { title: "Kutubxonachi · Janrlar" };

export default function Page() {
  return <EntityPage kind="genres" />;
}
