"use client";

import { KeyRound, MailCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button, ButtonLink, Input } from "@/components/ui";
import { api } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";
import { withNext } from "@/lib/auth/redirect";
import { emailError } from "@/lib/auth/validation";
import { env } from "@/lib/env";
import { mockAccounts, mockLinks } from "@/lib/mocks/accounts";
import { AuthHeading } from "./auth-shell";

export function ForgotPasswordForm() {
  const next = useSearchParams().get("next");
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const invalid = emailError(email);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (invalid) return;
    setBusy(true);
    setError(null);
    try {
      await api.auth.forgotPassword(email.trim());
      setSentTo(email.trim());
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    const account = env.useMocks ? mockAccounts.find(sentTo) : undefined;
    return (
      <>
        <AuthHeading
          icon={<MailCheck />}
          title="Havola yuborildi"
          description={
            <>
              Agar <b className="text-ink">{sentTo}</b> ro&apos;yxatdan o&apos;tgan bo&apos;lsa, parolni tiklash havolasi shu manzilga keladi.
            </>
          }
        />
        {account && (
          <Alert tone="info" title="Sinov rejimi" className="mb-6">
            Xat yuborilmaydi.{" "}
            <Link href={mockLinks.reset(account.id)} className="font-semibold underline">
              Tiklash havolasini ochish
            </Link>
          </Alert>
        )}
        <ButtonLink href={withNext("/kirish", next)} size="lg" block>
          Kirish sahifasiga
        </ButtonLink>
        <button type="button" onClick={() => setSentTo(null)} className="mt-5 w-full text-center text-[0.9375rem] font-semibold text-primary hover:underline">
          Boshqa pochta kiritish
        </button>
      </>
    );
  }

  return (
    <>
      <AuthHeading icon={<KeyRound />} title="Parolni tiklash" description="Akkauntingizga bog'langan pochtani kiriting — tiklash havolasini yuboramiz." />
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        {error && <Alert tone="error">{error}</Alert>}
        <Input
          label="Elektron pochta"
          type="email"
          name="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={submitted ? (invalid ?? undefined) : undefined}
        />
        <Button type="submit" size="lg" block loading={busy}>
          Havola yuborish
        </Button>
      </form>
      <p className="mt-8 text-center text-[0.9375rem] text-muted">
        Parol esingizga tushdimi?{" "}
        <Link href={withNext("/kirish", next)} className="font-semibold text-primary hover:underline">
          Kirish
        </Link>
      </p>
    </>
  );
}
