"use client";

import { UserX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, EmptyState, RadioCards, useToast } from "@/components/ui";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { api, type GetBlocked, type ProfileVisibility } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { accountErrorMessage } from "@/lib/account/errors";
import { useSession } from "@/lib/auth/session";
import { SectionSkeleton, SettingsSection } from "./settings-section";
import { UserAvatar } from "@/components/social/user-avatar";

const VISIBILITY: { value: ProfileVisibility; label: string; description: string }[] = [
  { value: "public", label: "Ochiq", description: "Profilingizni hamma ko'radi, istalgan kishi darhol kuzatishi mumkin." },
  { value: "followers_only", label: "Kuzatuvchilarga", description: "Faqat siz tasdiqlagan kuzatuvchilar ko'radi. Kuzatish uchun so'rov yuboriladi." },
  { value: "private", label: "Yopiq", description: "Profilingizni faqat siz ko'rasiz, kuzatuvchilar ham ko'rmaydi. Kuzatish so'rovlarini siz tasdiqlaysiz." },
];

/** Sozlamalar → Maxfiylik: profile visibility (FR-PRO-02) and blocked users (FR-PRO-05). */
export function PrivacySettings() {
  return (
    <>
      <VisibilityCard />
      <BlockedCard />
    </>
  );
}

function VisibilityCard() {
  const { user, profile, refresh } = useSession();
  const toast = useToast();
  const [value, setValue] = useState<ProfileVisibility | null>(null);
  const [saving, setSaving] = useState(false);
  const current = value ?? profile?.visibility ?? null;

  async function change(next: ProfileVisibility) {
    if (!user || next === current || saving) return;
    const prev = current;
    setValue(next);
    setSaving(true);
    try {
      await api.account.updateVisibility(user.id, next);
      await refresh();
      toast.success("Profil ko'rinishi saqlandi");
    } catch (e) {
      setValue(prev);
      toast.error("Saqlab bo'lmadi", accountErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsSection
      title="Profil ko'rinishi"
      description="Kim profil sahifangizni (klublar, o'qiyotgan kitoblar, faollik) ko'radi. Javonlar va fikrlarning ko'rinishi alohida; klub muhokamalari klub qoidalariga bo'ysunadi."
    >
      {profile ? (
        <RadioCards label="Profil ko'rinishi" hideLabel layout="cards" options={VISIBILITY} value={current} onChange={(v) => void change(v)} />
      ) : (
        <div className="h-24 animate-pulse rounded-panel bg-surface-sunken/60" />
      )}
      <p className="mt-4 text-[0.8125rem] text-muted">
        Alohida javonlarning maxfiyligini <Link href="/javon" className="font-semibold text-primary hover:underline">Mening javonim</Link> sahifasida sozlaysiz.
      </p>
    </SettingsSection>
  );
}

function BlockedCard() {
  const blocked = useQuery(() => api.account.blocked(), []);
  const toast = useToast();
  const [target, setTarget] = useState<GetBlocked | null>(null);

  if (!blocked.data) return <SectionSkeleton height="h-48" />;

  return (
    <SettingsSection
      title="Bloklanganlar"
      description="Bloklangan foydalanuvchi sizni kuzata olmaydi, sizni eslata va klubga taklif qila olmaydi. Bir-biringizning faoliyati lentada ko'rinmaydi."
    >
      {blocked.data.length === 0 ? (
        <EmptyState
          variant="plain"
          className="py-6"
          icon={<UserX />}
          title="Hech kim bloklanmagan"
          description="Foydalanuvchini uning profilidagi menyu orqali bloklashingiz mumkin."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {blocked.data.map((b) => {
            const name = b.blocked_username ?? `#${b.blocked_id}`;
            return (
              <li key={b.id} className="flex items-center gap-3 rounded-2xl bg-surface-muted px-4 py-3">
                <UserAvatar userId={b.blocked_id} username={b.blocked_username} name={name} size="md" />
                <p className="min-w-0 flex-1 truncate text-[0.9375rem] font-semibold text-ink">@{name}</p>
                <Button variant="outline" size="sm" onClick={() => setTarget(b)}>
                  Blokdan chiqarish
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmModal
        open={!!target}
        onClose={() => setTarget(null)}
        title="Blokdan chiqarasizmi?"
        description={target ? `@${target.blocked_username ?? target.blocked_id} yana sizni kuzatishi va eslatishi mumkin bo'ladi.` : undefined}
        confirmLabel="Blokdan chiqarish"
        onConfirm={async () => {
          if (!target) return;
          try {
            await api.account.unblock(target.id);
            toast.success("Blokdan chiqarildi");
            blocked.reload();
          } catch (e) {
            toast.error("Bajarib bo'lmadi", accountErrorMessage(e));
            throw e;
          }
        }}
      />
    </SettingsSection>
  );
}
