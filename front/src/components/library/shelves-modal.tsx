"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button, Checkbox, Input, Modal, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { isDefaultShelfName } from "@/lib/library/catalog";
import { libraryErrorMessage } from "@/lib/library/errors";

interface ShelvesModalProps {
  open: boolean;
  onClose(): void;
  workId: number;
  title: string;
  /** Custom shelves that already hold the book. */
  shelfIds: number[];
  onChanged(): void;
}

/** "Javonlarga qo'shish": puts the book on custom shelves (labels; the status stays). */
export function ShelvesModal({ open, onClose, title, ...rest }: ShelvesModalProps) {
  return (
    <Modal open={open} onClose={onClose} size="sm" title="Javonlarim" description={`«${title}» qaysi javonlarda tursin?`}>
      {open && <ShelvesForm {...rest} onClose={onClose} />}
    </Modal>
  );
}

function ShelvesForm({ workId, shelfIds, onChanged, onClose }: Omit<ShelvesModalProps, "open" | "title">) {
  const toast = useToast();
  const library = useQuery(() => api.library.shelves.overview(), []);
  const [selected, setSelected] = useState<number[]>(shelfIds);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const custom = (library.data?.shelves ?? []).filter((s) => !s.shelf.is_default);

  async function create() {
    const n = name.trim();
    if (!n) return;
    if (isDefaultShelfName(n)) return toast.error("Bu nom asosiy javonlarga tegishli.");
    setBusy(true);
    try {
      const shelf = await api.library.shelves.create(n);
      setSelected((s) => [...s, shelf.id]);
      setName("");
      library.reload();
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    try {
      const add = selected.filter((id) => !shelfIds.includes(id));
      const remove = shelfIds.filter((id) => !selected.includes(id));
      await Promise.all([
        ...add.map((id) => api.library.shelves.addToShelf(id, workId)),
        ...remove.map((id) => api.library.shelves.removeFromShelf(id, workId)),
      ]);
      if (add.length || remove.length) toast.success("Javonlar yangilandi");
      onChanged();
      onClose();
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {library.loading && !library.data ? (
        <div className="h-24 animate-pulse rounded-panel bg-surface-muted" />
      ) : custom.length === 0 ? (
        <p className="text-[0.9375rem] text-muted">Hali o&apos;z javoningiz yo&apos;q. Birinchisini yarating: «Qayta o&apos;qiyman», «Yozgi ro&apos;yxat»…</p>
      ) : (
        <ul className="space-y-3">
          {custom.map(({ shelf, books }) => (
            <li key={shelf.id}>
              <Checkbox
                checked={selected.includes(shelf.id)}
                onChange={(on) => setSelected((s) => (on ? [...s, shelf.id] : s.filter((x) => x !== shelf.id)))}
                label={shelf.name}
                description={`${books.length} kitob`}
              />
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
        className="flex items-end gap-2"
      >
        <Input label="Yangi javon" value={name} onChange={(e) => setName(e.target.value)} maxLength={64} placeholder="Javon nomi" className="flex-1" />
        <Button type="submit" variant="soft" size="icon" aria-label="Javon yaratish" disabled={!name.trim() || busy}>
          <Plus className="size-5" />
        </Button>
      </form>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>
          Bekor qilish
        </Button>
        <Button loading={busy} onClick={save}>
          Saqlash
        </Button>
      </div>
    </div>
  );
}
