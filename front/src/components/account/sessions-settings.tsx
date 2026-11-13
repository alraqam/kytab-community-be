"use client";

import { LogOut, Monitor, Smartphone, Tablet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Tag, useToast } from "@/components/ui";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { api, type GetSession } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { describeDevice } from "@/lib/account/device";
import { accountErrorMessage } from "@/lib/account/errors";
import { useSession } from "@/lib/auth/session";
import { formatDate, formatRelative } from "@/lib/format";
import { SectionSkeleton, SettingsSection } from "./settings-section";

const ICONS = { phone: Smartphone, tablet: Tablet, desktop: Monitor };

/** Sozlamalar → Xavfsizlik: active sessions with revoke (FR-ACC-02). */
export function SessionsSettings() {
  const sessions = useQuery(() => api.account.sessions(), []);
  const { logout } = useSession();
  const router = useRouter();
  const toast = useToast();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [confirmSelf, setConfirmSelf] = useState(false);

  if (!sessions.data) return <SectionSkeleton />;

  const currentId = api.account.currentSessionId();
  // Newest activity first, this device on top.
  const list = [...sessions.data].sort(
    (a, b) => Number(b.id === currentId) - Number(a.id === currentId) || Date.parse(b.last_active_at) - Date.parse(a.last_active_at),
  );
  const others = list.filter((s) => s.id !== currentId);

  async function revoke(s: GetSession) {
    setBusyId(s.id);
    try {
      await api.account.revokeSession(s.id);
      toast.success("Qurilmadan chiqildi", describeDevice(s.device_label).label);
      sessions.reload();
    } catch (e) {
      toast.error("Chiqarib bo'lmadi", accountErrorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  async function revokeOthers() {
    try {
      for (const s of others) await api.account.revokeSession(s.id);
      toast.success("Boshqa qurilmalardan chiqildi");
    } catch (e) {
      toast.error("Hammasidan chiqarib bo'lmadi", accountErrorMessage(e));
      throw e;
    } finally {
      sessions.reload();
    }
  }

  async function signOutHere() {
    // Logging out revokes this session on the backend.
    await logout();
    router.replace("/kirish");
  }

  return (
    <SettingsSection
      title="Faol seanslar"
      description="Akkauntingizga kirilgan qurilmalar. Tanimagan qurilmani ko'rsangiz, undan chiqaring va parolni almashtiring."
      action={
        others.length > 0 && (
          <Button variant="danger-soft" size="sm" onClick={() => setConfirmAll(true)}>
            Boshqa qurilmalardan chiqish
          </Button>
        )
      }
    >
      <ul className="flex flex-col gap-2">
        {list.map((s) => {
          const device = describeDevice(s.device_label);
          const Icon = ICONS[device.kind];
          const current = s.id === currentId;
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface-muted px-4 py-3 sm:flex-nowrap">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface text-primary">
                <Icon className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-[0.9375rem] font-semibold text-ink">
                  {device.label}
                  {current && <Tag tone="success" size="xs">Shu qurilma</Tag>}
                </p>
                <p className="truncate text-[0.8125rem] text-muted">
                  {s.ip_address} · {current ? "hozir faol" : `oxirgi faollik ${formatRelative(s.last_active_at)}`} · {formatDate(s.expires_at)}gacha
                </p>
              </div>
              <Button
                variant={current ? "secondary" : "outline"}
                size="sm"
                className="ml-auto"
                leftIcon={<LogOut className="size-4" aria-hidden />}
                loading={busyId === s.id}
                onClick={() => (current ? setConfirmSelf(true) : void revoke(s))}
              >
                Chiqish
              </Button>
            </li>
          );
        })}
      </ul>

      <ConfirmModal
        open={confirmAll}
        onClose={() => setConfirmAll(false)}
        title="Boshqa qurilmalardan chiqasizmi?"
        description={`${others.length} ta qurilmadagi seans yopiladi. Shu qurilmada qolasiz.`}
        confirmLabel="Hammasidan chiqish"
        danger
        onConfirm={revokeOthers}
      />
      <ConfirmModal
        open={confirmSelf}
        onClose={() => setConfirmSelf(false)}
        title="Shu qurilmadan chiqasizmi?"
        description="Qayta kirish uchun login va parol kerak bo'ladi."
        confirmLabel="Chiqish"
        onConfirm={signOutHere}
      />
    </SettingsSection>
  );
}
