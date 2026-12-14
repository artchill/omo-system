import "server-only";
import type { EmploymentType } from "@/domain/employment";
import type { Role } from "@/domain/roles";
import type { Locale } from "@/i18n/config";
import { execute, inTransaction, insertId, queryAll, queryOne } from "./index";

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

export async function countUsers(): Promise<number> {
  return Number(
    ((await queryOne("SELECT COUNT(*)::integer AS n FROM users")) as { n: number } | undefined)
      ?.n ?? 0,
  );
}

export async function countActiveAdmins(): Promise<number> {
  const row = (await queryOne(
    "SELECT COUNT(*)::integer AS n FROM users WHERE role = 'admin' AND active = 1",
  )) as { n: number } | undefined;
  return Number(row?.n ?? 0);
}

export async function findUserByEmail(email: string): Promise<UserRow | undefined> {
  return (await queryOne("SELECT * FROM users WHERE lower(email) = lower(?)", email)) as
    | UserRow
    | undefined;
}

export async function findUserById(id: number): Promise<UserRow | undefined> {
  return (await queryOne("SELECT * FROM users WHERE id = ?", id)) as UserRow | undefined;
}

export async function listUsers(): Promise<UserRow[]> {
  return (await queryAll("SELECT * FROM users ORDER BY active DESC, lower(name)")) as UserRow[];
}

/** Someone else already holds this employee number (blanks never clash). */
export async function employeeNoTaken(employeeNo: string, exceptId?: number): Promise<boolean> {
  if (!employeeNo) return false;
  const row = (await queryOne(
    "SELECT id FROM users WHERE employee_no = ? AND id <> ?",
    employeeNo,
    exceptId ?? 0,
  )) as { id: number } | undefined;
  return row !== undefined;
}

type NewUser = {
  email: string;
  name: string;
  passwordHash: string;
  role: Role;
  profile?: UserProfile;
};

export async function insertUser(u: NewUser): Promise<number> {
  const t = now();
  const p = u.profile ?? EMPTY_PROFILE;
  return insertId(
    `INSERT INTO users (email, name, password_hash, role, active, created_at, updated_at,
                          employee_no, job_title, phone, line_id, employment_type, hired_at, note)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
}

/** Name plus the profile details — everything that isn't rights or password. */
export async function updateUserProfile(id: number, name: string, p: UserProfile) {
  await execute(
    `UPDATE users
          SET name = ?, employee_no = ?, job_title = ?, phone = ?, line_id = ?,
              employment_type = ?, hired_at = ?, note = ?, updated_at = ?
        WHERE id = ?`,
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
export async function insertFirstAdmin(u: Omit<NewUser, "role">): Promise<number | null> {
  return await inTransaction(async () => {
    // Serialize the empty-table check across independent app replicas.
    await execute("SELECT pg_advisory_xact_lock(934, 2)");
    if ((await countUsers()) > 0) return null;
    return await insertUser({ ...u, role: "admin" });
  });
}

export async function updateUserRoleActive(id: number, role: Role, active: boolean) {
  await execute(
    "UPDATE users SET role = ?, active = ?, updated_at = ? WHERE id = ?",
    role,
    active ? 1 : 0,
    now(),
    id,
  );
}

export async function updateUserPassword(id: number, passwordHash: string) {
  await execute(
    "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
    passwordHash,
    now(),
    id,
  );
}

/** The contact details a person keeps up to date themselves (My profile). */
export async function updateUserContact(id: number, phone: string, lineId: string) {
  await execute(
    "UPDATE users SET phone = ?, line_id = ?, updated_at = ? WHERE id = ?",
    phone,
    lineId,
    now(),
    id,
  );
}

export async function updateUserLocale(id: number, locale: Locale) {
  await execute("UPDATE users SET locale = ?, updated_at = ? WHERE id = ?", locale, now(), id);
}
