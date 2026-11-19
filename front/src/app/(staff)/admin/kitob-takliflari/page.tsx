import type { Metadata } from "next";
import { RequireRole } from "@/components/staff/staff-shell";
import { SubmissionsPage } from "@/components/staff/submissions-page";

export const metadata: Metadata = { title: "Boshqaruv · Kitob takliflari" };

/** Admin oversight of the librarian queue (FR-ADM-01): read-only, librarians make the decisions. */
export default function Page() {
  return (
    <RequireRole need="admin">
      <SubmissionsPage readOnly />
    </RequireRole>
  );
}
