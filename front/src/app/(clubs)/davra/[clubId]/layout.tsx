import { Suspense } from "react";
import { ClubRoomProvider } from "@/components/clubs/room/room-provider";
import { FullPageSpinner } from "@/lib/auth/guards";

/** Club room: every /davra/[clubId]/… page shares the club, role, read and progress. */
export default function Layout({ children, params }: LayoutProps<"/davra/[clubId]">) {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      {params.then(({ clubId }) => (
        <ClubRoomProvider clubId={Number(clubId)}>{children}</ClubRoomProvider>
      ))}
    </Suspense>
  );
}
