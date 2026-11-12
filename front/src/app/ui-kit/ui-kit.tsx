"use client";

import { Bookmark, BookOpen, Flag, Link2, Lock, MoreHorizontal, Plus, Trash2, Upload } from "lucide-react";
import { Suspense, useState, type ReactNode } from "react";
import { BackLink, Container, PageShell } from "@/components/layout";
import {
  Avatar,
  AvatarStack,
  BookCover,
  Button,
  Card,
  CardHeader,
  Checkbox,
  Chip,
  ClubAvatar,
  DropdownMenu,
  EmptyState,
  Input,
  Modal,
  Pagination,
  ProgressBar,
  ProgressRing,
  RadioCards,
  SearchBar,
  Segmented,
  Select,
  SpoilerBlock,
  Stepper,
  Tag,
  Textarea,
  Toggle,
  useToast,
} from "@/components/ui";
import {
  count,
  formatCompact,
  formatDate,
  formatDateShort,
  formatRelative,
  formatUntil,
  formatWeekdayTime,
  pageRange,
} from "@/lib/format";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card padding="lg">
      <CardHeader title={title} />
      {children}
    </Card>
  );
}

/** Reads the current time, so it renders inside Suspense (not prerendered). */
function DateSamples() {
  const [now] = useState(() => Date.now());
  return (
    <dl className="grid gap-x-8 gap-y-2 text-[0.9375rem] sm:grid-cols-2">
      {[
        ["40 daqiqa oldin", formatRelative(now - 40 * 60_000)],
        ["2 soat oldin", formatRelative(now - 2 * 3_600_000)],
        ["kecha", formatRelative(now - 26 * 3_600_000)],
        ["formatDate", formatDate("2026-11-10")],
        ["formatDateShort", formatDateShort("2026-10-27")],
        ["formatUntil", formatUntil("2026-11-20")],
        ["formatWeekdayTime", formatWeekdayTime("2026-11-15T20:00:00+05:00")],
        ["count", `${count(41, "a'zo")} · ${count(14, "javob")} · ${formatCompact(12_500)}`],
      ].map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 border-b border-border py-2">
          <dt className="text-muted">{k}</dt>
          <dd className="font-semibold text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const GENRES = ["Hammasi", "Badiiy", "Klassika", "Fantastika", "She'riyat"];
const CLUBS = ["Qodiriy davrasi", "Patriarx hovuzi", "Tungi fantastika", "Navoiy o'qishlari", "Стругацкие по вечерам", "English Classics Club"];

export function UiKit() {
  const toast = useToast();
  const [genre, setGenre] = useState("Hammasi");
  const [sort, setSort] = useState("popular");
  const [query, setQuery] = useState("");
  const [toggles, setToggles] = useState({ question: true, invites: true, members: false });
  const [agree, setAgree] = useState(false);
  const [privacy, setPrivacy] = useState<"public" | "private" | "secret">("private");
  const [stage, setStage] = useState<string>("2");
  const [name, setName] = useState("Qodiriy davrasi");
  const [about, setAbout] = useState("");
  const [lang, setLang] = useState("uz");
  const [modal, setModal] = useState(false);
  const [step, setStep] = useState(0);
  const [page, setPage] = useState(5);
  const [revealed, setRevealed] = useState(false);

  return (
    <PageShell
      hero={
        <Container className="pt-10 pb-16 text-center sm:pt-16 sm:pb-24">
          <h1 className="text-4xl leading-[1.05] font-bold tracking-tight sm:text-6xl lg:text-7xl">
            Kitobxonlar
            <br />
            davrasiga qo&apos;shiling
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base text-white/90 sm:text-lg">
            Bitta kitob, bitta sur&apos;at, bitta suhbat. Har bosqich o&apos;z muhokamasiga ega — oldingi sahifalar sizni kutib turadi.
          </p>
          <SearchBar
            className="mx-auto mt-8 max-w-[51rem]"
            value={query}
            onChange={setQuery}
            onSubmit={(q) => toast.show({ title: `Qidiruv: ${q || "bo'sh"}` })}
            placeholder="Klub, kitob yoki muallif…"
          />
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            {GENRES.map((g) => (
              <Chip key={g} onHero selectedTone="white" selected={genre === g} onClick={() => setGenre(g)}>
                {g}
              </Chip>
            ))}
          </div>
        </Container>
      }
    >
      <Container className="flex flex-col gap-6 pt-8 sm:pt-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <BackLink href="/">Bosh sahifa</BackLink>
          <Tag tone="violet">Faqat ishlab chiqish uchun</Tag>
        </div>

        <Section title="Tugmalar">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Qo&apos;shilish</Button>
            <Button variant="soft">So&apos;rov yuborish</Button>
            <Button variant="dark" leftIcon={<Plus className="size-4" />}>
              Klub yaratish
            </Button>
            <Button variant="secondary">Bekor qilish</Button>
            <Button variant="outline">Topshirish</Button>
            <Button variant="ghost">Qayta yopish</Button>
            <Button variant="danger" leftIcon={<Trash2 className="size-4" />}>
              Klubni o&apos;chirish
            </Button>
            <Button variant="danger-soft" size="sm">
              Bekor qilish
            </Button>
            <Button loading>Saqlanmoqda</Button>
            <Button disabled>O&apos;chirilgan</Button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button size="sm">Kichik</Button>
            <Button size="md">O&apos;rta</Button>
            <Button size="lg" leftIcon={<Bookmark className="size-4" />}>
              Qayergacha o&apos;qidim?
            </Button>
            <Button size="icon" variant="secondary" aria-label="Ko'proq">
              <MoreHorizontal className="size-5" />
            </Button>
          </div>
          <div className="mt-4 flex flex-wrap gap-3 rounded-panel bg-primary p-4">
            <Button variant="white">Taklif qilish</Button>
            <Button variant="hero">Xabarlar: haftalik</Button>
          </div>
        </Section>

        <Section title="Teglar va chiplar">
          <div className="flex flex-wrap gap-2">
            <Tag tone="primary">2-bosqich</Tag>
            <Tag tone="neutral" icon={<Lock className="size-3" />}>
              3-bosqich · oldinda
            </Tag>
            <Tag tone="primary-solid">Siz · 2-bosqich</Tag>
            <Tag tone="dark">Siz + 14 kishi</Tag>
            <Tag tone="violet">20-noyabrgacha</Tag>
            <Tag tone="success" size="xs">
              Faol
            </Tag>
            <Tag tone="warning" size="xs">
              Muddati o&apos;tgan
            </Tag>
            <Tag tone="danger" size="xs">
              Bekor qilingan
            </Tag>
            <Tag tone="outline" icon={<Lock className="size-3" />}>
              Mavzu · 3-bosqich
            </Tag>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {["Klassika", "O'zbek adabiyoti", "Roman", "Tarix"].map((g, i) => (
              <Chip key={g} size="sm" selected={i < 2}>
                {g}
              </Chip>
            ))}
          </div>
        </Section>

        <Section title="Avatarlar va muqovalar">
          <div className="flex flex-wrap items-end gap-4">
            {["Sardor T.", "Aziza N.", "Javohir R.", "Kamola R.", "Nodir S."].map((n) => (
              <Avatar key={n} name={n} size="lg" />
            ))}
            <Avatar name="Malika A." variant="solid" />
            <AvatarStack names={["Aziza N.", "Nodir S.", "Kamola R."]} />
          </div>
          <div className="mt-6 flex flex-wrap items-end gap-4">
            {CLUBS.map((c) => (
              <ClubAvatar key={c} name={c} size="md" />
            ))}
            <ClubAvatar name="Qodiriy davrasi" tone={1} size="lg" />
          </div>
          <div className="mt-6 flex flex-wrap items-end gap-5">
            <BookCover title="O'tkan kunlar" author="Abdulla Qodiriy" tone={7} size="lg" />
            <BookCover title="Мастер и Маргарита" author="Mixail Bulgakov" tone={2} size="md" />
            <BookCover title="Solaris" author="Stanisław Lem" tone={5} size="md" />
            <BookCover title="Middlemarch" tone={6} size="sm" />
            <BookCover title="Hayrat ul-abror" tone={8} size="xs" />
          </div>
        </Section>

        <Section title="Tablar va sahifalash">
          <Segmented
            label="Saralash"
            value={sort}
            onChange={setSort}
            options={[
              { value: "popular", label: "Mashhur" },
              { value: "new", label: "Yangi ochilgan" },
              { value: "open", label: "Ochiq" },
              { value: "closed", label: "Yopiq" },
              { value: "active", label: "Eng faol" },
            ]}
          />
          <Pagination className="mt-6" page={page} totalPages={12} onChange={setPage} />
        </Section>

        <Section title="Formalar">
          <div className="grid gap-5 md:grid-cols-2">
            <Input label="Klub nomi" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} showCount />
            <Select
              label="Muhokama tili"
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              options={[
                { value: "uz", label: "O'zbekcha" },
                { value: "ru", label: "Ruscha" },
                { value: "en", label: "Inglizcha" },
              ]}
            />
            <Textarea
              className="md:col-span-2"
              label="Tavsif"
              placeholder="O'zbek adabiyoti klassikasini birga o'qiymiz…"
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              maxLength={1024}
              showCount
            />
            <Input label="Taklif havolasi" leftIcon={<Link2 className="size-4" />} placeholder="kytab.uz/davra/t/…" />
            <Input label="Elektron pochta" type="email" defaultValue="malika@" error="Elektron pochta noto'g'ri" />
          </div>
          <RadioCards
            className="mt-6"
            label="Kim qo'shila oladi?"
            value={privacy}
            onChange={setPrivacy}
            options={[
              { value: "public", label: "Ochiq", description: "Har kim ko'radi va darhol qo'shiladi." },
              {
                value: "private",
                label: "Yopiq",
                badge: "Tavsiya",
                description: "Klub ro'yxatda ko'rinadi, qo'shilish uchun so'rov yuboriladi va siz tasdiqlaysiz.",
              },
              { value: "secret", label: "Maxfiy", description: "Ro'yxatda ko'rinmaydi. Faqat taklif havolasi orqali kiriladi." },
            ]}
          />
          <div className="mt-6 flex flex-col gap-4">
            <Toggle
              label="Qo'shilishda savol berish"
              description="So'rov yuborayotgan kishi javob yozadi"
              checked={toggles.question}
              onChange={(v) => setToggles((t) => ({ ...t, question: v }))}
            />
            <Toggle
              label="A'zolar ham taklif qila oladi"
              description="O'chirilsa, faqat egasi va moderatorlar taklif yuboradi"
              checked={toggles.invites}
              onChange={(v) => setToggles((t) => ({ ...t, invites: v }))}
            />
            <Toggle
              label="Muhokamalar faqat a'zolarga"
              description="Yoqilsa, a'zo bo'lmaganlar sarlavhalarni ham ko'rmaydi"
              checked={toggles.members}
              onChange={(v) => setToggles((t) => ({ ...t, members: v }))}
            />
            <Checkbox
              checked={agree}
              onChange={setAgree}
              label="Foydalanish shartlari va Maxfiylik siyosatiga roziman"
              description="Ro'yxatdan o'tish uchun majburiy"
            />
          </div>
          <div className="mt-6 flex justify-end">
            <Button leftIcon={<Upload className="size-4" />} variant="secondary" size="sm">
              Rasm yuklash
            </Button>
          </div>
        </Section>

        <Section title="Qadamlar">
          <Stepper steps={["Klub", "Kitob", "Jadval", "Taklif"]} current={step} onStepClick={setStep} />
          <div className="mt-4 flex gap-3">
            <Button variant="secondary" size="sm" onClick={() => setStep((s) => Math.max(0, s - 1))}>
              Orqaga
            </Button>
            <Button size="sm" onClick={() => setStep((s) => Math.min(3, s + 1))}>
              Davom etish
            </Button>
          </div>
        </Section>

        <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
          <Section title="Spoyler bloki">
            <div className="flex gap-4">
              <Avatar name="Aziza N." />
              <div className="min-w-0 flex-1">
                <p className="mb-2 text-[0.9375rem]">
                  <b className="text-ink">Aziza N.</b> <span className="text-muted">2 soat oldin</span>
                </p>
                <SpoilerBlock revealed={revealed} onReveal={() => setRevealed(true)} onHide={() => setRevealed(false)}>
                  <p className="text-[1.0625rem] leading-relaxed text-ink">Kumushning maktubi meni yig&apos;latdi. Bu sahnani hech kutmagan edim.</p>
                </SpoilerBlock>
              </div>
            </div>
          </Section>

          <Card tone="violet" padding="lg">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-ink">Keyingi kitob?</h2>
              <Tag tone="violet" className="bg-surface/70">
                20-noyabrgacha
              </Tag>
            </div>
            {[
              ["Kecha va kunduz · siz", 9, "violet"],
              ["Sarob", 6, "violet-muted"],
              ["Ufq", 3, "violet-muted"],
            ].map(([label, votes, tone]) => (
              <div key={label as string} className="mt-4">
                <div className="mb-2 flex justify-between text-[0.9375rem] font-semibold text-ink">
                  <span>{label}</span>
                  <span>{votes}</span>
                </div>
                <ProgressBar label={label as string} value={votes as number} max={18} tone={tone as "violet"} />
              </div>
            ))}
          </Card>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Section title="Progress">
            <div className="flex flex-wrap items-center gap-6">
              <ProgressRing label="Yillik maqsad" value={14} max={24}>
                <span className="text-xl">14</span>
                <span className="text-xs font-medium text-muted">/ 24</span>
              </ProgressRing>
              <ProgressRing label="O'tkan kunlar" value={184} max={368} size={72} stroke={7} />
              <div className="min-w-40 flex-1">
                <ProgressBar label="O'qish" value={184} max={368} />
                <p className="mt-2 text-sm text-muted">{pageRange(93, 184)} · 50%</p>
              </div>
            </div>
          </Section>

          <Section title="Menyu, oyna, xabar">
            <div className="flex flex-wrap gap-3">
              <DropdownMenu
                align="start"
                items={[
                  { label: "Mavzuni qadash", icon: <Flag /> },
                  { label: "Mavzuni yopish", icon: <Lock /> },
                  { type: "separator" },
                  { label: "O'chirish", icon: <Trash2 />, danger: true, onSelect: () => toast.error("O'chirildi") },
                ]}
                trigger={(props) => (
                  <Button {...props} variant="secondary" rightIcon={<MoreHorizontal className="size-4" />}>
                    Amallar
                  </Button>
                )}
              />
              <Button onClick={() => setModal(true)} leftIcon={<BookOpen className="size-4" />}>
                Oynani ochish
              </Button>
              <Button variant="soft" onClick={() => toast.success("Saqlandi", "O'zgarishlar darhol kuchga kirdi.")}>
                Xabar
              </Button>
            </div>
          </Section>
        </div>

        <Section title="Sana va hisoblagichlar">
          <Suspense fallback={<p className="text-muted">Yuklanmoqda…</p>}>
            <DateSamples />
          </Suspense>
        </Section>

        <EmptyState
          icon={<BookOpen />}
          title="Hali muhokama yo'q"
          description="Bu bosqichda birinchi bo'lib fikr bildiring — boshqalar sizdan keyin qo'shiladi."
          action={<Button leftIcon={<Plus className="size-4" />}>Yangi mavzu</Button>}
        />
      </Container>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title="Qayergacha o'qidingiz?"
        description="O'tkan kunlar · 368 bet"
        media={<BookCover title="O'tkan kunlar" tone={7} size="xs" />}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(false)}>
              Bekor qilish
            </Button>
            <Button
              onClick={() => {
                setModal(false);
                toast.success("Saqlandi");
              }}
            >
              Saqlash
            </Button>
          </>
        }
      >
        <RadioCards
          layout="rows"
          label="Bosqich"
          hideLabel
          value={stage}
          onChange={setStage}
          options={[
            { value: "1", label: "1-bosqich", meta: pageRange(1, 92), badge: "tugagan" },
            { value: "2", label: "2-bosqich", meta: pageRange(93, 184), badge: "jadval bo'yicha" },
            { value: "3", label: "3-bosqich", meta: pageRange(185, 276) },
            { value: "4", label: "4-bosqich", meta: pageRange(277, 368) },
            { value: "done", label: "Tugatdim", meta: "butun kitob" },
          ]}
        />
      </Modal>
    </PageShell>
  );
}
