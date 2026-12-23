import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import * as N from "../src/noc.js";

const DAY = N.DAY;
const t0 = Date.parse("2026-12-07T10:00:00+05:30");
const GOOD = { beds: "80", units: "2500", vbd: "92", bcsu: "no", apheresis: "no", areaWB: "120", msw: "yes", orgYears: "5", family: "no" };
const validAll = (f) => Object.fromEntries(N.docsFor(f).map((d) => [d.label, { s: d.opt ? "Not applicable" : "Valid" }]));

test("guideline hashes match the PDFs in docs/ and are registered on-chain", () => {
  const files = readdirSync("docs").filter((x) => x.endsWith(".pdf"));
  const hashes = files.map((x) => createHash("sha256").update(readFileSync(`docs/${x}`)).digest("hex"));
  for (const g of N.GUIDELINES) {
    assert.ok(hashes.includes(g.sha256), g.id);
    assert.equal(N.guidelineBlock(g.id).payload.sha256, g.sha256);
  }
});

test("letter para 3: stand-alone centres can only renew; unknown categories are refused", () => {
  assert.throws(() => N.newFile({ org: "X", category: "standalone", type: "Grant", district: "patiala", applicantName: "A" }, []), /cannot apply/);
  assert.throws(() => N.newFile({ org: "X", category: "government", type: "Grant", district: "patiala", applicantName: "A" }, []), /cannot apply/);
  assert.ok(N.newFile({ org: "X", category: "standalone", type: "Renewal", district: "patiala", applicantName: "A" }, []));
});

test("Annexure-I eligibility: category thresholds", () => {
  const f = (category, type, ind) => ({ category, type, ind: { ...GOOD, ...ind }, submittedAt: t0 });
  const failed = (x) => N.eligibility(x).filter((r) => !r.ok).map((r) => r.label);
  assert.deepEqual(failed(f("private", "Grant", {})), []);
  assert.ok(failed(f("private", "Grant", { beds: "49" })).includes("Functional beds ≥ 50"));
  assert.ok(failed(f("standalone", "Renewal", { vbd: "92" })).includes("Voluntary blood donation ≥ 95% of collection")); // 95% for stand-alone
  assert.ok(!N.eligibility(f("standalone", "Renewal", {})).some((r) => r.label.startsWith("Functional beds")));
  const late = f("charitable", "Renewal", { licenceExpiry: new Date(t0 + 100 * DAY).toISOString().slice(0, 10) });
  assert.ok(failed(late).includes("Applied ≥ 6 months before licence expiry"));
  assert.ok(N.docsFor(f("private", "Grant", {})).every((d) => !d.renewal));
  assert.ok(N.docsFor(f("charitable", "Renewal", {})).some((d) => d.label === "Existing blood centre licence"));
});

test("seed replays through the real state machine", () => {
  const files = N.getFiles();
  assert.ok(files.length >= 8);
  assert.ok(files.some((f) => f.status === "NOC Issued" && f.noc.no.startsWith("PSBTC/NOC/")));
  assert.ok(files.some((f) => f.status === "Rejected"));
  for (const f of files) assert.equal(f.events[f.events.length - 1].to, f.status);
});

test("two-tier path with one-time deficiency, minister approval and conditional NOC", () => {
  let f = N.newFile({ org: "Test", category: "charitable", type: "Grant", district: "ludhiana", applicantName: "A", ind: GOOD }, [], t0);
  const go = (to, desk, extra = {}, rec, d = 1) => (f = N.move({ ...f, ...extra }, to, { desk, by: desk, remark: "ok", rec, ts: f.events.at(-1).ts + d * DAY }));
  assert.equal(f.holder, "dno");
  assert.throws(() => N.move(f, "Under District Scrutiny", { desk: "cs", by: "x", remark: "r" }), /Nodal/);
  go("Under District Scrutiny", "dno");
  const bad = { ...validAll(f), "Audited financial statements of the last two years": { s: "Missing" } };
  go("Deficiency Raised", "dno", { checklist: bad });
  assert.equal(f.holder, "applicant");
  assert.equal(N.slaOf(f, f.events.at(-1).ts + 40 * DAY).flag, "With applicant");
  go("Resubmitted", "applicant", { docs: { ...f.docs, "Audited financial statements of the last two years": [{ name: "fs.pdf", ts: f.events.at(-1).ts + DAY }] } });
  assert.equal(f.holder, "dno");
  go("Under District Scrutiny", "dno");
  // the memo is one-time only: a second one is not offered
  assert.ok(!N.actionsFor(f).some((a) => a.to === "Deficiency Raised"));
  go("Drugs Inspector Verification", "dno", { checklist: validAll(f) });
  assert.throws(() => go("District Committee Decision", "ddi"), /verification item/);
  go("District Committee Decision", "ddi", { inspection: { items: Object.fromEntries(N.INSPECTION_ITEMS.map((i) => [i, "Yes"])) } });
  assert.throws(() => go("Forwarded to PSBTC", "cs", {}, "Recommended"), /minutes/);
  go("Forwarded to PSBTC", "cs", { decision: { district: { minutes: "m" } } }, "Recommended");
  assert.equal(f.decision.district.rec, "Recommended");
  go("Listed for State Committee", "cell", { meetingDate: "2027-01-15" });
  assert.throws(() => go("Pending Minister Approval", "slc", { decision: { ...f.decision, state: { minutes: "m" } } }, "Conditional approval"), /conditions/);
  go("Pending Minister Approval", "slc", { decision: { ...f.decision, state: { minutes: "m", conditions: "BCSU in 2 years" } } }, "Conditional approval");
  go("Listed for State Committee", "hm"); // returned for reconsideration
  go("Pending Minister Approval", "slc", {}, "Conditional approval");
  go("Approved by Minister", "hm");
  assert.equal(f.holder, "cell");
  go("NOC Issued", "cell");
  assert.equal(f.noc.conditions, "BCSU in 2 years");
  assert.equal(f.holder, null);
  const stage2 = N.timePerStage(f)[1];
  assert.ok(stage2.applicant > 0 && stage2.officer > 0);
});

