import { getLocale, getTranslations } from "next-intl/server";
import { Shell } from "@/components/Header";
import { findUserById } from "@/db/users";
import { isEmploymentType, type EmploymentType } from "@/domain/employment";
import { SELF_EDITABLE_FIELDS } from "@/domain/roles";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { ContactForm } from "./ContactForm";
import { PasswordForm } from "./PasswordForm";

export default async function AccountPage() {
  const me = await requireUser();
  const [t, tu, tr, temp, locale, user] = await Promise.all([
    getTranslations("Account"),
    getTranslations("Users"),
    getTranslations("Roles"),
    getTranslations("Employment"),
    getLocale(),
    findUserById(me.id),
  ]);
  if (!user) return null;

  const notSet = tu("notSet");
  const details: [string, string][] = [
    [tu("name"), user.name],
    [tu("email"), user.email],
    [tu("role"), tr(me.role)],
    [tu("employeeNo"), user.employee_no || notSet],
    [tu("jobTitle"), user.job_title || notSet],
    [
      tu("employmentType"),
      user.employment_type && isEmploymentType(user.employment_type) ? temp(user.employment_type as EmploymentType) : notSet,
    ],
    [tu("hiredAt"), user.hired_at ? formatDate(user.hired_at, locale) : notSet],
  ];

  return (
    <Shell title={t("title")} subtitle={t("subtitle")} narrow>
      <div className="space-y-6">
        <section className="glass space-y-4 p-6">
          <h2 className="text-lg font-semibold">{t("details")}</h2>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {details.map(([label, value]) => (
              <div key={label}>
                <dt className="text-[0.8rem] text-muted">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted">{t("adminManaged")}</p>
        </section>

        <section className="glass space-y-4 p-6">
          <h2 className="text-lg font-semibold">{t("contact")}</h2>
          <ContactForm phone={user.phone} lineId={user.line_id} editable={SELF_EDITABLE_FIELDS[me.role]} />
        </section>

        <section className="glass space-y-4 p-6">
          <h2 className="text-lg font-semibold">{t("password")}</h2>
          <p className="text-sm text-muted">{t("passwordIntro")}</p>
          <PasswordForm />
        </section>
      </div>
    </Shell>
  );
}
