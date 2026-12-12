import assert from "node:assert/strict";
import test from "node:test";
import { inTransaction } from "../src/db/index";
import { countUsers, insertFirstAdmin, findUserByEmail } from "../src/db/users";
import { listSourcesWithSubs, sourceNameExists, sourceUsageCounts } from "../src/db/sources";
import { insertLead, listLeads, findDuplicates } from "../src/db/leads";
import { insertContactLog } from "../src/db/contact-logs";
import { insertStageEvent } from "../src/db/stage-events";
import { insertDeal, listDealsByLead } from "../src/db/deals";
import { getDashboardTotals, getAssistantFunnels } from "../src/db/dashboard";
import { listLeadTimeline } from "../src/db/lead-timeline";
import { clockIn, clockOut, findTodayAttendance } from "../src/db/attendance";
import { insertShift, listShifts } from "../src/db/shifts";
import { insertLeadNote } from "../src/db/lead-notes";
import { insertConsultInvite } from "../src/db/consult-invites";

test("PostgreSQL preserves OMO workflows and rolls back the entire transaction", async () => {
  assert.equal(process.env.PGDATABASE, "omo_test", "use a dedicated empty test database");
  const rollback = new Error("roll back fixtures");
  await assert.rejects(
    inTransaction(async () => {
      assert.equal(await countUsers(), 0);
      const admin = { name: "Fixture", email: "fixture@example.invalid", passwordHash: "fixture" };
      const id = await insertFirstAdmin(admin);
      assert.ok(id);
      assert.equal(await insertFirstAdmin(admin), null);
      assert.equal((await findUserByEmail(admin.email.toUpperCase()))?.id, id);
      const sources = await listSourcesWithSubs();
      assert.equal(sources.length, 7);
      assert.equal(sources.flatMap((s) => s.subs).length, 14);
      const source = sources.find((s) => s.name === "OMO-MGM")!;
      assert.ok(await sourceNameExists("omo-mgm"));
      const date = "2026-11-23";
      const lead = await insertLead({
        name: "Synthetic OMO",
        email: admin.email,
        source_id: source.id,
        entry_date: date,
        assistant_id: id,
      });
      assert.equal(
        (await listLeads({ search: "synthetic", sourceId: source.id })).rows[0].id,
        lead,
      );
      assert.equal((await findDuplicates(admin.email.toUpperCase(), "", ""))[0].id, lead);
      assert.equal((await sourceUsageCounts()).get(source.id), 1);
      await insertContactLog({
        lead_id: lead,
        user_id: id,
        channel: "phone",
        result: "reached",
        note: "fixture",
        logged_at: "2026-11-22T17:00:00Z",
      });
      await insertStageEvent({
        lead_id: lead,
        user_id: id,
        stage: "valid",
        event_date: date,
        note: "",
      });
      await insertLeadNote(lead, id, "fixture");
      await insertConsultInvite({ lead_id: lead, invited_by: id });
      await insertDeal({
        lead_id: lead,
        deal_date: date,
        reg_fee_usd: 100,
        commission_rate: 0.35,
        amount_twd: 500,
      });
      assert.equal((await listDealsByLead(lead))[0].amount_twd, 500);
      assert.ok((await listLeadTimeline(lead)).length >= 4);
      const totals = await getDashboardTotals({ from: date, to: date });
      assert.equal(totals.processed, 1);
      assert.equal(totals.valid, 1);
      assert.equal(totals.deals, 1);
      assert.equal(totals.amountTwd, 500);
      assert.equal((await getAssistantFunnels("new", { from: date, to: date }))[0].userId, id);
      const attendance = await clockIn(id, date);
      await clockOut(attendance);
      assert.ok((await findTodayAttendance(id, date))?.check_out);
      await insertShift({ user_id: id, date, start_time: "09:00", end_time: "17:00" });
      assert.equal((await listShifts({ userId: id })).total, 1);
      throw rollback;
    }),
    (error) => error === rollback,
  );
  assert.equal(await countUsers(), 0);
});
