import type { Metadata } from "next";
import { Suspense } from "react";
import { CustomShelfPage } from "@/components/library/custom-shelf-page";
import { FullPageSpinner, RequireAuth } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Javon" };

export default function Page({ params }: PageProps<"/javon/[shelfId]">) {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <RequireAuth>
        {params.then(({ shelfId }) => (
          <CustomShelfPage shelfId={Number(shelfId)} />
        ))}
      </RequireAuth>
    </Suspense>
  );
}
