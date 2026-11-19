"use client";

import { BookPlus, Check, Inbox, Link2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, Card, ConfirmModal, EmptyState, Input, Modal, RadioCards, Segmented, Select, Tag, Textarea, useToast } from "@/components/ui";
import { api, type GetLibrarianSubmission, type GetWork, type LibrarianSubmissionStatus } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { formatRelative } from "@/lib/format";
import { LANGUAGE_OPTIONS, languageLabel, staffErrorMessage } from "@/lib/staff/labels";
import { FilterRow, FilterSearch, ListSkeleton, LoadError, StaffHeading } from "./staff-ui";
import { WorkPicker } from "./work-picker";

const STATUS: Record<LibrarianSubmissionStatus, { label: string; tone: "warning" | "success" | "neutral" }> = {
  pending: { label: "Kutilmoqda", tone: "warning" },
  approved: { label: "Tasdiqlangan", tone: "success" },
  rejected: { label: "Rad etilgan", tone: "neutral" },
};

/**
 * Librarian queue: books readers asked to add. Approve = link to a catalog work (existing or new).
 * `readOnly` is the admin console's view (FR-ADM-01 oversight): same list, no decisions.
 */
export function SubmissionsPage({ readOnly = false }: { readOnly?: boolean } = {}) {
  const toast = useToast();
  const [tab, setTab] = useState<LibrarianSubmissionStatus>("pending");
  const [q, setQ] = useState("");
  const all = useQuery(() => api.staff.librarian.submissions(), []);
  const [approving, setApproving] = useState<GetLibrarianSubmission | null>(null);
  const [rejecting, setRejecting] = useState<GetLibrarianSubmission | null>(null);

  const needle = q.trim().toLowerCase();
  const list = (all.data ?? []).filter((s) => s.status === tab && (!needle || s.title.toLowerCase().includes(needle) || s.author_name.toLowerCase().includes(needle)));
  const count = (st: LibrarianSubmissionStatus) => (all.data ?? []).filter((s) => s.status === st).length;

  return (
    <>
      <StaffHeading
        title={readOnly ? "Kitob takliflari" : "Takliflar navbati"}
        description={
          readOnly
            ? "Kitobxonlar taklif qilgan kitoblar va kutubxonachilarning qarorlari. Faqat ko'rish uchun: tasdiqlash va rad etish kutubxonachilar ishi."
            : "Kitobxonlar katalogda topmagan kitoblarni taklif qiladi. Tasdiqlashda taklifni mavjud asarga bog'lang yoki yangi asar yarating — dublikatlardan saqlaning."
        }
      />
      <Segmented
        className="mt-6"
        size="sm"
        label="Takliflar holati"
        value={tab}
        onChange={setTab}
        options={[
          { value: "pending", label: "Kutilmoqda", count: count("pending") },
          { value: "approved", label: "Tasdiqlangan" },
          { value: "rejected", label: "Rad etilgan" },
        ]}
      />
      <FilterRow>
        <FilterSearch value={q} onChange={setQ} label="Takliflarni qidirish" placeholder="Kitob nomi yoki muallif" />
      </FilterRow>

      <div className="mt-5">
        {all.error && !all.data ? (
          <LoadError error={all.error} onRetry={all.reload} />
        ) : !all.data ? (
          <ListSkeleton rows={3} height="h-32" />
        ) : list.length === 0 ? (
          <EmptyState icon={<Inbox />} title={tab === "pending" ? "Navbat bo'sh" : "Hech narsa yo'q"} description={tab === "pending" ? "Yangi taklif kelganda shu yerda ko'rinadi." : undefined} />
        ) : (
          <ul className="flex flex-col gap-3">
            {list.map((s) => {
              const st = STATUS[s.status];
              return (
                <li key={s.id}>
                  <Card padding="md" className="flex flex-col gap-4 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-ink">{s.title}</h3>
                        <Tag size="xs" tone={st.tone}>
                          {st.label}
                        </Tag>
                      </div>
                      <p className="mt-1 text-[0.9375rem] text-text">{s.author_name}</p>
                      <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem] text-muted">
                        <div>
                          <dt className="inline">Til: </dt>
                          <dd className="inline">{languageLabel(s.language)}</dd>
                        </div>
                        {s.isbn && (
                          <div>
                            <dt className="inline">ISBN: </dt>
                            <dd className="inline tabular-nums">{s.isbn}</dd>
                          </div>
                        )}
                        <div>
                          <dt className="inline">Taklif qildi: </dt>
                          <dd className="inline">
                            @{s.submitted_by_username ?? s.submitted_by_id} · {formatRelative(s.created_at)}
                          </dd>
                        </div>
                      </dl>
                      {s.status !== "pending" && (
                        <p className="mt-2 text-[0.8125rem] text-muted">
                          {s.status === "approved" ? "Tasdiqladi" : "Rad etdi"}: @{s.reviewed_by_username ?? s.reviewed_by_id}
                          {s.reviewed_at && ` · ${formatRelative(s.reviewed_at)}`}
                          {s.resulting_work_id && (
                            <>
                              {" · "}
                              <Link href={`/kitoblar/${s.resulting_work_id}`} className="font-medium text-primary hover:underline">
                                {s.resulting_work_title ?? `Asar #${s.resulting_work_id}`}
                              </Link>
                            </>
                          )}
                        </p>
                      )}
                    </div>
                    {!readOnly && (
                      <div className="flex shrink-0 flex-wrap gap-2">
                        {s.status === "pending" && (
                          <>
                            <Button size="sm" leftIcon={<Check className="size-4" />} onClick={() => setApproving(s)}>
                              Tasdiqlash
                            </Button>
                            <Button size="sm" variant="secondary" leftIcon={<X className="size-4" />} onClick={() => setRejecting(s)}>
                              Rad etish
                            </Button>
                          </>
                        )}
                        {s.status === "approved" && !s.resulting_work_id && (
                          <Button size="sm" variant="soft" leftIcon={<Link2 className="size-4" />} onClick={() => setApproving(s)}>
                            Asarga bog&apos;lash
                          </Button>
                        )}
                      </div>
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {approving && (
        <ApproveModal
          submission={approving}
          onClose={() => setApproving(null)}
          onDone={() => {
            setApproving(null);
            all.reload();
          }}
        />
      )}
      <ConfirmModal
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title={`«${rejecting?.title ?? ""}» rad etilsinmi?`}
        description="Masalan, kitob allaqachon katalogda bo'lsa yoki ma'lumot noto'g'ri bo'lsa. Kitobxon qayta taklif qilishi mumkin."
        confirmLabel="Rad etish"
        danger
        onConfirm={async () => {
          try {
            await api.staff.librarian.reject(rejecting!.id);
            toast.success("Taklif rad etildi");
            all.reload();
          } catch (e) {
            toast.error("Bajarilmadi", staffErrorMessage(e));
            throw e;
          }
        }}
      />
    </>
  );
}

type Mode = "existing" | "new";

function ApproveModal({ submission: s, onClose, onDone }: { submission: GetLibrarianSubmission; onClose(): void; onDone(): void }) {
  const toast = useToast();
  const [mode, setMode] = useState<Mode>("existing");
  const [work, setWork] = useState<GetWork | null>(null);
  const [title, setTitle] = useState(s.title);
  const [language, setLanguage] = useState(LANGUAGE_OPTIONS.some((o) => o.value === s.language) ? s.language : "other");
  const [description, setDescription] = useState("");
  const authors = useQuery(() => api.staff.librarian.authors.list(s.author_name), [s.author_name]);
  const [authorChoice, setAuthorChoice] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const exact = authors.data?.find((a) => a.name.toLowerCase() === s.author_name.toLowerCase());
  const author = authorChoice || (exact ? String(exact.id) : "new");
  const canSave = mode === "existing" ? work !== null : title.trim() !== "";

  async function save() {
    setBusy(true);
    try {
      let target = work;
      if (mode === "new") {
        target = await api.staff.librarian.works.create({ canonical_title: title.trim(), description: description.trim() || null, primary_language: language === "other" ? s.language : language });
        const authorId = author === "new" ? (await api.staff.librarian.authors.create({ name: s.author_name, bio: null, photo_url: null })).id : Number(author);
        await api.staff.librarian.authors.link(authorId, target.id);
      }
      // Pending: one call approves and links (the reader is notified with a link to this book).
      if (s.status === "pending") await api.staff.librarian.approve(s.id, target!.id);
      else await api.staff.librarian.setWork(s.id, target!.id);
      toast.success("Taklif tasdiqlandi", `«${target!.canonical_title}» bilan bog'landi.`);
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
      title={s.status === "pending" ? "Taklifni tasdiqlash" : "Asarga bog'lash"}
      description={`«${s.title}» — ${s.author_name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button disabled={!canSave} loading={busy} onClick={save} leftIcon={mode === "new" ? <BookPlus className="size-4" /> : <Link2 className="size-4" />}>
            {mode === "new" ? "Asar yaratish va tasdiqlash" : "Bog'lash va tasdiqlash"}
          </Button>
        </>
      }
    >
      <RadioCards
        label="Qanday tasdiqlaysiz?"
        value={mode}
        onChange={setMode}
        layout="rows"
        options={[
          { value: "existing", label: "Katalogdagi asarga bog'lash", description: "Kitob boshqa nom yoki tilda allaqachon bor bo'lsa." },
          { value: "new", label: "Yangi asar yaratish", description: "Katalogda umuman yo'q bo'lsa." },
        ]}
      />
      <div className="mt-5">
        {mode === "existing" ? (
          <WorkPicker value={work} onChange={setWork} initialQuery={s.title} />
        ) : (
          <div className="flex flex-col gap-4">
            <Input label="Asar nomi" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={512} />
            <Select label="Asosiy til" value={language} onChange={(e) => setLanguage(e.target.value)} options={LANGUAGE_OPTIONS} />
            <Select
              label="Muallif"
              value={author}
              onChange={(e) => setAuthorChoice(e.target.value)}
              hint={exact ? "Katalogda shu nomli muallif bor — u tanlandi." : undefined}
              options={[{ value: "new", label: `Yangi muallif: ${s.author_name}` }, ...(authors.data ?? []).map((a) => ({ value: String(a.id), label: `${a.name} (#${a.id})` }))]}
            />
            <Textarea label="Tavsif (ixtiyoriy)" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
          </div>
        )}
      </div>
    </Modal>
  );
}
