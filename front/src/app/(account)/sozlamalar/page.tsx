import type { Metadata } from "next";
import { ProfileSettings } from "@/components/account/profile-settings";

export const metadata: Metadata = { title: "Sozlamalar · Profil" };

export default function Page() {
  return <ProfileSettings />;
}
