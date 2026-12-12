import { getLocale, getTranslations } from "next-intl/server";
import { Shell } from "@/components/Header";
import { EMPLOYMENT_TYPES } from "@/domain/employment";
import { ROLES } from "@/domain/roles";
import { listUsers, type UserRow } from "@/db/users";
import { requirePermission } from "@/lib/auth";
import { isErrorCode } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { AddUserModal } from "./AddUserModal";
import { EditUserModal } from "./EditUserModal";
import { ViewUserModal } from "./ViewUserModal";

const OK_CODES = ["created", "updated", "passwordReset"] as const;
type OkCode = (typeof OK_CODES)[number];

function Avatar({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <div className="size-9 shrink-0 rounded-full bg-gradient-to-br from-[var(--accent-from)] to-[var(--accent-to)] flex items-center justify-center font-bold text-xs text-on-accent select-none">
      {initials}
    </div>
  );
}

const ROLE_TONES: Record<string, string> = {
  admin: "tone-sky",
  sales: "tone-blue",
  assistant: "tone-violet",
};

function RoleBadge({ role, label }: { role: string; label: string }) {
  return (
    <span
      className={`tone rounded-full px-2.5 ${ROLE_TONES[role] ?? "tone-neutral"}`}
    >
      {label}
    </span>
  );
}

