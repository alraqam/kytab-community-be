"use client";

import { Check, ChevronDown, ChevronRight, Library, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Container, PageShell } from "@/components/layout";
import { Alert, Avatar, BookCover, Button, ButtonLink, Card, DropdownMenu, EmptyState, Input, Modal, ProgressBar, Segmented, Tag, useToast, type DropdownItem } from "@/components/ui";
import { api } from "@/lib/api";
import type { ShelfBook, ShelfDefault, ShelfWithBooks } from "@/lib/api/types";
import type { ShelfVisibility } from "@/lib/api/types";
import { useQuery } from "@/lib/api/use-query";
import { useSession } from "@/lib/auth/session";
import { authorNames, isDefaultShelfName } from "@/lib/library/catalog";
import { libraryErrorMessage } from "@/lib/library/errors";
import { STATUS_LABEL, VISIBILITY_LABEL } from "@/lib/library/labels";
import { VisibilityPill } from "./visibility-pill";
import { useShelfStatuses } from "@/lib/library/use-statuses";
import { paths } from "@/lib/social/paths";
import { BookTile } from "./book-card";
import { GoalCard } from "./goal-card";
import { ProgressModal } from "./progress-modal";
import { ReviewModal } from "./review-modal";
import { StatusMenu } from "./status-menu";
import { Stars } from "./stars";

type Tab = "all" | ShelfDefault;
/** How many covers a row shows on "Hammasi" before "Hammasi · N". */
const ROW = 5;

