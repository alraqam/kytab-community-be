"use client";

import { ImageUp, Link2, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { Button, Card, Chip, ClubAvatar, EmptyState, Input, Modal, RadioCards, Select, Tag, Textarea, Toggle, useToast } from "@/components/ui";
import { api, type ClubSettings, type ClubType, type InviteLink, type UpdateClubSettings } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { authErrorMessage } from "@/lib/auth/errors";
import { cn } from "@/lib/cn";
import { LANGUAGES, languageLabel } from "@/lib/clubs/labels";
import { usePeople } from "@/lib/clubs/people";
import { formatDate, formatUntil } from "@/lib/format";
import { inviteUrl } from "../create/step-invite";
import { INVITE_EXPIRY, INVITE_LIMIT } from "./invite-modal";
import { ManageShell } from "./manage-shell";
import { useClubRoom } from "./room-provider";

const SECTIONS = [
  { id: "umumiy", label: "Umumiy" },
  { id: "maxfiylik", label: "Maxfiylik va qo'shilish" },
  { id: "havolalar", label: "Taklif havolalari" },
  { id: "xavfli", label: "Xavfli hudud", danger: true },
];

const LINK_STATUS: Record<InviteLink["status"], { label: string; tone: "success" | "neutral" | "warning" }> = {
  active: { label: "Faol", tone: "success" },
  expired: { label: "Muddati o'tgan", tone: "neutral" },
  revoked: { label: "Bekor qilingan", tone: "neutral" },
  used_up: { label: "Tugagan", tone: "warning" },
};

/** 15 Klub sozlamalari (K-Settings): general, privacy and joining, invite links, transfer and delete. Owner only. */
export function SettingsPage() {
  return (
    <ManageShell>
      <SettingsGate />
    </ManageShell>
  );
}

function SettingsGate() {
  const room = useClubRoom();
  if (!room.isOwner) {
    return <EmptyState icon={<ShieldAlert />} title="Faqat klub egasi uchun" description="Sozlamalarni klub egasi o'zgartiradi. Sizga kerak bo'lsa, unga yozing." />;
  }
  return (
    <>
      <h1 className="text-4xl font-bold tracking-tight text-ink sm:text-5xl">Sozlamalar</h1>
      <p className="mt-2 text-[0.9375rem] text-muted">O&apos;zgarishlar darhol kuchga kiradi. Maxfiylik o&apos;zgarsa, a&apos;zolarga xabar boradi.</p>
      <div className="mt-8 grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-start">
        <nav aria-label="Sozlamalar bo'limlari" className="flex flex-wrap gap-1 rounded-card bg-surface p-2 shadow-card lg:sticky lg:top-6 lg:flex-col lg:flex-nowrap">
          {SECTIONS.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className={cn("shrink-0 rounded-2xl px-3 py-2 text-[0.8125rem] font-semibold whitespace-nowrap hover:bg-surface-muted sm:px-4 sm:py-2.5 sm:text-sm", s.danger ? "text-danger" : "text-ink")}
            >
              {s.label}
            </a>
          ))}
        </nav>
        <div className="flex flex-col gap-6">
          <GeneralSection />
          <PrivacySection />
          <LinksSection />
          <DangerSection />
        </div>
      </div>
    </>
  );
}

function Section({ id, title, description, children, danger }: { id: string; title: string; description: string; children: ReactNode; danger?: boolean }) {
  return (
    <Card id={id} padding="lg" tone={danger ? "danger" : "default"} className="scroll-mt-6">
      <h2 className={cn("text-xl font-semibold", danger ? "text-danger" : "text-ink")}>{title}</h2>
      <p className="mt-1 text-sm text-muted">{description}</p>
      <div className="mt-6">{children}</div>
    </Card>
  );
}

