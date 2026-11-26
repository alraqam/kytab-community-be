"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Checkbox, Modal, useToast } from "@/components/ui";
import { api, type GetLegalDocument } from "@/lib/api";
import { authErrorMessage } from "./errors";
import { useSession } from "./session";

/** Documents every user must accept. */
const REQUIRED: GetLegalDocument["document_type"][] = ["terms_of_service", "privacy_policy"];

const PENDING_KEY = "kd.pendingConsent";

export const DOC_LABEL: Record<GetLegalDocument["document_type"], string> = {
  terms_of_service: "Foydalanish shartlari",
  privacy_policy: "Maxfiylik siyosati",
  community_guidelines: "Hamjamiyat qoidalari",
};

export const DOC_PATH: Record<GetLegalDocument["document_type"], string> = {
  terms_of_service: "/shartlar",
  privacy_policy: "/maxfiylik",
  community_guidelines: "/qoidalar",
};

/**
 * Called by the register form: the user ticked the consent box, but the
 * backend only records consent for signed-in users, so we remember the email
 * and record it silently on that account's first sign-in.
 */
export function rememberPendingConsent(email: string) {
  try {
    localStorage.setItem(PENDING_KEY, email.trim().toLowerCase());
  } catch {
    /* storage unavailable */
  }
}

function takePendingConsent(email: string): boolean {
  try {
    if (localStorage.getItem(PENDING_KEY) !== email.trim().toLowerCase()) return false;
    localStorage.removeItem(PENDING_KEY);
    return true;
  } catch {
    return false;
  }
}

interface Missing {
  docs: GetLegalDocument[];
  /** True when an older version was accepted before (re-consent). */
  updated: boolean;
}

async function missingDocuments(): Promise<Missing> {
  const [docs, consents] = await Promise.all([api.legal.currentDocuments(), api.legal.myConsents()]);
  const accepted = new Set(consents.map((c) => c.document_id));
  const missing = docs.filter((d) => d.is_current && REQUIRED.includes(d.document_type) && !accepted.has(d.id));
  const updated = missing.some((d) => consents.some((c) => c.document_type === d.document_type));
  return { docs: missing, updated };
}

/**
 * After sign-in, makes sure the user has accepted the current Terms and
 * Privacy Policy. New versions (re-consent) show the same blocking dialog.
 */
export function ConsentGate() {
  const { status, user, logout } = useSession();
  const toast = useToast();
  const [{ docs: missing, updated }, setMissing] = useState<Missing>({ docs: [], updated: false });
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const pathname = usePathname();
  // The documents open from this dialog (in a new tab): let them be read there, with a bar to accept.
  const onDocumentPage = Object.values(DOC_PATH).includes(pathname);
  const [acceptHere, setAcceptHere] = useState(false);

  useEffect(() => {
    if (status !== "authenticated" || !user) return;
    let alive = true;
    missingDocuments()
      .then(async (result) => {
        if (result.docs.length && !result.updated && takePendingConsent(user.email)) {
          await Promise.all(result.docs.map((d) => api.legal.consent(d.id)));
          return { docs: [], updated: false };
        }
        return result;
      })
      .then((result) => alive && setMissing(result))
      .catch(() => {
        /* Not blocking the app if the check itself fails. */
      });
    return () => {
      alive = false;
    };
  }, [status, user]);

  async function accept() {
    setSaving(true);
    try {
      await Promise.all(missing.map((d) => api.legal.consent(d.id)));
      setMissing({ docs: [], updated: false });
      setAgreed(false);
    } catch (e) {
      toast.error("Saqlab bo'lmadi", authErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const needed = status === "authenticated" && missing.length > 0;
  const open = needed && (!onDocumentPage || acceptHere);

  return (
    <>
      {needed && onDocumentPage && !acceptHere && (
        <div role="region" aria-label="Shartlarni qabul qilish" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm text-muted">Hujjatni o&apos;qib bo&apos;lgach, davom etish uchun shartlarni qabul qiling.</p>
            <Button size="sm" onClick={() => setAcceptHere(true)}>
              Qabul qilish
            </Button>
          </div>
        </div>
      )}
      <Modal
        open={open}
        onClose={() => undefined}
        dismissible={false}
        size="sm"
        title={updated ? "Shartlar yangilandi" : "Shartlarni qabul qiling"}
        description="Davom etish uchun quyidagi hujjatlar bilan tanishib chiqing."
        footer={
          <>
            <Button variant="secondary" onClick={() => void logout()}>
              Chiqish
            </Button>
            <Button onClick={accept} disabled={!agreed} loading={saving}>
              Qabul qilaman
            </Button>
          </>
        }
      >
        <ul className="mb-5 flex flex-col gap-2">
          {missing.map((d) => (
            <li key={d.id}>
              <Link
                href={DOC_PATH[d.document_type]}
                target="_blank"
                className="flex items-center justify-between rounded-2xl bg-surface-muted px-4 py-3 text-[0.9375rem] font-semibold text-primary hover:bg-surface-sunken"
              >
                {DOC_LABEL[d.document_type]}
                <span className="text-xs font-medium text-muted">{d.document_version}-versiya</span>
              </Link>
            </li>
          ))}
        </ul>
        <Checkbox checked={agreed} onChange={setAgreed} label="Hujjatlarni o'qidim va roziman" />
      </Modal>
    </>
  );
}