/** 20 Mening javonim (K-Shelf). Signed-in only. */
export function ShelfPage() {
  const { user, profile } = useSession();
  const year = new Date().getFullYear();
  const library = useQuery(() => api.library.shelves.overview(), []);
  const goal = useQuery(() => api.library.goals.progress(year), [year]);
  const clubs = useQuery(() => api.clubs.myMemberships(), []);
  const [tab, setTab] = useState<Tab>("all");
  const [newShelf, setNewShelf] = useState(false);
  const [progressFor, setProgressFor] = useState<ShelfBook | null>(null);
  const [finishedFor, setFinishedFor] = useState<ShelfBook | null>(null);

  const shelves = library.data?.shelves ?? [];
  const byStatus = (s: ShelfDefault) => shelves.find((x) => x.shelf.is_default && x.shelf.name === s)?.books ?? [];
  const reading = byStatus("currently_reading");
  const want = byStatus("want_to_read");
  const read = [...byStatus("read")].sort((a, b) => (b.read_at ?? "").localeCompare(a.read_at ?? ""));
  const dnf = byStatus("did_not_finish");
  const readThisYear = read.filter((b) => b.read_at && new Date(b.read_at).getFullYear() === year);
  const custom = shelves.filter((s) => !s.shelf.is_default);

  function reload() {
    library.reload();
    goal.reload();
  }

  const name = profile?.fullname || user?.username || "Men";
  const subtitle = [
    user?.username ? `@${user.username}` : null,
    clubs.data ? `${clubs.data.length} klub` : null,
    `${year}-yilda ${goal.data?.read_count ?? readThisYear.length} kitob`,
  ].filter(Boolean);

  const tabs = [
    { value: "all" as Tab, label: "Hammasi" },
    { value: "currently_reading" as Tab, label: `${STATUS_LABEL.currently_reading} · ${reading.length}` },
    { value: "want_to_read" as Tab, label: `${STATUS_LABEL.want_to_read} · ${want.length}` },
    { value: "read" as Tab, label: `${STATUS_LABEL.read} · ${read.length}` },
    ...(dnf.length ? [{ value: "did_not_finish" as Tab, label: `${STATUS_LABEL.did_not_finish} · ${dnf.length}` }] : []),
  ];

  return (
    <PageShell>
      <Container className="pt-4 sm:pt-8">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="flex min-w-0 items-center gap-4 sm:gap-5">
            {user ? (
              <Link href={paths.profile({ id: user.id, username: user.username }, true)} aria-label="Profilim" className="shrink-0 rounded-full">
                <Avatar name={name} src={profile?.avatar} variant="solid" size="lg" className="transition-opacity hover:opacity-90 sm:size-18 sm:text-2xl" />
              </Link>
            ) : (
              <Avatar name={name} src={profile?.avatar} variant="solid" size="lg" className="sm:size-18 sm:text-2xl" />
            )}
            <div className="min-w-0">
              <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-5xl">Mening javonim</h1>
              <p className="mt-1 truncate text-[0.9375rem] text-muted">{subtitle.join(" · ")}</p>
            </div>
          </div>
        </div>

        {/* Phones: reading goal, then the tabs-and-shelves dropdown, then who can see the shelf. */}
        {goal.data && <GoalCard data={goal.data} editable onChanged={goal.reload} className="mt-6 lg:hidden" />}
        <div className="mt-4 flex flex-col gap-3 sm:hidden">
          <ShelfPicker<Tab> tabs={tabs} tab={tab} onTab={setTab} shelves={custom} onNewShelf={() => setNewShelf(true)} />
          {library.data && <DefaultVisibility shelves={shelves.filter((s) => s.shelf.is_default)} onChanged={library.reload} className="w-full" />}
        </div>
        <div className="mt-6 hidden items-center justify-between gap-3 sm:flex">
          <Segmented label="Javonlar" options={tabs} value={tab} onChange={setTab} className="min-w-0" />
          {library.data && <DefaultVisibility shelves={shelves.filter((s) => s.shelf.is_default)} onChanged={library.reload} className="shrink-0" />}
        </div>
        <NewShelfModal open={newShelf} onClose={() => setNewShelf(false)} onCreated={library.reload} />

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8">
          <div className="min-w-0">
            {library.error && !library.data ? (
              <Alert tone="error" action={<Button size="sm" variant="outline" onClick={library.reload}>Qayta urinish</Button>}>
                Javonni yuklab bo&apos;lmadi.
              </Alert>
            ) : !library.data ? (
              <div className="space-y-4" aria-hidden>
                <div className="h-44 animate-pulse rounded-card bg-surface shadow-card" />
                <div className="h-56 animate-pulse rounded-card bg-surface shadow-card" />
              </div>
            ) : tab === "all" ? (
              reading.length + want.length + read.length + dnf.length === 0 ? (
                <EmptyState
                  title="Javoningiz hali bo'sh"
                  description="Katalogdan kitob tanlab, «O'qimoqchiman», «O'qiyapman» yoki «O'qiganman» deb belgilang."
                  action={<ButtonLink href="/kitoblar">Katalogni ochish</ButtonLink>}
                />
              ) : (
                <div className="space-y-7 sm:space-y-9">
                  {reading.length > 0 && (
                    <section>
                      <h2 className="mb-3 text-lg font-semibold text-ink sm:mb-4 sm:text-2xl">{STATUS_LABEL.currently_reading}</h2>
                      <div className="grid gap-3 sm:gap-4 md:grid-cols-2">
                        {reading.map((b) => (
                          <ReadingCard key={b.item.id} book={b} onLog={() => setProgressFor(b)} />
                        ))}
                      </div>
                    </section>
                  )}
                  <CoverRow title={STATUS_LABEL.want_to_read} books={want} onAll={() => setTab("want_to_read")} addTile />
                  <CoverRow title={`${STATUS_LABEL.read} · ${year}`} books={readThisYear} total={read.length} onAll={() => setTab("read")} showRating />
                </div>
              )
            ) : (
              <StatusGrid books={tab === "currently_reading" ? reading : tab === "want_to_read" ? want : tab === "read" ? read : dnf} status={tab} onChanged={reload} onLog={setProgressFor} />
            )}
          </div>

          <aside className="space-y-4 sm:space-y-6">
            {goal.data ? <GoalCard data={goal.data} editable onChanged={goal.reload} className="hidden lg:block" /> : <div className="hidden h-72 animate-pulse rounded-card bg-surface shadow-card lg:block" aria-hidden />}
            <div className="hidden sm:block">
              <CustomShelves shelves={custom} onChanged={library.reload} />
            </div>
          </aside>
        </div>
      </Container>

      {progressFor && (
        <ShelfProgressModal
          book={progressFor}
          onClose={() => setProgressFor(null)}
          onSaved={reload}
          onFinished={() => {
            reload();
            setFinishedFor(progressFor);
          }}
        />
      )}
      <ReviewModal
        open={!!finishedFor}
        onClose={() => setFinishedFor(null)}
        mode="finished"
        workId={finishedFor?.work.id ?? 0}
        title={finishedFor?.work.canonical_title ?? ""}
        cover={finishedFor?.work.cover_url}
        onSaved={reload}
      />
    </PageShell>
  );
}

