import { getTranslations } from "next-intl/server";
import { Shell } from "@/components/Header";
import { DualScrollX } from "@/components/DualScrollX";
import { requireUser } from "@/lib/auth";
import { can } from "@/domain/roles";
import { getSetting } from "@/db/settings";
import {
  getAssistantFunnels,
  getDashboardTotals,
  type AssistantFunnel,
  type Funnel,
} from "@/db/dashboard";
import { LEAD_STATUSES, statusGroup, type LeadStatusGroup } from "@/domain/lead-status";
import { resolveDashboardRange } from "@/lib/dashboard-range";
import { todayISO } from "@/lib/format";
import { DashboardRange } from "./DashboardRange";

const DOT: Record<LeadStatusGroup, string> = {
  open: "bg-blue-400",
  paused: "bg-warn",
  closed: "bg-slate-500",
  won: "bg-good",
};

function pct(a: number, b: number): string {
  if (b === 0) return "—";
  return `${Math.round((a / b) * 1000) / 10}%`;
}

function twd(n: number): string {
  return `NT$${Math.round(n).toLocaleString("en-US")}`;
}

/**
 * The funnel's steps in order. Each is shown two ways: against 名單數, and
 * against the step before it — "of 有效, how many booked".
 */
const STEPS = ["processed", "valid", "booked", "consulted", "deals"] as const;
type Step = (typeof STEPS)[number];
const PREVIOUS: Record<Step, keyof Funnel> = {
  processed: "leads",
  valid: "processed",
  booked: "valid",
  consulted: "booked",
  deals: "consulted",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function Home({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const [t, ts, td] = await Promise.all([
    getTranslations("Home"),
    getTranslations("LeadStatus"),
    getTranslations("Dashboard"),
  ]);

  // Check dashboard visibility
  const visibility = getSetting("dashboard_visibility") ?? "admin,sales";
  const allowedRoles = visibility.split(",").map((s) => s.trim());
  const canSeeDashboard = allowedRoles.includes(user.role) || can(user.role, "dashboard.view");

  if (!canSeeDashboard) {
    return (
      <Shell title={t("welcome", { name: user.name })} subtitle={t("subtitle")}>
        <div className="glass p-8 text-center">
          <p className="text-muted">{td("noDashboard")}</p>
        </div>
      </Shell>
    );
  }

  const range = resolveDashboardRange(await searchParams, todayISO());
  const m = getDashboardTotals(range);
  const showAssistants = can(user.role, "dashboard.assistants");
  const newTable = showAssistants ? getAssistantFunnels("new", range) : [];
  const allTable = showAssistants ? getAssistantFunnels("all", range) : [];

  const stepName = (k: keyof Funnel) => td(`step.${k as Step | "leads"}`);

  /** One card: the count, its rate against 名單數 and against the step before. */
  const card = (step: Step, extra?: React.ReactNode) => (
    <div key={step} className="glass p-4 md:p-5">
      <p className="text-sm text-muted">{td(`count.${step}`)}</p>
      <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">{m[step]}</p>
      <p className="mt-1 text-xs text-muted">
        <span className="text-foreground">
          {td(`rate.${step}`)} {pct(m[step], m.leads)}
        </span>
        {PREVIOUS[step] !== "leads" && (
          <>
            {" · "}
            {td("ofStep", { step: stepName(PREVIOUS[step]), pct: pct(m[step], m[PREVIOUS[step]]) })}
          </>
        )}
      </p>
      {extra}
    </div>
  );

  return (
    <Shell title={t("welcome", { name: user.name })} subtitle={t("subtitle")}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <DashboardRange preset={range.preset} from={range.from} to={range.to} />
        <p className="text-xs text-muted">{td("basis")}</p>
      </div>

      {/* ── Funnel cards ── */}
      <section
        aria-label={td("title")}
        className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 2xl:grid-cols-6"
      >
        <div className="glass p-4 md:p-5">
          <p className="text-sm text-muted">{td("count.leads")}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">{m.leads}</p>
          <p className="mt-1 text-xs text-muted">
            {td("entered", { count: m.entered })}
          </p>
        </div>
        {card("processed")}
        {card("valid")}
        {card(
          "booked",
          <p className="mt-2 border-t border-edge pt-2 text-xs text-muted">
            <span className="text-good">{td("attended", { count: m.attended })}</span>
            {" · "}
            <span className="text-bad">{td("absent", { count: m.absent })}</span>
            <span className="block">
              {td("attendRate")} {pct(m.attended, m.booked)}
            </span>
          </p>,
        )}
        {card("consulted")}
        {card(
          "deals",
          <p className="mt-2 border-t border-edge pt-2 text-xs text-muted">
            {td("net")} <span className="text-foreground">{twd(m.netTwd)}</span>
          </p>,
        )}
      </section>

      {/* ── Assistant comparison: new leads, then all activity ── */}
      {showAssistants && (
        <>
          <FunnelTable
            title={td("newTable.title")}
            note={td("newTable.note")}
            rows={newTable}
            td={td}
          />
          <FunnelTable
            title={td("allTable.title")}
            note={td("allTable.note")}
            rows={allTable}
            td={td}
          />
        </>
      )}

      {/* ── Status overview ── */}
      <section className="glass mt-4 p-6">
        <h2 className="text-lg font-semibold">{t("statusesTitle")}</h2>
        <p className="mt-1 text-sm text-muted">{t("statusesNote")}</p>
        <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {(["open", "paused", "closed", "won"] as LeadStatusGroup[]).map((group) => (
            <div key={group}>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-medium">
                <span className={`size-2 rounded-full ${DOT[group]}`} aria-hidden="true" />
                {t(`group.${group}`)}
              </h3>
              <ul className="flex flex-wrap gap-2">
                {LEAD_STATUSES.filter((s) => statusGroup(s) === group).map((s) => (
                  <li key={s} className="chip">
                    {ts(s)}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </Shell>
  );
}

type Td = Awaited<ReturnType<typeof getTranslations<"Dashboard">>>;

/**
 * One assistant comparison. Every count shows two rates beneath it: share of
 * 名單數, then share of the step before. The last row is the team total.
 */
function FunnelTable({
  title,
  note,
  rows,
  td,
}: {
  title: string;
  note: string;
  rows: AssistantFunnel[];
  td: Td;
}) {
  const total = rows.reduce<Funnel>(
    (sum, r) => {
      for (const k of Object.keys(sum) as (keyof Funnel)[]) sum[k] += r[k];
      return sum;
    },
    {
      leads: 0, processed: 0, valid: 0, booked: 0, attended: 0,
      absent: 0, consulted: 0, deals: 0, amountTwd: 0, netTwd: 0,
    },
  );

  const cells = (f: Funnel) =>
    STEPS.map((step) => (
      <td key={step} className="px-4 py-3 text-right tabular-nums">
        <span className="block font-semibold">{f[step]}</span>
        <span className="block text-[0.7rem] text-muted">
          {pct(f[step], f.leads)}
          {PREVIOUS[step] !== "leads" && <> · {pct(f[step], f[PREVIOUS[step]])}</>}
        </span>
      </td>
    ));

  return (
    <section className="glass mt-4 overflow-hidden">
      <div className="px-5 pb-3 pt-5">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted">{note}</p>
        <p className="mt-1 text-xs text-muted">{td("ratesLegend")}</p>
      </div>
      <DualScrollX label={title}>
        <table className="w-full min-w-[46rem] text-sm">
          <thead>
            <tr className="border-y border-edge text-xs font-medium uppercase tracking-wider text-muted">
              <th className="px-5 py-3 text-left">{td("col.assistant")}</th>
              <th className="px-4 py-3 text-right">{td("count.leads")}</th>
              {STEPS.map((s) => (
                <th key={s} className="px-4 py-3 text-right">
                  {td(`count.${s}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-edge">
            {rows.map((r) => (
              <tr key={r.userId ?? "none"} className="transition-colors hover:bg-surface">
                <td className="px-5 py-3 font-medium">
                  {r.userId === null ? (
                    <span className="text-muted">{td("unassigned")}</span>
                  ) : (
                    r.name
                  )}
                </td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{r.leads}</td>
                {cells(r)}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-8 text-center text-muted">
                  {td("noAssistants")}
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 1 && (
            <tfoot>
              <tr className="border-t-2 border-edge bg-surface">
                <td className="px-5 py-3 font-semibold">{td("teamTotal")}</td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{total.leads}</td>
                {cells(total)}
              </tr>
            </tfoot>
          )}
        </table>
      </DualScrollX>
    </section>
  );
}
