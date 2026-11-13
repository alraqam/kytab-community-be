import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthorPage } from "@/components/library/author-series";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Muallif" };

export default function Page({ params }: PageProps<"/kitoblar/muallif/[authorId]">) {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      {params.then(({ authorId }) => (
        <AuthorPage authorId={Number(authorId)} />
      ))}
    </Suspense>
  );
}