/** Loads the book's full progress (logs, period) before opening the modal. */
function ShelfProgressModal({ book, onClose, onSaved, onFinished }: { book: ShelfBook; onClose(): void; onSaved(): void; onFinished(): void }) {
  const toast = useToast();
  const current = useQuery(() => api.library.progress.current(book.work.id), [book.work.id]);
  if (current.loading && !current.data && !current.error) return null;
  return (
    <ProgressModal
      open
      onClose={onClose}
      workId={book.work.id}
      title={book.work.canonical_title}
      cover={book.work.cover_url}
      progress={current.data ?? null}
      totalPages={book.progress?.total ?? book.pages}
      onSaved={onSaved}
      onFinish={async (closed) => {
        if (!closed) {
          try {
            await api.library.progress.finish(book.work.id);
          } catch (e) {
            toast.error(libraryErrorMessage(e));
            return;
          }
        }
        onFinished();
      }}
    />
  );
}

function ReadingCard({ book, onLog }: { book: ShelfBook; onLog(): void }) {
  const p = book.progress;
  return (
    <Card padding="sm" className="flex gap-3.5 p-3.5 sm:gap-4 sm:p-5">
      <Link href={`/kitoblar/${book.work.id}`} className="shrink-0">
        <BookCover title={book.work.canonical_title} src={book.work.cover_url} size="md" className="h-[6.5rem] w-[4.5rem] text-xs sm:h-36 sm:w-24 sm:text-sm" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        {book.club_name && (
          <Tag tone="primary" size="xs" className="self-start">
            {book.club_name}
          </Tag>
        )}
        <Link href={`/kitoblar/${book.work.id}`} className="mt-2 truncate text-lg font-semibold text-ink hover:text-primary">
          {book.work.canonical_title}
        </Link>
        <p className="truncate text-sm text-muted">{authorNames(book.work)}</p>
        <div className="mt-auto pt-4">
          <div className="mb-2 flex items-center justify-between gap-2 text-[0.8125rem]">
            <span className="font-semibold text-ink">{p?.percent != null ? `${p.percent}%` : "—"}</span>
            {p?.total ? (
              <span className="text-muted">
                {p.pages_read} / {p.total} bet
              </span>
            ) : null}
          </div>
          <ProgressBar value={p?.pages_read ?? 0} max={p?.total ?? 100} size="sm" label={`${book.work.canonical_title}: o'qish jarayoni`} />
          <button type="button" onClick={onLog} className="mt-3 text-sm font-semibold text-primary hover:underline">
            Betni belgilash
          </button>
        </div>
      </div>
    </Card>
  );
}

