"use client";

import { CircleCheck, KeyRound, LinkIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button, ButtonLink, PasswordInput } from "@/components/ui";
import { api } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";
import { PASSWORD_RULES, passwordValid } from "@/lib/auth/validation";
import { AuthHeading } from "./auth-shell";

/** Landing page of the reset link: /password_reset?token=… (path set by the backend). */
export function ResetPasswordForm() {
  const token = useSearchParams().get("token");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!token) {
    return (
      <>
        <AuthHeading icon={<LinkIcon />} title="Havola to'liq emas" description="Tiklash havolasida token yo'q. Pochtadagi havolani qayta oching yoki yangisini so'rang." />
        <ButtonLink href="/parolni-tiklash" size="lg" block>
          Yangi havola so&apos;rash
        </ButtonLink>
      </>
    );
  }

  if (done) {
    return (
      <>
        <AuthHeading icon={<CircleCheck />} title="Parol yangilandi" description="Xavfsizlik uchun barcha qurilmalardagi sessiyalar yopildi. Yangi parol bilan kiring." />
        <ButtonLink href="/kirish" size="lg" block>
          Kirish
        </ButtonLink>
      </>
    );
  }

  const mismatch = confirm !== password;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (!passwordValid(password) || mismatch || !token) return;
    setBusy(true);
    setError(null);
    try {
      await api.auth.resetPassword({ token, new_password: password });
      setDone(true);
    } catch (err) {
      setError(authErrorMessage(err, "reset"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AuthHeading icon={<KeyRound />} title="Yangi parol" description="Esda qoladigan, lekin boshqalar topa olmaydigan parol tanlang." />
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        {error && (
          <Alert
            tone="error"
            action={
              <ButtonLink href="/parolni-tiklash" variant="danger-soft" size="sm">
                Yangi havola
              </ButtonLink>
            }
          >
            {error}
          </Alert>
        )}
        <PasswordInput
          label="Yangi parol"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          rules={PASSWORD_RULES}
          error={submitted && !passwordValid(password) ? "Parol barcha talablarga javob berishi kerak" : undefined}
        />
        <PasswordInput
          label="Parolni takrorlang"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={submitted && mismatch ? "Parollar mos kelmadi" : undefined}
        />
        <Button type="submit" size="lg" block loading={busy}>
          Parolni saqlash
        </Button>
      </form>
    </>
  );
}
