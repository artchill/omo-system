import { getLocale, getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { can } from "@/domain/roles";
import { listLeads, type LeadListFilter, type LeadListRow } from "@/db/leads";
import { buildLeadFilter, filterQuery } from "@/lib/lead-filter";
import { listSources, listSourcesWithSubs } from "@/db/sources";
import { listUsers } from "@/db/users";
import { LEAD_STATUSES } from "@/domain/lead-status";
import {
  AGE_GROUPS,
  CONTACT_CHANNELS,
  CONTACT_RESULTS,
  DEFAULT_LEAD_PAGE_SIZE,
  LEAD_PAGE_SIZE_COOKIE,
  LEARNING_NEEDS,
  SEASONS,
  STUDENT_TYPES,
  leadPageSize,
  optionLabel,
} from "@/domain/enums";
import { Shell } from "@/components/Header";
import { Icon } from "@/components/Icon";
import { LeadFilters } from "./LeadFilters";
import { AddLeadModal } from "./AddLeadModal";
import { StatusBadge } from "./StatusBadge";
import { Pagination } from "./Pagination";
import { QuickContactModal } from "./QuickContactModal";
import { StopPropagation } from "./StopPropagation";
import { ContactHint } from "./ContactHint";
import { DualScrollX } from "@/components/DualScrollX";
import { PageSizeSelect } from "./PageSizeSelect";
import { AssistantSelect } from "./AssistantSelect";
import { EditLeadModal } from "./EditLeadModal";
import { LeadStageChip } from "./LeadStageChip";
import { LEAD_STAGES, isLeadStage } from "@/domain/lead-stage";
import { formatDateTime, toISODate, toShortDateTime } from "@/lib/format";


type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const user = await requirePermission("leads.view");
  const canImport = can(user.role, "leads.import");
  const canAssign = can(user.role, "leads.assign");
  // Without view_all, the list is this person's own leads, whatever the
  // address asks for: the assistant filter below is pinned to them.
  const ownOnly = !can(user.role, "leads.view_all");

  const sp = await searchParams;
  // Anything that isn't a page number — "abc", 0, -3 — is page 1, rather
  // than a NaN or negative offset reaching the query.
  const qPage = Math.max(1, parseInt(String(sp.page ?? "1"), 10) || 1);
  // The address wins, so a shared link shows what its sender saw; otherwise
  // the size this person last chose; otherwise the default.
  const pageSize =
    leadPageSize(sp.size) ??
    leadPageSize((await cookies()).get(LEAD_PAGE_SIZE_COOKIE)?.value) ??
    DEFAULT_LEAD_PAGE_SIZE;

  const filter: LeadListFilter = {
    ...buildLeadFilter(sp),
    ...(ownOnly ? { assistantId: user.id } : {}),
    limit: pageSize,
    offset: (qPage - 1) * pageSize,
  };

  const { rows, total } = await listLeads(filter);

  const [t, tc, ts, tAg, tNeed, tSt, tErr, tCh, tCr, tCl, tStage, locale] = await Promise.all([
    getTranslations("Leads"),
    getTranslations("Common"),
    getTranslations("LeadStatus"),
    getTranslations("AgeGroup"),
    getTranslations("LearningNeed"),
    getTranslations("StudentType"),
    getTranslations("Errors"),
    getTranslations("Channel"),
    getTranslations("ContactResult"),
    getTranslations("ContactLog"),
    getTranslations("LeadStage"),
    getLocale(),
  ]);

  const sources = (await listSources(false)).map((s) => ({
    value: String(s.id),
    label: s.name,
  }));
  // Every active sub-source, tagged with its source, for the pickers.
  const subSources = (await listSourcesWithSubs(false)).flatMap((s) =>
    s.subs.map((x) => ({ value: String(x.id), label: x.name, sourceId: String(s.id) })),
  );
  const allUsers = await listUsers();
  const assistants = allUsers
    .filter((u) => u.active && (u.role === "assistant" || u.role === "admin"))
    .map((u) => ({ value: String(u.id), label: u.name }));
  const salesUsers = allUsers
    .filter((u) => u.active && (u.role === "sales" || u.role === "admin"))
    .map((u) => ({ value: String(u.id), label: u.name }));

  const statusOptions = LEAD_STATUSES.map((s) => ({
    value: s,
    label: ts(s),
  }));

  const ageGroupOptions = AGE_GROUPS.map((a) => ({ value: a, label: tAg(a) }));
  const needOptions = LEARNING_NEEDS.map((n) => ({ value: n, label: tNeed(n) }));
  const studentTypeOptions = STUDENT_TYPES.map((s) => ({
    value: s,
    label: tSt(s),
  }));

  const addLabels = {
    add: t("add"),
    name: t("name"),
    phone: t("phone"),
    email: t("email"),
    lineId: t("lineId"),
    source: t("source"),
    assistant: t("assistant"),
    sales: t("sales"),
    entryDate: t("entryDate"),
    entryTime: t("entryTimeField"),
    ageGroup: t("ageGroup"),
    need: t("need"),
    studentType: t("studentType"),
    expectedDepart: t("expectedDepart"),
    expectedWeeks: t("expectedWeeks"),
    nextContact: t("nextContact"),
    note: t("note"),
    leadNote: t("leadNote"),
    leadNotePlaceholder: t("leadNotePlaceholder"),
    season: t("season.label"),
    seasonPeak: t("season.peak"),
    seasonOff: t("season.off"),
    save: tc("save"),
    saving: tc("loading"),
    cancel: tc("cancel"),
    err_name: tErr("name"),
    errGeneric: tErr("generic"),
  };

  const filterLabels = {
    search: tc("search"),
    status: t("status"),
    source: t("source"),
    assistant: t("assistant"),
    season: t("season.label"),
    stage: tStage("label"),
    stageOpen: tStage("open"),
    entryFrom: t("entryFrom"),
    entryTo: t("entryTo"),
    entryRange: t("entryRange"),
    rangeAll: t("rangeAll"),
    rangeToday: t("rangeToday"),
    rangeLast7: t("rangeLast7"),
    rangeLast30: t("rangeLast30"),
    rangeThisMonth: t("rangeThisMonth"),
    rangeCustom: t("rangeCustom"),
    selectedRange: t("selectedRange"),
    pickStart: t("pickStart"),
    pickEnd: t("pickEnd"),
    clearRange: t("clearRange"),
    save: tc("save"),
    cancel: tc("cancel"),
    all: tc("all"),
    filter: tc("filter"),
  };

  const editLabels: Record<string, string> = {
    ...addLabels,
    edit: tc("edit"),
    title: tc("edit"),
  };


  /** The shape EditLeadModal expects, from a list row. */
  const editable = (lead: LeadListRow) => ({
    id: lead.id,
    name: lead.name,
    phone: lead.phone,
    email: lead.email,
    line_id: lead.line_id,
    source_id: lead.source_id,
    sub_source_id: lead.sub_source_id,
    sub_source_name: lead.sub_source_name,
    assistant_id: lead.assistant_id,
    sales_id: lead.sales_id,
    entry_date: lead.entry_date,
    entry_time: lead.entry_time,
    age_group: lead.age_group,
    need: lead.need,
    student_type: lead.student_type,
    expected_depart: lead.expected_depart,
    expected_weeks: lead.expected_weeks,
    next_contact: lead.next_contact,
    note: lead.note,
    lead_note: lead.lead_note,
    season: lead.season,
  });

  // 進單時間 sorts newest first; the header flips it and goes back to page 1.
  const sortAsc = sp.sort === "received_asc";
  const sortParams = new URLSearchParams(filterQuery(sp).slice(1));
  if (sortAsc) sortParams.delete("sort");
  else sortParams.set("sort", "received_asc");
  const sortHref = `/leads${sortParams.toString() ? `?${sortParams}` : ""}`;

  const stageFilterOptions = [
    ...LEAD_STAGES.map((st) => ({ value: st, label: tStage(st) })),
    { value: "any", label: tStage("any") },
  ];

  const seasonOptions = SEASONS.map((s) => ({
    value: s,
    label: t(`season.${s}`),
  }));

  const channelOptions = CONTACT_CHANNELS.map((c) => ({ value: c, label: tCh(c) }));
  const resultOptions = CONTACT_RESULTS.map((r) => ({ value: r, label: tCr(r) }));

  const contactLabels: Record<string, string> = {
    add: tCl("add"),
    channel: tCl("channel"),
    result: tCl("result"),
    note: tCl("note"),
    loggedTime: tCl("loggedTime"),
    notePlaceholder: tCl("notePlaceholder"),
    save: tc("save"),
    cancel: tc("cancel"),
    errGeneric: tErr("generic"),
  };

  const pageLabels = {
    prev: tc("prev"),
    next: tc("next"),
    page: tc("page", { page: "{page}", total: "{total}" }),
  };

  return (
    <Shell title={t("title")} subtitle={t("subtitle", { count: total })}>
      {/* Top bar: filters + add button */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <LeadFilters
            statuses={statusOptions}
            sources={sources}
            // Pinned to themselves anyway; a filter they can't change is noise.
            assistants={ownOnly ? [] : assistants}
            seasons={seasonOptions}
            stages={stageFilterOptions}
            labels={filterLabels}
            locale={locale}
          />
        </div>
        <div className="flex flex-shrink-0 flex-wrap items-center gap-2">
          {canImport && (
            <Link href="/leads/import" className="btn btn-ghost">
              <Icon name="upload" />
              {t("import.action")}
            </Link>
          )}
          {/*
            A plain link, not a button: the browser downloads it, so there is
            no spinner to manage and the file arrives even if React is busy.
            It carries the current filters, so Export means what is on screen.
          */}
          <a href={`/leads/export${filterQuery(sp)}`} className="btn btn-ghost">
            <Icon name="download" />
            {t("export.action")}
          </a>
          <AddLeadModal
            sources={sources}
            subSources={subSources}
            assistants={assistants}
            salesUsers={salesUsers}
            ageGroups={ageGroupOptions}
            needs={needOptions}
            studentTypes={studentTypeOptions}
            labels={addLabels}
          />
        </div>
      </div>

      {/* ── Desktop table (xl+) ─────────────────────────────── */}
      <div className="glass hidden overflow-hidden xl:block">
        <DualScrollX label={t("title")}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-edge text-left text-xs font-medium uppercase tracking-wider text-muted">
                <th className="w-12 px-3 py-3.5"><span className="sr-only">{t("detail")}</span></th>
                <th
                  className="whitespace-nowrap px-5 py-3.5"
                  aria-sort={sortAsc ? "ascending" : "descending"}
                >
                  <Link
                    href={sortHref}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                    title={sortAsc ? t("sortNewest") : t("sortOldest")}
                  >
                    {t("entryTime")}
                    <span aria-hidden="true">{sortAsc ? "↑" : "↓"}</span>
                  </Link>
                </th>
                <th className="whitespace-nowrap px-4 py-3.5">{t("status")}</th>
                <th className="whitespace-nowrap px-4 py-3.5">{tStage("label")}</th>
                <th className="whitespace-nowrap px-4 py-3.5">{t("name")}</th>
                <th className="whitespace-nowrap px-4 py-3.5">{t("phone")}</th>
                <th className="whitespace-nowrap px-4 py-3.5">{t("lineId")}</th>
                <th className="whitespace-nowrap px-4 py-3.5">{t("email")}</th>
                <th className="whitespace-nowrap px-4 py-3.5">{t("source")}</th>
                <th className="whitespace-nowrap px-4 py-3.5">{t("assistant")}</th>
                <th className="whitespace-nowrap px-4 py-3.5">{t("leadNote")}</th>
                <th className="whitespace-nowrap px-4 py-3.5">{t("contacts")}</th>
                <th className="w-20 whitespace-nowrap px-4 py-3.5">{tc("edit")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-edge">
              {rows.map((lead) => (
                <tr
                  key={lead.id}
                  className="group transition-colors hover:bg-surface"
                >
                  <td className="px-3 py-3.5">
                    <Link
                      href={`/leads/${lead.id}`}
                      className="inline-flex rounded-md p-1.5 text-muted transition-colors hover:bg-surface-strong hover:text-accent"
                      title={t("detail")}
                      aria-label={`${t("detail")}: ${lead.name}`}
                    >
                      <Icon name="eye" />
                    </Link>
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-xs tabular-nums text-muted">
                    {`${toISODate(lead.entry_date, "—")}${lead.entry_time ? ` ${lead.entry_time}` : ""}`}
                    {lead.assistant_assigned_at && (
                      <span className="mt-0.5 block text-[0.68rem] text-accent/80" title={t("assignedAt")}>
                        {t("assignedShort")} {toShortDateTime(lead.assistant_assigned_at)}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={lead.status} label={ts(lead.status)} />
                      {lead.season && (
                        <span
                          className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-[0.7rem] ${
                            lead.season === "peak"
                              ? "bg-warn/15 text-warn"
                              : "bg-surface-strong text-muted"
                          }`}
                        >
                          {lead.season === "peak" ? t("season.peak") : t("season.off")}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    {isLeadStage(lead.stage) ? (
                      <LeadStageChip stage={lead.stage} label={tStage(lead.stage)} />
                    ) : (
                      <span className="text-xs text-muted">—</span>
                    )}
                  </td>
                  <td className="max-w-[14rem] px-4 py-3.5">
                    <Link
                      href={`/leads/${lead.id}`}
                      className="block truncate font-medium text-foreground transition-colors group-hover:text-accent"
                      title={lead.name}
                    >
                      {lead.name}
                    </Link>
                  </td>
                  <td className="max-w-[10rem] truncate px-4 py-3.5 text-muted">
                    {lead.phone || "—"}
                  </td>
                  <td className="max-w-[8rem] truncate px-4 py-3.5 text-muted">
                    {lead.line_id || "—"}
                  </td>
                  <td className="max-w-[14rem] truncate px-4 py-3.5 text-muted">
                    {lead.email || "—"}
                  </td>
                  <td className="max-w-[11rem] px-4 py-3.5 text-muted">
                    <span className="block truncate" title={lead.source_name ?? undefined}>
                      {lead.source_name ?? "—"}
                    </span>
                    {lead.sub_source_name && (
                      <span className="block truncate text-xs opacity-75" title={lead.sub_source_name}>
                        {lead.sub_source_name}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-muted">
                    {canAssign ? (
                      <AssistantSelect
                        leadId={lead.id}
                        leadName={lead.name}
                        current={{ id: lead.assistant_id, name: lead.assistant_name }}
                        options={assistants}
                      />
                    ) : (
                      <span className="block max-w-[9rem] truncate">
                        {lead.assistant_name ?? "—"}
                      </span>
                    )}
                  </td>
                  <td className="max-w-[14rem] px-4 py-3.5 text-xs text-muted">
                    {lead.lead_note ? (
                      <span className="line-clamp-2" title={lead.lead_note}>
                        {lead.lead_note}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-1.5">
                      <span className="tabular-nums text-muted">{lead.contact_count}</span>
                      <ContactHint
                        title={t("latestContact")}
                        emptyLabel={t("noContactYet")}
                        rows={[
                          { label: tCl("loggedTime"), value: formatDateTime(lead.latest_contact_at, locale, "") },
                          { label: tCl("channel"), value: optionLabel(tCh as (k: string) => string, CONTACT_CHANNELS, lead.latest_contact_channel, "") },
                          { label: tCl("result"), value: optionLabel(tCr as (k: string) => string, CONTACT_RESULTS, lead.latest_contact_result, "") },
                          { label: t("by"), value: lead.latest_contact_by ?? "" },
                          { label: tCl("note"), value: lead.latest_contact_note ?? "" },
                        ]}
                      />
                      <QuickContactModal
                        leadId={lead.id}
                        leadName={lead.name}
                        channels={channelOptions}
                        results={resultOptions}
                        labels={contactLabels}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    {can(user.role, "leads.edit") && (
                      <EditLeadModal
                        lead={editable(lead)}
                        sources={sources}
                        subSources={subSources}
                        assistants={assistants}
                        canAssign={canAssign}
                        salesUsers={salesUsers}
                        ageGroups={ageGroupOptions}
                        needs={needOptions}
                        studentTypes={studentTypeOptions}
                        labels={editLabels}
                        compact
                      />
                    )}
                  </td>

                </tr>
              ))}
            </tbody>
          </table>
        </DualScrollX>

        {rows.length === 0 && (
          <p className="px-5 py-12 text-center text-sm text-muted">
            {t("noLeads")}
          </p>
        )}
      </div>

      {/* ── Card layout (< xl) ──────────────────────────────── */}
      <div className="space-y-3 xl:hidden">
        {rows.map((lead) => (
          <Link
            key={lead.id}
            href={`/leads/${lead.id}`}
            className="glass group block transition-all hover:ring-1 hover:ring-accent/30"
          >
            <div className="p-4">
              {/* Row 1: 進單時間, name, status */}
              <div className="mb-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="mb-0.5 text-[0.7rem] tabular-nums text-muted">
                    {`${toISODate(lead.entry_date, "—")}${lead.entry_time ? ` ${lead.entry_time}` : ""}`}
                    {lead.assistant_assigned_at && (
                      <span className="text-accent/80">
                        {" · "}
                        {t("assignedShort")} {toShortDateTime(lead.assistant_assigned_at)}
                      </span>
                    )}
                  </p>
                  <h3 className="min-w-0 text-[0.95rem] font-semibold leading-snug text-foreground transition-colors group-hover:text-accent">
                    {lead.name}
                  </h3>
                </div>
                <StatusBadge status={lead.status} label={ts(lead.status)} />
              </div>

              {/* Row 2: Contact details — 2-col grid */}
              <div className="mb-3 grid grid-cols-1 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
                {lead.phone && (
                  <div className="flex items-center gap-2 truncate text-muted">
                    <svg className="size-3.5 shrink-0 text-muted/60" viewBox="0 0 20 20" fill="currentColor">
                      <path d="M2 3a1 1 0 011-1h2.153a1 1 0 01.986.836l.74 4.435a1 1 0 01-.54 1.06l-1.548.773a11.037 11.037 0 006.105 6.105l.774-1.548a1 1 0 011.059-.54l4.435.74a1 1 0 01.836.986V17a1 1 0 01-1 1h-2C7.82 18 2 12.18 2 5V3z" />
                    </svg>
                    <span className="truncate">{lead.phone}</span>
                  </div>
                )}
                {lead.line_id && (
                  <div className="flex items-center gap-2 truncate text-muted">
                    <span className="shrink-0 text-[0.6rem] font-bold leading-none text-muted/60">LINE</span>
                    <span className="truncate">{lead.line_id}</span>
                  </div>
                )}
                {lead.email && (
                  <div className="flex items-center gap-2 truncate text-muted sm:col-span-2">
                    <svg className="size-3.5 shrink-0 text-muted/60" viewBox="0 0 20 20" fill="currentColor">
                      <path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z" />
                      <path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z" />
                    </svg>
                    <span className="truncate">{lead.email}</span>
                  </div>
                )}
              </div>

              {/* Row 2b: Lead note */}
              {lead.lead_note && (
                <p className="mb-3 line-clamp-2 text-xs leading-relaxed text-muted">
                  {lead.lead_note}
                </p>
              )}

              {/* Row 3: Metadata chips */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {lead.source_name && (
                  <span className="rounded-md bg-surface-strong px-2 py-0.5 text-muted">
                    {lead.source_name}
                    {lead.sub_source_name && ` / ${lead.sub_source_name}`}
                  </span>
                )}
                {lead.season && (
                  <span
                    className={`whitespace-nowrap rounded-md px-2 py-0.5 ${
                      lead.season === "peak"
                        ? "bg-warn/15 text-warn"
                        : "bg-surface-strong text-muted"
                    }`}
                  >
                    {lead.season === "peak" ? t("season.peak") : t("season.off")}
                  </span>
                )}
                {isLeadStage(lead.stage) && (
                  <LeadStageChip stage={lead.stage} label={tStage(lead.stage)} />
                )}
                {canAssign ? (
                  <span className="flex items-center gap-1.5 text-muted">
                    {t("assistant")}:
                    <AssistantSelect
                      leadId={lead.id}
                      leadName={lead.name}
                      current={{ id: lead.assistant_id, name: lead.assistant_name }}
                      options={assistants}
                    />
                  </span>
                ) : (
                  lead.assistant_name && (
                    <span className="rounded-md bg-surface-strong px-2 py-0.5 text-muted">
                      {t("assistant")}: {lead.assistant_name}
                    </span>
                  )
                )}
                <span className="ml-auto flex items-center gap-1.5 text-muted">
                  <svg className="size-3.5" viewBox="0 0 20 20" fill="currentColor">
                    <path d="M2 5a2 2 0 012-2h7a2 2 0 012 2v4a2 2 0 01-2 2H9l-3 3v-3H4a2 2 0 01-2-2V5z" />
                    <path d="M15 7v2a4 4 0 01-4 4H9.828l-1.766 1.767A2 2 0 009.828 17h2.344l2.828 2.828V17h1a2 2 0 002-2v-4a2 2 0 00-2-2h-1z" />
                  </svg>
                  <span className="tabular-nums">{lead.contact_count}</span>
                  <StopPropagation>
                    <ContactHint
                      title={t("latestContact")}
                      emptyLabel={t("noContactYet")}
                      rows={[
                        { label: tCl("loggedTime"), value: formatDateTime(lead.latest_contact_at, locale, "") },
                        { label: tCl("channel"), value: optionLabel(tCh as (k: string) => string, CONTACT_CHANNELS, lead.latest_contact_channel, "") },
                        { label: tCl("result"), value: optionLabel(tCr as (k: string) => string, CONTACT_RESULTS, lead.latest_contact_result, "") },
                        { label: t("by"), value: lead.latest_contact_by ?? "" },
                        { label: tCl("note"), value: lead.latest_contact_note ?? "" },
                      ]}
                    />
                  </StopPropagation>
                  <StopPropagation>
                    <QuickContactModal
                      leadId={lead.id}
                      leadName={lead.name}
                      channels={channelOptions}
                      results={resultOptions}
                      labels={contactLabels}
                    />
                  </StopPropagation>
                  {can(user.role, "leads.edit") && (
                    <StopPropagation>
                      <EditLeadModal
                        lead={editable(lead)}
                        sources={sources}
                        subSources={subSources}
                        assistants={assistants}
                        canAssign={canAssign}
                        salesUsers={salesUsers}
                        ageGroups={ageGroupOptions}
                        needs={needOptions}
                        studentTypes={studentTypeOptions}
                        labels={editLabels}
                        compact
                      />
                    </StopPropagation>
                  )}
                </span>
              </div>
            </div>
          </Link>
        ))}

        {rows.length === 0 && (
          <div className="glass px-5 py-12 text-center text-sm text-muted">
            {t("noLeads")}
          </div>
        )}
      </div>

      {/* Always shown, even on a single page: choosing 100 must not hide the
          control that changes it back. */}
      {total > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <PageSizeSelect value={pageSize} />
          <Pagination total={total} pageSize={pageSize} labels={pageLabels} />
        </div>
      )}
    </Shell>
  );
}
