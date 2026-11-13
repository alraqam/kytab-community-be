"use client";

import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button, CodeInput, Input } from "@/components/ui";
import { api } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";
import { authHandoff, withNext } from "@/lib/auth/redirect";
import { useSession } from "@/lib/auth/session";
import { AuthHeading } from "./auth-shell";

/** Second login step when the account has 2FA. Accepts a TOTP or a recovery code. */
export function TwoFactorForm() {
  const { refresh } = useSession();
  const next = useSearchParams().get("next");
  const [preAuth] = useState(() => authHandoff.get("preAuth"));
  const [mode, setMode] = useState<"totp" | "recovery">("totp");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!preAuth) {
    return (
      <>
        <AuthHeading icon={<ShieldCheck />} title="Sessiya tugadi" description="Tasdiqlash vaqti o'tib ketdi. Qaytadan kiring." />
        <Link href={withNext("/kirish", next)} className="font-semibold text-primary hover:underline">
          Kirish sahifasiga qaytish
        </Link>
      </>
    );
  }

  async function submit(value: string) {
    if (!preAuth || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.auth.verifyTwoFactor({ pre_auth_token: preAuth, code: value.trim() });
      authHandoff.clear("preAuth");
      await refresh(); // <GuestOnly> then redirects to `next`
    } catch (err) {
      setError(authErrorMessage(err, "twoFactor"));
      setCode("");
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void submit(code);
  }

  const ready = mode === "totp" ? code.length === 6 : code.trim().length >= 6;

  return (
    <>
      <AuthHeading
        icon={<ShieldCheck />}
        title="Ikki bosqichli tasdiqlash"
        description={
          mode === "totp"
            ? "Autentifikator ilovasidagi 6 xonali kodni kiriting."
            : "Ikki bosqichli himoyani yoqqaningizda saqlab qo'ygan zaxira kodlardan birini kiriting."
        }
      />
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
        {error && <Alert tone="error">{error}</Alert>}
        {mode === "totp" ? (
          <CodeInput label="Tasdiqlash kodi" value={code} onChange={setCode} onComplete={submit} invalid={!!error} disabled={busy} autoFocus />
        ) : (
          <Input
            label="Zaxira kod"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="ABCD-EFGH"
          />
        )}
        <Button type="submit" size="lg" block loading={busy} disabled={!ready}>
          Tasdiqlash
        </Button>
      </form>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-[0.9375rem]">
        <button
          type="button"
          onClick={() => {
            setMode((m) => (m === "totp" ? "recovery" : "totp"));
            setCode("");
            setError(null);
          }}
          className="font-semibold text-primary hover:underline"
        >
          {mode === "totp" ? "Zaxira kod bilan kirish" : "Ilovadagi kod bilan kirish"}
        </button>
        <Link href={withNext("/kirish", next)} onClick={() => authHandoff.clear("preAuth")} className="text-muted hover:text-primary">
          Boshqa akkaunt
        </Link>
      </div>
    </>
  );
}
