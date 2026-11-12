"use client";

import { Check, Copy, Link2 } from "lucide-react";
import { useState } from "react";
import { Alert, Button, Modal, Select, useToast } from "@/components/ui";
import { api, type InviteLink } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";
import { formatDate } from "@/lib/format";
import { inviteUrl } from "../create/step-invite";

export const INVITE_EXPIRY = [
  { value: "1", label: "1 kun" },
  { value: "7", label: "7 kun" },
  { value: "14", label: "14 kun" },
  { value: "30", label: "30 kun" },
  { value: "0", label: "Muddatsiz" },
];

export const INVITE_LIMIT = [
  { value: "5", label: "5 kishi" },
  { value: "10", label: "10 kishi" },
  { value: "20", label: "20 kishi" },
  { value: "50", label: "50 kishi" },
  { value: "0", label: "Cheklovsiz" },
];

/** "Taklif qilish" from the club page: makes a shareable link and copies it. */
export function InviteModal({ open, onClose, clubId, clubName }: { open: boolean; onClose(): void; clubId: number; clubName: string }) {
  const toast = useToast();
  const [expiry, setExpiry] = useState("14");
  const [limit, setLimit] = useState("20");
  const [link, setLink] = useState<InviteLink | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      setLink(await api.invites.create(clubId, { expires_in_days: Number(expiry) || null, max_uses: Number(limit) || null }));
      setCopied(false);
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(inviteUrl(link.code));
      setCopied(true);
      toast.success("Havola nusxalandi");
    } catch {
      toast.error("Nusxalab bo'lmadi", "Havolani qo'lda belgilab nusxalang.");
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Do'stlarni taklif qilish" description={`${clubName} uchun taklif havolasi`}>
      {error && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Amal qilish muddati" value={expiry} onChange={(e) => setExpiry(e.target.value)} options={INVITE_EXPIRY} />
        <Select label="Ishlatish chegarasi" value={limit} onChange={(e) => setLimit(e.target.value)} options={INVITE_LIMIT} />
      </div>
      {link ? (
        <>
          <div className="mt-5 flex flex-col gap-3 rounded-panel bg-surface-muted p-4 sm:flex-row sm:items-center">
            <Link2 className="hidden size-5 shrink-0 text-muted sm:block" aria-hidden />
            <input
              readOnly
              value={inviteUrl(link.code)}
              aria-label="Taklif havolasi"
              onFocus={(e) => e.target.select()}
              className="min-w-0 flex-1 bg-transparent font-mono text-[0.9375rem] text-ink focus:outline-none"
            />
            <Button onClick={copy} leftIcon={copied ? <Check className="size-4" /> : <Copy className="size-4" />}>
              {copied ? "Nusxalandi" : "Nusxalash"}
            </Button>
          </div>
          <p className="mt-2 text-sm text-muted">
            {link.expires_at ? `${formatDate(link.expires_at)}gacha` : "Muddatsiz"} · {link.max_uses ? `${link.max_uses} kishigacha` : "cheklovsiz"}
          </p>
        </>
      ) : null}
      <Button className="mt-5" block variant={link ? "soft" : "primary"} loading={busy} onClick={create}>
        {link ? "Yana havola yaratish" : "Havola yaratish"}
      </Button>
    </Modal>
  );
}
