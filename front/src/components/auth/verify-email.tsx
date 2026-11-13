"use client";

import { CircleCheck, CircleX, Loader2, MailWarning } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ButtonLink } from "@/components/ui";
import { api } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";
import { useSession } from "@/lib/auth/session";
import { AuthHeading } from "./auth-shell";

type State = { kind: "loading" } | { kind: "done" } | { kind: "failed"; message: string; expired: boolean };

/** Landing page of the verification link: /verify-email?token=… (path set by the backend). */
export function VerifyEmail() {
  const token = useSearchParams().get("token");
  const { status } = useSession();
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let alive = true;
    const run = token
      ? api.auth.verifyEmail(token).then(() => ({ kind: "done" }) as State)
      : Promise.resolve<State>({ kind: "failed", message: "Havolada token yo'q.", expired: false });
    run
      .catch((e: unknown): State => {
        const message = authErrorMessage(e, "verify");
        return { kind: "failed", message, expired: message.includes("muddati") };
      })
      .then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, [token]);

  if (state.kind === "loading") {
    return <AuthHeading icon={<Loader2 className="animate-spin" />} title="Tasdiqlanmoqda…" description="Bir soniya." />;
  }

  if (state.kind === "done") {
    return (
      <>
        <AuthHeading icon={<CircleCheck />} title="Pochta tasdiqlandi!" description="Endi akkauntingizga kirib, birinchi klubingizni topishingiz mumkin." />
        <ButtonLink href={status === "authenticated" ? "/" : "/kirish"} size="lg" block>
          {status === "authenticated" ? "Bosh sahifaga" : "Kirish"}
        </ButtonLink>
      </>
    );
  }

  return (
    <>
      <AuthHeading
        icon={state.expired ? <MailWarning /> : <CircleX />}
        title={state.expired ? "Havola eskirgan" : "Havola ishlamadi"}
        description={
          state.expired
            ? "Tasdiqlash havolasining muddati o'tgan. Yordam bo'limiga yozing — yangi havola yuboramiz."
            : `${state.message} Pochtadagi havolani to'liq nusxalaganingizni tekshiring.`
        }
      />
      <div className="flex flex-col gap-3">
        <ButtonLink href="/kirish" size="lg" block>
          Kirish
        </ButtonLink>
        <ButtonLink href="/yordam" variant="secondary" size="lg" block>
          Yordam
        </ButtonLink>
      </div>
    </>
  );
}