function StatusDot({ active, label }: { active: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs ${active ? "text-good" : "text-bad"}`}
    >
      <span
        className={`size-1.5 rounded-full ${active ? "bg-good" : "bg-bad"}`}
      />
      {label}
    </span>
  );
}

export default async function UsersPage({
  searchParams,
}: PageProps<"/admin/users">) {
  const me = await requirePermission("users.manage");
  const { e, ok } = await searchParams;

  const [t, te, tr, tem, locale] = await Promise.all([
    getTranslations("Users"),
    getTranslations("Errors"),
    getTranslations("Roles"),
    getTranslations("Employment"),
    getLocale(),
  ]);
  const error = typeof e === "string" && isErrorCode(e) ? e : null;
  const okCode =
    typeof ok === "string" && (OK_CODES as readonly string[]).includes(ok)
      ? (ok as OkCode)
      : null;
  const users = await listUsers();

  const roleOptions = ROLES.map((r) => ({ value: r, label: tr(r) }));
  const employmentOptions = EMPLOYMENT_TYPES.map((v) => ({
    value: v,
    label: tem(v),
  }));

  /* Labels passed to every modal, built once instead of per row. */
  const profileLabels = {
    details: t("details"),
    employeeNo: t("employeeNo"),
    jobTitle: t("jobTitle"),
    phone: t("phone"),
    lineId: t("lineId"),
    employmentType: t("employmentType"),
    hiredAt: t("hiredAt"),
    note: t("note"),
    notSet: t("notSet"),
  };
  const editLabels = {
    ...profileLabels,
    edit: t("edit"),
    name: t("name"),
    role: t("role"),
    active: t("active"),
    save: t("save"),
    cancel: t("cancel"),
    resetPassword: t("resetPassword"),
    password: t("passwordMin"),
  };
  const viewLabels = {
    ...profileLabels,
    view: t("view"),
    close: t("close"),
    email: t("email"),
    role: t("role"),
    active: t("active"),
    inactive: t("inactive"),
    createdAt: t("createdAt"),
  };

  const profileOf = (u: UserRow) => ({
    employee_no: u.employee_no,
    job_title: u.job_title,
    phone: u.phone,
    line_id: u.line_id,
    employment_type: u.employment_type,
    hired_at: u.hired_at,
    note: u.note,
  });

  const viewUser = (u: UserRow) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    roleLabel: tr(u.role),
    roleTone: ROLE_TONES[u.role] ?? "tone-neutral",
    active: u.active === 1,
    employeeNo: u.employee_no,
    jobTitle: u.job_title,
    phone: u.phone,
    lineId: u.line_id,
    employmentLabel: u.employment_type ? tem(u.employment_type) : "",
    hiredAt: formatDate(u.hired_at, locale, ""),
    note: u.note,
    createdAt: formatDate(u.created_at, locale, ""),
  });

  return (
    <Shell
      title={t("title")}
      subtitle={t("subtitle", { count: users.length })}
    >
      {/* ── Alerts ── */}
      {error && (
        <p
          role="alert"
          className="mb-5 rounded-xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad"
        >
          {te(error)}
        </p>
      )}
      {okCode && (
        <p
          role="status"
          className="mb-5 rounded-xl border border-good/40 bg-good/10 px-4 py-3 text-sm text-good"
        >
          {t(`ok.${okCode}`)}
        </p>
      )}

      {/* ── Header row ── */}
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-base font-semibold flex items-center gap-2">
          <svg
            className="size-5 text-muted"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
            />
          </svg>
          {t("teamMembers")}
        </h2>

        <AddUserModal
          buttonLabel={t("add")}
          modalTitle={t("add")}
          labels={{
            ...profileLabels,
            name: t("name"),
            email: t("email"),
            password: t("passwordMin"),
            role: t("role"),
            submit: t("addButton"),
            cancel: t("cancel"),
          }}
          roles={roleOptions}
          employmentTypes={employmentOptions}
        />
      </div>

      {/*
        ── User table (sm and up) ──
        A real table so the header and the rows share one column model. Two
        separate CSS grids sized their last column to their own content — the
        word "Edit" against an actual button — which left every column after
        the first out of line with its heading.
      */}
      <div className="glass hidden overflow-hidden sm:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-edge text-left text-xs font-medium uppercase tracking-wider text-muted">
              <th className="px-5 py-3">{t("name")}</th>
              <th className="w-40 whitespace-nowrap px-4 py-3">{t("role")}</th>
              <th className="w-36 whitespace-nowrap px-4 py-3">{t("active")}</th>
              <th className="w-36 whitespace-nowrap px-5 py-3 text-right">
                {t("actions")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-edge">
            {users.map((u) => (
              <tr
                key={u.id}
                className={`transition-colors hover:bg-surface ${u.active === 1 ? "" : "opacity-50"}`}
              >
                <td className="max-w-0 px-5 py-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={u.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">{u.name}</span>
                        {u.id === me.id && (
                          <span className="shrink-0 text-[0.65rem] font-medium text-accent">
                            {t("you")}
                          </span>
                        )}
                      </div>
                      <div className="truncate text-xs text-muted">
                        {u.job_title ? `${u.job_title} · ${u.email}` : u.email}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-4">
                  <RoleBadge role={u.role} label={tr(u.role)} />
                </td>
                <td className="px-4 py-4">
                  <StatusDot
                    active={u.active === 1}
                    label={u.active === 1 ? t("active") : t("inactive")}
                  />
                </td>
                <td className="px-5 py-4">
                  <div className="flex items-center justify-end gap-1.5">
                    <ViewUserModal user={viewUser(u)} labels={viewLabels} />
                    <EditUserModal
                      user={{
                        id: u.id,
                        name: u.name,
                        email: u.email,
                        role: u.role,
                        active: u.active,
                        profile: profileOf(u),
                      }}
                      labels={editLabels}
                      roles={roleOptions}
                      employmentTypes={employmentOptions}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── User cards (below sm) ── */}
      <div className="space-y-3 sm:hidden">
        {users.map((u) => (
          <div
            key={u.id}
            className={`glass p-4 ${u.active === 1 ? "" : "opacity-50"}`}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={u.name} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{u.name}</span>
                    {u.id === me.id && (
                      <span className="shrink-0 text-[0.65rem] font-medium text-accent">
                        {t("you")}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-muted">
                    {u.job_title ? `${u.job_title} · ${u.email}` : u.email}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <ViewUserModal user={viewUser(u)} labels={viewLabels} />
                <EditUserModal
                  user={{
                    id: u.id,
                    name: u.name,
                    email: u.email,
                    role: u.role,
                    active: u.active,
                    profile: profileOf(u),
                  }}
                  labels={editLabels}
                  roles={roleOptions}
                  employmentTypes={employmentOptions}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <RoleBadge role={u.role} label={tr(u.role)} />
              <StatusDot
                active={u.active === 1}
                label={u.active === 1 ? t("active") : t("inactive")}
              />
            </div>
          </div>
        ))}
      </div>
    </Shell>
  );
}
