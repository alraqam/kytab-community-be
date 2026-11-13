"use client";

import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Checkbox, Input, useToast } from "@/components/ui";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";
import { accountErrorMessage } from "@/lib/account/errors";
import { useSession } from "@/lib/auth/session";
import { SettingsSection } from "./settings-section";

const GRACE_DAYS = 30;

/** Sozlamalar → Xavfli hudud: account deletion with a 30-day grace period (FR-ACC-07). */
export function DeleteAccount() {
  const { user, logout } = useSession();
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;

  function close() {
    setOpen(false);
    setTyped("");
    setUnderstood(false);
    setError(null);
  }

  return (
    <SettingsSection title="Xavfli hudud" description="Bu amallarni bekor qilish uchun cheklangan vaqt bor." tone="danger">
      <div className="flex flex-col gap-4 rounded-panel bg-danger-soft p-4 sm:flex-row sm:items-center sm:p-5">
        <div className="min-w-0 flex-1">
          <p className="text-[0.9375rem] font-semibold text-danger">Akkauntni o&apos;chirish</p>
          <p className="mt-1 text-[0.8125rem] leading-relaxed text-text">
            Akkaunt darhol yashiriladi va barcha qurilmalardan chiqasiz. {GRACE_DAYS} kun ichida qayta kirsangiz, akkaunt tiklanadi. Shundan
            so&apos;ng ma&apos;lumotlar butunlay o&apos;chiriladi, klubdagi yozuvlaringiz esa «sobiq a&apos;zo» nomi bilan qoladi.
          </p>
        </div>
        <Button variant="danger" leftIcon={<Trash2 className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
          Akkauntni o&apos;chirish
        </Button>
      </div>
      <p className="mt-4 text-[0.8125rem] text-muted">
        O&apos;chirishdan oldin <Link href="/sozlamalar/malumotlar" className="font-semibold text-primary hover:underline">ma&apos;lumotlaringizni yuklab oling</Link>.
        Klub egasi bo&apos;lsangiz, avval egalikni boshqa a&apos;zoga topshiring.
      </p>

      <ConfirmModal
        open={open}
        onClose={close}
        title="Akkauntni o'chirasizmi?"
        description={`Tasdiqlash uchun foydalanuvchi nomingizni kiriting: ${user.username}`}
        confirmLabel="Akkauntni o'chirish"
        danger
        canConfirm={typed.trim() === user.username && understood}
        onConfirm={async () => {
          setError(null);
          try {
            await api.account.deleteAccount();
          } catch (e) {
            setError(accountErrorMessage(e));
            throw e;
          }
          await logout();
          toast.show({
            title: "Akkaunt o'chirildi",
            description: `${GRACE_DAYS} kun ichida qayta kirsangiz, akkauntingiz tiklanadi.`,
            duration: 8000,
          });
          // The login page is where the account can be restored, so go there.
          router.replace("/kirish");
        }}
      >
        <div className="flex flex-col gap-4">
          {error && <Alert tone="error">{error}</Alert>}
          <Input
            label="Foydalanuvchi nomi"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={user.username}
          />
          <Checkbox
            checked={understood}
            onChange={setUnderstood}
            label={`${GRACE_DAYS} kundan keyin akkauntni tiklab bo'lmasligini tushunaman`}
          />
        </div>
      </ConfirmModal>
    </SettingsSection>
  );
}
