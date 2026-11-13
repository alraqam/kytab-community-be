import type { Metadata } from "next";
import { Suspense } from "react";
import { SeriesPage } from "@/components/library/author-series";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Turkum" };

export default function Page({ params }: PageProps<"/kitoblar/turkum/[seriesId]">) {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      {params.then(({ seriesId }) => (
        <SeriesPage seriesId={Number(seriesId)} />
      ))}
    </Suspense>
  );
}
