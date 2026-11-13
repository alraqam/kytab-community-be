/**
 * Mock accounts for trying the auth flows without a backend.
 * State lives in localStorage so it survives reloads.
 *
 * Seeded logins (any password):
 *   malika / malika@kytab.uz   – regular user (default signed-in user)
 *   sardor / sardor@kytab.uz   – has 2FA: code 123456 or recovery code ABCD-EFGH
 *   nigora (admin), rustam / farrux (platform moderators), zarina (librarian) – staff, see staff-accounts.ts
 * New accounts from the register form need the password they were created with
 * and must open the verification link first (shown on the "check email" screen).
 */
import type { GetConsent, GetLegalDocument, UserRole } from "@/lib/api/types";
import { seedUsers } from "./seed";
import { staffAccounts } from "./staff-accounts";

export interface MockAccount {
  id: number;
  email: string;
  username: string;
  fullname: string;
  /** null = seeded account, any password works. */
  password: string | null;
  verified: boolean;
  twoFactor: boolean;
  createdAt: string;
  /** Absent = "user". */
  role?: UserRole;
  /** false = suspended by staff. Absent = active. */
  active?: boolean;
  usernameChangedAt?: string | null;
  /** Soft-deleted (30-day grace); signing in restores the account. */
  deletedAt?: string | null;
}

export const MOCK_2FA_CODE = "123456";
export const MOCK_RECOVERY_CODE = "ABCD-EFGH";

const KEYS = {
  accounts: "kd.mock.accounts",
  uid: "kd.mock.uid",
  consents: "kd.mock.consents",
  /** Changes to seeded accounts (settings, staff actions). */
  patches: "kd.mock.accountPatches",
} as const;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

const seededAccounts: MockAccount[] = seedUsers.map((u) => ({
  id: u.id,
  email: `${u.username}@kytab.uz`,
  username: u.username,
  fullname: u.fullname,
  password: null,
  verified: true,
  twoFactor: u.username === "sardor",
  createdAt: "2026-03-14T10:00:00+05:00",
}));
seededAccounts.push(...staffAccounts);

export const mockAccounts = {
  all(): MockAccount[] {
    const patches = read<Record<number, Partial<MockAccount>>>(KEYS.patches, {});
    return [...seededAccounts.map((a) => ({ ...a, ...patches[a.id] })), ...read<MockAccount[]>(KEYS.accounts, [])];
  },
  find(login: string): MockAccount | undefined {
    const key = login.trim().toLowerCase();
    return this.all().find((a) => a.email.toLowerCase() === key || a.username === key);
  },
  byId(id: number): MockAccount | undefined {
    return this.all().find((a) => a.id === id);
  },
  create(data: Pick<MockAccount, "email" | "username" | "fullname" | "password">): MockAccount {
    const created = read<MockAccount[]>(KEYS.accounts, []);
    const account: MockAccount = {
      ...data,
      id: 1000 + created.length + 1,
      verified: false,
      twoFactor: false,
      createdAt: new Date().toISOString(),
    };
    write(KEYS.accounts, [...created, account]);
    return account;
  },
  update(id: number, patch: Partial<MockAccount>) {
    if (seededAccounts.some((a) => a.id === id)) {
      const patches = read<Record<number, Partial<MockAccount>>>(KEYS.patches, {});
      write(KEYS.patches, { ...patches, [id]: { ...patches[id], ...patch } });
      return;
    }
    const created = read<MockAccount[]>(KEYS.accounts, []);
    write(
      KEYS.accounts,
      created.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    );
  },

  /** Signed-in user id. Absent key = Malika (so the app opens signed in); 0 = signed out. */
  get currentId(): number | null {
    const id = read<number | null>(KEYS.uid, null);
    if (id === null) return 1;
    return id > 0 ? id : null;
  },
  signIn(id: number) {
    write(KEYS.uid, id);
  },
  signOut() {
    write(KEYS.uid, 0);
  },
};

/** Links the real backend would email. Shown on screen in mock mode only. */
export const mockLinks = {
  verify: (accountId: number) => `/verify-email?token=mock-verify-${accountId}`,
  reset: (accountId: number) => `/password_reset?token=mock-reset-${accountId}`,
  parse(token: string, kind: "verify" | "reset"): number | null {
    const m = token.match(new RegExp(`^mock-${kind}-(\\d+)$`));
    return m ? Number(m[1]) : null;
  },
};

/* ---------- legal documents and consents ---------- */

const STAMP = "2026-09-01T09:00:00+05:00";

export const mockDocuments: GetLegalDocument[] = [
  {
    id: 1,
    document_type: "terms_of_service",
    document_version: "1.0",
    is_current: true,
    content:
      "Kytab Davra — kitobxonlar hamjamiyati. Platformadan foydalanib, siz boshqa a'zolarni hurmat qilishga, spoylerlarni belgilashga va mualliflik huquqlarini buzmaslikka rozilik bildirasiz.\n\nHisobingiz xavfsizligi uchun o'zingiz javobgarsiz. Qoidalarni buzgan akkauntlar cheklanishi yoki o'chirilishi mumkin.\n\nShartlar o'zgarsa, sizdan qayta rozilik so'raymiz.",
    created_at: STAMP,
    updated_at: STAMP,
  },
  {
    id: 2,
    document_type: "privacy_policy",
    document_version: "1.0",
    is_current: true,
    content:
      "Biz faqat xizmat ishlashi uchun zarur ma'lumotlarni saqlaymiz: elektron pochta, foydalanuvchi nomi, profil va o'qish faoliyatingiz.\n\nMa'lumotlaringiz uchinchi shaxslarga sotilmaydi. Istalgan vaqtda ma'lumotlaringizni yuklab olishingiz yoki akkauntingizni o'chirishingiz mumkin.",
    created_at: STAMP,
    updated_at: STAMP,
  },
  {
    id: 3,
    document_type: "community_guidelines",
    document_version: "1.0",
    is_current: true,
    content:
      "1. Spoylerlarni belgilang va bosqich chegarasini hurmat qiling.\n2. Fikrga emas, g'oyaga javob bering — shaxsiyatga o'tmang.\n3. Reklama, spam va ruxsatsiz kitob fayllarini tarqatmang.\n4. Qoidabuzarlikni ko'rsangiz, shikoyat qiling — moderatorlar ko'rib chiqadi.",
    created_at: STAMP,
    updated_at: STAMP,
  },
];

export const mockConsents = {
  forUser(userId: number): GetConsent[] {
    const all = read<GetConsent[] | null>(KEYS.consents, null);
    // Seeded users have already accepted ToS and privacy.
    const seeded: GetConsent[] = seededAccounts.flatMap((a) =>
      [1, 2].map((docId) => consentRow(a.id, a.username, docId, STAMP)),
    );
    return [...(all ?? []), ...seeded].filter((c) => c.user_id === userId);
  },
  add(userId: number, username: string, documentId: number): GetConsent {
    const all = read<GetConsent[]>(KEYS.consents, []);
    const row = consentRow(userId, username, documentId, new Date().toISOString(), all.length + 100);
    write(KEYS.consents, [...all, row]);
    return row;
  },
};

function consentRow(userId: number, username: string, documentId: number, at: string, id = userId * 10 + documentId): GetConsent {
  const doc = mockDocuments.find((d) => d.id === documentId);
  return {
    id,
    user_id: userId,
    username,
    document_id: documentId,
    document_type: doc?.document_type ?? null,
    document_version: doc?.document_version ?? null,
    created_at: at,
    updated_at: at,
  };
}
