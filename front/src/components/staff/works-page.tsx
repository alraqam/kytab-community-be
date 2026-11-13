"use client";

import { BookCopy, ExternalLink, GitMerge, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { BookCover, Button, Card, ConfirmModal, EmptyState, Input, Modal, Select, Textarea, useToast } from "@/components/ui";
import { api, type GetWork } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { LANGUAGE_OPTIONS, languageLabel, staffErrorMessage } from "@/lib/staff/labels";
import { FilterRow, FilterSearch, ListSkeleton, LoadError, RowMenu, StaffHeading } from "./staff-ui";
import { WorkPicker } from "./work-picker";

/** Catalog works for librarians: edit details and links, merge duplicates, delete (our design). */
export function WorksPage() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const works = useQuery(() => api.staff.librarian.works.list(term), [term]);
  const [editing, setEditing] = useState<GetWork | "new" | null>(null);
  const [merging, setMerging] = useState<GetWork | null>(null);
  const [removing, setRemoving] = useState<GetWork | null>(null);
  const list = works.data ?? [];

  return (
    <>
      <StaffHeading
        title="Asarlar"
        description="Asar — kitobning tildan va nashrdan qat'i nazar umumiy yozuvi. Dublikatlarni birlashtiring: javonlar, taqrizlar va klub o'qishlari saqlanadi."
        action={
          <Button leftIcon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
            Yangi asar
          </Button>
        }
      />
      <FilterRow>
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            setTerm(q);
          }}
        >
          <FilterSearch
            value={q}
            onChange={(v) => {
              setQ(v);
              if (!v.trim() || v.trim().length > 2) setTerm(v);
            }}
            label="Asarni qidirish"
            placeholder="Asar nomi yoki muallif"
          />
        </form>
        {works.data && <span className="text-[0.875rem] text-muted">{list.length} ta asar</span>}
      </FilterRow>

      <div className="mt-5">
        {works.error && !works.data ? (
          <LoadError error={works.error} onRetry={works.reload} />
        ) : !works.data ? (
          <ListSkeleton rows={5} height="h-20" />
        ) : list.length === 0 ? (
          <EmptyState icon={<BookCopy />} title="Asar topilmadi" description="Boshqa so'z bilan qidiring yoki yangi asar yarating." />
        ) : (
          <Card padding="none" className="overflow-hidden">
            <ul className="divide-y divide-border">
              {list.map((w) => (
                <li key={w.id} className="flex items-center gap-3.5 px-4 py-3 sm:px-5">
                  <BookCover title={w.canonical_title} src={w.cover_url} size="xs" className="h-14 w-10 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{w.canonical_title}</p>
                    <p className="truncate text-[0.8125rem] text-muted">
                      {w.authors.map((a) => a.name).join(", ") || "Muallif yo'q"} · {languageLabel(w.primary_language)} · #{w.id}
                    </p>
                    {w.genres.length > 0 && <p className="mt-0.5 truncate text-xs text-muted">{w.genres.map((g) => g.name).join(" · ")}</p>}
                  </div>
                  <RowMenu
                    label={`${w.canonical_title}: amallar`}
                    items={[
                      { label: "Tahrirlash", icon: <Pencil className="size-4" />, onSelect: () => setEditing(w) },
                      { label: "Dublikatni birlashtirish", icon: <GitMerge className="size-4" />, onSelect: () => setMerging(w) },
                      { label: "Katalogda ochish", icon: <ExternalLink className="size-4" />, href: `/kitoblar/${w.id}` },
                      { type: "separator" as const },
                      { label: "O'chirish", icon: <Trash2 className="size-4" />, danger: true, onSelect: () => setRemoving(w) },
                    ]}
                  />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      {editing !== null && <WorkEditor initial={editing === "new" ? null : editing} onClose={() => setEditing(null)} onChanged={works.reload} />}
      {merging && (
        <MergeModal
          target={merging}
          onClose={() => setMerging(null)}
          onDone={() => {
            setMerging(null);
            works.reload();
          }}
        />
      )}
      <ConfirmModal
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={`«${removing?.canonical_title ?? ""}» o'chirilsinmi?`}
        description="Asar katalogdan butunlay o'chadi. Agar bu dublikat bo'lsa, o'chirish o'rniga birlashtiring — aks holda javon va taqrizlar yo'qoladi."
        confirmLabel="O'chirish"
        danger
        onConfirm={async () => {
          try {
            await api.staff.librarian.works.remove(removing!.id);
            toast.success("Asar o'chirildi");
            works.reload();
          } catch (e) {
            toast.error("Bajarilmadi", staffErrorMessage(e));
            throw e;
          }
        }}
      />
    </>
  );
}

function MergeModal({ target, onClose, onDone }: { target: GetWork; onClose(): void; onDone(): void }) {
  const toast = useToast();
  const [source, setSource] = useState<GetWork | null>(null);
  const [busy, setBusy] = useState(false);
  async function merge() {
    if (!source) return;
    setBusy(true);
    try {
      await api.staff.librarian.works.merge(target.id, source.id);
      toast.success("Birlashtirildi", `«${source.canonical_title}» → «${target.canonical_title}»`);
      onDone();
    } catch (e) {
      toast.error("Bajarilmadi", staffErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Dublikatni birlashtirish"
      description={`Tanlangan asardagi hamma narsa (nashrlar, javonlar, taqrizlar, klub o'qishlari, mualliflar va janrlar) «${target.canonical_title}» ga o'tadi, dublikat esa o'chiriladi.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button variant="danger" disabled={!source} loading={busy} onClick={merge} leftIcon={<GitMerge className="size-4" />}>
            Birlashtirish
          </Button>
        </>
      }
    >
      <WorkPicker value={source} onChange={setSource} exclude={[target.id]} initialQuery={target.canonical_title.split(" ")[0]} label="Dublikatni qidirish" />
    </Modal>
  );
}

/** Details form; once the work exists, its author / genre / series links are edited here too. */
function WorkEditor({ initial, onClose, onChanged }: { initial: GetWork | null; onClose(): void; onChanged(): void }) {
  const toast = useToast();
  const [work, setWork] = useState<GetWork | null>(initial);
  const [title, setTitle] = useState(initial?.canonical_title ?? "");
  const [language, setLanguage] = useState(initial?.primary_language ?? "uz");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [busy, setBusy] = useState(false);

  async function saveDetails() {
    setBusy(true);
    try {
      const body = { canonical_title: title.trim(), primary_language: language, description: description.trim() || null };
      if (work) {
        await api.staff.librarian.works.update(work.id, body);
        setWork({ ...work, ...body });
        toast.success("Saqlandi");
      } else {
        setWork(await api.staff.librarian.works.create(body));
        toast.success("Asar yaratildi", "Endi muallif va janrlarni bog'lang.");
      }
      onChanged();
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
      size="lg"
      title={work ? work.canonical_title : "Yangi asar"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Yopish
          </Button>
          <Button disabled={!title.trim()} loading={busy} onClick={saveDetails}>
            {work ? "Ma'lumotlarni saqlash" : "Yaratish"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Input label="Asar nomi" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={512} />
        <Select label="Asosiy til" value={language} onChange={(e) => setLanguage(e.target.value)} options={LANGUAGE_OPTIONS} />
        <Textarea label="Tavsif" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
      </div>
      {work && (
        <div className="mt-6 flex flex-col gap-5 border-t border-border pt-5">
          <LinkSection kind="authors" work={work} onChanged={onChanged} />
          <LinkSection kind="genres" work={work} onChanged={onChanged} />
          <LinkSection kind="series" work={work} onChanged={onChanged} />
        </div>
      )}
    </Modal>
  );
}

const KIND = {
  authors: { title: "Mualliflar", add: "Muallif qo'shish", empty: "Muallif bog'lanmagan." },
  genres: { title: "Janrlar", add: "Janr qo'shish", empty: "Janr bog'lanmagan." },
  series: { title: "Turkum", add: "Turkumga qo'shish", empty: "Turkumga kirmaydi." },
} as const;

function LinkSection({ kind, work, onChanged }: { kind: keyof typeof KIND; work: GetWork; onChanged(): void }) {
  const toast = useToast();
  const lib = api.staff.librarian;
  const options = useQuery(() => (kind === "authors" ? lib.authors.list() : kind === "genres" ? lib.genres.list() : lib.series.list()), [kind]);
  // Series membership is read from the series side (GetWork.series may be empty on some APIs).
  const linkedQuery = useQuery(
    async () => {
      if (kind !== "series") return null;
      const all = await lib.series.list();
      const lists = await Promise.all(all.map(async (s) => ((await lib.series.works(s.id)).some((w) => w.id === work.id) ? s : null)));
      return lists.filter((s): s is NonNullable<typeof s> => s !== null);
    },
    [kind, work.id],
  );
  const [linked, setLinked] = useState<{ id: number; name: string }[]>(kind === "authors" ? work.authors : kind === "genres" ? work.genres : []);
  const current = kind === "series" ? (linkedQuery.data ?? []) : linked;
  const [pick, setPick] = useState("");
  const [sequence, setSequence] = useState("");
  const [busy, setBusy] = useState(false);
  const free = (options.data ?? []).filter((o) => !current.some((c) => c.id === o.id));

  async function add() {
    const item = free.find((o) => String(o.id) === pick);
    if (!item) return;
    setBusy(true);
    try {
      if (kind === "authors") await lib.authors.link(item.id, work.id);
      else if (kind === "genres") await lib.genres.link(item.id, work.id);
      else await lib.series.link(item.id, work.id, sequence ? Number(sequence) : null);
      if (kind === "series") linkedQuery.reload();
      else setLinked([...linked, item]);
      setPick("");
      setSequence("");
      onChanged();
    } catch (e) {
      toast.error("Bog'lanmadi", staffErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    try {
      if (kind === "authors") await lib.authors.unlink(id, work.id);
      else if (kind === "genres") await lib.genres.unlink(id, work.id);
      else await lib.series.unlink(id, work.id);
      if (kind === "series") linkedQuery.reload();
      else setLinked(linked.filter((x) => x.id !== id));
      onChanged();
    } catch (e) {
      toast.error("Bajarilmadi", staffErrorMessage(e));
    }
  }

  const k = KIND[kind];
  return (
    <section aria-label={k.title}>
      <h3 className="text-sm font-semibold text-ink">{k.title}</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {current.length === 0 && <li className="text-[0.875rem] text-muted">{k.empty}</li>}
        {current.map((c) => (
          <li key={c.id} className="inline-flex h-8 items-center gap-1 rounded-full bg-surface-muted pr-1 pl-3 text-[0.875rem] text-ink">
            {c.name}
            <button type="button" onClick={() => remove(c.id)} aria-label={`${c.name}: bog'lanishni olib tashlash`} className="inline-flex size-6 items-center justify-center rounded-full text-muted hover:bg-surface-sunken hover:text-danger">
              <X className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">{k.add}</span>
          <select
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            className="h-10 w-full cursor-pointer rounded-full border border-border bg-surface px-4 text-[0.875rem] text-ink focus-visible:border-primary focus-visible:outline-none"
          >
            <option value="">{k.add}…</option>
            {free.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        {kind === "series" && (
          <label>
            <span className="sr-only">Turkumdagi o&apos;rni</span>
            <input
              type="number"
              min={1}
              value={sequence}
              onChange={(e) => setSequence(e.target.value)}
              placeholder="O'rni"
              className="h-10 w-24 rounded-full border border-border bg-surface px-4 text-[0.875rem] text-ink focus-visible:border-primary focus-visible:outline-none"
            />
          </label>
        )}
        <Button size="sm" variant="soft" disabled={!pick} loading={busy} onClick={add}>
          Qo&apos;shish
        </Button>
      </div>
    </section>
  );
}
