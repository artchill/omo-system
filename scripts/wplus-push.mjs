// GitLab schedule job: fetch leads from W+ (Plus and Kids) and send them to
// the live OMO site, which cannot reach W+ itself.
//
// Needs, as masked GitLab CI/CD variables:
//   WINNING_PAT_B64  your W+ token, base64-encoded (GitLab cannot mask the "|" in it)
//                    — or WINNING_PAT with the token as is
//   OMO_SYNC_KEY     the key created on OMO's W+ sync page
// Optional: OMO_URL (default https://omo-system.iba.works), WINNING_API_BASE.
//
// Prints only counts; never the token, the key or lead details.

const token = (process.env.WINNING_PAT_B64
  ? Buffer.from(process.env.WINNING_PAT_B64.trim(), "base64").toString("utf8")
  : process.env.WINNING_PAT ?? "").trim();
const syncKey = (process.env.OMO_SYNC_KEY ?? "").trim();
const omo = (process.env.OMO_URL || "https://omo-system.iba.works").replace(/\/+$/, "");
const base = (process.env.WINNING_API_BASE || "https://plus-sales-api.winningenglishschool.com").replace(/\/+$/, "");

if (!token) fail("WINNING_PAT_B64 (or WINNING_PAT) is not set in GitLab CI/CD variables.");
if (!syncKey) fail("OMO_SYNC_KEY is not set in GitLab CI/CD variables.");

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

async function get(app, path) {
  const url = `${base}/${app}${path}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 2000 * attempt));
    let res;
    try {
      res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        signal: AbortSignal.timeout(60_000),
      });
    } catch (error) {
      console.warn(`  retrying ${app}${path.split("?")[0]}: ${error.cause?.code ?? error.message}`);
      continue;
    }
    if (res.status === 401 || res.status === 403) fail("W+ refused the token (401/403). Set a new WINNING_PAT_B64.");
    if (res.status === 429 || res.status >= 500) continue;
    if (!res.ok) fail(`W+ answered ${res.status} for ${app}${path.split("?")[0]}`);
    return res.json();
  }
  fail(`Could not reach W+ for ${app}${path.split("?")[0]}.`);
}

async function getAll(app, path) {
  const out = [];
  for (let page = 1; page <= 200; page++) {
    const body = await get(app, `${path}?per_page=1000&page=${page}`);
    out.push(...(body.data ?? []));
    if (page >= (body.meta?.last_page ?? page) || !(body.data ?? []).length) break;
  }
  return out;
}

// Every few minutes the schedule asks OMO whether there is anything to do: a
// Sync now request from the W+ sync page, or an hour since the last sync.
// Started by hand from GitLab (Run pipeline / ▶), it always syncs.
if (process.env.CI_PIPELINE_SOURCE !== "web" && process.env.WPLUS_FORCE !== "1") {
  let due;
  try {
    const res = await fetch(`${omo}/api/wplus/ingest`, {
      headers: { Authorization: `Bearer ${syncKey}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 401) fail("OMO refused the sync key. Create a new one on the W+ sync page and update OMO_SYNC_KEY.");
    due = res.ok ? await res.json() : { due: true, reason: "unknown" };
  } catch (error) {
    fail(`Could not reach OMO at ${omo}: ${error.cause?.code ?? error.message}`);
  }
  if (!due.due) {
    console.log("✓ Nothing to do: no Sync now request, and the last sync is less than an hour old.");
    process.exit(0);
  }
  console.log(due.reason === "requested" ? "→ Sync now was requested in OMO" : "→ Hourly sync");
}

const payload = {};
for (const app of ["plus", "kids"]) {
  const [inquiries, sources, users] = await Promise.all([
    getAll(app, "/inquiries"),
    getAll(app, "/inquiry_sources"),
    getAll(app, "/users"),
  ]);
  const used = [...new Set(inquiries.filter((q) => q.source != null && q.source_detail != null).map((q) => String(q.source)))];
  const details = [];
  for (const id of used) details.push(...((await get(app, `/inquiry_sources/${encodeURIComponent(id)}/details`)).data ?? []));
  payload[app] = { inquiries, sources, details, users };
  console.log(`✓ ${app}: ${inquiries.length} leads read from W+`);
}

let res;
try {
  res = await fetch(`${omo}/api/wplus/ingest`, {
    method: "POST",
    headers: { Authorization: `Bearer ${syncKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(300_000),
  });
} catch (error) {
  fail(`Could not reach OMO at ${omo}: ${error.cause?.code ?? error.message}`);
}
const result = await res.json().catch(() => ({}));
if (res.status === 401) fail("OMO refused the sync key. Create a new one on the W+ sync page and update OMO_SYNC_KEY.");
if (!res.ok || !result.ok) fail(`OMO could not save the leads (${res.status} ${result.error ?? ""}).`);
for (const [app, c] of Object.entries(result.apps ?? {})) {
  console.log(`✓ ${app}: ${c.created} added, ${c.linked} linked, ${c.stageUpdated ?? 0} stage updated, ${c.skipped} unchanged`);
}
