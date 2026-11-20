import type { ClubDiscoveryParams, ClubSizeFilter, ClubSort } from "@/lib/api";

/**
 * Catalog filters live in the URL so results can be shared and survive reloads:
 * ?q=…&turi=public&janr=klassika,roman&til=uz&azolar=lt20&faol=1&tartib=newest&sahifa=2
 */
export interface CatalogState {
  q: string;
  /** Checked types; both = no type filter. */
  types: ("public" | "private")[];
  genres: string[];
  languages: string[];
  size: ClubSizeFilter;
  active: boolean;
  /** "Mening klublarim", picked in the sort dropdown. */
  mine: boolean;
  sort: ClubSort;
  page: number;
}

export const CATALOG_PAGE_SIZE = 12;
const SIZES: ClubSizeFilter[] = ["any", "lt20", "20to100", "gt100"];
const SORTS: ClubSort[] = ["popular", "newest", "most_active"];

const list = (v: string | null) => (v ? v.split(",").filter(Boolean) : []);

export function parseCatalog(sp: URLSearchParams): CatalogState {
  const types = list(sp.get("turi")).filter((t): t is "public" | "private" => t === "public" || t === "private");
  const size = sp.get("azolar") as ClubSizeFilter;
  const sort = sp.get("tartib") as ClubSort;
  return {
    q: sp.get("q") ?? "",
    types: types.length ? types : ["public", "private"],
    genres: list(sp.get("janr")),
    languages: list(sp.get("til")),
    size: SIZES.includes(size) ? size : "any",
    active: sp.get("faol") === "1",
    mine: sp.get("mening") === "1",
    sort: SORTS.includes(sort) ? sort : "popular",
    page: Math.max(1, Number(sp.get("sahifa")) || 1),
  };
}

export function catalogQuery(s: CatalogState): string {
  const sp = new URLSearchParams();
  if (s.q.trim()) sp.set("q", s.q.trim());
  if (s.types.length === 1) sp.set("turi", s.types[0]);
  if (s.genres.length) sp.set("janr", s.genres.join(","));
  if (s.languages.length) sp.set("til", s.languages.join(","));
  if (s.size !== "any") sp.set("azolar", s.size);
  if (s.active) sp.set("faol", "1");
  if (s.mine) sp.set("mening", "1");
  if (s.sort !== "popular") sp.set("tartib", s.sort);
  if (s.page > 1) sp.set("sahifa", String(s.page));
  const q = sp.toString();
  return q ? `?${q}` : "";
}

export function toDiscoveryParams(s: CatalogState): ClubDiscoveryParams {
  return {
    q: s.q,
    types: s.types.length === 2 ? [] : s.types,
    genres: s.genres,
    languages: s.languages,
    size: s.size,
    activeThisWeek: s.active,
    mine: s.mine,
    sort: s.sort,
    page: s.page,
    size_per_page: CATALOG_PAGE_SIZE,
  };
}

export function activeFilterCount(s: CatalogState): number {
  return (s.types.length === 1 ? 1 : 0) + s.genres.length + s.languages.length + (s.size !== "any" ? 1 : 0) + (s.active ? 1 : 0);
}
