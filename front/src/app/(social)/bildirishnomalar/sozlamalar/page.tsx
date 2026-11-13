import { redirect } from "next/navigation";

/** Old address: notification settings now live under Sozlamalar. */
export default function Page() {
  redirect("/sozlamalar/bildirishnomalar");
}
