"use client";

import type { UserProfile } from "@/db/users";

export type ProfileLabels = {
  details: string;
  employeeNo: string;
  jobTitle: string;
  phone: string;
  lineId: string;
  employmentType: string;
  hiredAt: string;
  note: string;
  notSet: string;
};

interface Props {
  /** Prefix so two of these on one page never share an input id. */
  idPrefix: string;
  labels: ProfileLabels;
  employmentTypes: { value: string; label: string }[];
  /** Current values when editing; omitted when adding someone new. */
  profile?: UserProfile;
}

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-muted">
        {label}
      </label>
      {children}
    </div>
  );
}

/**
 * The optional details shared by the add and edit forms. Every field may be
 * left blank, so nothing here is required — the server trims and length-caps
 * each one before it reaches the database.
 */
export function UserProfileFields({
  idPrefix,
  labels,
  employmentTypes,
  profile,
}: Props) {
  const p = idPrefix;
  return (
    <fieldset className="mt-5 border-t border-edge pt-5">
      <legend className="sr-only">{labels.details}</legend>
      <p className="mb-4 text-xs font-medium uppercase tracking-wider text-muted">
        {labels.details}
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${p}-employee-no`} label={labels.employeeNo}>
          <input
            id={`${p}-employee-no`}
            name="employee_no"
            maxLength={30}
            defaultValue={profile?.employee_no ?? ""}
            className="field"
          />
        </Field>

        <Field id={`${p}-job-title`} label={labels.jobTitle}>
          <input
            id={`${p}-job-title`}
            name="job_title"
            maxLength={60}
            defaultValue={profile?.job_title ?? ""}
            className="field"
          />
        </Field>

        <Field id={`${p}-phone`} label={labels.phone}>
          <input
            id={`${p}-phone`}
            name="phone"
            type="tel"
            maxLength={30}
            autoComplete="tel"
            defaultValue={profile?.phone ?? ""}
            className="field"
          />
        </Field>

        <Field id={`${p}-line-id`} label={labels.lineId}>
          <input
            id={`${p}-line-id`}
            name="line_id"
            maxLength={60}
            defaultValue={profile?.line_id ?? ""}
            className="field"
          />
        </Field>

        <Field id={`${p}-employment-type`} label={labels.employmentType}>
          <select
            id={`${p}-employment-type`}
            name="employment_type"
            defaultValue={profile?.employment_type ?? ""}
            className="field"
          >
            <option value="">{labels.notSet}</option>
            {employmentTypes.map((e) => (
              <option key={e.value} value={e.value}>
                {e.label}
              </option>
            ))}
          </select>
        </Field>

        <Field id={`${p}-hired-at`} label={labels.hiredAt}>
          <input
            id={`${p}-hired-at`}
            name="hired_at"
            type="date"
            defaultValue={profile?.hired_at ?? ""}
            className="field"
          />
        </Field>

        <div className="sm:col-span-2">
          <Field id={`${p}-note`} label={labels.note}>
            <textarea
              id={`${p}-note`}
              name="note"
              rows={3}
              maxLength={500}
              defaultValue={profile?.note ?? ""}
              className="field resize-y"
            />
          </Field>
        </div>
      </div>
    </fieldset>
  );
}
