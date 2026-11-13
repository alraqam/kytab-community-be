import type { Metadata } from "next";
import { Suspense } from "react";
import { BooksPage } from "@/components/library/books-page";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Kitoblar" };

/** 21 Kitoblar (K-Books). Open to guests. */
export default function Page() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <BooksPage />
    </Suspense>
  );
}
