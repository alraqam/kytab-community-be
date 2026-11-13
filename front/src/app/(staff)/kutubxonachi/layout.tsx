import type { ReactNode } from "react";
import type { Metadata } from "next";
import { StaffLayout } from "@/components/staff/staff-layout";

export const metadata: Metadata = { title: "Kutubxonachi", robots: { index: false } };

/** Librarian tools: submissions queue and catalog editing. */
export default function LibrarianLayout({ children }: { children: ReactNode }) {
  return (
    <StaffLayout area="librarian" need="librarian" title="Kutubxonachi" description="Kitobxonlar taklif qilgan kitoblar va katalogni tartibga solish.">
      {children}
    </StaffLayout>
  );
}
