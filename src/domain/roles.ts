/** Staff roles. Stored as these codes; labels live in messages/*.json ("Roles"). */
export const ROLES = ["admin", "sales", "assistant"] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/**
 * Who may do what. One place to read and change rules; every protected page
 * and server action calls `can()` / `requireRole()` instead of comparing roles inline.
 * More permissions are added as features arrive (leads, dashboards, ...).
 */
export const PERMISSIONS = {
  "users.manage": ["admin"],
  "leads.view": ["admin", "sales", "assistant"],
  // Everyone's leads. Without it a person sees only leads assigned to them
  // as assistant. Assistants see all leads too (changed 2026-12, at the
  // team's request; the data dictionary had 業助不可看全部名單).
  "leads.view_all": ["admin", "sales", "assistant"],
  // Choosing a lead's assistant or sales person. Assistants edit leads but
  // cannot hand them out, or take one for themselves (不能自己領取).
  "leads.assign": ["admin", "sales"],
  "leads.create": ["admin", "sales"],
  "leads.edit": ["admin", "sales", "assistant"],
  "leads.import": ["admin", "sales"],
  "leads.delete": ["admin"],
  // Posting, editing and removing announcements; everyone reads them.
  "announcements.manage": ["admin"],
  "deals.create": ["admin", "sales", "assistant"],
  "deals.edit_financials": ["admin", "sales"],
  // Who sees the home dashboard is not fixed here: an admin chooses the roles
  // in Settings (dashboard_visibility; see dashboardRoles in db/settings).
  "settings.manage": ["admin"],
  "audit.view": ["admin"],
  "sources.manage": ["admin"],
  "attendance.own": ["admin", "sales", "assistant"],
  "attendance.view_all": ["admin"],
  "shifts.submit": ["admin", "sales", "assistant"],
  "shifts.approve": ["admin"],
  "bonus.own": ["admin", "sales", "assistant"],
  "bonus.view_all": ["admin"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

/**
 * Whether this person may see — and so work on — this lead. Checked on every
 * page and action that takes a lead id, not only by filtering the list: an
 * id in an address or a form post reaches the server whether or not the list
 * showed it.
 */
export function canSeeLead(
  user: { id: number; role: Role },
  lead: { assistant_id: number | null },
): boolean {
  return can(user.role, "leads.view_all") || lead.assistant_id === user.id;
}

/**
 * What a person may change on their own profile (My profile). Everything else
 * — name, email, employee number, job title, employment — stays with an admin
 * on the Users page. Everyone may change their own password.
 */
export const SELF_EDITABLE_FIELDS = {
  admin: ["phone", "line_id"],
  sales: ["phone", "line_id"],
  assistant: ["phone", "line_id"],
} as const satisfies Record<Role, readonly ("phone" | "line_id")[]>;
