"use client";

import { ChevronDown, Library, Pencil, Plus, Tags, Trash2, UserPen, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, Card, ConfirmModal, EmptyState, Input, Modal, Textarea, useToast } from "@/components/ui";
import { api, type GetAuthor, type GetGenre, type GetSeries } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { cn } from "@/lib/cn";
import { staffErrorMessage } from "@/lib/staff/labels";
import { FilterRow, FilterSearch, ListSkeleton, LoadError, RowMenu, StaffHeading } from "./staff-ui";

type Kind = "authors" | "series" | "genres";
type Entity = GetAuthor | GetSeries | GetGenre;

const COPY: Record<Kind, { title: string; description: string; one: string; new: string; empty: string; publicHref?: (id: number) => string }> = {
  authors: {
    title: "Mualliflar",
    description: "Muallif nomi va qisqa bio katalogda va muallif sahifasida chiqadi.",
    one: "muallif",
    new: "Yangi muallif",
    empty: "Muallif topilmadi",
    publicHref: (id) => `/kitoblar/muallif/${id}`,
  },
  series: {
    title: "Turkumlar",
    description: "Ketma-ket o'qiladigan kitoblar (masalan, «Xamsa»). Tartibni asar muharririda «O'rni» bilan bering.",
    one: "turkum",
    new: "Yangi turkum",
    empty: "Turkum topilmadi",
    publicHref: (id) => `/kitoblar/turkum/${id}`,
  },
  genres: {
    title: "Janrlar",
    description: "Katalog filtrlari va klub janrlari shu ro'yxatdan olinadi. Slug manzilda ishlatiladi: /kitoblar?janr=slug.",
    one: "janr",
    new: "Yangi janr",
    empty: "Janr topilmadi",
  },
};

const ICON: Record<Kind, typeof Tags> = { authors: UserPen, series: Library, genres: Tags };

function entityApi(kind: Kind) {
  return api.staff.librarian[kind];
}

