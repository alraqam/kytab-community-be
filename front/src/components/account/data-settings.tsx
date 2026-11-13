"use client";

import { BookMarked, Download, FileJson, MessagesSquare, Star, TrendingUp } from "lucide-react";
import { useState } from "react";
import { Button, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { accountErrorMessage } from "@/lib/account/errors";
import { SettingsSection } from "./settings-section";

const CONTENTS = [
  { icon: BookMarked, label: "Javonlar va kitoblar" },
  { icon: Star, label: "Baholar va taqrizlar" },
  { icon: TrendingUp, label: "O'qish jarayoni" },
  { icon: MessagesSquare, label: "Klubdagi yozuvlaringiz" },
];

/** Sozlamalar → Ma'lumotlarim: self-service export (FR-ACC-08). */
export function DataSettings() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      const { blob, filename } = await api.account.exportData();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("Arxiv tayyor", "Fayl yuklab olinmoqda.");
    } catch (e) {
      toast.error("Arxivni tayyorlab bo'lmadi", accountErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsSection
      title="Ma'lumotlarimni yuklab olish"
      description="Kytab Davra'dagi ma'lumotlaringizning nusxasi: JSON va CSV fayllar bitta ZIP arxivda."
    >
      <ul className="grid gap-2 sm:grid-cols-2">
        {CONTENTS.map(({ icon: Icon, label }) => (
          <li key={label} className="flex items-center gap-3 rounded-2xl bg-surface-muted px-4 py-3 text-[0.9375rem] font-medium text-ink">
            <Icon className="size-4.5 shrink-0 text-primary" aria-hidden />
            {label}
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-col gap-4 rounded-panel bg-primary-soft/60 p-4 sm:flex-row sm:items-center sm:p-5">
        <FileJson className="size-6 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 text-[0.8125rem] leading-relaxed text-text">
          Arxiv bir necha soniyada tayyorlanadi. Uni boshqa xizmatlarga ko&apos;chirish yoki shunchaki saqlab qo&apos;yish mumkin.
        </p>
        <Button leftIcon={<Download className="size-4" aria-hidden />} loading={busy} onClick={() => void download()}>
          Arxivni yuklab olish
        </Button>
      </div>
    </SettingsSection>
  );
}
