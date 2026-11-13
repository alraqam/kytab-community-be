/**
 * Editable mock catalog for the librarian tools (phase 9). The library mocks read
 * the seed arrays directly, so librarian changes are applied to those arrays in
 * place and saved under `kd.mock.catalog.v1` (clear it to reset the catalog).
 */
import type { GetAuthor, GetGenre, GetWork } from "@/lib/api/types";
import { seedAuthors, seedGenres, seedSeries, seedWorks } from "./seed";

const KEY = "kd.mock.catalog.v1";

type SeriesRow = (typeof seedSeries)[number];

interface CatalogSnapshot {
  works: GetWork[];
  authors: GetAuthor[];
  series: SeriesRow[];
  genres: GetGenre[];
  nextId: number;
}

let hydrated = false;
let nextIdValue = 9000;

function replace<T>(target: T[], items: T[]) {
  target.splice(0, target.length, ...items);
}

/** Applies the saved catalog to the seed arrays (once per page load, browser only). */
export function hydrateCatalog() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as CatalogSnapshot;
    replace(seedWorks, saved.works);
    replace(seedAuthors, saved.authors);
    replace(seedSeries, saved.series);
    replace(seedGenres, saved.genres);
    nextIdValue = saved.nextId;
  } catch {
    /* storage unavailable or bad data: keep the seed */
  }
}

export const catalog = {
  get works() {
    hydrateCatalog();
    return seedWorks;
  },
  get authors() {
    hydrateCatalog();
    return seedAuthors;
  },
  get series() {
    hydrateCatalog();
    return seedSeries;
  },
  get genres() {
    hydrateCatalog();
    return seedGenres;
  },
  nextId() {
    hydrateCatalog();
    nextIdValue += 1;
    return nextIdValue;
  },
  /** Runs a change on the seed arrays and saves the whole catalog. */
  mutate<T>(fn: () => T): T {
    hydrateCatalog();
    const result = fn();
    try {
      const snapshot: CatalogSnapshot = { works: seedWorks, authors: seedAuthors, series: seedSeries, genres: seedGenres, nextId: nextIdValue };
      window.localStorage.setItem(KEY, JSON.stringify(snapshot));
    } catch {
      /* storage unavailable */
    }
    return result;
  },
};

hydrateCatalog();
