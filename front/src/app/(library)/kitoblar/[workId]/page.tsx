import type { Metadata } from "next";
import { Suspense } from "react";
import { BookPage } from "@/components/library/book-page";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Kitob" };

/** 22 Kitob sahifasi (K-Book). Open to guests. */
export default function Page({ params }: PageProps<"/kitoblar/[workId]">) {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      {params.then(({ workId }) => (
        <BookPage workId={Number(workId)} />
      ))}
    </Suspense>
  );
}
