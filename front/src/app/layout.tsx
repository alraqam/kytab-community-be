import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Inter } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext", "cyrillic"],
  display: "swap",
});

/** Serif for titles on generated book covers. */
const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin", "latin-ext", "cyrillic"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Kytab Davra — kitobxonlar hamjamiyati",
    template: "%s · Kytab Davra",
  },
  description: "Bitta kitob, bitta sur'at, bitta suhbat. Spoylersiz kitob klublari.",
};

export const viewport: Viewport = {
  themeColor: "#f9fafc",
};

// Applies the saved theme before the first paint (no flash of the regular theme).
const THEME_SCRIPT = `try{var t=localStorage.getItem("kd.theme");if(t==="dark"||t==="warm")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="uz" data-theme="regular" suppressHydrationWarning className={`${inter.variable} ${cormorant.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only z-[70] rounded-full bg-dark px-4 py-2 font-semibold text-on-dark focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Asosiy qismga o&apos;tish
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
