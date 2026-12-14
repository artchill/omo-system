import assert from "node:assert/strict";
import { test } from "node:test";
import { mapInquiry, normalizePhone, phoneKey, taipeiDateTime, wplusStage } from "../src/lib/wplus/map.ts";

test("Taiwan numbers become local 09 form", () => {
  assert.equal(normalizePhone("+886932347922"), "0932347922");
  assert.equal(normalizePhone("+886 0932-347-922"), "0932347922");
  assert.equal(normalizePhone("0932-347-922"), "0932347922");
  assert.equal(normalizePhone("+85291234567"), "+85291234567");
  assert.equal(normalizePhone(null), "");
  assert.equal(phoneKey("+886932347922"), phoneKey("0932 347 922"));
});

test("UTC timestamps become Taipei days", () => {
  assert.deepEqual(taipeiDateTime("2026-12-13T15:55:06.000000Z"), { date: "2026-12-13", time: "23:55" });
  assert.deepEqual(taipeiDateTime("2026-12-13T16:05:00Z"), { date: "2026-12-14", time: "00:05" });
  assert.deepEqual(taipeiDateTime("nonsense"), { date: "", time: "" });
});

test("an inquiry maps with names looked up", () => {
  const lookups = {
    sources: new Map([["29", "OMO-Meta廣告"]]),
    details: new Map([["371", "名單表單-Autoturn"]]),
    users: new Map([[48, "Rachel.Li@example.com"]]),
  };
  const lead = mapInquiry(
    "kids",
    {
      id: 7691,
      name: "王小明的家長",
      child_name: "王小明",
      phone: "+886900000001",
      email: "a@example.com",
      line_id: "abc",
      source: "29",
      source_detail: "371",
      owner_id: 48,
      remark: "",
      created_at: "2026-12-08T14:39:09.000000Z",
      closed: true,
      formatted_id: "WKL-7691",
    },
    lookups,
  );
  assert.equal(lead.wplus_ref, "WKL-7691");
  assert.equal(lead.phone, "0900000001");
  assert.equal(lead.source_name, "OMO-Meta廣告");
  assert.equal(lead.sub_source_name, "名單表單-Autoturn");
  assert.equal(lead.owner_email, "rachel.li@example.com");
  assert.equal(lead.entry_date, "2026-12-08");
  assert.equal(lead.entry_time, "22:39");
  assert.equal(lead.lead_note, "孩童：王小明");
  assert.equal(lead.stage, "closed");
});

test("unknown ids leave the fields empty", () => {
  const lead = mapInquiry(
    "plus",
    { id: 1, name: null, phone: null, email: null, line_id: null, source: "99", source_detail: null, owner_id: 5, remark: null, created_at: "2026-01-01T00:00:00Z" },
    { sources: new Map(), details: new Map(), users: new Map() },
  );
  assert.equal(lead.source_name, undefined);
  assert.equal(lead.owner_email, undefined);
  assert.equal(lead.wplus_ref, "WPL-1");
  assert.equal(lead.name, "WPL-1");
});

test("W+ stages map to OMO stages", () => {
  assert.equal(wplusStage({ status: 1 }), "lead");
  assert.equal(wplusStage({ status: 2 }), "active");
  assert.equal(wplusStage({ status: "3" }), "booked");
  assert.equal(wplusStage({ status: 4 }), "trial");
  assert.equal(wplusStage({ status: 4, closed: true }), "closed");
  assert.equal(wplusStage({ status: 4, won_at: "2026-12-01", closed: true }), "won");
  assert.equal(wplusStage({ status: null }), "lead");
});