function CoverRow({
  title,
  books,
  total,
  onAll,
  addTile,
  showRating,
}: {
  title: string;
  books: ShelfBook[];
  total?: number;
  onAll(): void;
  addTile?: boolean;
  showRating?: boolean;
}) {
  const count = total ?? books.length;
  if (!books.length && !addTile) return null;
  return (
    <section>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-ink sm:text-2xl">{title}</h2>
        {count > 0 && (
          <button type="button" onClick={onAll} className="text-[0.9375rem] font-semibold text-primary hover:underline">
            Hammasi · {count}
          </button>
        )}
      </div>
      <ul className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2 [scrollbar-width:none]">
        {books.slice(0, ROW).map((b) => (
          <li key={b.item.id}>
            <BookTile
              workId={b.work.id}
              title={b.work.canonical_title}
              author={authorNames(b.work)}
              cover={b.work.cover_url}
              footer={showRating && b.my_rating != null ? <Stars value={b.my_rating} size="xs" className="mt-1" /> : undefined}
            />
          </li>
        ))}
        {addTile && (
          <li>
            <Link
              href="/kitoblar"
              className="flex h-40 w-28 flex-col items-center justify-center gap-1 rounded-xl border-2 border-border bg-surface text-[0.9375rem] font-semibold text-primary hover:border-primary sm:h-44 sm:w-30"
            >
              <Plus className="size-5" aria-hidden />
              Qo&apos;shish
            </Link>
          </li>
        )}
      </ul>
    </section>
  );
}

