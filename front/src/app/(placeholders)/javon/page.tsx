import { Suspense } from "react";
import { ComingSoon } from "@/components/coming-soon";
import { FullPageSpinner, RequireAuth } from "@/lib/auth/guards";

export const metadata = { title: "Mening javonim" };

export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <RequireAuth>
        <ComingSoon title="Mening javonim" phase={6} />
      </RequireAuth>
    </Suspense>
  );
}
