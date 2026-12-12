import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/auth";
import {
  listSourcesWithSubs,
  sourceUsageCounts,
  subSourceUsageCounts,
  type SourceWithSubs,
} from "@/db/sources";
import { Shell } from "@/components/Header";
import { DeleteSourceButton } from "./DeleteSourceButton";
import { SourceModal } from "./SourceModal";

export default async function SourcesPage() {
  await requirePermission("sources.manage");
  const [t, tc] = await Promise.all([
    getTranslations("Sources"),
    getTranslations("Common"),
  ]);

  // Inactive sources stay listed (greyed) so they can be switched back on;
  // a source's switched-off sub-sources are not, as they only survive to
  // keep old leads labelled.
  const sources = (await listSourcesWithSubs(true)).map((s) => ({
    ...s,
    subs: s.subs.filter((x) => x.active === 1),
  }));
  const usage = await sourceUsageCounts();
  const subUsage = await subSourceUsageCounts();

  const grade = (g: string) =>
    g === "" ? (
      // A source an import created arrives without a grade; make it easy to
      // find rather than one more dash in a column.
      <span className="tone tone-amber rounded-full px-2.5">{t("gradeUnset")}</span>
    ) : g === "-" ? (
      <span className="text-muted" title={t("gradeNone")}>—</span>
    ) : (
      <span className="tone tone-sky rounded-full px-2.5">{g}</span>
    );

  const subList = (s: SourceWithSubs) =>
    s.subs.length === 0 ? (
      <span className="text-muted">—</span>
    ) : (
      <ul className="flex flex-wrap gap-1.5">
        {s.subs.map((x) => (
          <li key={x.id} className="rounded-md bg-surface-strong px-2 py-0.5 text-xs">
            {x.name}
          </li>
        ))}
      </ul>
    );

  const actions = (s: SourceWithSubs) => (
    <div className="flex shrink-0 items-center justify-end gap-2">
      <SourceModal
        source={{
          id: s.id,
          name: s.name,
          grade: s.grade,
          active: s.active,
          subs: s.subs.map((x) => ({ id: x.id, name: x.name, usage: subUsage.get(x.id) ?? 0 })),
        }}
      />
      <DeleteSourceButton id={s.id} name={s.name} usage={usage.get(s.id) ?? 0} />
    </div>
  );

  const activeDot = (active: number) =>
    active ? (
      <span className="inline-block size-2 rounded-full bg-good" title={t("active")} />
    ) : (
      <span className="text-xs text-muted">✗</span>
    );

  return (
    <Shell title={t("title")} subtitle={t("subtitle", { count: sources.length })}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">{t("sortedByGrade")}</p>
        <SourceModal />
      </div>

      {/* ── Table (md and up) ── one shared column model for header and rows */}
      <div className="glass hidden overflow-hidden md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-edge text-left text-xs font-medium uppercase tracking-wider text-muted">
              <th className="w-48 px-5 py-3">{t("name")}</th>
              <th className="px-4 py-3">{t("subSources")}</th>
              <th className="w-24 whitespace-nowrap px-4 py-3">{t("grade")}</th>
              <th className="w-20 whitespace-nowrap px-4 py-3">{t("active")}</th>
              <th className="w-64 whitespace-nowrap px-5 py-3 text-right">{tc("actions")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-edge">
            {sources.map((s) => (
              <tr
                key={s.id}
                className={`transition-colors hover:bg-surface ${s.active ? "" : "opacity-55"}`}
              >
                <td className="px-5 py-3 font-medium break-words">{s.name}</td>
                <td className="px-4 py-3">{subList(s)}</td>
                <td className="px-4 py-3">{grade(s.grade)}</td>
                <td className="px-4 py-3">{activeDot(s.active)}</td>
                <td className="px-5 py-3 text-right">{actions(s)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {sources.length === 0 && (
          <p className="px-5 py-8 text-center text-sm text-muted">{tc("noData")}</p>
        )}
      </div>

      {/* ── Cards (below md) ── */}
      <div className="space-y-3 md:hidden">
        {sources.map((s) => (
          <div key={s.id} className={`glass p-4 ${s.active ? "" : "opacity-55"}`}>
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="break-words font-medium">{s.name}</span>
                {grade(s.grade)}
                {!s.active && <span className="text-xs text-muted">✗ {t("active")}</span>}
              </div>
              {actions(s)}
            </div>
            <div className="text-sm">{subList(s)}</div>
          </div>
        ))}
        {sources.length === 0 && (
          <div className="glass px-5 py-8 text-center text-sm text-muted">{tc("noData")}</div>
        )}
      </div>
    </Shell>
  );
}
