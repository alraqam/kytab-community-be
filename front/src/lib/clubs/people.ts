"use client";

import { useEffect, useState } from "react";
import { api, type PersonName } from "@/lib/api";

const cache = new Map<number, PersonName>();
const listeners = new Set<() => void>();

async function load(ids: number[]) {
  const missing = ids.filter((id) => !cache.has(id));
  if (missing.length === 0) return;
  // Reserve the ids so parallel callers do not ask twice.
  for (const id of missing) cache.set(id, { user_id: id, username: null, fullname: null, avatar: null });
  try {
    for (const p of await api.clubAdmin.people(missing)) cache.set(p.user_id, p);
  } catch {
    /* names stay as usernames */
  }
  listeners.forEach((fn) => fn());
}

/** "Malika A." from the profile, else "@malika", else "A'zo". */
export function displayName(p: { fullname?: string | null; username?: string | null } | undefined | null, fallbackUsername?: string | null): string {
  if (p?.fullname) return p.fullname;
  const u = p?.username ?? fallbackUsername;
  return u ? `@${u}` : "Sobiq a'zo";
}

/**
 * Full names for user ids (profiles are fetched once per id and shared by
 * every list on the page). Returns a lookup that falls back to the username.
 */
export function usePeople(ids: (number | null | undefined)[]) {
  const [, setTick] = useState(0);
  const key = [...new Set(ids.filter((x): x is number => typeof x === "number" && x > 0))].sort((a, b) => a - b).join(",");

  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    if (key) void load(key.split(",").map(Number));
    return () => {
      listeners.delete(fn);
    };
  }, [key]);

  return (userId: number | null | undefined, username?: string | null): string =>
    displayName(userId != null ? cache.get(userId) : undefined, username);
}
