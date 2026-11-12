import type { Metadata } from "next";
import { Suspense } from "react";
import { ThreadPage } from "@/components/clubs/room/thread-page";
import { FullPageSpinner } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Muhokama" };

/** 03 Bosqich muhokamasi (K-Thread). */
export default function Page({ params }: PageProps<"/davra/[clubId]/muhokamalar/[threadId]">) {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      {params.then(({ threadId }) => (
        <ThreadPage threadId={Number(threadId)} />
      ))}
    </Suspense>
  );
}
