"use client";

import { useState } from "react";
import { Button, Modal, Textarea } from "@/components/ui";

const ANSWER_MAX = 500;

interface JoinRequestModalProps {
  open: boolean;
  clubName: string;
  question: string | null;
  sending: boolean;
  onClose(): void;
  onSend(answer: string): void;
}

/** "So'rov yuborish" for closed clubs, with the club's join question when it has one. */
export function JoinRequestModal({ open, clubName, question, sending, onClose, onSend }: JoinRequestModalProps) {
  const [answer, setAnswer] = useState("");
  const needsAnswer = !!question;
  const ready = !needsAnswer || answer.trim().length > 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title="So'rov yuborish"
      description={`${clubName} — yopiq klub. Egasi yoki moderator so'rovingizni ko'rib chiqadi.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button onClick={() => onSend(answer.trim())} loading={sending} disabled={!ready || answer.length > ANSWER_MAX}>
            So&apos;rov yuborish
          </Button>
        </>
      }
    >
      {question ? (
        <Textarea
          label={
            <>
              Klub savoli: <span className="font-medium text-text">{question}</span>
            </>
          }
          placeholder="Javobingiz faqat klub egasi va moderatorlarga ko'rinadi"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          maxLength={ANSWER_MAX}
          showCount
          rows={4}
        />
      ) : (
        <p className="text-[0.9375rem] leading-relaxed text-muted">Javob kelganda bildirishnoma olasiz.</p>
      )}
    </Modal>
  );
}
