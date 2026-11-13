import type { Metadata } from "next";
import { DeleteAccount } from "@/components/account/delete-account";

export const metadata: Metadata = { title: "Sozlamalar · Xavfli hudud" };

export default function Page() {
  return <DeleteAccount />;
}
