import type { Metadata } from "next";
import { UsersPage } from "@/components/staff/users-page";

export const metadata: Metadata = { title: "Boshqaruv · Foydalanuvchilar" };

export default function Page() {
  return <UsersPage />;
}
