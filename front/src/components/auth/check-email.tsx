"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Alert, ButtonLink } from "@/components/ui";
import { withNext } from "@/lib/auth/redirect";
import { authHandoff } from "@/lib/auth/redirect";
import { env } from "@/lib/env";
import { mockAccounts, mockLinks } from "@/lib/mocks/accounts";
import { AuthHeading } from "./auth-shell";

/** Shown after registering: the account works once the emailed link is opened. */
export function CheckEmail() {
  const next = useSearchParams().get("next");
  const [email] = useState(() => authHandoff.get("registeredEmail"));
  const [mockLink] = useState(() => {
    if (!env.useMocks || !email) return null;
    const account = mockAccounts.find(email);
    return account ? mockLinks.verify(account.id) : null;
  });

  return (
    <>
      <AuthHeading
        icon={<MailCheck />}
        title="Pochtangizni tekshiring"
        description={
          email ? (
            <>
              <b className="text-ink">{email}</b> manziliga tasdiqlash havolasini yubordik. Havolani ochib, akkauntingizni faollashtiring.
            </>
          ) : (
            "Elektron pochtangizga tasdiqlash havolasini yubordik. Havolani ochib, akkauntingizni faollashtiring."
          )
        }
      />
      <div className="mb-8 flex flex-col gap-2 text-[0.9375rem] leading-relaxed text-muted">
        <p>
          Xat kelmadimi? <b className="text-ink">Spam</b> papkasini tekshiring.
        </p>
        <p>Havola cheklangan vaqt ishlaydi — imkon qadar tezroq oching.</p>
      </div>

      {mockLink && (
        <Alert tone="info" title="Sinov rejimi" className="mb-6">
          Xat yuborilmaydi.{" "}
          <Link href={mockLink} className="font-semibold underline">
            Tasdiqlash havolasini ochish
          </Link>
        </Alert>
      )}

      <ButtonLink href={withNext("/kirish", next)} size="lg" block>
        Kirish sahifasiga
      </ButtonLink>
    </>
  );
}
