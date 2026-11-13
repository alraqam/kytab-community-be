"use client";

import { Library, MoreHorizontal, Pencil, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackLink, Container, PageShell } from "@/components/layout";
import { Alert, BookCover, Button, ButtonLink, ConfirmModal, DropdownMenu, EmptyState, Input, Modal, Select, useToast } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { ShelfVisibility } from "@/lib/api/types";
import { useQuery } from "@/lib/api/use-query";
import { authorNames, isDefaultShelfName } from "@/lib/library/catalog";
import { libraryErrorMessage } from "@/lib/library/errors";
import { shelfName, STATUS_LABEL, VISIBILITY_OPTIONS } from "@/lib/library/labels";

/** One of the user's own shelves (ours): books, rename, privacy, delete. */
export function CustomShelfPage({ shelfId }: { shelfId: number }) {
  const router = useRouter();
  const toast = useToast();
  const shelf = useQuery(() => api.library.shelves.get(shelfId), [shelfId]);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const data = shelf.data;
  const custom = data ? !data.shelf.is_default : false;

  async function setVisibility(v: ShelfVisibility) {
    try {
      await api.library.shelves.setVisibility(shelfId, v);
      shelf.reload();
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    }
  }

  async function removeBook(workId: number, title: string) {
    try {
      await api.library.shelves.removeFromShelf(shelfId, workId);
      toast.success(`«${title}» javondan olindi`);
      shelf.reload();
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    }
  }

  if (shelf.error instanceof ApiError && (shelf.error.status === 404 || shelf.error.status === 403)) {
    return (
      <PageShell>
        <Container className="py-16">
          <EmptyState icon={<Library />} title="Javon topilmadi" action={<ButtonLink href="/javon">Mening javonim</ButtonLink>} />
        </Container>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <Container className="pt-4 sm:pt-6">
        <BackLink href="/javon">Mening javonim</BackLink>
        {shelf.error && !data ? (
          <Alert tone="error" className="mt-6" action={<Button size="sm" variant="outline" onClick={shelf.reload}>Qayta urinish</Button>}>
            Javonni yuklab bo&apos;lmadi.
          </Alert>
        ) : !data ? (
          <div className="mt-6 h-64 animate-pulse rounded-card bg-surface shadow-card" aria-hidden />
        ) : (
          <>
            <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <h1 className="text-3xl font-bold tracking-tight break-words text-ink sm:text-5xl">{shelfName(data.shelf)}</h1>
                <p className="mt-2 text-[0.9375rem] text-muted">{data.books.length} kitob</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Select
                  aria-label="Kim ko'ra oladi"
                  value={data.shelf.visibility}
                  onChange={(e) => setVisibility(e.target.value as ShelfVisibility)}
                  options={VISIBILITY_OPTIONS}
                  className="w-52"
                />
                {custom && (
                  <DropdownMenu
                    items={[
                      { label: "Nomini o'zgartirish", icon: <Pencil />, onSelect: () => setRenaming(true) },
                      { label: "Javonni o'chirish", icon: <Trash2 />, danger: true, onSelect: () => setDeleting(true) },
                    ]}
                    trigger={(props) => (
                      <Button {...props} variant="outline" size="icon" aria-label="Javon amallari">
                        <MoreHorizontal className="size-5" />
                      </Button>
                    )}
                  />
                )}
              </div>
            </div>

            {data.books.length === 0 ? (
              <EmptyState
                className="mt-6"
                title="Javon bo'sh"
                description="Kitob sahifasida «Yana → Javonlarimga qo'shish» orqali kitob qo'shing."
                action={<ButtonLink href="/kitoblar">Katalogni ochish</ButtonLink>}
              />
            ) : (
              <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
                {data.books.map((b) => (
                  <li key={b.item.id} className="relative flex flex-col rounded-card bg-surface p-3 shadow-card">
                    {custom && (
                      <button
                        type="button"
                        onClick={() => removeBook(b.work.id, b.work.canonical_title)}
                        aria-label={`«${b.work.canonical_title}»ni javondan olish`}
                        className="absolute top-2 right-2 z-10 inline-flex size-8 items-center justify-center rounded-full bg-surface text-muted shadow-card hover:text-danger"
                      >
                        <X className="size-4" />
                      </button>
                    )}
                    <Link href={`/kitoblar/${b.work.id}`} className="group flex justify-center rounded-panel bg-surface-muted px-3 py-4">
                      <BookCover title={b.work.canonical_title} src={b.work.cover_url} size="md" />
                    </Link>
                    <Link href={`/kitoblar/${b.work.id}`} className="mt-3 line-clamp-2 px-1 font-semibold text-ink hover:text-primary">
                      {b.work.canonical_title}
                    </Link>
                    <p className="truncate px-1 text-sm text-muted">{authorNames(b.work)}</p>
                    {b.status && <p className="mt-1 px-1 text-[0.8125rem] font-medium text-success">{STATUS_LABEL[b.status]}</p>}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Container>

      {data && custom && (
        <>
          <RenameModal
            open={renaming}
            onClose={() => setRenaming(false)}
            current={data.shelf.name}
            onSave={async (name) => {
              await api.library.shelves.rename(shelfId, name);
              shelf.reload();
            }}
          />
          <ConfirmModal
            open={deleting}
            onClose={() => setDeleting(false)}
            title={`«${data.shelf.name}» javonini o'chirasizmi?`}
            description="Kitoblar katalogda va holat javonlaringizda qoladi, faqat shu javon o'chadi."
            confirmLabel="O'chirish"
            danger
            onConfirm={async () => {
              try {
                await api.library.shelves.remove(shelfId);
                toast.success("Javon o'chirildi");
                router.replace("/javon");
              } catch (e) {
                toast.error(libraryErrorMessage(e));
                throw e;
              }
            }}
          />
        </>
      )}
    </PageShell>
  );
}

function RenameModal({ open, onClose, current, onSave }: { open: boolean; onClose(): void; current: string; onSave(name: string): Promise<void> }) {
  return (
    <Modal open={open} onClose={onClose} size="sm" title="Javon nomi">
      {open && <RenameForm current={current} onClose={onClose} onSave={onSave} />}
    </Modal>
  );
}

function RenameForm({ current, onClose, onSave }: { current: string; onClose(): void; onSave(name: string): Promise<void> }) {
  const toast = useToast();
  const [name, setName] = useState(current);
  const [busy, setBusy] = useState(false);
  const trimmed = name.trim();
  const error = trimmed && isDefaultShelfName(trimmed) ? "Bu nom asosiy javonlarga tegishli." : undefined;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!trimmed || error) return;
        setBusy(true);
        try {
          await onSave(trimmed);
          onClose();
        } catch (err) {
          toast.error(libraryErrorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
      className="space-y-5"
    >
      <Input label="Nomi" value={name} onChange={(e) => setName(e.target.value)} maxLength={64} error={error} autoFocus />
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>
          Bekor qilish
        </Button>
        <Button type="submit" loading={busy} disabled={!trimmed || !!error || trimmed === current}>
          Saqlash
        </Button>
      </div>
    </form>
  );
}
