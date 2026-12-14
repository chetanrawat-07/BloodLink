import test from "node:test";
import assert from "node:assert/strict";
import * as N from "../src/noc.js";

const DAY = N.DAY;
const mon = Date.parse("2026-12-07T10:00:00+05:30"); // Monday, IST

test("working days skip weekends", () => {
  assert.equal(N.workDays(mon, mon + 7 * DAY), 5);
  assert.equal(N.workDays(mon + 5 * DAY, mon + 7 * DAY), 10 / 24); // Sat 10:00 → Mon 10:00 counts only Mon 00:00–10:00
});

test("seed replays through the real state machine", () => {
  const files = N.getFiles();
  assert.ok(files.length >= 8);
  assert.ok(files.some((f) => f.status === "NOC Issued" && f.noc.no.startsWith("PB/BB-NOC/")));
  for (const f of files) assert.equal(f.events[f.events.length - 1].to, f.status);
});

test("full happy path, loops and guards", () => {
  let f = N.newFile({ ondls: "X-1", org: "Test BB", category: "Whole blood", district: "ludhiana", applicantName: "A" }, [], mon);
  const go = (to, desk, extra = {}, d = 1) => (f = N.move({ ...f, ...extra }, to, { desk, by: desk, remark: "ok", ts: f.events.at(-1).ts + d * DAY }));
  assert.throws(() => N.move(f, "Under Document Check", { desk: "ca", by: "x", remark: "r" }), /Scrutiny/);
  assert.throws(() => N.move(f, "Under Document Check", { desk: "scrutiny", by: "x", remark: " " }), /remark/);
  go("Under Document Check", "scrutiny");
  assert.throws(() => go("With District Committee", "scrutiny"), /Valid/);
  const bad = Object.fromEntries(N.DOCS.map((d) => [d, { s: d === "Affidavits" ? "Missing" : "Valid" }]));
  go("Deficiency Raised", "scrutiny", { checklist: bad });
  assert.equal(f.holder, "applicant");
  assert.equal(N.slaOf(f, f.events.at(-1).ts + 30 * DAY).flag, "With applicant");
  assert.throws(() => go("Resubmitted", "applicant"), /Affidavits/);
  go("Resubmitted", "applicant", { docs: { ...f.docs, Affidavits: [{ name: "aff-v2.pdf", ts: f.events.at(-1).ts + DAY }] } });
  assert.equal(f.holder, "scrutiny");
  go("Under Document Check", "scrutiny");
  go("With District Committee", "scrutiny", { checklist: Object.fromEntries(N.DOCS.map((d) => [d, { s: "Valid" }])) });
  go("Inspection Scheduled", "convener", { members: ["Drugs Control Officer"], inspectionDate: "2026-12-20" });
  go("Inspection Completed", "member", { inspection: { items: Object.fromEntries(N.INSPECTION_ITEMS.map((i) => [i, "Yes"])) } });
  go("Committee Recommended", "convener", { recommendation: { minutes: "m" } });
  go("Under NOC Processing", "da");
  go("Under NOC Processing", "da", { draft: "d" });
  assert.equal(f.holder, "supt");
  go("Pending Final Approval", "supt");
  go("Sent Back", "ca");
  assert.equal(f.holder, "supt");
  go("Under NOC Processing", "supt");
  go("Pending Final Approval", "supt");
  go("NOC Issued", "ca");
  assert.ok(f.noc.validTill > f.noc.issuedAt);
  assert.equal(f.holder, null);
  // time per stage: the applicant's deficiency days are kept apart from officer days
  const stage2 = N.timePerStage(f)[1];
  assert.ok(stage2.applicant > 0 && stage2.officer > 0);
});

test("SLA flags: amber at 75%, red past SLA, escalation beyond", () => {
  const f = N.newFile({ ondls: "X-2", org: "T", district: "patiala", applicantName: "A" }, [], mon);
  const g = N.move(f, "Under Document Check", { desk: "scrutiny", by: "s", remark: "r", ts: mon });
  assert.equal(N.slaOf(g, mon + 2 * DAY).flag, "On time");
  assert.equal(N.slaOf(g, mon + 7 * DAY).flag, "On time"); // 5 of 7 working days = 71%
  assert.equal(N.slaOf(g, mon + 8 * DAY).flag, "Due soon"); // 6/7
  assert.equal(N.slaOf(g, mon + 10 * DAY).flag, "Overdue"); // 8 > 7
  assert.equal(N.slaOf(g, mon + 14 * DAY).flag, "Escalated"); // 10 > 7 + 2
});

test("blockchain: every movement is on-chain and tampering is detected", async () => {
  const { verifyChain } = await import("../src/ledger.js");
  const chain = N.getChain();
  assert.ok(verifyChain(chain).ok);
  const issued = N.getFiles().find((f) => f.status === "NOC Issued");
  const types = N.blocksOf(issued.id).map((b) => b.type);
  for (const t of ["APPLICATION_CREATED", "DOC_SUBMITTED", "DOC_VERIFIED", "INSPECTION_RECORDED", "APPLICATION_APPROVED", "CERTIFICATE_ISSUED"]) assert.ok(types.includes(t), t);
  assert.ok(issued.events.every((e) => e.tx?.length));
  // edit an approved document hash on-chain → chain breaks
  const bad = chain.map((b) => (b.type === "DOC_SUBMITTED" && b.payload.appId === issued.id ? { ...b, payload: { ...b.payload, hash: "f".repeat(64) } } : b));
  assert.equal(verifyChain(bad).ok, false);
});

test("certificate verifies, and fails if its contents are altered", () => {
  const issued = N.getFiles().find((f) => f.status === "NOC Issued");
  const ok = N.verifyCertificate(issued.noc.certId);
  assert.equal(ok.authentic, true);
  assert.equal(ok.status, "Valid");
  const forged = N.getFiles().map((f) => (f.id === issued.id ? { ...f, certs: f.certs.map((c) => ({ ...c, validTill: c.validTill + 3650 * DAY })) } : f));
  assert.equal(N.verifyCertificate(issued.noc.certId, forged).authentic, false);
  assert.ok(N.verifyCertificate("nope").notFound);
});

test("document upload is recorded with version chain; hash lookup finds it", () => {
  const f = N.getFiles().find((x) => x.status === "Deficiency Raised");
  const d = "Ownership or rent deed";
  const next = N.uploadDoc(f, d, { name: "deed-v2.pdf", size: 10, hash: "a".repeat(64) }, "Applicant", "applicant");
  const v2 = next.docs[d].at(-1);
  assert.equal(v2.v, 2);
  assert.equal(v2.prevHash, f.docs[d][0].hash);
  const hit = N.findDocByHash("a".repeat(64));
  assert.equal(hit.length, 1);
  assert.equal(hit[0].type, "DOC_RESUBMITTED");
  assert.equal(hit[0].payload.prevHash, f.docs[d][0].hash);
  assert.ok(N.verifyLedger().ok);
});

test("revocation is recorded and changes verification status", () => {
  const f = N.getFiles().find((x) => x.status === "NOC Issued");
  N.commitMove(f, N.move(f, "Suspended / Cancelled", { desk: "ca", by: "Controller", remark: "Licence suspended by SLA" }));
  assert.equal(N.verifyCertificate(f.noc.certId).status, "Suspended / Revoked");
  assert.ok(N.blocksOf(f.id).some((b) => b.type === "CERTIFICATE_REVOKED"));
});
