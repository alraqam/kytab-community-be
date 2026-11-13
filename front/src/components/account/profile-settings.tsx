"use client";

import { ExternalLink, ImageUp, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { Avatar, Button, Chip, Input, Textarea, useToast } from "@/components/ui";
import { api, type GetProfile } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { accountErrorMessage } from "@/lib/account/errors";
import { useSession } from "@/lib/auth/session";
import { SectionSkeleton, SettingsSection } from "./settings-section";

const NAME_MAX = 100;
const BIO_MAX = 1024;
const GENRES_MAX = 6;
const LINKS_MAX = 5;
const AVATAR_MAX_MB = 5;

function linkError(value: string): string | null {
  if (!value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? null : "Havola http:// yoki https:// bilan boshlansin";
  } catch {
    return "Havola noto'g'ri, masalan: https://t.me/username";
  }
}

/** Sozlamalar → Profil: avatar, display name, bio, favorite genres and links (FR-PRO-01). */
export function ProfileSettings() {
  const profile = useQuery(() => api.profile.mine(), []);
  if (!profile.data) return <SectionSkeleton height="h-[32rem]" />;
  return <ProfileForm key={profile.data.created_at} initial={profile.data} onSaved={profile.reload} />;
}

function ProfileForm({ initial, onSaved }: { initial: GetProfile; onSaved(): void }) {
  const { user, refresh } = useSession();
  const toast = useToast();
  const genres = useQuery(() => api.genres.list(), []);
  const fileRef = useRef<HTMLInputElement>(null);

  const [fullname, setFullname] = useState(initial.fullname ?? "");
  const [bio, setBio] = useState(initial.bio ?? "");
  const [favorites, setFavorites] = useState<string[]>(initial.favorite_genres ?? []);
  const [links, setLinks] = useState<string[]>(initial.links?.length ? initial.links : [""]);
  const [avatar, setAvatar] = useState(initial.avatar);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const nameError = submitted && !fullname.trim() ? "Ismingizni kiriting" : null;
  const linkErrors = links.map(linkError);
  const dirty =
    fullname !== (initial.fullname ?? "") ||
    bio !== (initial.bio ?? "") ||
    JSON.stringify(favorites) !== JSON.stringify(initial.favorite_genres ?? []) ||
    JSON.stringify(links.filter((l) => l.trim())) !== JSON.stringify(initial.links ?? []);

  async function onAvatar(file: File | undefined) {
    if (!file || !user) return;
    if (!file.type.startsWith("image/")) return toast.error("Faqat rasm yuklash mumkin", "JPG, PNG yoki WEBP tanlang.");
    if (file.size > AVATAR_MAX_MB * 1024 * 1024) return toast.error("Rasm juda katta", `Hajmi ${AVATAR_MAX_MB} MB dan oshmasin.`);
    setUploading(true);
    try {
      await api.account.uploadAvatar(user.id, file);
      const fresh = await api.profile.mine();
      setAvatar(fresh.avatar);
      await refresh();
      toast.success("Profil rasmi yangilandi");
    } catch (e) {
      toast.error("Rasmni yuklab bo'lmadi", accountErrorMessage(e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function toggleGenre(name: string) {
    setFavorites((list) => (list.includes(name) ? list.filter((g) => g !== name) : list.length >= GENRES_MAX ? list : [...list, name]));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (!user || !fullname.trim() || linkErrors.some(Boolean)) return;
    setSaving(true);
    try {
      await api.account.updateProfile(user.id, {
        fullname: fullname.trim(),
        bio: bio.trim() || null,
        favorite_genres: favorites,
        links: links.map((l) => l.trim()).filter(Boolean),
      });
      await refresh();
      onSaved();
      toast.success("Profil saqlandi");
    } catch (err) {
      toast.error("Saqlab bo'lmadi", accountErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    setFullname(initial.fullname ?? "");
    setBio(initial.bio ?? "");
    setFavorites(initial.favorite_genres ?? []);
    setLinks(initial.links?.length ? initial.links : [""]);
    setSubmitted(false);
  }

  const displayName = fullname.trim() || user?.username || "?";

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5 lg:gap-6">
      <SettingsSection
        title="Profil"
        description="Boshqa kitobxonlar sizni shunday ko'radi."
        action={
          user && (
            <Link
              href={`/profil/${user.username}`}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            >
              Profilni ko&apos;rish
              <ExternalLink className="size-3.5" aria-hidden />
            </Link>
          )
        }
      >
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
          <div className="flex shrink-0 flex-row items-center gap-4 sm:flex-col">
            <Avatar name={displayName} src={avatar} size="xl" className="rounded-[1.75rem]" />
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => void onAvatar(e.target.files?.[0])}
            />
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ImageUp className="size-4" aria-hidden />}
              loading={uploading}
              onClick={() => fileRef.current?.click()}
            >
              Almashtirish
            </Button>
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-5">
            <Input
              label="Ism"
              value={fullname}
              maxLength={NAME_MAX}
              onChange={(e) => setFullname(e.target.value)}
              error={nameError}
              autoComplete="name"
              hint="Ism va familiya yoki taxallus"
            />
            <Textarea
              label="O'zim haqimda"
              value={bio}
              maxLength={BIO_MAX}
              showCount
              rows={4}
              placeholder="Qanday kitoblarni yaxshi ko'rasiz? Qachon o'qiysiz?"
              onChange={(e) => setBio(e.target.value)}
            />
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title="Sevimli janrlar" description={`Profilingizda ko'rinadi. ${GENRES_MAX} tagacha tanlang.`}>
        {genres.loading && !genres.data ? (
          <div className="h-20 animate-pulse rounded-panel bg-surface-sunken/60" />
        ) : (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Sevimli janrlar">
            {genres.data?.map((g) => {
              const on = favorites.includes(g.name);
              return (
                <Chip
                  key={g.id}
                  size="sm"
                  selected={on}
                  selectedTone="dark"
                  disabled={!on && favorites.length >= GENRES_MAX}
                  onClick={() => toggleGenre(g.name)}
                  className="disabled:opacity-50"
                >
                  {g.name}
                </Chip>
              );
            })}
          </div>
        )}
      </SettingsSection>

      <SettingsSection title="Havolalar" description="Telegram kanal, blog yoki boshqa sahifangiz.">
        <ul className="flex flex-col gap-3">
          {links.map((link, i) => (
            <li key={i} className="flex items-start gap-2">
              <Input
                className="min-w-0 flex-1"
                aria-label={`Havola ${i + 1}`}
                type="url"
                inputMode="url"
                placeholder="https://"
                value={link}
                error={submitted ? linkErrors[i] : null}
                onChange={(e) => setLinks((list) => list.map((l, j) => (j === i ? e.target.value : l)))}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label="Havolani olib tashlash"
                className="mt-0.5 text-muted"
                onClick={() => setLinks((list) => (list.length > 1 ? list.filter((_, j) => j !== i) : [""]))}
              >
                <X className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
        {links.length < LINKS_MAX && (
          <Button
            variant="soft"
            size="sm"
            className="mt-4"
            leftIcon={<Plus className="size-4" aria-hidden />}
            onClick={() => setLinks((list) => [...list, ""])}
          >
            Havola qo&apos;shish
          </Button>
        )}
      </SettingsSection>

      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={reset} disabled={!dirty || saving}>
          Bekor qilish
        </Button>
        <Button type="submit" loading={saving} disabled={!dirty}>
          Saqlash
        </Button>
      </div>
    </form>
  );
}
