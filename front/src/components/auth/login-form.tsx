"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button, Input, PasswordInput, useToast } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";
import { authHandoff, withNext } from "@/lib/auth/redirect";
import { useSession } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { AuthHeading, AuthSwitch } from "./auth-shell";
import { OrDivider, SocialButtons } from "./social-buttons";

export function LoginForm() {
  const { login } = useSession();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  // Unverified email: offer to send the link again to what the user typed.
  const [unverified, setUnverified] = useState(false);
  const [resending, setResending] = useState(false);

  async function resend() {
    setResending(true);
    try {
      await api.auth.resendVerification(identifier.trim());
      toast.success("Havola qayta yuborildi", "Pochtangizni tekshiring.");
    } catch {
      toast.error("Yuborib bo'lmadi", "Birozdan keyin qayta urinib ko'ring.");
    } finally {
      setResending(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!identifier.trim() || !password) return;
    setBusy(true);
    setError(null);
    setUnverified(false);
    try {
      const result = await login({ username: identifier.trim(), password });
      if ("two_factor_required" in result) {
        authHandoff.set("preAuth", result.pre_auth_token);
        router.push(withNext("/kirish/tasdiqlash", next));
        return;
      }
      // Signed in: <GuestOnly> sends the user on to `next`.
    } catch (err) {
      setError(authErrorMessage(err, "login"));
      setUnverified(err instanceof ApiError && err.status === 403 && err.detail.toLowerCase().includes("verify"));
      setBusy(false);
    }
  }

  return (
    <>
      <AuthHeading title="Xush kelibsiz" description="Davrangizga qayting — kitoblaringiz kutmoqda." />

      {env.useMocks && (
        <Alert tone="info" className="mb-6" title="Sinov rejimi">
          <b>malika</b> (istalgan parol) yoki 2FA uchun <b>sardor</b> (kod 123456).
        </Alert>
      )}

      <SocialButtons mode="login" />
      <OrDivider />

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        {error && (
          <Alert tone="error">
            {error}
            {unverified && (
              <>
                {" "}
                <button type="button" onClick={() => void resend()} disabled={resending} className="font-semibold underline disabled:opacity-60">
                  Havolani qayta yuborish
                </button>
              </>
            )}
          </Alert>
        )}
        <Input
          label="Elektron pochta yoki foydalanuvchi nomi"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          error={touched && !identifier.trim() ? "Elektron pochta yoki foydalanuvchi nomini kiriting" : undefined}
        />
        <div className="flex flex-col gap-2">
          <PasswordInput
            label="Parol"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={touched && !password ? "Parolni kiriting" : undefined}
          />
          <Link href={withNext("/parolni-tiklash", next)} className="self-end text-sm font-semibold text-primary hover:underline">
            Parolni unutdingizmi?
          </Link>
        </div>
        <Button type="submit" size="lg" block loading={busy} className="mt-1">
          Kirish
        </Button>
      </form>

      <AuthSwitch text="Akkauntingiz yo'qmi?" href={withNext("/royxatdan-otish", next)} link="Ro'yxatdan o'ting" />
    </>
  );
}
