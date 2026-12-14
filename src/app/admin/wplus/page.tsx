import { getLocale, getTranslations } from "next-intl/server";
import { Shell } from "@/components/Header";
import { requirePermission } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { wplusConfigured } from "@/lib/wplus/client";
import { WPLUS_APPS } from "@/lib/wplus/map";
import { hasIngestKey, lastSyncRun, syncRequest } from "@/lib/wplus/sync";
import { IngestKey } from "./IngestKey";
import { RequestSyncButton } from "./RequestSyncButton";
import { SyncNowButton } from "./SyncNowButton";

const ERRORS = ["notConfigured", "unauthorized", "network", "busy", "failed"] as const;
type ErrorCode = (typeof ERRORS)[number];

export default async function WplusPage() {
  await requirePermission("settings.manage");
  const [t, locale] = await Promise.all([getTranslations("Wplus"), getLocale()]);
  const configured = wplusConfigured();
  const [run, gitlabKey, request] = await Promise.all([lastSyncRun(), hasIngestKey(), syncRequest()]);
  const viaGitlab = !configured && gitlabKey.set;
  const error = run?.error && ERRORS.includes(run.error as ErrorCode) ? (run.error as ErrorCode) : "failed";

  return (
    <Shell title={t("title")} subtitle={t("subtitle")}>
      <div className="space-y-6">
        <section className="glass space-y-4 p-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`chip ${configured || viaGitlab ? "tone-emerald" : "tone-amber"}`}>
              {configured ? t("configured") : viaGitlab ? t("viaGitlab") : t("notConfigured")}
            </span>
            {configured && <span className="text-sm text-muted">{t("schedule")}</span>}
          </div>
          {!configured && !viaGitlab && <p className="text-sm text-muted">{t("setupHint")}</p>}
          {viaGitlab ? (
            <RequestSyncButton requestedAt={request?.at ?? null} />
          ) : (
            <SyncNowButton disabled={!configured} />
          )}
        </section>

        {!configured && (
          <section className="glass space-y-3 p-6">
            <h2 className="text-lg font-semibold">{t("gitlab.title")}</h2>
            <p className="text-sm text-muted">{t("gitlab.intro")}</p>
            <p className="text-sm">
              {gitlabKey.set && gitlabKey.createdAt
                ? t("gitlab.keySet", { date: formatDateTime(gitlabKey.createdAt, locale) })
                : t("gitlab.noKey")}
            </p>
            <IngestKey isSet={gitlabKey.set} />
          </section>
        )}

        <section className="glass space-y-4 p-6">
          <h2 className="text-lg font-semibold">{t("lastRun")}</h2>
          {!run ? (
            <p className="text-sm text-muted">{t("never")}</p>
          ) : (
            <>
              <p className="text-sm">
                {formatDateTime(run.finishedAt || run.startedAt, locale)}
                {" · "}
                {run.trigger === "manual" ? t("manual") : run.trigger === "gitlab" ? t("fromGitlab") : t("auto")}
                {" · "}
                {run.ok ? (
                  <span className="text-good">{t("succeeded")}</span>
                ) : (
                  <span className="text-bad">{t(`errors.${error}`)}</span>
                )}
              </p>
              {run.ok && (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-muted">
                        <th className="py-2 pr-4 font-medium">{t("system")}</th>
                        <th className="py-2 pr-4 text-right font-medium">{t("fetched")}</th>
                        <th className="py-2 pr-4 text-right font-medium">{t("created")}</th>
                        <th className="py-2 pr-4 text-right font-medium">{t("stageUpdated")}</th>
                        <th className="py-2 pr-4 text-right font-medium">{t("linked")}</th>
                        <th className="py-2 text-right font-medium">{t("skipped")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {WPLUS_APPS.map((app) => {
                        const c = run.apps[app];
                        if (!c) return null;
                        return (
                          <tr key={app} className="border-t border-white/5">
                            <td className="py-2 pr-4">{app === "plus" ? "Winning Plus" : "Winning Kids"}</td>
                            <td className="py-2 pr-4 text-right tabular-nums">{c.fetched}</td>
                            <td className="py-2 pr-4 text-right tabular-nums">{c.created}</td>
                            <td className="py-2 pr-4 text-right tabular-nums">{c.stageUpdated ?? 0}</td>
                            <td className="py-2 pr-4 text-right tabular-nums">{c.linked}</td>
                            <td className="py-2 text-right tabular-nums">{c.skipped}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <p className="mt-3 text-xs text-muted">{t("legend")}</p>
                </div>
              )}
              {run.newSources.length > 0 && (
                <p className="text-sm">
                  {t("newSources", { count: run.newSources.length })}{" "}
                  <span className="text-muted">{run.newSources.join("、")}</span>
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </Shell>
  );
}
