"use client";

import { BookPlus, CheckCircle2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { BackLink, Container, PageShell } from "@/components/layout";
import { BookCover, Button, ButtonLink, Card, Input, Select, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import type { GetLibrarianSubmission } from "@/lib/api/types";
import { BOOK_LANGUAGE_OPTIONS } from "@/lib/library/labels";
import { libraryErrorMessage } from "@/lib/library/errors";

/** ISBN-10 or ISBN-13, hyphens and spaces allowed. */
function isbnValid(raw: string): boolean {
  const s = raw.replace(/[\s-]/g, "").toUpperCase();
  return /^\d{9}[\dX]$/.test(s) || /^\d{13}$/.test(s);
}

function urlValid(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** "Kitob taklif qilish" (ours): a missing book goes to the librarians' queue. Prefills `?nomi=`. */
export function SubmitBookPage() {
  const params = useSearchParams();
  const toast = useToast();
  const [title, setTitle] = useState(params.get("nomi") ?? "");
  const [author, setAuthor] = useState("");
  const [language, setLanguage] = useState("uz");
  const [isbn, setIsbn] = useState("");
  const [cover, setCover] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<GetLibrarianSubmission | null>(null);

  const errors = {
    title: !title.trim() ? "Kitob nomini kiriting." : undefined,
    author: !author.trim() ? "Muallifni kiriting." : undefined,
    isbn: isbn.trim() && !isbnValid(isbn) ? "ISBN 10 yoki 13 raqamdan iborat bo'ladi." : undefined,
    cover: cover.trim() && !urlValid(cover.trim()) ? "To'liq havola kiriting (https://…)." : undefined,
  };
  const valid = !Object.values(errors).some(Boolean);

  async function submit() {
    setTouched(true);
    if (!valid) return;
    setBusy(true);
    try {
      const res = await api.library.submissions.create({
        title: title.trim(),
        author_name: author.trim(),
        language,
        isbn: isbn.trim() ? isbn.replace(/[\s-]/g, "") : null,
        cover_url: cover.trim() || null,
      });
      setDone(res);
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageShell>
      <Container width="narrow" className="pt-4 sm:pt-6">
        <BackLink href="/kitoblar">Kitoblar</BackLink>
        <h1 className="mt-6 text-3xl font-bold tracking-tight text-ink sm:text-5xl">Kitob taklif qilish</h1>
        <p className="mt-2 max-w-2xl text-base text-muted">
          Katalogda yo&apos;q kitobni yozing. Kutubxonachilar tekshirib, katalogga qo&apos;shadi va sizga bildirishnoma keladi.
        </p>

        {done ? (
          <Card padding="lg" className="mt-7 text-center">
            <span className="mx-auto inline-flex size-16 items-center justify-center rounded-full bg-success-soft text-success">
              <CheckCircle2 className="size-8" aria-hidden />
            </span>
            <h2 className="mt-5 text-xl font-semibold text-ink sm:text-2xl">Taklifingiz yuborildi</h2>
            <p className="mx-auto mt-2 max-w-md text-[0.9375rem] text-muted">
              «{done.title}» kutubxonachilar navbatida. Odatda bir-ikki kun ichida ko&apos;rib chiqiladi.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button
                variant="secondary"
                onClick={() => {
                  setDone(null);
                  setTitle("");
                  setAuthor("");
                  setIsbn("");
                  setCover("");
                  setTouched(false);
                }}
              >
                Yana taklif qilish
              </Button>
              <ButtonLink href="/kitoblar">Katalogga qaytish</ButtonLink>
            </div>
          </Card>
        ) : (
          <Card padding="lg" className="mt-7">
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
              className="grid gap-6 md:grid-cols-[minmax(0,1fr)_10rem]"
            >
              <div className="space-y-5">
                <Input label="Kitob nomi" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} error={touched ? errors.title : undefined} required />
                <Input label="Muallif" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={255} error={touched ? errors.author : undefined} required />
                <Select label="Til" value={language} onChange={(e) => setLanguage(e.target.value)} options={BOOK_LANGUAGE_OPTIONS} />
                <Input
                  label="ISBN (ixtiyoriy)"
                  value={isbn}
                  onChange={(e) => setIsbn(e.target.value)}
                  inputMode="numeric"
                  maxLength={20}
                  error={errors.isbn}
                  hint="Kitobning orqa muqovasida yoki birinchi betlarida bo'ladi."
                />
                <Input
                  label="Muqova rasmi havolasi (ixtiyoriy)"
                  value={cover}
                  onChange={(e) => setCover(e.target.value)}
                  type="url"
                  error={errors.cover}
                  placeholder="https://"
                />
                <div className="flex justify-end pt-2">
                  <Button type="submit" size="lg" loading={busy} leftIcon={<BookPlus className="size-4" />}>
                    Yuborish
                  </Button>
                </div>
              </div>
              <div className="hidden md:block">
                <p className="mb-2 text-sm font-semibold text-ink">Ko&apos;rinishi</p>
                <BookCover title={title.trim() || "Kitob nomi"} author={author.trim() || null} src={cover && urlValid(cover) ? cover : null} size="lg" />
              </div>
            </form>
          </Card>
        )}
      </Container>
    </PageShell>
  );
}
