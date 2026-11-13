"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button, Checkbox, Input, PasswordInput } from "@/components/ui";
import { api } from "@/lib/api";
import { rememberPendingConsent } from "@/lib/auth/consent-gate";
import { authErrorMessage } from "@/lib/auth/errors";
import { authHandoff, withNext } from "@/lib/auth/redirect";
import { emailError, PASSWORD_RULES, passwordValid, usernameError } from "@/lib/auth/validation";
import { AuthHeading, AuthSwitch } from "./auth-shell";
import { OrDivider, SocialButtons } from "./social-buttons";

export function RegisterForm() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [form, setForm] = useState({ fullname: "", username: "", email: "", password: "" });
  const [agreed, setAgreed] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const errors = {
    fullname: !form.fullname.trim() ? "Ismingizni kiriting" : form.fullname.length > 512 ? "Juda uzun" : null,
    username: usernameError(form.username),
    email: emailError(form.email),
    password: passwordValid(form.password) ? null : "Parol barcha talablarga javob berishi kerak",
    agreed: agreed ? null : "Davom etish uchun rozilik bering",
  };
  const valid = Object.values(errors).every((v) => v === null);
  const show = (key: keyof typeof errors) => (submitted ? (errors[key] ?? undefined) : undefined);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const email = form.email.trim();
      await api.auth.register({
        fullname: form.fullname.trim(),
        username: form.username.trim(),
        email,
        password: form.password,
      });
      rememberPendingConsent(email);
      authHandoff.set("registeredEmail", email);
      router.push(withNext("/royxatdan-otish/tekshiring", next));
    } catch (err) {
      setError(authErrorMessage(err, "register"));
      setBusy(false);
    }
  }

  return (
    <>
      <AuthHeading title="Davraga qo'shiling" description="Bir daqiqada akkaunt oching va birinchi klubingizni toping." />

      <SocialButtons mode="register" />
      <OrDivider />

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        {error && <Alert tone="error">{error}</Alert>}
        <Input label="Ism va familiya" name="name" autoComplete="name" value={form.fullname} onChange={set("fullname")} error={show("fullname")} />
        <Input
          label="Foydalanuvchi nomi"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={form.username}
          onChange={set("username")}
          hint="Lotin harflari, raqamlar va _ ; harf bilan boshlanadi"
          error={show("username") ?? (form.username ? (usernameError(form.username) ?? undefined) : undefined)}
          leftIcon={<span className="text-[0.9375rem] font-semibold">@</span>}
        />
        <Input label="Elektron pochta" name="email" type="email" autoComplete="email" value={form.email} onChange={set("email")} error={show("email")} />
        <PasswordInput
          label="Parol"
          name="new-password"
          autoComplete="new-password"
          value={form.password}
          onChange={set("password")}
          rules={PASSWORD_RULES}
          error={show("password")}
        />
        <div>
          <Checkbox
            checked={agreed}
            onChange={setAgreed}
            label={
              <>
                <Link href="/shartlar" target="_blank" className="font-semibold text-primary hover:underline">
                  Foydalanish shartlari
                </Link>{" "}
                va{" "}
                <Link href="/maxfiylik" target="_blank" className="font-semibold text-primary hover:underline">
                  Maxfiylik siyosati
                </Link>
                ga roziman
              </>
            }
          />
          {show("agreed") && <p className="mt-1.5 ml-8 text-xs text-danger">{show("agreed")}</p>}
        </div>
        <Button type="submit" size="lg" block loading={busy} className="mt-1">
          Ro&apos;yxatdan o&apos;tish
        </Button>
      </form>

      <AuthSwitch text="Akkauntingiz bormi?" href={withNext("/kirish", next)} link="Kirish" />
    </>
  );
}