test("state rejection ends in a rejection letter, not a NOC", () => {
  const f = N.getFiles().find((x) => x.status === "Rejected");
  assert.equal(f.decision.state.rec, "Rejection");
  assert.ok(!f.noc);
  assert.ok(N.blocksOf(f.id).some((b) => b.type === "APPLICATION_REJECTED"));
});

test("stage limits: amber at 75%, red past 30 days, escalation 7 days later, 3-month total", () => {
  const f = N.newFile({ org: "T", category: "private", type: "Grant", district: "patiala", applicantName: "A" }, [], t0);
  const g = N.move(f, "Under District Scrutiny", { desk: "dno", by: "s", remark: "r", ts: t0 });
  assert.equal(N.slaOf(g, t0 + 20 * DAY).flag, "On time");
  assert.equal(N.slaOf(g, t0 + 23 * DAY).flag, "Due soon");
  assert.equal(N.slaOf(g, t0 + 31 * DAY).flag, "Overdue");
  assert.equal(N.slaOf(g, t0 + 38 * DAY).flag, "Escalated");
  assert.equal(N.slaOf(g, t0 + 91 * DAY).totalOver, true);
});

test("blockchain: every movement is on-chain, linked to the guidelines, and tampering is detected", async () => {
  const { verifyChain } = await import("../src/ledger.js");
  const chain = N.getChain();
  assert.ok(verifyChain(chain).ok);
  const issued = N.getFiles().find((f) => f.status === "NOC Issued");
  const blocks = N.blocksOf(issued.id);
  const types = blocks.map((b) => b.type);
  for (const t of ["APPLICATION_CREATED", "DOC_SUBMITTED", "DOC_VERIFIED", "ELIGIBILITY_ASSESSED", "INSPECTION_RECORDED", "DISTRICT_RECOMMENDATION", "STATE_COMMITTEE_RECOMMENDATION", "MINISTER_APPROVAL", "APPLICATION_APPROVED", "CERTIFICATE_ISSUED"]) assert.ok(types.includes(t), t);
  assert.deepEqual(blocks.find((b) => b.type === "APPLICATION_CREATED").payload.guidelineHashes.map((g) => g.sha256), N.GUIDELINES.map((g) => g.sha256));
  assert.ok(issued.events.every((e) => e.tx?.length));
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
  const d = "Building ownership / lease documents";
  const next = N.uploadDoc(f, d, { name: "lease-v2.pdf", size: 10, hash: "a".repeat(64) }, "Applicant", "applicant");
  const v2 = next.docs[d].at(-1);
  assert.equal(v2.v, 2);
  assert.equal(v2.prevHash, f.docs[d][0].hash);
  const hit = N.findDocByHash("a".repeat(64));
  assert.equal(hit.length, 1);
  assert.equal(hit[0].type, "DOC_RESUBMITTED");
  assert.equal(hit[0].payload.clause, "B.16");
  assert.ok(N.verifyLedger().ok);
});

test("revocation is recorded and changes verification status", () => {
  const f = N.getFiles().find((x) => x.status === "NOC Issued");
  N.commitMove(f, N.move(f, "Suspended / Cancelled", { desk: "cell", by: "PSBTC", remark: "Licence suspended" }));
  assert.equal(N.verifyCertificate(f.noc.certId).status, "Suspended / Revoked");
  assert.ok(N.blocksOf(f.id).some((b) => b.type === "CERTIFICATE_REVOKED"));
});
