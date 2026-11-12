"use client";

import { useCallback } from "react";
import { api, type ClubRelation } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { useSession } from "@/lib/auth/session";

/** One membership fetch for a whole list of club cards. */
export function useClubRelations() {
  const { status, user } = useSession();
  const memberships = useQuery(
    () => (status === "authenticated" ? api.clubs.myMemberships() : Promise.resolve([])),
    [status, user?.id],
  );
  const ids = memberships.data;
  const relationOf = useCallback(
    (clubId: number): ClubRelation => (ids?.some((m) => m.club_id === clubId) ? "member" : "none"),
    [ids],
  );
  return { relationOf, loading: status === "loading" || memberships.loading };
}
