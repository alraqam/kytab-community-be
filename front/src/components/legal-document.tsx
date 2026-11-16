"use client";

import { FileText } from "lucide-react";
import { Container, PageShell } from "@/components/layout";
import { Card, EmptyState } from "@/components/ui";
import { api, type DocumentType } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { DOC_LABEL } from "@/lib/auth/consent-gate";
import { formatDate } from "@/lib/format";

/** Current version of a legal document (Shartlar, Maxfiylik, Qoidalar). */
export function LegalDocument({ type }: { type: DocumentType }) {
  const doc = useQuery(() => api.legal.currentDocuments(type).then((list) => list[0] ?? null), [type]);

  return (
    <PageShell>
      <Container width="narrow" className="pt-6 sm:pt-10">
        <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-[2.75rem]">{DOC_LABEL[type]}</h1>
        {doc.data && (
          <p className="mt-2 text-[0.9375rem] text-muted">
            {doc.data.document_version}-versiya · {formatDate(doc.data.updated_at)}dan amalda
          </p>
        )}

        <div className="mt-8">
          {doc.loading && <Card padding="lg" className="h-64 animate-pulse bg-surface-sunken/60 shadow-none" />}
          {!doc.loading && doc.data && (
            <Card padding="lg">
              <div className="flex flex-col gap-4 text-[1.0625rem] leading-relaxed whitespace-pre-line text-text">{doc.data.content}</div>
            </Card>
          )}
          {!doc.loading && !doc.data && (
            <EmptyState icon={<FileText />} title="Hujjat hali e'lon qilinmagan" description="Tez orada shu yerda paydo bo'ladi." />
          )}
        </div>
      </Container>
    </PageShell>
  );
}