function GeneralSection() {
  const room = useClubRoom();
  const toast = useToast();
  const c = room.club;
  const genres = useQuery(() => api.genres.list(), []);
  const [name, setName] = useState(c.name);
  const [description, setDescription] = useState(c.description ?? "");
  const [langs, setLangs] = useState<string[]>(c.language_codes);
  const [genreIds, setGenreIds] = useState<number[]>(c.genres.map((g) => g.id));
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const dirty =
    name !== c.name ||
    description !== (c.description ?? "") ||
    langs.join() !== c.language_codes.join() ||
    genreIds.slice().sort().join() !== c.genres.map((g) => g.id).sort().join();

  async function save() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await api.clubs.update(room.clubId, { name: name.trim(), description: description.trim() || null, language: languageLabel(langs) || null });
      if (genreIds.slice().sort().join() !== c.genres.map((g) => g.id).sort().join()) await api.clubs.setGenres(room.clubId, genreIds);
      toast.success("Saqlandi");
      room.reload();
    } catch (e) {
      toast.error("Saqlanmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function upload(f: File | undefined) {
    if (!f) return;
    setUploading(true);
    try {
      await api.clubs.uploadCover(room.clubId, f);
      toast.success("Rasm yangilandi");
      room.reload();
    } catch (e) {
      toast.error("Yuklab bo'lmadi", authErrorMessage(e));
    } finally {
      setUploading(false);
      if (file.current) file.current.value = "";
    }
  }

  return (
    <Section id="umumiy" title="Umumiy" description="Klubning ro'yxatdagi ko'rinishi.">
      <div className="flex flex-col gap-6 sm:flex-row">
        <div className="flex shrink-0 flex-col items-center gap-3">
          <ClubAvatar name={c.name} src={c.cover} tone={c.cover_tone ?? undefined} size="lg" />
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" id="club-cover" tabIndex={-1} aria-label="Klub rasmi" onChange={(e) => upload(e.target.files?.[0])} />
          <Button size="sm" variant="secondary" loading={uploading} leftIcon={<ImageUp className="size-4" />} onClick={() => file.current?.click()}>
            Almashtirish
          </Button>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <Input label="Klub nomi" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} error={!name.trim() ? "Nom yozing" : undefined} />
          <Textarea label="Tavsif" rows={3} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-ink">Muhokama tili</legend>
            <div className="flex flex-wrap gap-2">
              {LANGUAGES.map((l) => (
                <Chip key={l.code} size="sm" selected={langs.includes(l.code)} onClick={() => setLangs((v) => (v.includes(l.code) ? v.filter((x) => x !== l.code) : [...v, l.code]))}>
                  {l.label}
                </Chip>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-ink">Janrlar</legend>
            <div className="flex flex-wrap gap-2">
              {(genres.data ?? []).map((g) => (
                <Chip
                  key={g.id}
                  size="sm"
                  selectedTone="dark"
                  selected={genreIds.includes(g.id)}
                  onClick={() => setGenreIds((v) => (v.includes(g.id) ? v.filter((x) => x !== g.id) : [...v, g.id]))}
                >
                  {g.name}
                </Chip>
              ))}
            </div>
          </fieldset>
          <div className="flex justify-end">
            <Button loading={busy} disabled={!dirty || !name.trim()} onClick={save}>
              Saqlash
            </Button>
          </div>
        </div>
      </div>
    </Section>
  );
}

function PrivacySection() {
  const room = useClubRoom();
  const toast = useToast();
  const settings = useQuery(() => api.clubAdmin.settings(room.clubId), [room.clubId]);
  const [local, setLocal] = useState<ClubSettings | null>(null);
  const s = local ?? settings.data ?? null;
  const [question, setQuestion] = useState<string | null>(null);
  const [privacy, setPrivacy] = useState<ClubType>(room.club.club_type);

  async function patch(body: UpdateClubSettings) {
    if (!s) return;
    const prev = s;
    setLocal({ ...s, ...body });
    try {
      setLocal(await api.clubAdmin.updateSettings(room.clubId, body));
    } catch (e) {
      setLocal(prev);
      toast.error("Saqlanmadi", authErrorMessage(e));
    }
  }

  async function changePrivacy(t: ClubType) {
    const prev = privacy;
    setPrivacy(t);
    try {
      await api.clubs.update(room.clubId, { club_type: t });
      toast.success("Maxfiylik o'zgardi", "A'zolarga xabar boradi.");
      room.reload();
    } catch (e) {
      setPrivacy(prev);
      toast.error("Saqlanmadi", authErrorMessage(e));
    }
  }

  const q = question ?? s?.join_question ?? "";
  return (
    <Section id="maxfiylik" title="Maxfiylik va qo'shilish" description="Kim klubni ko'radi va qanday qo'shiladi.">
      <RadioCards
        label="Maxfiylik"
        hideLabel
        value={privacy}
        onChange={changePrivacy}
        options={[
          { value: "public", label: "Ochiq", description: "Har kim darhol qo'shiladi." },
          { value: "private", label: "Yopiq", description: "Ro'yxatda ko'rinadi, so'rov orqali." },
          { value: "secret", label: "Maxfiy", description: "Faqat taklif havolasi orqali." },
        ]}
      />
      {s ? (
        <div className="mt-6 flex flex-col gap-5">
          <div>
            <Toggle label="Qo'shilishda savol berish" description="So'rov yuborayotgan kishi javob yozadi" checked={s.ask_join_question} onChange={(v) => patch({ ask_join_question: v, join_question: v ? q || null : s.join_question })} />
            {s.ask_join_question && (
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start">
                <Input className="flex-1" aria-label="Qo'shilish savoli" value={q} maxLength={200} placeholder="Masalan: Qodiriyning qaysi asarini o'qigansiz?" onChange={(e) => setQuestion(e.target.value)} />
                <Button variant="soft" className="h-12" disabled={q.trim() === (s.join_question ?? "") || !q.trim()} onClick={() => patch({ join_question: q.trim() }).then(() => setQuestion(null))}>
                  Saqlash
                </Button>
              </div>
            )}
          </div>
          <Toggle label="A'zolar ham taklif qila oladi" description="O'chirilsa, faqat egasi va moderatorlar taklif yuboradi" checked={s.members_can_invite} onChange={(v) => patch({ members_can_invite: v })} />
          <Toggle label="Spoyler himoyasi" description="Bosqichga yetmaganlarga mavzu matni yopiq ko'rinadi" checked={s.spoiler_protection} onChange={(v) => patch({ spoiler_protection: v })} />
          <Toggle label="Muhokamalar faqat a'zolarga" description="Yoqilsa, a'zo bo'lmaganlar sarlavhalarni ham ko'rmaydi" checked={s.members_only_discussions} onChange={(v) => patch({ members_only_discussions: v })} />
        </div>
      ) : (
        <div className="mt-6 h-40 animate-pulse rounded-panel bg-surface-muted" />
      )}
    </Section>
  );
}

function LinksSection() {
  const room = useClubRoom();
  const toast = useToast();
  const links = useQuery(() => api.invites.list(room.clubId), [room.clubId]);
  const name = usePeople((links.data ?? []).map((l) => l.created_by_id));
  const [expiry, setExpiry] = useState("14");
  const [limit, setLimit] = useState("20");
  const [busy, setBusy] = useState<string | null>(null);

  async function create() {
    setBusy("new");
    try {
      const link = await api.invites.create(room.clubId, { expires_in_days: Number(expiry) || null, max_uses: Number(limit) || null });
      try {
        await navigator.clipboard.writeText(inviteUrl(link.code));
        toast.success("Havola yaratildi va nusxalandi");
      } catch {
        toast.success("Havola yaratildi");
      }
      links.reload();
    } catch (e) {
      toast.error("Yaratib bo'lmadi", authErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function revoke(link: InviteLink) {
    setBusy(`r${link.id}`);
    try {
      await api.invites.revoke(room.clubId, link.id);
      toast.success("Havola bekor qilindi");
      links.reload();
    } catch (e) {
      toast.error("Bekor qilib bo'lmadi", authErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Section id="havolalar" title="Taklif havolalari" description="Har bir havolaning muddati va ishlatilish chegarasi bor. Bekor qilingan havola darhol ishlamay qoladi.">
      <ul className="flex flex-col gap-2">
        {(links.data ?? []).map((l) => {
          const st = LINK_STATUS[l.status];
          const active = l.status === "active";
          return (
            <li key={l.id} className={cn("grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_4rem_8rem_7rem_auto]", active ? "bg-surface-muted" : "bg-surface-muted/50 text-muted")}>
              <Link2 className="size-4 text-muted" aria-hidden />
              <div className="min-w-0">
                <p className={cn("truncate font-mono text-sm font-semibold", active ? "text-ink" : "text-muted")}>{inviteUrl(l.code).replace(/^https?:\/\//, "")}</p>
                <p className="truncate text-xs text-muted">
                  {l.created_by_fullname ?? name(l.created_by_id, l.created_by_username)} · {formatDate(l.created_at)}
                </p>
              </div>
              <span className="hidden text-sm sm:block">
                {l.uses} / {l.max_uses ?? "∞"}
              </span>
              <span className="hidden text-sm sm:block">{l.expires_at ? (active ? formatUntil(l.expires_at) : formatDate(l.expires_at)) : "—"}</span>
              <span className="hidden sm:block">
                <Tag size="xs" tone={st.tone}>
                  {st.label}
                </Tag>
              </span>
              <span className="flex justify-end">
                {active ? (
                  <Button size="sm" variant="danger-soft" loading={busy === `r${l.id}`} onClick={() => revoke(l)}>
                    Bekor qilish
                  </Button>
                ) : (
                  <Tag size="xs" tone={st.tone} className="sm:hidden">
                    {st.label}
                  </Tag>
                )}
              </span>
            </li>
          );
        })}
        {links.data && links.data.length === 0 && <li className="text-sm text-muted">Hali havola yo&apos;q.</li>}
      </ul>
      <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Select label="Amal qilish muddati" value={expiry} onChange={(e) => setExpiry(e.target.value)} options={INVITE_EXPIRY} />
        <Select label="Ishlatish chegarasi" value={limit} onChange={(e) => setLimit(e.target.value)} options={INVITE_LIMIT} />
        <Button size="lg" className="h-12" leftIcon={<Plus className="size-4" />} loading={busy === "new"} onClick={create}>
          Yangi havola
        </Button>
      </div>
    </Section>
  );
}

function DangerSection() {
  const room = useClubRoom();
  const router = useRouter();
  const toast = useToast();
  const members = useQuery(() => api.clubs.members(room.clubId), [room.clubId]);
  const mods = (members.data ?? []).filter((m) => m.role === "club_moderator");
  const name = usePeople(mods.map((m) => m.user_id));
  const [target, setTarget] = useState("");
  const [confirm, setConfirm] = useState<"transfer" | "delete" | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const chosen = target || (mods[0] ? String(mods[0].user_id) : "");

  async function transfer() {
    setBusy(true);
    try {
      await api.clubAdmin.transfer(room.clubId, Number(chosen));
      toast.success("Egalik topshirildi", "Endi siz moderatorsiz.");
      setConfirm(null);
      room.reload();
      router.push(`/davra/${room.clubId}`);
    } catch (e) {
      toast.error("Topshirib bo'lmadi", authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api.clubAdmin.archive(room.clubId);
      toast.success("Klub o'chirildi", "Muhokamalar arxivga o'tdi.");
      router.push("/davra");
    } catch (e) {
      toast.error("O'chirib bo'lmadi", authErrorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Section id="xavfli" title="Xavfli hudud" description="Bu amallarni ortga qaytarib bo'lmaydi." danger>
      <div className="flex flex-col gap-4 rounded-2xl bg-surface-muted p-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">Egalikni topshirish</p>
          <p className="text-sm text-muted">Siz moderator bo&apos;lib qolasiz. Yangi ega moderatorlardan tanlanadi.</p>
        </div>
        {mods.length > 0 ? (
          <div className="flex gap-2">
            <Select
              aria-label="Yangi ega"
              value={chosen}
              onChange={(e) => setTarget(e.target.value)}
              options={mods.map((m) => ({ value: String(m.user_id), label: `${name(m.user_id, m.username)} (moderator)` }))}
            />
            <Button variant="white" className="h-12" onClick={() => setConfirm("transfer")}>
              Topshirish
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted">Avval kimnidir moderator qiling.</p>
        )}
      </div>
      <div className="mt-3 flex flex-col gap-4 rounded-2xl bg-danger-soft p-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-danger">Klubni o&apos;chirish</p>
          <p className="text-sm text-danger">Barcha muhokamalar, so&apos;rovnomalar va arxiv o&apos;chadi. {room.club.member_count} a&apos;zoga xabar boradi.</p>
        </div>
        <Button variant="danger" leftIcon={<Trash2 className="size-4" />} onClick={() => setConfirm("delete")}>
          Klubni o&apos;chirish
        </Button>
      </div>

      <Modal
        open={confirm === "transfer"}
        onClose={() => setConfirm(null)}
        size="sm"
        title="Egalikni topshirasizmi?"
        description={`${chosen ? name(Number(chosen), null) : ""} klub egasi bo'ladi. Sozlamalar va o'chirish faqat unga qoladi.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Bekor qilish
            </Button>
            <Button loading={busy} onClick={transfer}>
              Topshirish
            </Button>
          </>
        }
      />
      <Modal
        open={confirm === "delete"}
        onClose={() => {
          setConfirm(null);
          setTyped("");
        }}
        size="sm"
        title="Klubni o'chirasizmi?"
        description="Tasdiqlash uchun klub nomini yozing."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Bekor qilish
            </Button>
            <Button variant="danger" loading={busy} disabled={typed.trim() !== room.club.name} onClick={remove}>
              O&apos;chirish
            </Button>
          </>
        }
      >
        <Input aria-label="Klub nomi" placeholder={room.club.name} value={typed} onChange={(e) => setTyped(e.target.value)} />
      </Modal>
    </Section>
  );
}
