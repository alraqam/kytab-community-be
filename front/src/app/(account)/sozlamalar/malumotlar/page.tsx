import type { Metadata } from "next";
import { DataSettings } from "@/components/account/data-settings";

export const metadata: Metadata = { title: "Sozlamalar · Ma'lumotlarim" };

export default function Page() {
  return <DataSettings />;
}
