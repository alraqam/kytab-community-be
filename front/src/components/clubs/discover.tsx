"use client";

import { ChevronRight, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Container, PageShell } from "@/components/layout";
import { ButtonLink, Chip, EmptyState, SearchBar, Segmented } from "@/components/ui";
import { api, type ClubDiscoveryParams } from "@/lib/api";
import { useQuery } from "@/lib/api/use-query";
import { useSession } from "@/lib/auth/session";
import { useClubRelations } from "@/lib/clubs/use-relations";
import { ClubCard, ClubCardSkeleton } from "./club-card";
import { InviteCodeModal } from "./invite-code-modal";

/** Genre chips on the hero (slugs match the catalog's genre filter). */
const HERO_GENRES = [
  { slug: "", label: "Hammasi" },
  { slug: "badiiy", label: "Badiiy" },
  { slug: "klassika", label: "Klassika" },
  { slug: "fantastika", label: "Fantastika" },
  { slug: "sheriyat", label: "She'riyat" },
];

type Tab = "popular" | "newest" | "open" | "closed" | "most_active" | "mine";

const TABS: { value: Tab; label: string }[] = [
  { value: "popular", label: "Mashhur" },
  { value: "newest", label: "Yangi ochilgan" },
  { value: "open", label: "Ochiq" },
  { value: "closed", label: "Yopiq" },
  { value: "most_active", label: "Eng faol" },
];

const MINE_TAB: { value: Tab; label: string } = { value: "mine", label: "Mening klublarim" };

function tabParams(tab: Tab): Pick<ClubDiscoveryParams, "sort" | "types" | "mine"> {
  if (tab === "mine") return { sort: "popular", mine: true };
  if (tab === "open") return { sort: "popular", types: ["public"] };
  if (tab === "closed") return { sort: "popular", types: ["private"] };
  return { sort: tab };
}

/** 01 Klublar (K-Discover). */
export function DiscoverClubs() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState("");
  const [tab, setTab] = useState<Tab>("popular");
  const [invite, setInvite] = useState(false);
  const { relationOf, loading: relLoading } = useClubRelations();
  const { status } = useSession();
  const tabs = status === "authenticated" ? [...TABS, MINE_TAB] : TABS;

  const clubs = useQuery(
    () => api.clubs.discover({ ...tabParams(tab), genres: genre ? [genre] : [], size_per_page: 6 }),
    [tab, genre],
  );

  const catalogParams = new URLSearchParams();
  if (genre) catalogParams.set("janr", genre);
  if (tab === "mine") catalogParams.set("mening", "1");
  const catalogHref = catalogParams.size ? `/davra/katalog?${catalogParams}` : "/davra/katalog";

  return (
    <PageShell
      hero={
        <Container className="pt-8 pb-14 text-center sm:pt-14 sm:pb-20 lg:pb-24">
          <h1 className="text-4xl leading-[1.05] font-bold tracking-tight sm:text-6xl lg:text-7xl">
            Kitobxonlar
            <br />
            davrasiga qo&apos;shiling
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base text-white/90 sm:text-lg">
            Bitta kitob, bitta sur&apos;at, bitta suhbat. Har bosqich o&apos;z muhokamasiga ega — oldingi sahifalar sizni kutib turadi.
          </p>
          <SearchBar
            className="mx-auto mt-8 max-w-[51rem] text-left"
            value={query}
            onChange={setQuery}
            onSubmit={(q) => router.push(q.trim() ? `/davra/katalog?q=${encodeURIComponent(q.trim())}` : "/davra/katalog")}
            placeholder="Klub, kitob yoki muallif…"
          />
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            {HERO_GENRES.map((g) => (
              <Chip key={g.label} onHero selectedTone="white" selected={genre === g.slug} onClick={() => setGenre(g.slug)}>
                {g.label}
              </Chip>
            ))}
          </div>
        </Container>
      }
    >
      <Container className="pt-8 sm:pt-12">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-center">
          <Segmented label="Klublarni saralash" options={tabs} value={tab} onChange={setTab} className="max-w-full" />
          <ButtonLink href="/davra/yangi" variant="dark" size="lg" leftIcon={<Plus className="size-4" />} className="h-14 shrink-0">
            Klub yaratish
          </ButtonLink>
        </div>

        <div className="mt-8 grid gap-5 sm:mt-10 md:grid-cols-2 lg:grid-cols-3">
          {(clubs.loading || relLoading) && !clubs.data
            ? Array.from({ length: 6 }, (_, i) => <ClubCardSkeleton key={i} />)
            : clubs.data?.items.map((c) => <ClubCard key={`${c.id}-${relationOf(c.id)}`} club={c} relation={relationOf(c.id)} />)}
        </div>

        {clubs.data && clubs.data.items.length === 0 && (
          <EmptyState
            title={tab === "mine" ? "Siz hali hech qaysi klubda emassiz" : "Bu bo'limda klub yo'q"}
            description={tab === "mine" ? "Klublarni ko'rib chiqing va qo'shiling yoki o'zingiz klub oching." : "Boshqa janrni tanlang yoki o'zingiz klub oching."}
            action={<ButtonLink href="/davra/yangi">Klub yaratish</ButtonLink>}
          />
        )}
        {clubs.error && (
          <EmptyState title="Klublarni yuklab bo'lmadi" description="Internetni tekshirib, qayta urinib ko'ring." action={<button onClick={clubs.reload} className="font-semibold text-primary">Qayta urinish</button>} />
        )}

        <div className="mt-10 flex flex-col items-center gap-5">
          <ButtonLink href={catalogHref} variant="soft" size="lg" rightIcon={<ChevronRight className="size-4" />}>
            Barcha klublar
          </ButtonLink>
          <p className="text-center text-[0.9375rem] text-muted">
            Maxfiy klublar ro&apos;yxatda ko&apos;rinmaydi.{" "}
            <button type="button" onClick={() => setInvite(true)} className="font-semibold text-primary hover:underline">
              Taklif havolam bor
            </button>
          </p>
        </div>
      </Container>
      <InviteCodeModal open={invite} onClose={() => setInvite(false)} />
    </PageShell>
  );
}
