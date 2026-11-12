"use client";

import { Link2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Input, Modal } from "@/components/ui";

/** Accepts a full invite URL (…/davra/t/8KQ2-MX4P) or just the code. */
export function parseInviteCode(input: string): string | null {
  const text = input.trim();
  const fromUrl = text.match(/\/davra\/t\/([A-Za-z0-9-]+)/);
  const code = (fromUrl?.[1] ?? text).toUpperCase();
  return /^[A-Z0-9]{4}-?[A-Z0-9]{4}$/.test(code) ? (code.includes("-") ? code : `${code.slice(0, 4)}-${code.slice(4)}`) : null;
}

/** "Taklif havolam bor": paste a link to a secret or closed club. */
export function InviteCodeModal({ open, onClose }: { open: boolean; onClose(): void }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  const code = parseInviteCode(value);

  function go() {
    setTouched(true);
    if (!code) return;
    onClose();
    router.push(`/davra/t/${code}`);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Taklif havolasi"
      description="Sizga yuborilgan havolani yoki 8 belgili kodni kiriting."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button onClick={go}>Davom etish</Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
      >
        <Input
          label="Havola yoki kod"
          placeholder="kytab.uz/davra/t/8KQ2-MX4P"
          leftIcon={<Link2 className="size-4" />}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoCapitalize="characters"
          spellCheck={false}
          error={touched && !code ? "Havola yoki kod noto'g'ri" : undefined}
        />
      </form>
    </Modal>
  );
}
