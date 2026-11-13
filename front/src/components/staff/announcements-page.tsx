"use client";

import { Eye, EyeOff, Megaphone, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, Card, ConfirmModal, EmptyState, Input, Modal, Segmented, Tag, Textarea, useToast } from "@/components/ui";
import { api, type GetAnnouncement } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { formatRelative } from "@/lib/format";
import { staffErrorMessage } from "@/lib/staff/labels";
import { AnnouncementBannerView } from "@/components/layout/announcement-banner";
import { ListSkeleton, LoadError, RowMenu, StaffHeading } from "./staff-ui";

type Tab = "all" | "published" | "draft";

/** Platform announcements: drafts, publishing (shows the banner across the app), editing (our design). */
export function AnnouncementsPage() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("all");
  const list = useQuery(() => api.staff.announcements.list(), []);
  const [editing, setEditing] = useState<GetAnnouncement | "new" | null>(null);
  const [removing, setRemoving] = useState<GetAnnouncement | null>(null);

  const items = (list.data ?? []).filter((a) => (tab === "published" ? a.is_published : tab === "draft" ? !a.is_published : true));

  async function act(fn: () => Promise<void>, done: string) {
    try {
      await fn();
      toast.success(done);
      list.reload();
    } catch (e) {
      toast.error("Bajarilmadi", staffErrorMessage(e));
      throw e;
    }
  }

  return (
    <>
      <StaffHeading
        title="E'lonlar"
        description="E'lon qilingan xabar barcha sahifalar tepasida banner bo'lib chiqadi. Kitobxon uni yopsa, keyingi e'longacha ko'rmaydi."
        action={
          <Button leftIcon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
            Yangi e&apos;lon
          </Button>
        }
      />

      <Segmented
        className="mt-6"
        size="sm"
        label="E'lonlar holati"
        value={tab}
        onChange={setTab}
        options={[
          { value: "all", label: "Hammasi", count: list.data?.length },
          { value: "published", label: "E'lon qilingan" },
          { value: "draft", label: "Qoralama" },
        ]}
      />

      <div className="mt-5">
        {list.error && !list.data ? (
          <LoadError error={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <ListSkeleton rows={2} height="h-32" />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Megaphone />}
            title="E'lon yo'q"
            description="Texnik ishlar, yangi imkoniyatlar yoki tadbirlar haqida kitobxonlarga xabar bering."
            action={
              <Button leftIcon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
                Yangi e&apos;lon
              </Button>
            }
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {items.map((a) => (
              <li key={a.id}>
                <Card padding="md">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-ink">{a.title}</h3>
                        <Tag size="xs" tone={a.is_published ? "success" : "neutral"}>
                          {a.is_published ? "E'lon qilingan" : "Qoralama"}
                        </Tag>
                      </div>
                      <p className="mt-1.5 text-[0.9375rem] leading-relaxed whitespace-pre-line text-text">{a.body}</p>
                      <p className="mt-3 text-xs text-muted">
                        @{a.created_by_username ?? a.created_by_id} · {a.is_published && a.published_at ? `e'lon qilindi ${formatRelative(a.published_at)}` : `yaratildi ${formatRelative(a.created_at)}`}
                      </p>
                    </div>
                    <RowMenu
                      label={`${a.title}: amallar`}
                      items={[
                        { label: "Tahrirlash", icon: <Pencil className="size-4" />, onSelect: () => setEditing(a) },
                        { type: "separator" as const },
                        { label: "O'chirish", icon: <Trash2 className="size-4" />, danger: true, onSelect: () => setRemoving(a) },
                      ]}
                    />
                  </div>
                  <div className="mt-4">
                    <Button
                      size="sm"
                      variant={a.is_published ? "secondary" : "primary"}
                      leftIcon={a.is_published ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      onClick={() => act(() => api.staff.announcements.setPublished(a.id, !a.is_published), a.is_published ? "E'lon olib tashlandi" : "E'lon qilindi").catch(() => {})}
                    >
                      {a.is_published ? "Olib tashlash" : "E'lon qilish"}
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>

      {editing !== null && (
        <AnnouncementForm
          initial={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            list.reload();
          }}
        />
      )}

      <ConfirmModal
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title="E'lon o'chirilsinmi?"
        description={removing?.is_published ? "E'lon hozir ko'rinib turibdi; o'chirilsa, banner darhol yo'qoladi." : undefined}
        confirmLabel="O'chirish"
        danger
        onConfirm={() => act(() => api.staff.announcements.remove(removing!.id), "E'lon o'chirildi")}
      />
    </>
  );
}

function AnnouncementForm({ initial, onClose, onSaved }: { initial: GetAnnouncement | null; onClose(): void; onSaved(): void }) {
  const toast = useToast();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [busy, setBusy] = useState(false);
  const valid = title.trim().length > 0 && body.trim().length > 0;

  async function save(publish: boolean) {
    setBusy(true);
    try {
      const data = { title: title.trim(), body: body.trim() };
      if (initial) {
        await api.staff.announcements.update(initial.id, data);
        if (publish && !initial.is_published) await api.staff.announcements.setPublished(initial.id, true);
      } else {
        const created = await api.staff.announcements.create(data);
        if (publish) await api.staff.announcements.setPublished(created.id, true);
      }
      toast.success(publish ? "E'lon qilindi" : "Saqlandi");
      onSaved();
    } catch (e) {
      toast.error("Saqlanmadi", staffErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={initial ? "E'lonni tahrirlash" : "Yangi e'lon"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button variant={initial?.is_published ? "primary" : "soft"} disabled={!valid} loading={busy} onClick={() => save(false)}>
            Saqlash
          </Button>
          {!initial?.is_published && (
            <Button disabled={!valid} loading={busy} onClick={() => save(true)}>
              Saqlash va e&apos;lon qilish
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Input label="Sarlavha" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} placeholder="Masalan: Texnik ishlar, 20-noyabr" />
        <Textarea label="Matn" value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder="Qisqa va aniq yozing: banner bir-ikki qatorni ko'rsatadi." />
        <div>
          <p className="mb-2 text-sm font-semibold text-ink">Ko&apos;rinishi</p>
          <AnnouncementBannerView title={title || "Sarlavha"} body={body || "E'lon matni"} />
        </div>
      </div>
    </Modal>
  );
}
