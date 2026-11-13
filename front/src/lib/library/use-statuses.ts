"use client";

import { useCallback, useState } from "react";
import { api } from "@/lib/api";
import type { ShelfDefault } from "@/lib/api/types";
import { useQuery } from "@/lib/api/use-query";
import { useSession } from "@/lib/auth/session";

/**
 * The signed-in user's status for every shelved work, for catalog cards.
 * `set` saves and updates the map right away. Guests get an empty map.
 */
export function useShelfStatuses() {
  const { status } = useSession();
  const query = useQuery(
    () => (status === "authenticated" ? api.library.shelves.statuses() : Promise.resolve({} as Record<number, ShelfDefault>)),
    [status],
  );
  const [local, setLocal] = useState<Record<number, ShelfDefault | null>>({});

  const statusOf = useCallback(
    (workId: number): ShelfDefault | null => (workId in local ? local[workId] : (query.data?.[workId] ?? null)),
    [local, query.data],
  );

  const set = useCallback(async (workId: number, next: ShelfDefault | null) => {
    const state = await api.library.shelves.setStatus(workId, next);
    setLocal((m) => ({ ...m, [workId]: state.status }));
    return state;
  }, []);

  return { statusOf, set, loading: query.loading };
}
