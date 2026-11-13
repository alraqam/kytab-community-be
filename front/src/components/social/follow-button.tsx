"use client";

import { Check, Clock, UserPlus } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink, ConfirmModal, useToast, type ButtonSize, type ButtonVariant } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { FollowState } from "@/lib/api/types";
import { loginUrl } from "@/lib/auth/redirect";
import { useSession } from "@/lib/auth/session";

interface FollowButtonProps {
  userId: number;
  name: string;
  state: FollowState;
  onChange(state: FollowState): void;
  /** "hero": white / translucent buttons on the blue profile hero. */
  tone?: "default" | "hero";
  size?: ButtonSize;
  /** Profile visibility, for the unfollow warning. */
  followersOnly?: boolean;
}

/**
 * Kuzatish → Kuzatilmoqda for public profiles; Kuzatish → So'rov yuborildi →
 * Kuzatilmoqda when the profile needs approval. Withdrawing or unfollowing asks first.
 */
export function FollowButton({ userId, name, state, onChange, tone = "default", size = "md", followersOnly }: FollowButtonProps) {
  const { status } = useSession();
  const pathname = usePathname();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const hero = tone === "hero";
  const idle: ButtonVariant = hero ? "white" : "soft";
  const active: ButtonVariant = hero ? "hero" : "secondary";

  if (status === "guest") {
    return (
      <ButtonLink href={loginUrl(pathname)} variant={idle} size={size} leftIcon={<UserPlus className="size-4" />}>
        Kuzatish
      </ButtonLink>
    );
  }

  async function follow() {
    setBusy(true);
    try {
      const next = await api.social.follow(userId);
      onChange(next);
      if (next === "requested") toast.success("So'rov yuborildi", `${name} tasdiqlagach, kuzatuvchilari qatoriga qo'shilasiz.`);
    } catch (e) {
      toast.error(e instanceof ApiError && e.status === 409 ? "So'rov allaqachon yuborilgan." : "Bajarib bo'lmadi. Qayta urinib ko'ring.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {state === "none" ? (
        <Button variant={idle} size={size} loading={busy} leftIcon={<UserPlus className="size-4" />} onClick={follow}>
          Kuzatish
        </Button>
      ) : (
        <Button
          variant={active}
          size={size}
          leftIcon={state === "requested" ? <Clock className="size-4" /> : <Check className="size-4" />}
          onClick={() => setConfirm(true)}
        >
          {state === "requested" ? "So'rov yuborildi" : "Kuzatilmoqda"}
        </Button>
      )}
      <ConfirmModal
        open={confirm}
        onClose={() => setConfirm(false)}
        title={state === "requested" ? "So'rovni bekor qilasizmi?" : `${name}ni kuzatishni to'xtatasizmi?`}
        description={
          state === "requested"
            ? `${name} so'rovingizni endi ko'rmaydi.`
            : followersOnly
              ? "Uning profili faqat kuzatuvchilarga ochiq: u yana yopiladi va qayta kuzatish uchun so'rov yuborishingiz kerak bo'ladi."
              : undefined
        }
        confirmLabel={state === "requested" ? "So'rovni bekor qilish" : "To'xtatish"}
        onConfirm={async () => {
          try {
            if (state === "requested") await api.social.cancelRequest(userId);
            else await api.social.unfollow(userId);
            onChange("none");
          } catch (e) {
            toast.error("Bajarib bo'lmadi. Qayta urinib ko'ring.");
            throw e;
          }
        }}
      />
    </>
  );
}
