"use client";

import { useState, type ReactNode } from "react";
import { Button } from "./button";
import { Modal } from "./modal";

interface ConfirmModalProps {
  open: boolean;
  onClose(): void;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** Red confirm button for destructive actions. */
  danger?: boolean;
  /** Extra content (inputs, checkboxes) between the text and the buttons. */
  children?: ReactNode;
  /** false disables the confirm button (e.g. until a field is filled). */
  canConfirm?: boolean;
  /** May return a promise; the button shows a spinner and the modal closes when it resolves. */
  onConfirm(): void | Promise<void>;
}

/** "Are you sure?" dialog. Errors thrown by `onConfirm` keep it open (the caller shows a toast). */
export function ConfirmModal({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  cancelLabel = "Bekor qilish",
  danger,
  children,
  canConfirm = true,
  onConfirm,
}: ConfirmModalProps) {
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } catch {
      /* the caller reports the error */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      size="sm"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? "danger" : "primary"} onClick={confirm} loading={busy} disabled={!canConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
