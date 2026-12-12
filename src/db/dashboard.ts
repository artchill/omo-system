import "server-only";
import { queryAll, queryOne } from "./index";

/**
 * Dashboard numbers.
 *
 * Funnel, in order: 名單 → 處理 → 有效 → 預約諮詢 → 諮詢 → 成交.
 *
 *   處理     the lead has a contact log
 *   有效     the lead was marked at the 有效 stage
 *   預約諮詢 a consultation was booked (a consult invite), with 出席 / 未出席
 *            from that invite's attendance
 *   諮詢     the lead was marked at the 諮詢 stage — a consultation that
 *            actually happened
 *   成交     deals; counted as deals, not leads, since one lead can renew
 *
 * Two ways of counting a period:
 *
 *   "all" (全名單) — what happened in the period, to any lead. A lead counts
 *       as 名單 if it came in during the period or anything above happened to
 *       it then; each stage counts if its event falls in the period. A lead
 *       from last month that was marked 有效 this month counts this month.
 *
 *   "new" (新單) — the leads that came in during the period (by 進單日), and
 *       how far each has got so far, whenever that happened.
 *
 * Every count except 成交 is distinct leads, so no rate can pass 100% by
 * counting one lead twice. Soft-deleted leads are left out; archived ones are
 * not, since the work on them was real.
 */

export type Funnel = {
  leads: number;
  processed: number;
  valid: number;
  booked: number;
  attended: number;
  absent: number;
  consulted: number;
  deals: number;
  amountTwd: number;
  netTwd: number;
};

export type AssistantFunnel = Funnel & {
  /** null for leads nobody is assigned to yet. */
  userId: number | null;
  name: string | null;
};

export type DateRange = { from: string; to: string };

/**
 * The Taipei calendar day of a stored timestamp. Most are UTC with a "Z"
 * (written by the server), but a contact time typed into the form is stored
 * as local time with no zone ("2026-12-11T14:20"). Reading both as UTC would
 * put a 07:30 call on the day before; reading both as local would do the
 * same to anything the server stamped before 08:00.
 */
const day = (col: string) =>
  `(CASE WHEN ${col} LIKE '%Z' OR left(right(${col}, 6), 1) IN ('+', '-')
         THEN to_char(${col}::timestamptz AT TIME ZONE 'Asia/Taipei', 'YYYY-MM-DD')
         ELSE substr(${col}, 1, 10) END)`;

const IN_RANGE = (expr: string) => `${expr} BETWEEN $1 AND $2`;

/**
 * Per-lead flags for one way of counting. One row per lead in scope, with a
 * 0/1 per stage and that lead's deal totals, so callers just sum.
 */
function perLeadSql(mode: "all" | "new"): string {
  const when = (expr: string) => (mode === "all" ? `AND ${IN_RANGE(expr)}` : "");
  return `
    WITH
      L AS (
        SELECT id, assistant_id, entry_date FROM leads WHERE deleted_at IS NULL
      ),
      contact  AS (SELECT DISTINCT lead_id FROM contact_logs WHERE true ${when(day("logged_at"))}),
      valid    AS (SELECT DISTINCT lead_id FROM stage_events WHERE stage = 'valid'   ${when("event_date")}),
      consult  AS (SELECT DISTINCT lead_id FROM stage_events WHERE stage = 'consult' ${when("event_date")}),
      booked   AS (SELECT DISTINCT lead_id FROM consult_invites WHERE true ${when(day("invited_at"))}),
      attended AS (SELECT DISTINCT lead_id FROM consult_invites
                    WHERE attendance = 'attended' ${when(day("invited_at"))}),
      -- A lead that missed one booking and came to another attended.
      absent   AS (SELECT DISTINCT lead_id FROM consult_invites
                    WHERE attendance = 'absent' ${when(day("invited_at"))}
                      AND lead_id NOT IN (SELECT lead_id FROM attended)),
      dealt    AS (SELECT lead_id, COUNT(*)::integer AS n,
                          COALESCE(SUM(amount_twd), 0) AS amount,
                          COALESCE(SUM(net_twd), 0)    AS net
                     FROM deals WHERE true ${when("deal_date")}
                    GROUP BY lead_id),
      scope AS (
        ${
          mode === "new"
            ? `SELECT id AS lead_id FROM L WHERE ${IN_RANGE("entry_date")}`
            : `SELECT id AS lead_id FROM L WHERE ${IN_RANGE("entry_date")}
               UNION SELECT lead_id FROM contact
               UNION SELECT lead_id FROM valid
               UNION SELECT lead_id FROM consult
               UNION SELECT lead_id FROM booked
               UNION SELECT lead_id FROM dealt`
        }
      )
    SELECT
      L.id,
      L.assistant_id,
      (L.id IN (SELECT lead_id FROM contact))::integer  AS processed,
      (L.id IN (SELECT lead_id FROM valid))::integer    AS valid,
      (L.id IN (SELECT lead_id FROM booked))::integer   AS booked,
      (L.id IN (SELECT lead_id FROM attended))::integer AS attended,
      (L.id IN (SELECT lead_id FROM absent))::integer   AS absent,
      (L.id IN (SELECT lead_id FROM consult))::integer  AS consulted,
      COALESCE(dealt.n, 0)      AS deals,
      COALESCE(dealt.amount, 0) AS amount,
      COALESCE(dealt.net, 0)    AS net
    FROM scope
    JOIN L ON L.id = scope.lead_id
    LEFT JOIN dealt ON dealt.lead_id = L.id`;
}

