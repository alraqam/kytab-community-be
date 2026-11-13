"use client";

import { FileText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, EmptyState, Tag, useToast } from "@/components/ui";
import { api, type GetConsent, type GetLegalDocument } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { accountErrorMessage } from "@/lib/account/errors";
import { DOC_LABEL, DOC_PATH } from "@/lib/auth/consent-gate";
import { formatDate } from "@/lib/format";
import { SectionSkeleton, SettingsSection } from "./settings-section";

interface Data {
  docs: GetLegalDocument[];
  consents: GetConsent[];
}

/** Sozlamalar → Huquqiy hujjatlar: current versions, what the user accepted, re-consent (FR-MOD-06). */
export function LegalSettings() {
  const data = useQuery<Data>(
    () => Promise.all([api.legal.currentDocuments(), api.legal.myConsents()]).then(([docs, consents]) => ({ docs, consents })),
    [],
  );
  const toast = useToast();
  const [busy, setBusy] = useState<number | null>(null);

  if (!data.data) return <SectionSkeleton height="h-72" />;
  const { docs, consents } = data.data;
  const history = [...consents].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  async function accept(doc: GetLegalDocument) {
    setBusy(doc.id);
    try {
      await api.legal.consent(doc.id);
      toast.success("Qabul qilindi", `${DOC_LABEL[doc.document_type]}, ${doc.document_version}-versiya`);
      data.reload();
    } catch (e) {
      toast.error("Saqlab bo'lmadi", accountErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <SettingsSection
        title="Huquqiy hujjatlar"
        description="Hujjatlarning amaldagi versiyalari. Muhim o'zgarish bo'lsa, yangi versiyani qayta qabul qilishingiz so'raladi."
      >
        {docs.length === 0 ? (
          <EmptyState variant="plain" className="py-6" icon={<FileText />} title="Hujjatlar hali e'lon qilinmagan" />
        ) : (
          <ul className="flex flex-col gap-2">
            {docs.map((doc) => {
              const accepted = consents.find((c) => c.document_id === doc.id);
              const older = !accepted && consents.some((c) => c.document_type === doc.document_type);
              return (
                <li key={doc.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface-muted px-4 py-3.5 sm:flex-nowrap">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface text-primary">
                    <FileText className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link href={DOC_PATH[doc.document_type]} className="text-[0.9375rem] font-semibold text-ink hover:text-primary hover:underline">
                      {DOC_LABEL[doc.document_type]}
                    </Link>
                    <p className="text-[0.8125rem] text-muted">
                      {doc.document_version}-versiya · {formatDate(doc.updated_at)}dan amalda
                    </p>
                  </div>
                  {accepted ? (
                    <Tag tone="success">Qabul qilingan · {formatDate(accepted.created_at)}</Tag>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Tag tone={older ? "warning" : "neutral"}>{older ? "Yangi versiya" : "Qabul qilinmagan"}</Tag>
                      <Button size="sm" loading={busy === doc.id} onClick={() => void accept(doc)}>
                        Qabul qilish
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </SettingsSection>

      <SettingsSection title="Roziliklar tarixi" description="Qaysi hujjatning qaysi versiyasini qachon qabul qilgansiz.">
        {history.length === 0 ? (
          <p className="text-[0.9375rem] text-muted">Hali yozuvlar yo&apos;q.</p>
        ) : (
          <ul className="divide-y divide-border">
            {history.map((c) => (
              <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                <span className="text-[0.9375rem] font-medium text-ink">
                  {c.document_type ? DOC_LABEL[c.document_type] : `Hujjat #${c.document_id}`}
                  {c.document_version && <span className="text-muted"> · {c.document_version}-versiya</span>}
                </span>
                <span className="text-[0.8125rem] text-muted">{formatDate(c.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>
    </>
  );
}
