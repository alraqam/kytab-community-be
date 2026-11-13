"use client";

import { Target } from "lucide-react";
import { useState } from "react";
import { Button, Card, Input, Modal, ProgressRing, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import type { GoalProgress } from "@/lib/api/types";
import { libraryErrorMessage } from "@/lib/library/errors";

/** "Yil oxirigacha yana 5 kitob — haftasiga bittadan kam". */
export function goalHint(target: number, read: number, now = new Date()): string {
  const left = target - read;
  if (left <= 0) return "Maqsadga erishdingiz! Zo'r natija.";
  const end = new Date(now.getFullYear(), 11, 31, 23, 59);
  const weeks = Math.max(1, Math.ceil((end.getTime() - now.getTime()) / (7 * 86_400_000)));
  const perWeek = left / weeks;
  const pace = perWeek < 1 ? "haftasiga bittadan kam" : `haftasiga ~${Math.ceil(perWeek)} ta`;
  return `Yil oxirigacha yana ${left} kitob — ${pace}`;
}

/**
 * Goal ring layout shared by the shelf and the profile: on phones a small ring beside
 * the text (one short row), in the desktop sidebar the large centred ring (K-Shelf).
 */
export function GoalRing({ year, target, read, hint, action, className }: { year: number; target: number; read: number; hint: string; action?: React.ReactNode; className?: string }) {
  const ring = (size: number, stroke: number, big: boolean) => (
    <ProgressRing value={read} max={target} size={size} stroke={stroke} label={`${target} tadan ${read} kitob o'qildi`}>
      <span className={big ? "text-4xl leading-none" : "text-xl leading-none"}>{read}</span>
      <span className={big ? "mt-1 text-sm font-medium text-muted" : "mt-0.5 text-[0.6875rem] font-medium text-muted"}>{target} dan</span>
    </ProgressRing>
  );
  return (
    <Card padding="none" className={`p-4 sm:p-6 lg:p-8 ${className ?? ""}`}>
      <div className="flex items-center gap-4 lg:flex-col lg:gap-0 lg:text-center">
        <div className="shrink-0 lg:hidden">{ring(84, 9, false)}</div>
        <div className="min-w-0 flex-1 lg:w-full">
          <h2 className="text-base font-semibold text-ink sm:text-lg lg:text-xl">{year} yil maqsadi</h2>
          <div className="mt-5 hidden justify-center lg:flex">{ring(148, 13, true)}</div>
          <p className="mt-1 text-[0.8125rem] text-muted sm:text-sm lg:mt-5">{hint}</p>
          {action && <div className="mt-2.5 lg:mt-4 lg:flex lg:justify-center">{action}</div>}
        </div>
      </div>
    </Card>
  );
}

/** Reading goal ring (K-Shelf sidebar). `editable` adds "Maqsadni o'zgartirish". */
export function GoalCard({ data, editable, onChanged, className }: { data: GoalProgress; editable?: boolean; onChanged?(): void; className?: string }) {
  const [open, setOpen] = useState(false);
  const { goal, year, read_count } = data;
  const modal = editable && <GoalModal open={open} onClose={() => setOpen(false)} data={data} onSaved={() => onChanged?.()} />;
  if (goal) {
    return (
      <>
        <GoalRing
          className={className}
          year={year}
          target={goal.target_count}
          read={read_count}
          hint={goalHint(goal.target_count, read_count)}
          action={
            editable && (
              <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
                Maqsadni o&apos;zgartirish
              </Button>
            )
          }
        />
        {modal}
      </>
    );
  }
  return (
    <Card padding="none" className={`p-4 sm:p-6 lg:p-8 ${className ?? ""}`}>
      <div className="flex items-center gap-4 lg:flex-col lg:text-center">
        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary lg:size-14">
          <Target className="size-5 lg:size-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-ink sm:text-lg lg:text-xl">{year} yil maqsadi</h2>
          <p className="mt-1 text-[0.8125rem] text-muted sm:text-sm">
            {read_count > 0 ? `Bu yil ${read_count} ta kitob o'qidingiz.` : "Bu yil nechta kitob o'qimoqchisiz?"}
          </p>
          {editable && (
            <Button size="sm" className="mt-2.5 lg:mt-4" onClick={() => setOpen(true)}>
              Maqsad qo&apos;yish
            </Button>
          )}
        </div>
      </div>
      {modal}
    </Card>
  );
}

function GoalModal({ open, onClose, data, onSaved }: { open: boolean; onClose(): void; data: GoalProgress; onSaved(): void }) {
  return (
    <Modal open={open} onClose={onClose} size="sm" title={`${data.year} yil maqsadi`} description="Yil davomida nechta kitob o'qimoqchisiz?">
      {open && <GoalForm data={data} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function GoalForm({ data, onClose, onSaved }: { data: GoalProgress; onClose(): void; onSaved(): void }) {
  const toast = useToast();
  const [value, setValue] = useState(String(data.goal?.target_count ?? 12));
  const [busy, setBusy] = useState(false);
  const n = Number(value);
  const error = value === "" || !Number.isInteger(n) || n < 1 || n > 1000 ? "1 dan 1000 gacha son kiriting." : undefined;

  async function run(fn: () => Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(message);
      onSaved();
      onClose();
    } catch (e) {
      toast.error(libraryErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!error) run(() => api.library.goals.save(data.year, n), "Maqsad saqlandi");
      }}
      className="space-y-5"
    >
      <Input label="Kitoblar soni" type="number" inputMode="numeric" min={1} max={1000} value={value} onChange={(e) => setValue(e.target.value)} error={error} autoFocus />
      <div className="flex flex-wrap gap-2" aria-label="Tez tanlash">
        {[6, 12, 24, 52].map((p) => (
          <button key={p} type="button" onClick={() => setValue(String(p))} className="h-9 rounded-full bg-surface-muted px-4 text-sm font-semibold text-ink hover:bg-surface-sunken">
            {p} ta
          </button>
        ))}
      </div>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
        {data.goal && (
          <Button variant="ghost" className="text-danger hover:bg-danger-soft sm:mr-auto" disabled={busy} onClick={() => run(() => api.library.goals.remove(data.goal!.id), "Maqsad olib tashlandi")}>
            Maqsadni olib tashlash
          </Button>
        )}
        <Button variant="secondary" onClick={onClose}>
          Bekor qilish
        </Button>
        <Button type="submit" loading={busy} disabled={!!error}>
          Saqlash
        </Button>
      </div>
    </form>
  );
}

/** "Rejadan 2 kitob oldinda" / "Rejadan 1 kitob orqada" / "Reja bo'yicha" for someone's yearly goal. */
export function goalPaceHint(target: number, read: number, now = new Date()): string {
  if (read >= target) return "Maqsadga erishdi";
  const start = new Date(now.getFullYear(), 0, 1).getTime();
  const end = new Date(now.getFullYear() + 1, 0, 1).getTime();
  const expected = Math.floor((target * (now.getTime() - start)) / (end - start));
  const diff = read - expected;
  if (diff > 0) return `Rejadan ${diff} kitob oldinda`;
  if (diff < 0) return `Rejadan ${-diff} kitob orqada`;
  return "Reja bo'yicha";
}
