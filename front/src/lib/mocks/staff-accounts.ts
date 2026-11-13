/**
 * Staff logins for trying Phase 9 (staff tools) in mock mode. Any password works.
 *   nigora  – admin (admin console, moderation queue)
 *   rustam  – platform moderator (moderation queue, assigned clubs, announcements)
 *   farrux  – platform moderator
 *   zarina  – librarian (librarian queue)
 */
import type { MockAccount } from "./accounts";

const STAMP = "2026-02-01T10:00:00+05:00";

const staff = (id: number, username: string, fullname: string, role: MockAccount["role"]): MockAccount => ({
  id,
  email: `${username}@kytab.uz`,
  username,
  fullname,
  password: null,
  verified: true,
  twoFactor: false,
  createdAt: STAMP,
  role,
});

export const staffAccounts: MockAccount[] = [
  staff(90, "nigora", "Nigora Y.", "admin"),
  staff(91, "rustam", "Rustam Q.", "moderator"),
  staff(92, "farrux", "Farrux O.", "moderator"),
  staff(93, "zarina", "Zarina H.", "librarian"),
];
