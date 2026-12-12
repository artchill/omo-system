"use server";

import { execute, inTransaction } from "@/db";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isEmploymentType } from "@/domain/employment";
import { isRole } from "@/domain/roles";
import {
  countActiveAdmins,
  employeeNoTaken,
  findUserByEmail,
  findUserById,
  insertUser,
  updateUserPassword,
  updateUserProfile,
  updateUserRoleActive,
  type UserProfile,
} from "@/db/users";
import { requirePermission } from "@/lib/auth";
import type { ErrorCode } from "@/lib/errors";
import { hashPassword } from "@/lib/password";
import { destroyAllSessionsFor } from "@/lib/session";
import {
  checkNewUser,
  cleanDate,
  cleanEmail,
  cleanText,
  MIN_PASSWORD_LENGTH,
} from "@/lib/validate";

/** Reads the optional profile fields off a submitted form. */
function readProfile(fd: FormData): UserProfile | null {
  const employmentType = cleanText(fd.get("employment_type"), 20);
  if (!isEmploymentType(employmentType)) return null;
  return {
    employee_no: cleanText(fd.get("employee_no"), 30),
    job_title: cleanText(fd.get("job_title"), 60),
    phone: cleanText(fd.get("phone"), 30),
    line_id: cleanText(fd.get("line_id"), 60),
    employment_type: employmentType,
    hired_at: cleanDate(fd.get("hired_at")),
    note: cleanText(fd.get("note"), 500),
  };
}

const BACK = "/admin/users";
const fail = (code: ErrorCode): never => redirect(`${BACK}?e=${code}`);
const done = (code: "created" | "updated" | "passwordReset"): never => {
  revalidatePath(BACK);
  return redirect(`${BACK}?ok=${code}`);
};

export async function createUserAction(formData: FormData) {
  await requirePermission("users.manage");

  const role = formData.get("role");
  const input = {
    email: cleanEmail(formData.get("email")),
    name: cleanText(formData.get("name")),
    password: String(formData.get("password") ?? ""),
  };
  const problem = checkNewUser(input);
  if (problem) fail(problem);
  if (!isRole(role)) fail("generic");
  if (await findUserByEmail(input.email)) fail("emailTaken");

  const profile = readProfile(formData);
  if (!profile) fail("generic");
  if (await employeeNoTaken(profile!.employee_no)) fail("employeeNoTaken");

  await insertUser({
    email: input.email,
    name: input.name,
    passwordHash: await hashPassword(input.password),
    role: role as never,
    profile: profile!,
  });
  done("created");
}

export async function updateUserAction(formData: FormData) {
  const me = await requirePermission("users.manage");

  const id = Number(formData.get("id"));
  const role = formData.get("role");
  const active = formData.get("active") === "on";
  await inTransaction(async () => {
    await execute("SELECT pg_advisory_xact_lock(934, 2)");
    const target = Number.isInteger(id) ? await findUserById(id) : undefined;
    if (!target) fail("notFound");
    if (!isRole(role)) fail("generic");

    const t = target!;
    if (t.id === me.id && (role !== "admin" || !active)) fail("self");
    const losesAdmin = t.role === "admin" && t.active === 1 && (role !== "admin" || !active);
    if (losesAdmin && await countActiveAdmins() <= 1) fail("lastAdmin");

    const name = cleanText(formData.get("name"));
    if (!name) fail("name");
    const profile = readProfile(formData);
    if (!profile) fail("generic");
    if (await employeeNoTaken(profile!.employee_no, t.id)) fail("employeeNoTaken");

    await updateUserProfile(t.id, name, profile!);
    await updateUserRoleActive(t.id, role as never, active);
    if (!active || role !== t.role) await destroyAllSessionsFor(t.id); // re-login with new rights
  });
  done("updated");
}

export async function resetPasswordAction(formData: FormData) {
  await requirePermission("users.manage");

  const id = Number(formData.get("id"));
  const password = String(formData.get("password") ?? "");
  const target = Number.isInteger(id) ? await findUserById(id) : undefined;
  if (!target) fail("notFound");
  if (password.length < MIN_PASSWORD_LENGTH || password.length > 200) fail("passwordShort");

  await updateUserPassword(target!.id, await hashPassword(password));
  await destroyAllSessionsFor(target!.id);
  done("passwordReset");
}
