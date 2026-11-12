/** Main navigation. "Yangi" from the PDF was replaced by "Javonim". */
export const MAIN_NAV = [
  { href: "/kitoblar", label: "Katalog" },
  { href: "/javon", label: "Javonim" },
  { href: "/davra", label: "Klublar" },
] as const;

export const FOOTER_NAV = [
  { href: "/qoidalar", label: "Hamjamiyat qoidalari" },
  { href: "/maxfiylik", label: "Maxfiylik" },
  { href: "/yordam", label: "Yordam" },
  { href: "/aloqa", label: "Aloqa" },
] as const;

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
