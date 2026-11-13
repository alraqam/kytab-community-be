import { BookMarked, CalendarDays, EyeOff, ArrowRight } from "lucide-react";
import { Container, PageShell } from "@/components/layout";
import { ButtonLink, Card } from "@/components/ui";

/* ---------- guest ---------- */

const FEATURES = [
  {
    icon: <EyeOff />,
    title: "Spoylersiz muhokama",
    text: "Har bosqich o'z muhokamasiga ega. Siz yetmagan sahifalar haqidagi fikrlar yopiq turadi.",
  },
  {
    icon: <BookMarked />,
    title: "Bir sur'atda o'qish",
    text: "Klub jadvali kitobni bosqichlarga bo'ladi — hamma birga, shoshilmasdan o'qiydi.",
  },
  {
    icon: <CalendarDays />,
    title: "Uchrashuvlar va so'rovnomalar",
    text: "Onlayn suhbatlar, keyingi kitob uchun ovoz berish va o'qilganlar tarixi.",
  },
];

/** Home for guests: a short landing. */
export function GuestHome() {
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
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <ButtonLink href="/royxatdan-otish" variant="white" size="lg">
              Ro&apos;yxatdan o&apos;tish
            </ButtonLink>
            <ButtonLink href="/kirish" variant="hero" size="lg">
              Kirish
            </ButtonLink>
          </div>
        </Container>
      }
    >
      <Container className="pt-10 sm:pt-14">
        <div className="grid gap-4 md:grid-cols-3">
          {FEATURES.map((f) => (
            <Card key={f.title} padding="lg">
              <span className="mb-5 inline-flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary [&>svg]:size-5.5">
                {f.icon}
              </span>
              <h2 className="text-xl font-semibold text-ink">{f.title}</h2>
              <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">{f.text}</p>
            </Card>
          ))}
        </div>
        <div className="mt-8 text-center">
          <ButtonLink href="/davra" variant="soft" rightIcon={<ArrowRight className="size-4" />}>
            Klublarni ko&apos;rish
          </ButtonLink>
        </div>
      </Container>
    </PageShell>
  );
}
