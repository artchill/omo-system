/**
 * How a team member is engaged. Stored as these codes on users.employment_type;
 * an empty string means nobody has recorded it yet.
 * Labels live in messages/*.json under "Employment".
 */
export const EMPLOYMENT_TYPES = ["full_time", "part_time", "contract"] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

/** Accepts "" as well, which is how an unrecorded type is stored. */
export function isEmploymentType(value: unknown): value is EmploymentType | "" {
  return (
    value === "" ||
    (typeof value === "string" &&
      (EMPLOYMENT_TYPES as readonly string[]).includes(value))
  );
}