type PerLead = {
  id: number;
  assistant_id: number | null;
  processed: number;
  valid: number;
  booked: number;
  attended: number;
  absent: number;
  consulted: number;
  deals: number;
  amount: number;
  net: number;
};

const empty = (): Funnel => ({
  leads: 0,
  processed: 0,
  valid: 0,
  booked: 0,
  attended: 0,
  absent: 0,
  consulted: 0,
  deals: 0,
  amountTwd: 0,
  netTwd: 0,
});

function add(f: Funnel, r: PerLead) {
  f.leads += 1;
  f.processed += r.processed;
  f.valid += r.valid;
  f.booked += r.booked;
  f.attended += r.attended;
  f.absent += r.absent;
  f.consulted += r.consulted;
  f.deals += r.deals;
  f.amountTwd += r.amount;
  f.netTwd += r.net;
}

async function perLead(mode: "all" | "new", range: DateRange): Promise<PerLead[]> {
  return (await queryAll(perLeadSql(mode), range.from, range.to)) as PerLead[];
}

/** The whole team's funnel for the period, plus how many leads came in. */
export async function getDashboardTotals(range: DateRange): Promise<Funnel & { entered: number }> {
  const total = empty();
  for (const r of await perLead("all", range)) add(total, r);
  const entered = (
    (await queryOne(
      `SELECT COUNT(*)::integer AS n FROM leads WHERE deleted_at IS NULL AND ${IN_RANGE("entry_date")}`,
      range.from,
      range.to,
    )) as { n: number }
  ).n;
  return { ...total, entered };
}

/**
 * One row per assistant. Every active assistant appears, even with nothing in
 * the period — a row of zeros is information. Anyone else holding leads (an
 * admin assigned as assistant) appears when they have some, and leads with
 * no assistant are grouped in a row of their own, last.
 */
export async function getAssistantFunnels(
  mode: "all" | "new",
  range: DateRange,
): Promise<AssistantFunnel[]> {
  const people = (await queryAll("SELECT id, name, role, active FROM users ORDER BY name")) as {
    id: number;
    name: string;
    role: string;
    active: number;
  }[];

  const byUser = new Map<number | null, AssistantFunnel>();
  for (const p of people) {
    if (p.role === "assistant" && p.active === 1) {
      byUser.set(p.id, { userId: p.id, name: p.name, ...empty() });
    }
  }
  for (const r of await perLead(mode, range)) {
    const key = r.assistant_id;
    let row = byUser.get(key);
    if (!row) {
      const person = people.find((p) => p.id === key);
      row = { userId: key, name: person?.name ?? null, ...empty() };
      byUser.set(key, row);
    }
    add(row, r);
  }

  return [...byUser.values()].sort((a, b) => {
    if (a.userId === null) return 1;
    if (b.userId === null) return -1;
    return b.leads - a.leads || (a.name ?? "").localeCompare(b.name ?? "");
  });
}
