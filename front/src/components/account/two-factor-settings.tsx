"use client";

import { Check, Copy, Download, ShieldCheck, ShieldOff, Smartphone } from "lucide-react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { Alert, Button, Checkbox, CodeInput, Modal, PasswordInput, Stepper, Tag, useToast } from "@/components/ui";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { api, type TwoFactorSetup } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { accountErrorMessage } from "@/lib/account/errors";
import { useSession } from "@/lib/auth/session";
import { SettingsSection } from "./settings-section";

/** Sozlamalar → Xavfsizlik: TOTP two-factor authentication (FR-ACC-05). */
export function TwoFactorSettings() {
  const { user } = useSession();
  const [setupOpen, setSetupOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  if (!user) return null;
  const on = user.is_2fa_enabled;

  return (
    <SettingsSection
      title="Ikki bosqichli himoya"
      description="Kirishda paroldan tashqari autentifikator ilovasidagi 6 xonali kod so'raladi."
      action={on ? <Tag tone="success" icon={<ShieldCheck className="size-3.5" />}>Yoqilgan</Tag> : <Tag tone="neutral">O&apos;chirilgan</Tag>}
    >
      <div className="flex flex-col gap-4 rounded-panel bg-surface-muted p-4 sm:flex-row sm:items-center sm:p-5">
        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl bg-surface text-primary shadow-card">
          <Smartphone className="size-5.5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[0.9375rem] font-semibold text-ink">{on ? "Autentifikator ilovasi ulangan" : "Autentifikator ilovasi"}</p>
          <p className="mt-0.5 text-[0.8125rem] leading-relaxed text-muted">
            {on
              ? "Telefoningiz qo'lingizda bo'lmasa, zaxira kodlaridan birini kiriting. Har bir kod bir marta ishlaydi."
              : "Google Authenticator, Microsoft Authenticator, 2FAS yoki boshqa TOTP ilovasi kerak bo'ladi."}
          </p>
        </div>
        {on ? (
          <Button variant="danger-soft" leftIcon={<ShieldOff className="size-4" aria-hidden />} onClick={() => setDisableOpen(true)}>
            O&apos;chirish
          </Button>
        ) : (
          <Button leftIcon={<ShieldCheck className="size-4" aria-hidden />} onClick={() => setSetupOpen(true)}>
            Yoqish
          </Button>
        )}
      </div>

      {setupOpen && <SetupDialog onClose={() => setSetupOpen(false)} />}
      <DisableDialog open={disableOpen} onClose={() => setDisableOpen(false)} />
    </SettingsSection>
  );
}

/* ---------- enable: key → code → recovery codes ---------- */

type Step = "key" | "code" | "codes";

function groups(secret: string): string {
  return secret.replace(/(.{4})/g, "$1 ").trim();
}

function SetupDialog({ onClose }: { onClose(): void }) {
  const { refresh } = useSession();
  const toast = useToast();
  const [step, setStep] = useState<Step>("key");
  const setupQuery = useQuery(() => api.account.twoFactorSetup(), []);
  const setup: TwoFactorSetup | null = setupQuery.data ?? null;
  const startError = setupQuery.error ? accountErrorMessage(setupQuery.error) : null;
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  async function verify(value: string) {
    if (busy || value.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.account.twoFactorEnable(value);
      setCodes(result.recovery_codes);
      setStep("codes");
    } catch (e) {
      setError(accountErrorMessage(e));
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    await refresh();
    toast.success("Ikki bosqichli himoya yoqildi");
    onClose();
  }

  function copy(text: string, what: string) {
    navigator.clipboard?.writeText(text).then(
      () => toast.success(`${what} nusxalandi`),
      () => toast.error("Nusxalab bo'lmadi"),
    );
  }

  function download() {
    const text = `Kytab Davra — zaxira kodlari\n\n${codes.join("\n")}\n\nHar bir kod bir marta ishlaydi.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "kytab-davra-zaxira-kodlari.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  const stepIndex = step === "key" ? 0 : step === "code" ? 1 : 2;

  const footer =
    step === "key" ? (
      <>
        <Button variant="secondary" onClick={onClose}>
          Bekor qilish
        </Button>
        <Button onClick={() => setStep("code")} disabled={!setup}>
          Davom etish
        </Button>
      </>
    ) : step === "code" ? (
      <>
        <Button variant="secondary" onClick={() => setStep("key")} disabled={busy}>
          Orqaga
        </Button>
        <Button onClick={() => void verify(code)} loading={busy} disabled={code.length !== 6}>
          Tasdiqlash
        </Button>
      </>
    ) : (
      <Button onClick={() => void finish()} disabled={!saved}>
        Tayyor
      </Button>
    );

  return (
    <Modal
      open
      onClose={step === "codes" ? () => undefined : onClose}
      dismissible={step !== "codes"}
      title="Ikki bosqichli himoyani yoqish"
      description={
        step === "key"
          ? "Autentifikator ilovasida yangi hisob qo'shing va quyidagi kalitni kiriting."
          : step === "code"
            ? "Ilova ko'rsatayotgan 6 xonali kodni kiriting."
            : "Zaxira kodlarini xavfsiz joyga saqlang. Ular faqat hozir ko'rsatiladi."
      }
      footer={footer}
    >
      <Stepper steps={["Kalit", "Kod", "Zaxira kodlari"]} current={stepIndex} className="mb-6 rounded-panel bg-surface-muted px-3 py-3 shadow-none sm:px-4 sm:py-3" />

      {step === "key" && (
        <div className="flex flex-col gap-4">
          {startError && <Alert tone="error">{startError}</Alert>}
          {!setup && !startError && <div className="h-28 animate-pulse rounded-panel bg-surface-sunken/60" />}
          {setup && (
            <>
              <div className="hidden flex-col items-center gap-2 rounded-panel bg-surface-muted p-4 sm:flex">
                <div className="rounded-xl bg-white p-3">
                  <QRCodeSVG value={setup.provisioning_uri} size={168} aria-label="Autentifikator ilovasi uchun QR kod" />
                </div>
                <p className="text-center text-sm text-muted">Ilovada QR kodni skanerlang yoki quyidagi kalitni kiriting.</p>
              </div>
              <div className="rounded-panel bg-surface-muted p-4">
                <p className="text-xs font-semibold tracking-wide text-muted uppercase">Sozlash kaliti</p>
                <p className="mt-2 font-mono text-lg font-semibold tracking-wider break-all text-ink">{groups(setup.secret)}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" leftIcon={<Copy className="size-4" aria-hidden />} onClick={() => copy(setup.secret, "Kalit")}>
                    Nusxalash
                  </Button>
                  <a href={setup.provisioning_uri} className="inline-flex h-9 items-center rounded-full bg-primary-soft px-4 text-sm font-semibold text-primary hover:bg-primary-soft-hover sm:hidden">
                    Ilovada ochish
                  </a>
                </div>
              </div>
              <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[0.9375rem] text-text">
                <li>Ilovada «Hisob qo&apos;shish» → «Kalitni kiritish»ni tanlang.</li>
                <li>Hisob nomi: <span className="font-semibold">Kytab Davra</span>, turi: vaqtga asoslangan (TOTP).</li>
                <li>Kalitni kiriting yoki telefonda «Ilovada ochish»ni bosing.</li>
              </ol>
            </>
          )}
        </div>
      )}

      {step === "code" && (
        <div className="flex flex-col items-center gap-4 py-2">
          {error && <Alert tone="error" className="w-full">{error}</Alert>}
          <CodeInput value={code} onChange={setCode} onComplete={(v) => void verify(v)} label="Tasdiqlash kodi" invalid={!!error} disabled={busy} autoFocus />
          <p className="text-center text-sm text-muted">Kod har 30 soniyada yangilanadi.</p>
        </div>
      )}

      {step === "codes" && (
        <div className="flex flex-col gap-4">
          <ul className="grid grid-cols-2 gap-2 rounded-panel bg-surface-muted p-4" aria-label="Zaxira kodlari">
            {codes.map((c) => (
              <li key={c} className="rounded-xl bg-surface px-3 py-2 text-center font-mono text-[0.9375rem] font-semibold tracking-wider text-ink">
                {c}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" leftIcon={<Copy className="size-4" aria-hidden />} onClick={() => copy(codes.join("\n"), "Kodlar")}>
              Nusxalash
            </Button>
            <Button size="sm" variant="outline" leftIcon={<Download className="size-4" aria-hidden />} onClick={download}>
              Yuklab olish (.txt)
            </Button>
          </div>
          <Alert tone="warning">Telefoningizni yo&apos;qotsangiz, akkauntga faqat shu kodlar bilan kira olasiz.</Alert>
          <Checkbox checked={saved} onChange={setSaved} label="Kodlarni saqlab qo'ydim" />
        </div>
      )}
    </Modal>
  );
}

/* ---------- disable ---------- */

function DisableDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const { user, refresh } = useSession();
  const noPassword = user?.has_password === false;
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  function close() {
    setPassword("");
    setError(null);
    onClose();
  }

  return (
    <ConfirmModal
      open={open}
      onClose={close}
      title="Himoyani o'chirasizmi?"
      description={
        noPassword
          ? "Himoyani o'chirish uchun parol kerak. Siz Google yoki Apple orqali kirgansiz, shuning uchun avval parol o'rnating."
          : "Shundan so'ng akkauntga faqat parol bilan kiriladi. Tasdiqlash uchun parolingizni kiriting."
      }
      confirmLabel="O'chirish"
      danger
      canConfirm={!noPassword && !!password}
      onConfirm={async () => {
        setError(null);
        try {
          await api.account.twoFactorDisable(password);
        } catch (e) {
          setError(accountErrorMessage(e));
          throw e;
        }
        await refresh();
        setPassword("");
        toast.success("Ikki bosqichli himoya o'chirildi");
      }}
    >
      <div className="flex flex-col gap-3">
        {error && <Alert tone="error">{error}</Alert>}
        {noPassword ? (
          <Link href="/sozlamalar/akkaunt" className="text-[0.9375rem] font-semibold text-primary underline">
            Akkaunt va parol bo&apos;limiga o&apos;tish
          </Link>
        ) : (
          <PasswordInput label="Parol" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        )}
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <Check className="size-3.5" aria-hidden /> Zaxira kodlari ham bekor bo&apos;ladi.
        </p>
      </div>
    </ConfirmModal>
  );
}
