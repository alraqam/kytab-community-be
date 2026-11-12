"use client";

import { Check, Copy, Link2, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Select, useToast } from "@/components/ui";
import { api, type ClubType, type InviteLink } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";
import { formatDate } from "@/lib/format";

const EXPIRY = [
  { value: "1", label: "1 kun" },
  { value: "7", label: "7 kun" },
  { value: "14", label: "14 kun" },
  { value: "30", label: "30 kun" },
  { value: "0", label: "Muddatsiz" },
];
const LIMIT = [
  { value: "5", label: "5 kishi" },
  { value: "10", label: "10 kishi" },
  { value: "20", label: "20 kishi" },
  { value: "50", label: "50 kishi" },
  { value: "0", label: "Cheklovsiz" },
];

export function inviteUrl(code: string): string {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}/davra/t/${code}`;
}

/** Step 4 (our design): a shareable invite link for the new club. */
export function StepInvite({ clubId, clubName, privacy }: { clubId: number; clubName: string; privacy: ClubType }) {
  const toast = useToast();
  const [expiry, setExpiry] = useState("14");
  const [limit, setLimit] = useState("20");
  const [link, setLink] = useState<InviteLink | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate(exp = expiry, lim = limit) {
    setBusy(true);
    setError(null);
    try {
      const created = await api.invites.create(clubId, {
        expires_in_days: Number(exp) || null,
        max_uses: Number(lim) || null,
      });
      setLink(created);
      setCopied(false);
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  // Create the first link once when the step opens (guarded against the
  // double effect run in development, which would create two links).
  const started = useRef<number | null>(null);
  useEffect(() => {
    if (started.current === clubId) return;
    started.current = clubId;
    api.invites
      .create(clubId, { expires_in_days: 14, max_uses: 20 })
      .then(setLink)
      .catch((e: unknown) => setError(authErrorMessage(e)));
  }, [clubId]);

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
    <Card padding="lg">
      <h2 className="text-2xl font-semibold text-ink">Do&apos;stlaringizni taklif qiling</h2>
      <p className="mt-1 text-[0.9375rem] text-muted">
        {privacy === "secret"
          ? `${clubName} maxfiy — unga faqat taklif havolasi orqali kiriladi.`
          : `Havolani yuboring — u orqali ${privacy === "private" ? "so'rovlar navbatning boshiga tushadi" : "darhol qo'shilish mumkin"}.`}
      </p>

      {error && (
        <Alert tone="error" className="mt-5">
          {error}
        </Alert>
      )}

      <div className="mt-6 flex flex-col gap-3 rounded-panel bg-surface-muted/70 p-4 sm:flex-row sm:items-center">
        <Link2 className="hidden size-5 shrink-0 text-muted sm:block" aria-hidden />
        <input
          readOnly
          value={link ? inviteUrl(link.code) : "Havola yaratilmoqda…"}
          aria-label="Taklif havolasi"
          onFocus={(e) => e.target.select()}
          className="min-w-0 flex-1 bg-transparent font-mono text-[0.9375rem] text-ink focus:outline-none"
        />
        <Button onClick={copy} disabled={!link} leftIcon={copied ? <Check className="size-4" /> : <Copy className="size-4" />}>
          {copied ? "Nusxalandi" : "Nusxalash"}
        </Button>
      </div>
      {link && (
        <p className="mt-2 text-sm text-muted">
          {link.expires_at ? `${formatDate(link.expires_at)}gacha` : "Muddatsiz"} · {link.max_uses ? `${link.max_uses} kishigacha` : "cheklovsiz"}
        </p>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Select label="Amal qilish muddati" value={expiry} onChange={(e) => setExpiry(e.target.value)} options={EXPIRY} />
        <Select label="Ishlatish chegarasi" value={limit} onChange={(e) => setLimit(e.target.value)} options={LIMIT} />
        <Button variant="soft" size="lg" className="h-12" leftIcon={<RefreshCw className="size-4" />} loading={busy} onClick={() => generate()}>
          Yangi havola
        </Button>
      </div>
      <p className="mt-4 text-sm text-muted">Havolalarni keyin klub sozlamalarida ko&apos;rish va bekor qilish mumkin.</p>
    </Card>
  );
}