function StatusGrid({ books, status, onChanged, onLog }: { books: ShelfBook[]; status: ShelfDefault; onChanged(): void; onLog(b: ShelfBook): void }) {
  const { set } = useShelfStatuses();
  if (!books.length) {
    return (
      <EmptyState
        title={`«${STATUS_LABEL[status]}» javoni bo'sh`}
        description="Katalogdan kitob qo'shing."
        action={<ButtonLink href="/kitoblar">Katalogni ochish</ButtonLink>}
      />
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 xl:grid-cols-4">
      {books.map((b) => (
        <li key={b.item.id} className="flex flex-col rounded-card bg-surface p-3 shadow-card">
          <Link href={`/kitoblar/${b.work.id}`} className="group flex justify-center rounded-panel bg-surface-muted px-3 py-4">
            <BookCover title={b.work.canonical_title} src={b.work.cover_url} size="md" />
          </Link>
          <Link href={`/kitoblar/${b.work.id}`} className="mt-3 line-clamp-2 px-1 font-semibold text-ink hover:text-primary">
            {b.work.canonical_title}
          </Link>
          <p className="truncate px-1 text-sm text-muted">{authorNames(b.work)}</p>
          <div className="mt-1 min-h-5 px-1 text-[0.8125rem] text-muted">
            {status === "read" && b.my_rating != null ? (
              <Stars value={b.my_rating} size="xs" />
            ) : status === "currently_reading" && b.progress?.percent != null ? (
              `${b.progress.percent}% · ${b.progress.pages_read}/${b.progress.total} bet`
            ) : status === "read" && b.read_at ? (
              new Date(b.read_at).getFullYear()
            ) : null}
          </div>
          <div className="mt-auto space-y-2 pt-3">
            {status === "currently_reading" && (
              <Button size="sm" variant="primary" block onClick={() => onLog(b)}>
                Betni belgilash
              </Button>
            )}
            <StatusMenu
              block
              status={b.status}
              onChange={async (s) => {
                await set(b.work.id, s);
                onChanged();
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function CustomShelves({ shelves, onChanged }: { shelves: ShelfWithBooks[]; onChanged(): void }) {
  const [open, setOpen] = useState(false);
  return (
    <Card padding="md">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-ink sm:text-xl">Javonlarim</h2>
        <Button variant="soft" size="icon-sm" aria-label="Yangi javon" onClick={() => setOpen(true)}>
          <Plus className="size-4.5" />
        </Button>
      </div>
      {shelves.length === 0 ? (
        <p className="text-sm text-muted">O&apos;z javonlaringizni yarating: «Qayta o&apos;qiyman», «Sovg&apos;a uchun»…</p>
      ) : (
        <ul className="space-y-2.5">
          {shelves.map(({ shelf, books }) => (
            <li key={shelf.id}>
              <Link href={`/javon/${shelf.id}`} className="flex items-center gap-3 rounded-panel bg-surface-muted p-3 hover:bg-surface-sunken">
                <span className="flex shrink-0 -space-x-3">
                  {books.slice(0, 3).map((b) => (
                    <BookCover key={b.item.id} title={b.work.canonical_title} src={b.work.cover_url} size="xs" className="h-11 w-8 rounded ring-2 ring-surface-muted" />
                  ))}
                  {books.length === 0 && <span className="h-11 w-8 rounded border-2 border-dashed border-border-strong" aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink">{shelf.name}</span>
                  <span className="text-[0.8125rem] text-muted">{books.length} kitob</span>
                </span>
                <ChevronRight className="size-4 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <NewShelfModal open={open} onClose={() => setOpen(false)} onCreated={onChanged} />
    </Card>
  );
}

/** "Yangi javon" form (Javonlarim card and the phone shelf picker). */
function NewShelfModal({ open, onClose, onCreated }: { open: boolean; onClose(): void; onCreated(): void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const trimmed = name.trim();
  const error = trimmed && isDefaultShelfName(trimmed) ? "Bu nom asosiy javonlarga tegishli." : undefined;

  async function create() {
    if (!trimmed || error) return;
    setBusy(true);
    try {
      await api.library.shelves.create(trimmed);
      toast.success("Javon yaratildi");
      onClose();
      setName("");
      onCreated();
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} size="sm" title="Yangi javon">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
        className="space-y-5"
      >
        <Input label="Javon nomi" value={name} onChange={(e) => setName(e.target.value)} maxLength={64} error={error} autoFocus placeholder="Masalan: Qayta o'qiyman" />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" loading={busy} disabled={!trimmed || !!error}>
            Yaratish
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Phones: one dropdown for the status tabs and the user's own shelves (which open their
 * page), plus "Yangi javon". Desktop keeps the tab bar and the Javonlarim card.
 */
function ShelfPicker<T extends string>({
  tabs,
  tab,
  onTab,
  shelves,
  onNewShelf,
}: {
  tabs: { value: T; label: string }[];
  tab: T;
  onTab(t: T): void;
  shelves: ShelfWithBooks[];
  onNewShelf(): void;
}) {
  const current = tabs.find((t) => t.value === tab) ?? tabs[0];
  const items: DropdownItem[] = [
    ...tabs.map((t): DropdownItem => ({ label: t.label, icon: t.value === tab ? <Check /> : <span className="inline-block size-4" />, onSelect: () => onTab(t.value) })),
    ...(shelves.length ? [{ type: "separator" as const }] : []),
    ...shelves.map(({ shelf, books }): DropdownItem => ({ label: `${shelf.name} · ${books.length}`, icon: <Library />, href: `/javon/${shelf.id}` })),
    { type: "separator" },
    { label: "Yangi javon", icon: <Plus />, onSelect: onNewShelf },
  ];
  return (
    <DropdownMenu
      align="start"
      className="w-full"
      items={items}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          aria-label={`Javonlar: ${current.label}`}
          className="flex h-12 w-full items-center gap-2 rounded-full bg-surface px-5 text-left text-[0.9375rem] font-semibold text-ink shadow-card"
        >
          <span className="min-w-0 flex-1 truncate">{current.label}</span>
          <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden />
        </button>
      )}
    />
  );
}

/**
 * "Kim ko'ra oladi" for the four status shelves at once, at the top of Javonim (same
 * control as on a custom shelf). Shows "Har xil" when the shelves differ.
 */
function DefaultVisibility({ shelves, onChanged, className }: { shelves: ShelfWithBooks[]; onChanged(): void; className?: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const values = new Set(shelves.map((s) => s.shelf.visibility));
  const value = values.size === 1 ? [...values][0] : "";

  async function change(v: ShelfVisibility) {
    setBusy(true);
    try {
      await Promise.all(shelves.map((s) => api.library.shelves.setVisibility(s.shelf.id, v)));
      toast.success(`Javoningiz: ${VISIBILITY_LABEL[v].toLowerCase()}`);
      onChanged();
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return <VisibilityPill value={value} onChange={change} busy={busy} disabled={shelves.length === 0} className={className} />;
}
