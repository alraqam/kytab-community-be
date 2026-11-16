"use client";

import { AtSign, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Alert, Button, Input, PasswordInput, useToast } from "@/components/ui";
import { api, type AuthUser } from "@/lib/api";
import { accountErrorMessage } from "@/lib/account/errors";
import { useSession } from "@/lib/auth/session";
import { emailError, PASSWORD_RULES, passwordValid, usernameError } from "@/lib/auth/validation";
import { formatDate } from "@/lib/format";
import { SettingsSection } from "./settings-section";

const COOLDOWN_DAYS = 30;

/** When the username can change again, or null if it can change now. */
function nextUsernameChange(user: AuthUser): Date | null {
  if (!user.username_changed_at) return null;
  const next = new Date(Date.parse(user.username_changed_at) + COOLDOWN_DAYS * 86_400_000);
  return next.getTime() > Date.now() ? next : null;
}

/** Sozlamalar → Akkaunt va parol. */
export function AccountSettings() {
  const { user } = useSession();
  if (!user) return null;
  return (
    <>
      <IdentityForm key={`${user.username}|${user.email}`} user={user} />
      <PasswordForm />
    </>
  );
}

function IdentityForm({ user }: { user: AuthUser }) {
  const { refresh } = useSession();
  const toast = useToast();
  const [username, setUsername] = useState(user.username);
  const [email, setEmail] = useState(user.email);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Computed on the client after mount (reads the current time).
  const [lockedUntil] = useState(() => nextUsernameChange(user));

  const usernameChanged = username !== user.username;
  const emailChanged = email.trim().toLowerCase() !== user.email.toLowerCase();
  const uErr = submitted ? usernameError(username) : null;
  const eErr = submitted ? emailError(email) : null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if (usernameError(username) || emailError(email)) return;
    setSaving(true);
    try {
      await api.account.updateInfo({ username, email: email.trim() });
      await refresh();
      toast.success("Akkaunt ma'lumotlari saqlandi");
      setSubmitted(false);
    } catch (err) {
      setError(accountErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsSection title="Akkaunt" description="Kirish uchun foydalanuvchi nomi va elektron pochta.">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid gap-5 md:grid-cols-2">
          <Input
            label="Foydalanuvchi nomi"
            leftIcon={<AtSign className="size-4" />}
            value={username}
            onChange={(e) => setUsername(e.target.value.trim())}
            autoComplete="username"
            maxLength={100}
            disabled={!!lockedUntil}
            error={uErr}
            hint={
              lockedUntil
                ? `Keyingi o'zgartirish ${formatDate(lockedUntil)}dan keyin mumkin.`
                : `30 kunda bir marta o'zgartirish mumkin. Profil havolasi: /profil/${username || "…"}`
            }
          />
          <Input
            label="Elektron pochta"
            type="email"
            leftIcon={<Mail className="size-4" />}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            error={eErr}
            hint={user.is_verified ? "Tasdiqlangan" : "Hali tasdiqlanmagan"}
          />
        </div>
        {usernameChanged && !lockedUntil && (
          <Alert tone="warning">
            Nomni o&apos;zgartirgach, keyingi {COOLDOWN_DAYS} kun davomida uni qayta o&apos;zgartira olmaysiz. Eski profil havolasi ishlamay qoladi.
          </Alert>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <Button
            variant="secondary"
            disabled={(!usernameChanged && !emailChanged) || saving}
            onClick={() => {
              setUsername(user.username);
              setEmail(user.email);
              setSubmitted(false);
              setError(null);
            }}
          >
            Bekor qilish
          </Button>
          <Button type="submit" loading={saving} disabled={!usernameChanged && !emailChanged}>
            Saqlash
          </Button>
        </div>
      </form>
    </SettingsSection>
  );
}

function PasswordForm() {
  const { user, refresh } = useSession();
  const toast = useToast();
  // Google/Apple sign-ups set their first password without the old one.
  const firstPassword = user?.has_password === false;
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mismatch = submitted && repeat !== next ? "Parollar mos kelmadi" : null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if ((!firstPassword && !current) || !passwordValid(next) || next !== repeat) return;
    setSaving(true);
    try {
      await api.account.changePassword({ old_password: firstPassword ? null : current, new_password: next });
      if (firstPassword) await refresh();
      setCurrent("");
      setNext("");
      setRepeat("");
      setSubmitted(false);
      toast.success(firstPassword ? "Parol o'rnatildi" : "Parol yangilandi", "Boshqa qurilmalardagi seanslarni Xavfsizlik bo'limida yopishingiz mumkin.");
    } catch (err) {
      setError(accountErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsSection
      title="Parol"
      description={
        firstPassword
          ? "Siz Google yoki Apple orqali kirgansiz. Parol o'rnatsangiz, pochta va parol bilan ham kira olasiz. Kamida 8 belgi: katta va kichik harf, raqam va maxsus belgi."
          : "Kamida 8 belgi: katta va kichik harf, raqam va maxsus belgi."
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        {error && <Alert tone="error">{error}</Alert>}
        {!firstPassword && (
          <PasswordInput
            label="Joriy parol"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            autoComplete="current-password"
            error={submitted && !current ? "Joriy parolni kiriting" : undefined}
            className="md:max-w-[calc(50%-0.625rem)]"
          />
        )}
        <div className="grid gap-5 md:grid-cols-2">
          <PasswordInput
            label="Yangi parol"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            autoComplete="new-password"
            rules={PASSWORD_RULES}
            error={submitted && !passwordValid(next) ? "Parol talablarga javob bermaydi" : undefined}
          />
          <PasswordInput
            label="Yangi parolni takrorlang"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
            autoComplete="new-password"
            error={mismatch ?? undefined}
          />
        </div>
        <div className="flex justify-end">
          <Button type="submit" loading={saving} disabled={(!firstPassword && !current) || !next || !repeat}>
            {firstPassword ? "Parolni o'rnatish" : "Parolni yangilash"}
          </Button>
        </div>
      </form>
    </SettingsSection>
  );
}