/** Authors, series or genres: list, create, edit, delete, and the works linked to each (our design). */
export function EntityPage({ kind }: { kind: Kind }) {
  const toast = useToast();
  const c = COPY[kind];
  const Icon = ICON[kind];
  const [q, setQ] = useState("");
  const list = useQuery<Entity[]>(() => entityApi(kind).list(), [kind]);
  const [editing, setEditing] = useState<Entity | "new" | null>(null);
  const [removing, setRemoving] = useState<Entity | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const needle = q.trim().toLowerCase();
  const items = (list.data ?? []).filter((e) => !needle || e.name.toLowerCase().includes(needle) || ("slug" in e && (e as GetGenre).slug.includes(needle)));

  return (
    <>
      <StaffHeading
        title={c.title}
        description={c.description}
        action={
          <Button leftIcon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
            {c.new}
          </Button>
        }
      />
      <FilterRow>
        <FilterSearch value={q} onChange={setQ} label={`${c.title}: qidirish`} placeholder="Nomi bo'yicha" />
        {list.data && <span className="text-[0.875rem] text-muted">{items.length} ta</span>}
      </FilterRow>

      <div className="mt-5">
        {list.error && !list.data ? (
          <LoadError error={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <ListSkeleton rows={5} height="h-16" />
        ) : items.length === 0 ? (
          <EmptyState icon={<Icon />} title={c.empty} />
        ) : (
          <Card padding="none" className="overflow-hidden">
            <ul className="divide-y divide-border">
              {items.map((e) => (
                <li key={e.id}>
                  <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
                    <button
                      type="button"
                      onClick={() => setOpen(open === e.id ? null : e.id)}
                      aria-expanded={open === e.id}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", open === e.id && "rotate-180")} aria-hidden />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-ink">{e.name}</span>
                        <span className="block truncate text-[0.8125rem] text-muted">
                          #{e.id}
                          {"slug" in e && ` · ${(e as GetGenre).slug}`}
                          {"bio" in e && e.bio && ` · ${e.bio}`}
                        </span>
                      </span>
                    </button>
                    <RowMenu
                      label={`${e.name}: amallar`}
                      items={[
                        { label: "Tahrirlash", icon: <Pencil className="size-4" />, onSelect: () => setEditing(e) },
                        ...(c.publicHref ? [{ label: "Sahifasini ochish", href: c.publicHref(e.id) }] : []),
                        { type: "separator" as const },
                        { label: "O'chirish", icon: <Trash2 className="size-4" />, danger: true, onSelect: () => setRemoving(e) },
                      ]}
                    />
                  </div>
                  {open === e.id && <LinkedWorks kind={kind} id={e.id} />}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      {editing !== null && (
        <EntityForm
          kind={kind}
          initial={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            list.reload();
          }}
        />
      )}
      <ConfirmModal
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={`«${removing?.name ?? ""}» o'chirilsinmi?`}
        description={`Bu ${c.one} barcha asarlardan uziladi. Asarlarning o'zi o'chmaydi.`}
        confirmLabel="O'chirish"
        danger
        onConfirm={async () => {
          try {
            await entityApi(kind).remove(removing!.id);
            toast.success("O'chirildi");
            list.reload();
          } catch (e) {
            toast.error("Bajarilmadi", staffErrorMessage(e));
            throw e;
          }
        }}
      />
    </>
  );
}

function LinkedWorks({ kind, id }: { kind: Kind; id: number }) {
  const toast = useToast();
  const works = useQuery(() => entityApi(kind).works(id), [kind, id]);
  return (
    <div className="bg-surface-muted/60 px-4 pt-1 pb-4 sm:px-5 sm:pl-12">
      {!works.data ? (
        <div className="h-8 animate-pulse rounded-lg bg-surface-sunken" />
      ) : works.data.length === 0 ? (
        <p className="text-[0.875rem] text-muted">Bog&apos;langan asar yo&apos;q. Asarlar bo&apos;limida muharrir orqali bog&apos;lang.</p>
      ) : (
        <ol className={cn("flex flex-col gap-1", kind === "series" && "list-decimal pl-5")}>
          {works.data.map((w) => (
            <li key={w.id} className="text-[0.875rem]">
              <span className="inline-flex items-center gap-1.5">
                <Link href={`/kitoblar/${w.id}`} className="font-medium text-ink hover:text-primary hover:underline">
                  {w.canonical_title}
                </Link>
                <button
                  type="button"
                  aria-label={`${w.canonical_title}: bog'lanishni olib tashlash`}
                  className="inline-flex size-6 items-center justify-center rounded-full text-muted hover:bg-surface-sunken hover:text-danger"
                  onClick={async () => {
                    try {
                      await entityApi(kind).unlink(id, w.id);
                      works.reload();
                    } catch (e) {
                      toast.error("Bajarilmadi", staffErrorMessage(e));
                    }
                  }}
                >
                  <X className="size-3.5" />
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[ʻʼ'`’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function EntityForm({ kind, initial, onClose, onSaved }: { kind: Kind; initial: Entity | null; onClose(): void; onSaved(): void }) {
  const toast = useToast();
  const [name, setName] = useState(initial?.name ?? "");
  const [bio, setBio] = useState(initial && "bio" in initial ? (initial.bio ?? "") : "");
  const [slug, setSlug] = useState(initial && "slug" in initial ? initial.slug : "");
  const [slugTouched, setSlugTouched] = useState(initial !== null);
  const [busy, setBusy] = useState(false);
  const effectiveSlug = slugTouched ? slug : slugify(name);
  const valid = name.trim() !== "" && (kind !== "genres" || /^[a-z0-9-]+$/.test(effectiveSlug));

  async function save() {
    setBusy(true);
    try {
      const lib = api.staff.librarian;
      if (kind === "authors") {
        const body = { name: name.trim(), bio: bio.trim() || null, photo_url: initial && "photo_url" in initial ? initial.photo_url : null };
        if (initial) await lib.authors.update(initial.id, body);
        else await lib.authors.create(body);
      } else if (kind === "genres") {
        const body = { name: name.trim(), slug: effectiveSlug };
        if (initial) await lib.genres.update(initial.id, body);
        else await lib.genres.create(body);
      } else {
        if (initial) await lib.series.update(initial.id, { name: name.trim() });
        else await lib.series.create({ name: name.trim() });
      }
      toast.success(initial ? "Saqlandi" : "Yaratildi");
      onSaved();
    } catch (e) {
      toast.error("Saqlanmadi", staffErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={initial ? `${initial.name}: tahrirlash` : COPY[kind].new}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button disabled={!valid} loading={busy} onClick={save}>
            Saqlash
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Input label="Nomi" value={name} onChange={(e) => setName(e.target.value)} maxLength={512} />
        {kind === "authors" && <Textarea label="Bio (ixtiyoriy)" value={bio} onChange={(e) => setBio(e.target.value)} rows={4} />}
        {kind === "genres" && (
          <Input
            label="Slug"
            value={effectiveSlug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value.toLowerCase());
            }}
            maxLength={512}
            hint="Kichik lotin harflari, raqamlar va chiziqcha."
            error={effectiveSlug && !/^[a-z0-9-]+$/.test(effectiveSlug) ? "Faqat a–z, 0–9 va «-»." : undefined}
          />
        )}
      </div>
    </Modal>
  );
}
