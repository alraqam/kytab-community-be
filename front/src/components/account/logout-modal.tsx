"use client";

import { useRouter } from "next/navigation";
import { ConfirmModal } from "@/components/ui";
import { useSession } from "@/lib/auth/session";

/** "Chiqasizmi?" before signing out on this device. */
export function LogoutModal({ open, onClose }: { open: boolean; onClose(): void }) {
  const { logout } = useSession();
  const router = useRouter();
  return (
    <ConfirmModal
      open={open}
      onClose={onClose}
      title="Akkauntdan chiqasizmi?"
      description="Qayta kirish uchun login va parol kerak bo'ladi."
      confirmLabel="Chiqish"
      onConfirm={async () => {
        await logout();
        router.replace("/kirish");
      }}
    />
  );
}
