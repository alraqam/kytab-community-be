import type { Metadata } from "next";
import { UiKit } from "./ui-kit";

export const metadata: Metadata = { title: "UI to'plami", robots: { index: false } };

export default function Page() {
  return <UiKit />;
}
