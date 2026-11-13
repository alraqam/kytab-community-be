"use client";

import { CheckCircle2, FileUp, Send } from "lucide-react";
import { useRef, useState } from "react";
import { BackLink, Container, PageShell } from "@/components/layout";
import { Alert, Button, ButtonLink, Card, Tag, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import type { GetGoodreadsImportRow, GoodreadsImportReport } from "@/lib/api/types";
import { useQuery } from "@/lib/api/use-query";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { libraryErrorMessage } from "@/lib/library/errors";

const MAX_BYTES = 5 * 1024 * 1024;

/** Goodreads CSV import (ours) with the report of books the catalog could not match. */
export function GoodreadsImportPage() {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [report, setReport] = useState<GoodreadsImportReport | null>(null);
  const rows = useQuery(() => api.library.goodreads.rows(), []);

  function pick(f: File | undefined) {
    setError(null);
    setReport(null);
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".csv")) return setError("CSV fayl tanlang (goodreads_library_export.csv).");
    if (f.size > MAX_BYTES) return setError("Fayl 5 MB dan katta bo'lmasin.");
    setFile(f);
  }

  async function upload() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.library.goodreads.importCsv(file);
      setReport(res);
      setFile(null);
      rows.reload();
    } catch (e) {
      setError(libraryErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function submitRow(row: GetGoodreadsImportRow) {
    try {
      await api.library.goodreads.submitRow(row.id);
      toast.success(`«${row.title}» kutubxonachilarga yuborildi`);
      rows.reload();
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    }
  }

  const unmatched = rows.data ?? [];

  return (
    <PageShell>
      <Container width="narrow" className="pt-4 sm:pt-6">
        <BackLink href="/javon">Mening javonim</BackLink>
        <h1 className="mt-6 text-3xl font-bold tracking-tight text-ink sm:text-5xl">Goodreads&apos;dan ko&apos;chirish</h1>
        <p className="mt-2 max-w-2xl text-base text-muted">
          Goodreads&apos;dagi javonlaringiz, baholaringiz va fikrlaringizni bir marta yuklab, shu yerda davom eting.
        </p>

        <Card padding="lg" className="mt-7">
          <ol className="mb-6 space-y-2 text-[0.9375rem] text-text">
            <li>
              <span className="font-semibold text-ink">1.</span> Goodreads&apos;da <span className="font-semibold">My Books → Import and export</span> sahifasini oching.
            </li>
            <li>
              <span className="font-semibold text-ink">2.</span> <span className="font-semibold">Export Library</span> tugmasini bosib, CSV faylni yuklab oling.
            </li>
            <li>
              <span className="font-semibold text-ink">3.</span> Faylni shu yerga tashlang.
            </li>
          </ol>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              pick(e.dataTransfer.files[0]);
            }}
            className={cn(
              "flex flex-col items-center rounded-panel border-2 border-dashed px-6 py-10 text-center transition-colors",
              drag ? "border-primary bg-primary-soft" : "border-border bg-surface-muted",
            )}
          >
            <span className="inline-flex size-14 items-center justify-center rounded-full bg-surface text-primary shadow-card">
              <FileUp className="size-6" aria-hidden />
            </span>
            {file ? (
              <p className="mt-4 font-semibold break-all text-ink">{file.name}</p>
            ) : (
              <p className="mt-4 text-[0.9375rem] text-muted">CSV faylni shu yerga tashlang yoki tanlang</p>
            )}
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <Button variant="outline" onClick={() => input.current?.click()}>
                {file ? "Boshqa fayl" : "Fayl tanlash"}
              </Button>
              {file && (
                <Button loading={busy} onClick={upload}>
                  Yuklash
                </Button>
              )}
            </div>
            <input
              ref={input}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              aria-label="Goodreads CSV fayli"
              onChange={(e) => {
                pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          {error && (
            <Alert tone="error" className="mt-4">
              {error}
            </Alert>
          )}
          {report && (
            <Alert tone="success" className="mt-4" title="Ko'chirish tugadi">
              {report.total_rows} ta qatordan {report.imported_count} ta kitob javoningizga qo&apos;shildi
              {report.skipped_count ? `, ${report.skipped_count} tasi allaqachon javoningizda edi` : ""}
              {report.unmatched.length ? `, ${report.unmatched.length} tasi katalogda topilmadi (pastda).` : "."}
            </Alert>
          )}
        </Card>

        <section className="mt-8">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-ink sm:text-2xl">Topilmagan kitoblar</h2>
              <p className="mt-1 text-[0.9375rem] text-muted">Katalogda yo&apos;q kitoblarni kutubxonachilarga yuboring; qo&apos;shilgach o&apos;zingiz javonga qo&apos;yasiz.</p>
            </div>
          </div>
          {rows.loading && !rows.data ? (
            <div className="h-32 animate-pulse rounded-card bg-surface shadow-card" aria-hidden />
          ) : unmatched.length === 0 ? (
            <Card padding="md" className="flex items-center gap-3 text-[0.9375rem] text-muted">
              <CheckCircle2 className="size-5 text-success" aria-hidden />
              Hammasi joyida: topilmagan kitob yo&apos;q.
            </Card>
          ) : (
            <Card padding="none">
              <ul className="divide-y divide-border">
                {unmatched.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center gap-3 px-5 py-4 sm:px-6">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-ink">{row.title}</p>
                      <p className="text-sm text-muted">
                        {[row.author_name, row.isbn ? `ISBN ${row.isbn}` : null, formatDate(row.created_at)].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    {row.status === "submitted" ? (
                      <Tag tone="success" size="sm" icon={<CheckCircle2 className="size-3.5" />}>
                        Yuborilgan
                      </Tag>
                    ) : (
                      <Button size="sm" variant="soft" leftIcon={<Send className="size-3.5" />} onClick={() => submitRow(row)}>
                        Kutubxonachiga yuborish
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <p className="mt-6 text-sm text-muted">
            Ro&apos;yxatda yo&apos;q kitob bormi?{" "}
            <ButtonLink href="/kitoblar/yangi" variant="ghost" size="sm" className="px-1">
              Qo&apos;lda taklif qiling
            </ButtonLink>
          </p>
        </section>
      </Container>
    </PageShell>
  );
}
