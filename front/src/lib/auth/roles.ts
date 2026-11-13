import type { UserRole } from "@/lib/api";

/**
 * Role checks mirroring the backend dependencies:
 * is_admin (admin), is_staff (admin or platform moderator), is_librarian (librarian only).
 */
export const isAdmin = (role?: UserRole | null) => role === "admin";
export const isStaff = (role?: UserRole | null) => role === "admin" || role === "moderator";
export const isLibrarian = (role?: UserRole | null) => role === "librarian";

export const ROLE_LABEL: Record<UserRole, string> = {
  user: "Kitobxon",
  admin: "Administrator",
  moderator: "Platforma moderatori",
  librarian: "Kutubxonachi",
};

/** Staff sections the user can open, for the account menu. */
export function staffLinks(role?: UserRole | null): { href: string; label: string }[] {
  const links: { href: string; label: string }[] = [];
  if (isStaff(role)) {
    links.push({ href: "/admin", label: "Boshqaruv paneli" });
    links.push({ href: "/admin/shikoyatlar", label: "Shikoyatlar navbati" });
  }
  if (isLibrarian(role)) links.push({ href: "/kutubxonachi", label: "Kutubxonachi navbati" });
  return links;
}
