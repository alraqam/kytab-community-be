import type { ReactNode } from "react";
import type { Metadata } from "next";
import { StaffLayout } from "@/components/staff/staff-layout";

export const metadata: Metadata = { title: "Boshqaruv paneli", robots: { index: false } };

/** Admin console and platform moderation (admins and platform moderators). */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <StaffLayout area="admin" need="staff" title="Boshqaruv paneli" description="Platforma holati, shikoyatlar, foydalanuvchilar va klublar.">
      {children}
    </StaffLayout>
  );
}
