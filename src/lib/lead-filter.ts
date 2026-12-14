/**
 * Turns the list page's query string into a lead filter.
 *
 * Shared by the list and the export so that "Export" always means "this is
 * what I am looking at". Built from the same URL the list reads, so a filter
 * added to one is honoured by the other without a second change.
 */
import type { LeadListFilter } from "@/db/leads";
import { LEAD_STATUSES, type LeadStatus } from "@/domain/lead-status";
import { SEASONS } from "@/domain/enums";
import { isLeadStage } from "@/domain/lead-stage";

export type SearchParamMap = Record<string, string | string[] | undefined>;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const one = (v: string | string[] | undefined) => String(Array.isArray(v) ? v[0] ?? "" : v ?? "");

export function buildLeadFilter(sp: SearchParamMap): LeadListFilter {
  const filter: LeadListFilter = {};

  const search = one(sp.q);
  const status = one(sp.status);
  const source = parseInt(one(sp.source), 10) || undefined;
  const assistant = parseInt(one(sp.assistant), 10) || undefined;
  const season = one(sp.season);
  const stage = one(sp.stage);
  const sort = one(sp.sort);
  const entryFrom = one(sp.entryFrom);
  const entryTo = one(sp.entryTo);

  if (search) filter.search = search;
  if (LEAD_STATUSES.includes(status as LeadStatus)) filter.status = status as LeadStatus;
  if (source) filter.sourceId = source;
  if (assistant) filter.assistantId = assistant;
  if ((SEASONS as readonly string[]).includes(season)) filter.season = season;
  if (isLeadStage(stage) || stage === "any") filter.stage = stage;
  if (sort === "received_asc" || sort === "received_desc") filter.sort = sort;
  if (ISO_DATE.test(entryFrom)) filter.entryFrom = entryFrom;
  if (ISO_DATE.test(entryTo)) filter.entryTo = entryTo;

  return filter;
}

/** The filter part of a query string, for a link that must keep the filters. */
export function filterQuery(sp: SearchParamMap): string {
  const keep = ["q", "status", "source", "assistant", "season", "stage", "sort", "entryFrom", "entryTo", "range"];
  const params = new URLSearchParams();
  for (const key of keep) {
    const value = one(sp[key]);
    if (value) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}
