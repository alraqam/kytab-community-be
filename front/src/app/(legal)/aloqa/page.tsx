import { BookPlus, Flag, Settings } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Container, PageShell } from "@/components/layout";

export const metadata: Metadata = { title: "Aloqa" };

const CHANNELS = [
  { icon: Flag, title: "Qoidabuzarlik", text: "Xabar, taqriz yoki profil yonidagi «…» menyusidan shikoyat yuboring — u to'g'ridan-to'g'ri moderatorlarga boradi.", href: "/qoidalar", link: "Hamjamiyat qoidalari" },
  { icon: BookPlus, title: "Katalog", text: "Kitob yetishmasa yoki ma'lumotda xato bo'lsa, kitobni taklif qiling — kutubxonachilar ko'rib chiqadi.", href: "/kitoblar/yangi", link: "Kitob taklif qilish" },
  { icon: Settings, title: "Akkaunt", text: "Parol, ikki bosqichli himoya, sessiyalar va maxfiylik sozlamalari.", href: "/sozlamalar/xavfsizlik", link: "Xavfsizlik sozlamalari" },
];

export default function Page() {
  return (
    <PageShell>
      <Container width="narrow" className="pt-6 pb-4 sm:pt-10">
        <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-[2.75rem]">Aloqa</h1>
        <p className="mt-2 text-[0.9375rem] text-muted sm:text-base">Savolingizga qarab eng tez yo&apos;lni tanlang.</p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-3">
          {CHANNELS.map((c) => (
            <li key={c.title} className="flex flex-col rounded-card bg-surface p-5 shadow-card">
              <span className="inline-flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
                <c.icon className="size-4.5" aria-hidden />
              </span>
              <h2 className="mt-3 font-semibold text-ink">{c.title}</h2>
              <p className="mt-1 flex-1 text-[0.9375rem] leading-relaxed text-text">{c.text}</p>
              <Link href={c.href} className="mt-3 text-[0.9375rem] font-medium text-primary hover:underline">
                {c.link} →
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-[0.875rem] text-muted">
          Boshqa savollar bo&apos;yicha avval <Link href="/yordam" className="font-medium text-primary hover:underline">Yordam</Link> sahifasini ko&apos;ring.
        </p>
      </Container>
    </PageShell>
  );
}
