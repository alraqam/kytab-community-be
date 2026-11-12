"use client";

import { useState } from "react";
import { Button, Modal, RadioCards, Textarea, useToast } from "@/components/ui";
import { api, type ComplaintCategory, type ComplaintObjectType } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth/errors";

export const COMPLAINT_CATEGORY_LABEL: Record<ComplaintCategory, string> = {
  spam: "Spam yoki reklama",
  abuse: "Haqorat yoki tahdid",
  inappropriate: "Nomaqbul kontent",
  other: "Boshqa sabab",
};

interface ReportModalProps {
  open: boolean;
  onClose(): void;
  target: { type: ComplaintObjectType; id: number; label: string } | null;
}

/** "Shikoyat qilish": a categorized report that goes to the club's moderators. */
export function ReportModal({ open, onClose, target }: ReportModalProps) {
  const toast = useToast();
  const [category, setCategory] = useState<ComplaintCategory>("spam");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    if (!target) return;
    setBusy(true);
    try {
      await api.clubAdmin.report({ object_type: target.type, object_id: target.id, category, comment: comment.trim() });
      toast.success("Shikoyat yuborildi", "Moderatorlar ko'rib chiqadi.");
      setComment("");
      onClose();
    } catch (e) {
      toast.error("Yuborilmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Shikoyat qilish"
      description={target?.label}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button variant="danger" loading={busy} onClick={send}>
            Yuborish
          </Button>
        </>
      }
    >
      <RadioCards
        label="Sabab"
        layout="plain"
        value={category}
        onChange={setCategory}
        options={(Object.keys(COMPLAINT_CATEGORY_LABEL) as ComplaintCategory[]).map((c) => ({ value: c, label: COMPLAINT_CATEGORY_LABEL[c] }))}
      />
      <Textarea className="mt-5" label="Izoh (ixtiyoriy)" rows={3} maxLength={500} showCount value={comment} onChange={(e) => setComment(e.target.value)} />
    </Modal>
  );
}
