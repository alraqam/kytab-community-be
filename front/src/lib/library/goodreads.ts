import type { ShelfDefault } from "@/lib/api/types";

/** One row of a Goodreads "Export Library" CSV, as the import uses it. */
export interface GoodreadsRow {
  title: string;
  author: string;
  isbn: string | null;
  rating: number | null;
  status: ShelfDefault;
  /** Custom shelves ("Bookshelves" minus the exclusive one). */
  shelves: string[];
  /** "YYYY-MM-DD" */
  dateRead: string | null;
  review: string | null;
}

/** RFC 4180 CSV: quoted fields, doubled quotes, newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const EXCLUSIVE: Record<string, ShelfDefault> = {
  read: "read",
  "currently-reading": "currently_reading",
  "to-read": "want_to_read",
  "did-not-finish": "did_not_finish",
  dnf: "did_not_finish",
};

/** Goodreads wraps ISBNs as ="0451526538". */
const cleanIsbn = (v: string | undefined) => {
  const s = (v ?? "").replace(/[="\s]/g, "");
  return s || null;
};

/** null when the file does not look like a Goodreads export (no Title / Author columns). */
export function parseGoodreadsCsv(text: string): GoodreadsRow[] | null {
  const [header, ...rows] = parseCsv(text.replace(/^﻿/, ""));
  if (!header) return null;
  const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
  const c = {
    title: col("Title"),
    author: col("Author"),
    isbn13: col("ISBN13"),
    isbn: col("ISBN"),
    rating: col("My Rating"),
    exclusive: col("Exclusive Shelf"),
    shelves: col("Bookshelves"),
    dateRead: col("Date Read"),
    review: col("My Review"),
  };
  if (c.title < 0 || c.author < 0) return null;
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  return rows
    .map((r) => {
      const exclusive = get(r, c.exclusive).toLowerCase() || "to-read";
      const status = EXCLUSIVE[exclusive] ?? "want_to_read";
      const rating = Number(get(r, c.rating));
      const date = get(r, c.dateRead).replace(/\//g, "-");
      return {
        title: get(r, c.title).replace(/\s*\(.*?#\d+\)\s*$/, ""), // drop "(Series, #2)"
        author: get(r, c.author),
        isbn: cleanIsbn(r[c.isbn13]) ?? cleanIsbn(r[c.isbn]),
        rating: rating > 0 ? rating : null,
        status,
        shelves: get(r, c.shelves)
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s && s.toLowerCase() !== exclusive && !(s.toLowerCase() in EXCLUSIVE)),
        dateRead: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
        review: get(r, c.review).replace(/<br\s*\/?>/gi, "\n") || null,
      };
    })
    .filter((r) => r.title);
}

/** Small export used by "Namuna faylni yuklab olish" in mock mode. */
export const SAMPLE_GOODREADS_CSV = [
  "Book Id,Title,Author,ISBN,ISBN13,My Rating,Average Rating,Date Read,Date Added,Bookshelves,Exclusive Shelf,My Review",
  '1,Kecha va kunduz,Cho\'lpon,="",="",5,4.5,2026/03/02,2026/01/10,"read, sevimlilar",read,"Zebining taqdiri — o\'zbek nasridagi eng og\'ir sahifalardan."',
  '2,Dune,Frank Herbert,="0441013597",="9780441013593",0,4.3,,2026/02/01,to-read,to-read,',
  '3,Sapiens,Yuval Noah Harari,="",="9780062316097",4,4.4,2025/11/20,2025/10/01,read,read,',
  '4,Bolalik,Oybek,="",="",0,4.2,,2026/04/01,to-read,to-read,',
  '5,The Remains of the Day,Kazuo Ishiguro,="0679731725",="9780679731726",5,4.1,2026/05/14,2026/05/01,read,read,',
  '6,"Sariq devni minib",Xudoyberdi To\'xtaboyev,="",="",4,4.6,2026/06/30,2026/06/01,"read, bolalar",read,',
].join("\n");
