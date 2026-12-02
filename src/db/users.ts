import "server-only";
import type { EmploymentType } from "@/domain/employment";
import type { Role } from "@/domain/roles";
import type { Locale } from "@/i18n/config";
import { db } from "./index";

/** The optional details a team member's profile holds. "" means unrecorded. */
export type UserProfile = {
  employee_no: string;
  job_title: string;
  phone: string;
  line_id: string;
  employment_type: EmploymentType | "";
  hired_at: string;
  note: string;
};

export const EMPTY_PROFILE: UserProfile = {
  employee_no: "",
  job_title: "",
  phone: "",
  line_id: "",
  employment_type: "",
  hired_at: "",
  note: "",
};

export type UserRow = UserProfile & {
  id: number;
  email: string;
  name: string;
  password_hash: string;
  role: Role;
  locale: Locale | null;
  active: number;
  created_at: string;
};

const now = () => new Date().toISOString();

export function countUsers(): number {
  return Number((db().prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number } | undefined)?.n ?? 0);
}

export function countActiveAdmins(): number {
  const row = db()
    .prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1")
    .get() as { n: number } | undefined;
  return Number(row?.n ?? 0);
}

export function findUserByEmail(email: string): UserRow | undefined {
  return db().prepare("SELECT * FROM users WHERE email = ?").get(email) as
    | UserRow
    | undefined;
}

export function findUserById(id: number): UserRow | undefined {
  return db().prepare("SELECT * FROM users WHERE id = ?").get(id) as
    | UserRow
    | undefined;
}

export function listUsers(): UserRow[] {
  return db()
    .prepare("SELECT * FROM users ORDER BY active DESC, name COLLATE NOCASE")
    .all() as unknown as UserRow[];
}

/** Someone else already holds this employee number (blanks never clash). */
export function employeeNoTaken(employeeNo: string, exceptId?: number): boolean {
  if (!employeeNo) return false;
  const row = db()
    .prepare("SELECT id FROM users WHERE employee_no = ? AND id <> ?")
    .get(employeeNo, exceptId ?? 0) as { id: number } | undefined;
  return row !== undefined;
}

type NewUser = {
  email: string;
  name: string;
  passwordHash: string;
  role: Role;
  profile?: UserProfile;
};

export function insertUser(u: NewUser): number {
  const t = now();
  const p = u.profile ?? EMPTY_PROFILE;
  const result = db()
    .prepare(
      `INSERT INTO users (email, name, password_hash, role, active, created_at, updated_at,
                          employee_no, job_title, phone, line_id, employment_type, hired_at, note)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      u.email,
      u.name,
      u.passwordHash,
      u.role,
      t,
      t,
      p.employee_no,
      p.job_title,
      p.phone,
      p.line_id,
      p.employment_type,
      p.hired_at,
      p.note,
    );
  return Number(result.lastInsertRowid);
}

/** Name plus the profile details — everything that isn't rights or password. */
export function updateUserProfile(id: number, name: string, p: UserProfile) {
  db()
    .prepare(
      `UPDATE users
          SET name = ?, employee_no = ?, job_title = ?, phone = ?, line_id = ?,
              employment_type = ?, hired_at = ?, note = ?, updated_at = ?
        WHERE id = ?`,
    )
    .run(
      name,
      p.employee_no,
      p.job_title,
      p.phone,
      p.line_id,
      p.employment_type,
      p.hired_at,
      p.note,
      now(),
      id,
    );
}

/** Creates the first admin only if there are no users yet (atomic). */
export function insertFirstAdmin(u: Omit<NewUser, "role">): number | null {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    if (countUsers() > 0) {
      d.exec("ROLLBACK");
      return null;
    }
    const id = insertUser({ ...u, role: "admin" });
    d.exec("COMMIT");
    return id;
  } catch (error) {
    d.exec("ROLLBACK");
    throw error;
  }
}

export function updateUserRoleActive(id: number, role: Role, active: boolean) {
  db()
    .prepare("UPDATE users SET role = ?, active = ?, updated_at = ? WHERE id = ?")
    .run(role, active ? 1 : 0, now(), id);
}

export function updateUserPassword(id: number, passwordHash: string) {
  db()
    .prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?")
    .run(passwordHash, now(), id);
}

export function updateUserLocale(id: number, locale: Locale) {
  db()
    .prepare("UPDATE users SET locale = ?, updated_at = ? WHERE id = ?")
    .run(locale, now(), id);
}
