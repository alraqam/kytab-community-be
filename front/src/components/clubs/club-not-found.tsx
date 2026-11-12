"use client";

import { SearchX } from "lucide-react";
import { useState } from "react";
import { Button, ButtonLink, EmptyState } from "@/components/ui";
import { InviteCodeModal } from "./invite-code-modal";

/**
 * Shown for missing clubs and, per the SRS, for secret clubs the user is not
 * in — so the page never reveals that a secret club exists.
 */
export function ClubNotFound() {
  const [invite, setInvite] = useState(false);
  return (
    <>
      <EmptyState
        icon={<SearchX />}
        title="Klub topilmadi"
        description="Bu klub mavjud emas, yopilgan yoki faqat taklif orqali ochiladi. Sizda taklif havolasi bo'lsa, uni kiriting."
        action={
          <>
            <ButtonLink href="/davra">Klublarga qaytish</ButtonLink>
            <Button variant="soft" onClick={() => setInvite(true)}>
              Taklif havolam bor
            </Button>
          </>
        }
      />
      <InviteCodeModal open={invite} onClose={() => setInvite(false)} />
    </>
  );
}
