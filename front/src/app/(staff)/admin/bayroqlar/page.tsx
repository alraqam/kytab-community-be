import type { Metadata } from "next";
import { FlagsPage } from "@/components/staff/flags-page";

export const metadata: Metadata = { title: "Boshqaruv · Funksiya bayroqlari" };

export default function Page() {
  return <FlagsPage />;
}
