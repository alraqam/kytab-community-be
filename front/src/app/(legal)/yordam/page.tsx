import type { Metadata } from "next";
import Link from "next/link";
import { Container, PageShell } from "@/components/layout";

export const metadata: Metadata = { title: "Yordam" };

const FAQ: { q: string; a: React.ReactNode }[] = [
  {
    q: "Spoylerdan qanday himoyalanaman?",
    a: "Klub muhokamalari bosqichlarga bo'lingan. Siz yetgan sahifani «Qayergacha o'qidim?» orqali belgilaysiz — keyingi bosqich muhokamalari shu sahifaga yetguningizcha yopiq turadi. Taqrizlardagi spoylerlar xiralashtirilgan, ularni faqat o'zingiz ochasiz.",
  },
  {
    q: "Klubga qanday qo'shilaman?",
    a: (
      <>
        <Link href="/davra/katalog" className="font-medium text-primary hover:underline">Klublar katalogidan</Link> ochiq klubga darhol qo&apos;shilasiz. Yopiq klubga so&apos;rov yuborasiz, uni klub egasi yoki moderatori tasdiqlaydi. Maxfiy klublarga faqat taklif havolasi orqali kiriladi.
      </>
    ),
  },
  {
    q: "Katalogda kitob yo'q. Nima qilaman?",
    a: (
      <>
        <Link href="/kitoblar/yangi" className="font-medium text-primary hover:underline">Kitobni taklif qiling</Link>. Kutubxonachilar taklifni tekshirib, katalogga qo&apos;shadi.
      </>
    ),
  },
  {
    q: "Goodreads'dagi javonimni ko'chira olamanmi?",
    a: (
      <>
        Ha: <Link href="/javon/import" className="font-medium text-primary hover:underline">Javonim → Import</Link> bo&apos;limida Goodreads&apos;dan eksport qilingan CSV faylni yuklang.
      </>
    ),
  },
  {
    q: "Qoidabuzarlikni qanday xabar qilaman?",
    a: "Xabar, taqriz yoki profil yonidagi «…» menyusidan «Shikoyat qilish»ni tanlang. Klub shikoyatlarini klub moderatorlari, jiddiy holatlarni platforma moderatorlari ko'rib chiqadi.",
  },
  {
    q: "Ma'lumotlarimni yuklab olish yoki akkauntni yopish",
    a: (
      <>
        <Link href="/sozlamalar/malumotlar" className="font-medium text-primary hover:underline">Sozlamalar → Ma&apos;lumotlarim</Link> bo&apos;limida eksport so&apos;rang. Akkauntni «Xavfli hudud» bo&apos;limida yopasiz: 30 kun ichida qayta kirsangiz, akkaunt tiklanadi.
      </>
    ),
  },
];

export default function Page() {
  return (
    <PageShell>
      <Container width="narrow" className="pt-6 pb-4 sm:pt-10">
        <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-[2.75rem]">Yordam</h1>
        <p className="mt-2 text-[0.9375rem] text-muted sm:text-base">Ko&apos;p beriladigan savollar. Javob topmasangiz, <Link href="/aloqa" className="font-medium text-primary hover:underline">biz bilan bog&apos;laning</Link>.</p>
        <div className="mt-8 flex flex-col gap-3">
          {FAQ.map((item) => (
            <details key={item.q} className="group rounded-card bg-surface p-5 shadow-card sm:p-6">
              <summary className="cursor-pointer list-none text-[1.0625rem] font-semibold text-ink marker:hidden after:float-right after:text-muted after:content-['+'] group-open:after:content-['−']">
                {item.q}
              </summary>
              <div className="mt-3 text-[0.9375rem] leading-relaxed text-text">{item.a}</div>
            </details>
          ))}
        </div>
      </Container>
    </PageShell>
  );
}
