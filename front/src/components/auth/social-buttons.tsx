"use client";

import { useState } from "react";
import { Button, useToast } from "@/components/ui";
import { api, type OAuthProvider } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";
import { useSession } from "@/lib/auth/session";
import { env } from "@/lib/env";

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7Z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1 .7-2.4 1.1-4 1.1-3.1 0-5.7-2.1-6.6-4.9h-4v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.4 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8Z" />
    </svg>
  );
}

function AppleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden>
      <path d="M16.4 12.7c0-2.6 2.1-3.8 2.2-3.9a4.8 4.8 0 0 0-3.7-2c-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9a5 5 0 0 0-4.2 2.6c-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5a11 11 0 0 0 1.4-2.9 4.5 4.5 0 0 1-2.7-4.1ZM13.9 5.1A4.5 4.5 0 0 0 15 1.8a4.6 4.6 0 0 0-3 1.5 4.3 4.3 0 0 0-1.1 3.2c1.2.1 2.3-.6 3-1.4Z" />
    </svg>
  );
}

/**
 * "Google orqali" / "Apple orqali" buttons. In mock mode they sign in at once.
 * With the real API they need the providers' web SDKs (client IDs), which are
 * not configured yet, so they explain that instead.
 */
export function SocialButtons({ mode }: { mode: "login" | "register" }) {
  const { refresh } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState<OAuthProvider | null>(null);
  const verb = mode === "login" ? "kirish" : "ro'yxatdan o'tish";

  async function start(provider: OAuthProvider) {
    if (!env.useMocks) {
      toast.show({
        title: `${provider === "google" ? "Google" : "Apple"} orqali kirish tez orada`,
        description: "Hozircha elektron pochta bilan kiring.",
      });
      return;
    }
    setBusy(provider);
    try {
      await api.auth.oauth(provider, "mock-id-token");
      await refresh();
    } catch (e) {
      toast.error("Kirib bo'lmadi", authErrorMessage(e, "login"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Button variant="outline" size="lg" className="h-12 text-[0.9375rem]" leftIcon={<GoogleMark />} loading={busy === "google"} onClick={() => start("google")}>
        Google
        <span className="sr-only"> orqali {verb}</span>
      </Button>
      <Button variant="outline" size="lg" className="h-12 text-[0.9375rem]" leftIcon={<AppleMark />} loading={busy === "apple"} onClick={() => start("apple")}>
        Apple
        <span className="sr-only"> orqali {verb}</span>
      </Button>
    </div>
  );
}

export function OrDivider() {
  return (
    <div className="my-6 flex items-center gap-4 text-sm text-muted" role="separator">
      <span className="h-px flex-1 bg-border" />
      yoki
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
