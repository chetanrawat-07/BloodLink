// Punjab private Blood Bank NOC workflow, built strictly on the "Digital Workflow Requirement Note":
// 7 stages, 15 statuses, one holder per file, every movement logged, SLA timers in working days.
// Blockchain layer ("Blockchain-Based Blood Bank Licensing, Verification & Certification" note): every document
// version, verification, inspection, approval and certificate event is a block on a hash-linked ledger.
// Persisted in this browser's localStorage only (no server in the prototype), like store.js.
import { sha256 } from "./sha256.js";
import { makeBlock, verifyChain } from "./ledger.js";

export const DAY = 86400000;
const IST = 5.5 * 3600000;

// Desks from "Stakeholders and approval hierarchy" (designations still to be confirmed by the Blood Bank team)
export const DESKS = {
  applicant: "Applicant",
  scrutiny: "Scrutiny Desk / Verification Officer",
  convener: "District Committee Convener",
  member: "District Committee Member / Inspection Officer",
  da: "NOC Section – Dealing Assistant",
  supt: "NOC Section – Superintendent",
  ca: "Competent Authority / Licensing Authority",
  senior: "Senior Officials (view only)",
};
// Platform role → NOC desks it may act as
export const DESKS_BY_ROLE = {
  super: Object.keys(DESKS),
  state: ["scrutiny", "da", "supt", "ca", "senior"],
  district: ["convener", "member"],
  centre: ["applicant"],
  official: ["senior"],
};

export const STAGES = [
  "Application (ONDLS)",
  "Document checklist",
  "District Committee",
  "Verification & inspection",
  "Committee recommendation",
  "NOC file processing",
  "Final approval & digital NOC",
];
// Working days per stage: placeholders from the note until the department confirms them
export const SLA_DAYS = { 2: 7, 3: 3, 4: 15, 5: 5, 6: 5, 7: 3 };
export const AMBER_AT = 0.75;
export const ESCALATE_AFTER = 2; // further working days overdue before it reaches the Competent Authority dashboard
export const NOC_VALID_YEARS = 5; // assumption: validity period is an open question
export const RENEWAL_WINDOW_DAYS = 90;

export const CATEGORIES = ["Whole blood", "Blood components", "Apheresis", "Storage centre"];
export const DISTRICTS = [
  { id: "amritsar", name: "Amritsar", code: "ASR" },
  { id: "ludhiana", name: "Ludhiana", code: "LDH" },
  { id: "patiala", name: "Patiala", code: "PTA" },
  { id: "jalandhar", name: "Jalandhar", code: "JAL" },
  { id: "bathinda", name: "Bathinda", code: "BTI" },
];
export const districtName = (id) => DISTRICTS.find((d) => d.id === id)?.name || id;
// NOC note checklist merged with the blockchain note's document list; the last four may be marked Not applicable.
export const DOCS = [
  "Application and prescribed forms (Form 27-C)",
  "Registration of trust / society / company",
  "Premises plan and infrastructure details",
  "Ownership or rent deed",
  "Medical officer and technical staff qualifications",
  "Equipment list and calibration records",
  "Affidavits",
  "Existing licence (Form 28-C), if any",
  "SBTC approvals, if applicable",
  "Inspection and compliance documents, if any",
  "Other documents required by the authority",
];
export const OPTIONAL_DOCS = DOCS.slice(-4);
export const MANDATORY_DOCS = DOCS.slice(0, -4);
const isFlagged = (c) => c && (c.s === "Invalid" || c.s === "Missing");
export const INSPECTION_ITEMS = [
  "Premises and layout as per approved plan",
  "Equipment installed and calibrated",
  "Qualified medical officer and technical staff",
  "Storage and cold chain",
  "Testing facilities (grouping, TTI screening)",
  "Records, registers and SOPs",
  "Biomedical waste management",
];
export const MEMBER_ROLES = ["Drugs Control Officer", "Blood Transfusion Officer", "Other nominee"];

// The 15 statuses of the note: stage and default holder ("–" = closed)
export const STATUSES = {
  Submitted: { stage: 1, holder: "scrutiny" },
  "Under Document Check": { stage: 2, holder: "scrutiny" },
  "Deficiency Raised": { holder: "applicant" }, // stage 2 or 4: where it was raised
  Resubmitted: {}, // back to the officer who raised it
  "With District Committee": { stage: 3, holder: "convener" },
  "Inspection Scheduled": { stage: 4, holder: "member" },
  "Inspection Completed": { stage: 4, holder: "convener" },
  "Committee Recommended": { stage: 5, holder: "da" },
  "Committee Not Recommended": { stage: 5, holder: "da" },
  "Under NOC Processing": { stage: 6, holder: "da" },
  "Pending Final Approval": { stage: 7, holder: "ca" },
  "Sent Back": { stage: 6 },
  "NOC Issued": { stage: 7, closed: true },
  Rejected: { stage: 7, closed: true },
  Withdrawn: { closed: true },
  "Renewal Due": { stage: 7, holder: "applicant" },
  "Suspended / Cancelled": { stage: 7, closed: true },
};
export const stageOf = (f) => (f.status === "Deficiency Raised" || f.status === "Resubmitted" ? f.defStage : STATUSES[f.status]?.stage) || 1;

// Every allowed move from a file's current state. `by` = desk that must act (default: current holder).
// This is the only place transitions are defined; the UI and move() both read it.
export function actionsFor(f, clock = Date.now()) {
  switch (f.status) {
    case "Submitted": return [{ to: "Under Document Check", label: "Start document check" }];
    case "Under Document Check": return [
      { to: "With District Committee", label: "All valid: forward to District Committee", need: "allValid" },
      { to: "Deficiency Raised", label: "Raise one consolidated deficiency memo", need: "someFlagged" },
    ];
    case "Deficiency Raised": return [
      { to: "Resubmitted", label: "Resubmit flagged documents", need: "reuploaded" },
      { to: "Withdrawn", label: "Withdraw application" },
    ];
    case "Resubmitted": return f.defStage === 4
      ? [{ to: "Inspection Scheduled", label: "Schedule re-inspection", need: "inspectionDate" }]
      : [{ to: "Under Document Check", label: "Re-check documents" }];
    case "With District Committee": return [{ to: "Inspection Scheduled", label: "Accept, assign members and schedule inspection", need: "members" }];
    case "Inspection Scheduled": return [
      { to: "Inspection Completed", label: "Submit inspection report: compliant", need: "compliant" },
      { to: "Deficiency Raised", label: "Submit inspection report: deficiency to applicant", need: "nonCompliant" },
    ];
    case "Inspection Completed": return [
      { to: "Committee Recommended", label: "Recommend (with or without conditions)", need: "minutes" },
      { to: "Committee Not Recommended", label: "Not recommended", need: "minutes" },
    ];
    case "Committee Recommended":
    case "Committee Not Recommended": return [{ to: "Under NOC Processing", label: "Build e-file and start processing" }];
    case "Under NOC Processing": return f.holder === "da"
      ? [{ to: "Under NOC Processing", toDesk: "supt", label: "Draft NOC, add noting and forward to Superintendent", need: "draft" }]
      : [
        { to: "Pending Final Approval", label: "Add noting and forward for final approval" },
        { to: "Sent Back", toDesk: "da", label: "Send back one level" },
      ];
    case "Pending Final Approval": return [
      { to: "NOC Issued", label: "Approve and e-sign NOC" },
      { to: "Rejected", label: "Reject" },
      { to: "Sent Back", toDesk: "supt", label: "Send back for clarification" },
    ];
    case "Sent Back": return [{ to: "Under NOC Processing", toDesk: f.holder, label: "Resume processing" }];
    case "NOC Issued": return [
      ...(f.noc && f.noc.validTill - clock <= RENEWAL_WINDOW_DAYS * DAY ? [{ to: "Renewal Due", by: "scrutiny", label: "Flag renewal due" }] : []),
      { to: "Suspended / Cancelled", by: "ca", label: "Suspend / cancel NOC" },
    ];
    case "Renewal Due": return [{ to: "Submitted", label: "Submit renewal application", need: "reuploaded" }];
    default: return [];
  }
}

// What must be true before an action can be taken; returns an error message or "".
export function checkNeed(need, f) {
  const flagged = DOCS.filter((d) => isFlagged(f.checklist[d]));
  switch (need) {
    case "allValid": return DOCS.every((d) => f.checklist[d]?.s === "Valid" || (f.checklist[d]?.s === "Not applicable" && OPTIONAL_DOCS.includes(d))) ? "" : "Mark every document Valid (optional ones may be Not applicable) first.";
    case "someFlagged": return DOCS.every((d) => f.checklist[d]) && flagged.length ? "" : "Mark every document, with at least one Invalid or Missing.";
    case "reuploaded": {
      const since = f.events[f.events.length - 1].ts;
      const due = f.status === "Renewal Due" ? MANDATORY_DOCS : f.defStage === 2 ? flagged : [];
      return due.every((d) => (f.docs[d] || []).some((v) => v.ts >= since)) ? "" : `Upload a new version of: ${due.filter((d) => !(f.docs[d] || []).some((v) => v.ts >= since)).join(", ")}.`;
    }
    case "members": return f.members.length && f.inspectionDate ? "" : "Assign at least one member and set the inspection date.";
    case "inspectionDate": return f.inspectionDate ? "" : "Set the re-inspection date.";
    case "compliant": return INSPECTION_ITEMS.every((i) => f.inspection.items[i] === "Yes") ? "" : "All inspection items must be Yes for a compliant report.";
    case "nonCompliant": return INSPECTION_ITEMS.every((i) => f.inspection.items[i]) && INSPECTION_ITEMS.some((i) => f.inspection.items[i] === "No") ? "" : "Answer every inspection item, with at least one No.";
    case "minutes": return f.recommendation.minutes?.trim() ? "" : "Upload or write the meeting minutes first.";
    case "draft": return f.draft?.trim() ? "" : "Draft the NOC text first.";
    default: return "";
  }
}

// Apply one action: validates actor, need and remark, logs the movement. Pure: returns a new file.
export function move(f, to, { desk, by, remark, ts = Date.now() }) {
  const a = actionsFor(f, ts).find((x) => x.to === to);
  if (!a) throw new Error(`Not allowed: ${f.status} → ${to}`);
  const actor = a.by || f.holder;
  if (desk !== actor) throw new Error(`Only the ${DESKS[actor]} can do this.`);
  if (!remark?.trim()) throw new Error("A remark is required for every action.");
  const err = checkNeed(a.need, f);
  if (err) throw new Error(err);

  const next = { ...f, status: to };
  if (to === "Deficiency Raised") { next.defStage = stageOf(f); next.defDesk = desk; next.queries = (f.queries || 0) + 1; }
  if (to === "Submitted") { next.renewal = (f.renewal || 0) + 1; next.checklist = {}; next.inspection = { items: {}, obs: "" }; next.recommendation = {}; next.draft = ""; }
  if (to === "Committee Recommended" || to === "Committee Not Recommended") next.recommendation = { ...f.recommendation, kind: to, reasons: remark };
  if (to === "NOC Issued") {
    const seq = String(f.id.split("/").pop()).padStart(4, "0");
    const version = (f.certs?.length || 0) + 1;
    const cert = {
      certId: `BL-CERT-${new Date(ts).getFullYear()}-${seq}-V${version}`, version, renewalOf: f.noc?.certId || null,
      no: `PB/BB-NOC/${new Date(ts).getFullYear()}/${seq}${f.renewal ? `-R${f.renewal}` : ""}`, org: f.org, regNo: f.regNo || "", category: f.category, district: f.district,
      licenceNo: f.licenceNo?.trim() || "", authority: "Competent Authority, Punjab State Blood Transfusion Council", signedBy: by,
      issuedAt: ts, validTill: ts + NOC_VALID_YEARS * 365 * DAY,
      docs: DOCS.filter((d) => f.docs[d]?.length).map((d) => ({ docId: docIdOf(f.id, d), doc: d, v: f.docs[d].length, hash: f.docs[d].at(-1).hash })),
    };
    cert.certHash = certHash(cert);
    next.noc = cert;
    next.certs = [...(f.certs || []).map((c) => (c.supersededAt ? c : { ...c, supersededAt: ts })), cert];
  }
  if (to === "Suspended / Cancelled") {
    next.noc = { ...f.noc, cancelledAt: ts, cancelReason: remark.trim() };
    next.certs = f.certs.map((c) => (c.certId === f.noc.certId ? next.noc : c));
  }
  next.holder = a.toDesk || (to === "Resubmitted" ? f.defDesk : STATUSES[to].holder) || null;
  next.events = [...f.events, { ts, by, desk, action: a.label, from: f.status, to, toDesk: next.holder, stage: stageOf(next), remark: remark.trim() }];
  return next;
}

// ---------- time ----------
// shortcut: Mon–Fri in IST, no gazetted holidays; add a holiday list when the department supplies one.
export function workDays(a, b) {
  let ms = 0;
  for (let t = a; t < b;) {
    const d = new Date(t + IST);
    const next = Math.min(b, Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - IST);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) ms += next - t;
    t = next;
  }
  return ms / DAY;
}

// One interval per logged movement: who held the file, in which stage, for how long.
export function intervals(f, clock = Date.now()) {
  const closed = STATUSES[f.status]?.closed;
  return f.events.map((e, i) => {
    const end = f.events[i + 1]?.ts ?? (closed ? e.ts : clock);
    return { stage: e.stage, desk: e.toDesk, from: e.ts, to: end, days: workDays(e.ts, end) };
  });
}

// SLA on the current stage; time with the applicant is not counted against officers.
export function slaOf(f, clock = Date.now()) {
  const iv = intervals(f, clock);
  const held = iv[iv.length - 1];
  const stage = stageOf(f);
  const sla = SLA_DAYS[stage];
  let i = iv.length - 1;
  while (i > 0 && iv[i - 1].stage === stage) i--;
  const block = iv.slice(i);
  const officerDays = block.filter((x) => x.desk !== "applicant").reduce((s, x) => s + x.days, 0);
  const applicantDays = block.filter((x) => x.desk === "applicant").reduce((s, x) => s + x.days, 0);
  let flag = "On time";
  if (STATUSES[f.status].closed || f.holder === "applicant" || !sla) flag = f.holder === "applicant" ? "With applicant" : "—";
  else if (officerDays > sla + ESCALATE_AFTER) flag = "Escalated";
  else if (officerDays > sla) flag = "Overdue";
  else if (officerDays >= AMBER_AT * sla) flag = "Due soon";
  return { stage, sla, officerDays, applicantDays, heldDays: held.days, since: held.from, flag };
}

// Actual vs SLA days for each stage (officer time only), plus applicant time separately.
export function timePerStage(f, clock = Date.now()) {
  const out = STAGES.map((name, k) => ({ stage: k + 1, name, sla: SLA_DAYS[k + 1] ?? null, officer: 0, applicant: 0, visited: false }));
  for (const x of intervals(f, clock)) {
    const row = out[x.stage - 1];
    row.visited = true;
    row[x.desk === "applicant" ? "applicant" : "officer"] += x.days;
  }
  return out;
}

// ---------- access ----------
// Who sees a file: district desks only their district; applicant only their own; state and senior desks all.
export function visibleTo(f, desk, user) {
  if (user?.role === "super") return true;
  if (desk === "applicant") return f.applicantId === user?.id;
  if (desk === "convener" || desk === "member") return f.district === user?.district;
  return true;
}
// shortcut: members see every file of their district at a member-held status; restrict to named assignees once member accounts exist.
export const inInbox = (f, desk) => f.holder === desk || actionsFor(f).some((a) => a.by === desk);

// ---------- MIS ----------
export function kpis(files, clock = Date.now()) {
  const sla = new Map(files.map((f) => [f.id, slaOf(f, clock)]));
  const count = (p) => files.filter(p).length;
  const issued = files.filter((f) => f.noc);
  const perStage = STAGES.map((_, k) => count((f) => !STATUSES[f.status].closed && stageOf(f) === k + 1));
  const perDistrict = DISTRICTS.map((d) => {
    const fs = files.filter((f) => f.district === d.id);
    return { ...d, total: fs.length, pending: fs.filter((f) => !STATUSES[f.status].closed).length, issued: fs.filter((f) => f.status === "NOC Issued").length, delayed: fs.filter((f) => ["Overdue", "Escalated"].includes(sla.get(f.id).flag)).length };
  });
  const perDesk = Object.keys(DESKS).filter((d) => d !== "senior").map((d) => {
    const held = files.filter((f) => f.holder === d && !STATUSES[f.status].closed).sort((a, b) => sla.get(b.id).heldDays - sla.get(a.id).heldDays);
    return { desk: d, count: held.length, oldest: held[0] ? { id: held[0].id, days: sla.get(held[0].id).heldDays } : null };
  });
  const stageTimes = STAGES.map((name, k) => {
    const vals = files.map((f) => timePerStage(f, clock)[k]).filter((r) => r.visited).map((r) => r.officer);
    return { name, sla: SLA_DAYS[k + 1] ?? null, avg: vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null, max: vals.length ? Math.max(...vals) : null, n: vals.length };
  });
  return {
    total: files.length,
    approved: count((f) => f.noc),
    rejected: count((f) => f.status === "Rejected"),
    withdrawn: count((f) => f.status === "Withdrawn"),
    pending: count((f) => !STATUSES[f.status].closed),
    perStage, perDistrict, perDesk, stageTimes,
    delayed: files.filter((f) => ["Due soon", "Overdue", "Escalated"].includes(sla.get(f.id).flag)).map((f) => ({ f, s: sla.get(f.id) })).sort((a, b) => b.s.officerDays / b.s.sla - a.s.officerDays / a.s.sla),
    expiring: issued.filter((f) => f.status !== "Suspended / Cancelled" && f.noc.validTill - clock <= RENEWAL_WINDOW_DAYS * DAY),
    issued: issued.length,
  };
}

// ---------- blockchain ----------
// shortcut: signatures are SHA-256 over signer + payload, not PKI; swap for DSC/e-Sign keys on the permissioned network.
export const LEDGER_NOTE = "Simulated permissioned ledger in this browser: real SHA-256 hashes and hash links, simulated signatures, no distributed network yet.";
const MSP = { applicant: "BloodBankMSP", convener: "DistrictCommitteeMSP", member: "DistrictCommitteeMSP" };
const mspOf = (desk) => MSP[desk] || "LicensingDeptMSP";
export const docIdOf = (appId, doc) => `${appId}/D${DOCS.indexOf(doc) + 1}`;
export const ref = (text) => sha256(String(text ?? "")).slice(0, 16); // remarks stay off-chain; only their hash goes on-chain
const CERT_FIELDS = ["certId", "version", "renewalOf", "no", "org", "regNo", "category", "district", "licenceNo", "authority", "signedBy", "issuedAt", "validTill", "docs"];
export const certHash = (c) => sha256(JSON.stringify(CERT_FIELDS.map((k) => c[k])));
const signed = (actor, p) => ({ ...p, signer: actor, signature: sha256(`SIG|${actor}|${JSON.stringify(p)}`).slice(0, 32) });

// A new document version: keeps every earlier version and points to the previous hash.
export const makeVersion = (list = [], { name, size = 0, hash, ts = Date.now(), by }) => ({ v: list.length + 1, name, size, hash, ts, by, prevHash: list.at(-1)?.hash || null });

function docTx(f, doc, ver, actor, desk) {
  return { ts: ver.ts, type: ver.v > 1 ? "DOC_RESUBMITTED" : "DOC_SUBMITTED", org: mspOf(desk), payload: signed(actor, {
    appId: f.id, bankId: f.ondls, docId: docIdOf(f.id, doc), category: doc, version: ver.v, hash: ver.hash, prevHash: ver.prevHash, submitter: actor, submittedAt: ver.ts,
  }) };
}

// On-chain records for the latest movement of a file (or its creation when prev is null). Pure.
export function txsFor(prev, next) {
  const e = next.events.at(-1);
  const base = { appId: next.id, bankId: next.ondls };
  const out = [];
  const add = (type, p) => out.push({ ts: e.ts, type, org: mspOf(e.desk), payload: signed(e.by, { ...base, ...p }) });
  if (!prev) {
    add("APPLICATION_CREATED", { applicant: next.applicantName, org: next.org, regNo: next.regNo || "", ondls: next.ondls, district: next.district });
    for (const d of DOCS) for (const ver of next.docs[d] || []) out.push(docTx(next, d, ver, e.by, e.desk));
    return out;
  }
  add("WORKFLOW_ACTION", { from: e.from, to: e.to, holder: e.toDesk, actorDesk: e.desk, remarkRef: ref(e.remark) });
  if (e.from === "Under Document Check") {
    for (const d of DOCS) {
      const c = next.checklist[d];
      if (c) add("DOC_VERIFIED", { docId: docIdOf(next.id, d), version: next.docs[d]?.length || 0, hash: next.docs[d]?.at(-1)?.hash || null, decision: c.s, remarkRef: ref(c.r), verifier: e.by });
    }
  }
  if (e.to === "Deficiency Raised") add("ADDITIONAL_DOCS_REQUESTED", { stage: next.defStage, remarkRef: ref(e.remark) });
  if (e.from === "Inspection Scheduled") {
    add("INSPECTION_RECORDED", { inspectionId: `${next.id}/INS-${next.events.filter((x) => x.from === "Inspection Scheduled").length}`, officer: e.by, outcome: e.to === "Inspection Completed" ? "Compliant" : "Deficiency",
      reportHash: sha256(JSON.stringify(next.inspection)), photoCount: next.inspection.photos?.length || 0 });
  }
  if (e.to === "NOC Issued") {
    const c = next.noc;
    add("APPLICATION_APPROVED", { status: "Approved", authority: c.authority, approvedBy: e.by, licenceNo: c.licenceNo, validTill: c.validTill, approvedDocs: c.docs.map(({ docId, v, hash }) => ({ docId, v, hash })) });
    add(c.renewalOf ? "CERTIFICATE_RENEWED" : "CERTIFICATE_ISSUED", { certId: c.certId, certHash: c.certHash, version: c.version, renewalOf: c.renewalOf, issuedAt: c.issuedAt, validTill: c.validTill });
  }
  if (e.to === "Rejected") add("APPLICATION_REJECTED", { authority: e.by, reasonRef: ref(e.remark) });
  if (e.to === "Suspended / Cancelled") add("CERTIFICATE_REVOKED", { certId: next.noc.certId, reasonRef: ref(e.remark), authority: e.by });
  return out;
}

// Appends the blocks and writes their transaction ids back onto the file (event, documents, certificate).
function appendTxs(chain, specs, onBlock = () => {}) {
  for (const s of specs) { const b = makeBlock(chain.at(-1), s); chain = [...chain, b]; onBlock(b); }
  return chain;
}
function recordMove(chain, prev, next) {
  const e = next.events.at(-1);
  e.tx = [];
  return appendTxs(chain, txsFor(prev, next), (b) => {
    e.tx.push(b.txId);
    if (b.type === "DOC_SUBMITTED" || b.type === "DOC_RESUBMITTED") next.docs[b.payload.category][b.payload.version - 1].tx = b.txId;
    if (b.type === "CERTIFICATE_ISSUED" || b.type === "CERTIFICATE_RENEWED") { next.noc.tx = b.txId; next.certs[next.certs.length - 1] = next.noc; }
  });
}
const genesis = (ts) => [makeBlock(null, { ts, type: "GENESIS", org: "OrdererMSP", payload: { channel: "bloodlink-licensing", chaincode: "bb-licensing-cc v0.1 (simulated)" } })];

// ---------- verification ----------
export const verifyLedger = () => verifyChain(getChain());
export const blocksOf = (appId, chain = getChain()) => chain.filter((b) => b.payload?.appId === appId);
export const findDocByHash = (hash, chain = getChain()) => chain.filter((b) => (b.type === "DOC_SUBMITTED" || b.type === "DOC_RESUBMITTED") && b.payload.hash === hash);

// Certificate lookup by Certificate ID or NOC number: authentic only if its contents still hash to the on-chain value.
export function verifyCertificate(query, files = getFiles(), chain = getChain()) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return null;
  for (const f of files) for (const c of f.certs || []) {
    if (c.certId.toLowerCase() !== q && c.no.toLowerCase() !== q) continue;
    const onChain = chain.find((b) => (b.type === "CERTIFICATE_ISSUED" || b.type === "CERTIFICATE_RENEWED") && b.payload.certId === c.certId);
    const revoked = chain.find((b) => b.type === "CERTIFICATE_REVOKED" && b.payload.certId === c.certId);
    const ledger = verifyChain(chain);
    const authentic = ledger.ok && !!onChain && onChain.payload.certHash === c.certHash && certHash(c) === c.certHash;
    const status = !authentic ? "Not authentic" : revoked || c.cancelledAt ? "Suspended / Revoked" : c.supersededAt ? "Superseded by renewal" : c.validTill < Date.now() ? "Expired" : "Valid";
    return { cert: c, file: f, authentic, status, tx: onChain?.txId, block: onChain?.index, ledger };
  }
  return { notFound: true };
}

// ---------- persistence ----------
const KEY = "bloodlink_noc_v2";
const listeners = new Set();
let db = null; // { files, chain }

export function newFile({ ondls, org, category, district, address, applicantId, applicantName, docs = {}, ...registration }, list, ts = Date.now()) {
  const n = (list?.length || 0) + 41;
  const code = DISTRICTS.find((d) => d.id === district)?.code || "PB";
  return {
    ...registration, id: `BB-NOC/${code}/${new Date(ts).getFullYear()}/${String(n).padStart(4, "0")}`, ondls, org, category, district, address, applicantId, applicantName,
    status: "Submitted", holder: "scrutiny", docs, checklist: {}, members: [], inspectionDate: "", inspection: { items: {}, obs: "" }, recommendation: {}, draft: "", createdAt: ts,
    events: [{ ts, by: applicantName, desk: "applicant", action: "Application submitted on ONDLS", from: null, to: "Submitted", toDesk: "scrutiny", stage: 1, remark: `ONDLS application ${ondls} received; file mapped to ${districtName(district)}` }],
  };
}

function seed() {
  const out = [];
  const t0 = Date.now();
  const at = (d) => t0 - d * DAY;
  let chain = genesis(at(90));
  // seed documents are not real files: their hash is of a placeholder string
  const up = (d, org) => Object.fromEntries(MANDATORY_DOCS.map((x) => { const name = `${x.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`; return [x, [makeVersion([], { name, size: 0, hash: sha256(`seed|${org}|${name}`), ts: at(d), by: org })]]; }));
  const na = Object.fromEntries(OPTIONAL_DOCS.map((d) => [d, { s: "Not applicable", r: "" }]));
  const valid = { ...Object.fromEntries(MANDATORY_DOCS.map((d) => [d, { s: "Valid", r: "Verified against original" }])), ...na };
  const S = (desk, by) => ({ desk, by });
  const step = (f, to, actor, remark, d, patch = {}) => move({ ...f, ...patch }, to, { ...actor, remark, ts: at(d) });
  const make = (fields, d, steps) => {
    let f = newFile({ regNo: `REG/PB/${fields.ondls.slice(-5)}`, repName: "Authorised representative", repDesignation: "Medical Director", phone: "9876500000", email: "noc@example.org", ...fields, applicantName: fields.org, docs: up(d, fields.org) }, out, at(d));
    chain = recordMove(chain, null, f);
    for (const [to, actor, remark, dd, patch] of steps) { const n = step(f, to, actor, remark, dd, patch); chain = recordMove(chain, f, n); f = n; }
    out.push(f);
  };
  const SC = S("scrutiny", "Scrutiny Desk"), CV = S("convener", "Civil Surgeon (Convener)"), MB = S("member", "Drugs Control Officer"), DA = S("da", "Dealing Assistant"), SP = S("supt", "Superintendent"), CA = S("ca", "Blood Bank Controller"), AP = S("applicant", "Applicant");
  const toDC = [["With District Committee", SC, "All documents valid", 0, { checklist: valid }]];
  const inspected = { members: ["Drugs Control Officer", "Blood Transfusion Officer"], inspectionDate: "", inspection: { items: Object.fromEntries(INSPECTION_ITEMS.map((i) => [i, "Yes"])), obs: "Facility as per plan" } };

  make({ ondls: "ONDLS-PB-26-10871", org: "Sant Nirankari Charitable Blood Bank", category: "Whole blood", district: "ludhiana", address: "Ferozepur Road, Ludhiana" }, 1, []);
  make({ ondls: "ONDLS-PB-26-10655", org: "Guru Ram Das Seva Trust Blood Centre", category: "Blood components", district: "amritsar", address: "Majitha Road, Amritsar" }, 9, [
    ["Under Document Check", SC, "Checklist opened", 8],
  ]);
  make({ ondls: "ONDLS-PB-26-10402", org: "Lifeline Private Blood Bank", category: "Whole blood", district: "patiala", address: "Leela Bhawan, Patiala" }, 14, [
    ["Under Document Check", SC, "Checklist opened", 13],
    ["Deficiency Raised", SC, "Rent deed unsigned; staff appointment letters missing", 11, { checklist: { ...valid, "Ownership or rent deed": { s: "Invalid", r: "Not signed by lessor" }, "Medical officer and technical staff qualifications": { s: "Missing", r: "" } } }],
  ]);
  make({ ondls: "ONDLS-PB-26-10233", org: "Doaba Hospital Blood Centre", category: "Apheresis", district: "jalandhar", address: "GT Road, Jalandhar" }, 25, [
    ["Under Document Check", SC, "Checklist opened", 24], ...toDC.map((s) => [...s.slice(0, 3), 22, s[4]]),
    ["Inspection Scheduled", CV, "Members assigned; site visit fixed", 21, { members: ["Drugs Control Officer", "Blood Transfusion Officer"], inspectionDate: new Date(at(4)).toISOString().slice(0, 10) }],
  ]);
  make({ ondls: "ONDLS-PB-26-09980", org: "Malwa Blood Storage Centre", category: "Storage centre", district: "bathinda", address: "Mansa Road, Bathinda" }, 30, [
    ["Under Document Check", SC, "Checklist opened", 29], ...toDC.map((s) => [...s.slice(0, 3), 27, s[4]]),
    ["Inspection Scheduled", CV, "Members assigned", 26, { members: ["Drugs Control Officer"], inspectionDate: new Date(at(20)).toISOString().slice(0, 10) }],
    ["Inspection Completed", MB, "Site compliant", 18, inspected],
    ["Committee Recommended", CV, "Recommended; storage-only conditions apply", 15, { recommendation: { minutes: "Committee met on site; all members present and approved." } }],
    ["Under NOC Processing", DA, "E-file built with checklist, inspection report and minutes", 14],
  ]);
  make({ ondls: "ONDLS-PB-26-09811", org: "Amar Hospital Blood Bank", category: "Blood components", district: "patiala", address: "Bhupindra Road, Patiala" }, 40, [
    ["Under Document Check", SC, "Checklist opened", 39], ...toDC.map((s) => [...s.slice(0, 3), 37, s[4]]),
    ["Inspection Scheduled", CV, "Members assigned", 36, { members: ["Drugs Control Officer", "Blood Transfusion Officer"], inspectionDate: new Date(at(30)).toISOString().slice(0, 10) }],
    ["Inspection Completed", MB, "Compliant", 28, inspected],
    ["Committee Recommended", CV, "Recommended", 26, { recommendation: { minutes: "Online approval by all members." } }],
    ["Under NOC Processing", DA, "E-file built", 25],
    ["Under NOC Processing", DA, "Draft NOC prepared from template", 23, { draft: "NOC granted for blood component separation unit." }],
    ["Pending Final Approval", SP, "Noting added; fit for approval", 5],
  ]);
  make({ ondls: "ONDLS-PB-26-09504", org: "Ludhiana Red Cross Blood Centre", category: "Whole blood", district: "ludhiana", address: "Civil Lines, Ludhiana" }, 60, [
    ["Under Document Check", SC, "Checklist opened", 59], ...toDC.map((s) => [...s.slice(0, 3), 57, s[4]]),
    ["Inspection Scheduled", CV, "Members assigned", 56, { members: ["Drugs Control Officer", "Blood Transfusion Officer"], inspectionDate: new Date(at(50)).toISOString().slice(0, 10) }],
    ["Inspection Completed", MB, "Compliant", 48, inspected],
    ["Committee Recommended", CV, "Recommended", 46, { recommendation: { minutes: "Physical meeting held at Civil Surgeon office." } }],
    ["Under NOC Processing", DA, "E-file built", 45],
    ["Under NOC Processing", DA, "Draft NOC prepared", 44, { draft: "NOC granted for whole blood collection and storage." }],
    ["Pending Final Approval", SP, "Fit for approval", 42],
    ["NOC Issued", { desk: "ca", by: "Blood Bank Controller" }, "Approved", 40, { licenceNo: "PB/BC/2026/118" }],
  ]);
  make({ ondls: "ONDLS-PB-26-09377", org: "City Care Blood Bank", category: "Whole blood", district: "amritsar", address: "Lawrence Road, Amritsar" }, 55, [
    ["Under Document Check", SC, "Checklist opened", 54], ...toDC.map((s) => [...s.slice(0, 3), 52, s[4]]),
    ["Inspection Scheduled", CV, "Members assigned", 51, { members: ["Drugs Control Officer"], inspectionDate: new Date(at(45)).toISOString().slice(0, 10) }],
    ["Inspection Completed", MB, "Compliant on paper", 44, inspected],
    ["Committee Not Recommended", CV, "Applicant has a pending licence suspension elsewhere", 42, { recommendation: { minutes: "Majority not in favour." } }],
    ["Under NOC Processing", DA, "E-file built", 41],
    ["Under NOC Processing", DA, "Rejection draft prepared", 40, { draft: "NOC refused as per committee recommendation." }],
    ["Pending Final Approval", SP, "Put up for decision", 39],
    ["Rejected", CA, "Rejected in line with committee recommendation", 37],
  ]);
  return { files: out.reverse(), chain };
}

function load() {
  if (db) return db;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch { /* unavailable or corrupted storage → reseed */ }
  if (!Array.isArray(db?.files) || !Array.isArray(db?.chain)) save(seed());
  return db;
}
export const getFiles = () => load().files;
export const getChain = () => load().chain;
function save(next) {
  db = next;
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* quota/private mode: keep in memory */ }
  listeners.forEach((l) => l());
}
// Drafting edits (checklist ticks, minutes, inspection answers) are not ledger events; decisions are recorded when the file moves.
export const updateFile = (f) => save({ ...load(), files: getFiles().map((x) => (x.id === f.id ? f : x)) });
export function addFile(f) {
  const chain = recordMove(getChain(), null, f);
  save({ files: [f, ...getFiles()], chain });
}
export function commitMove(prev, next) {
  const chain = recordMove(getChain(), prev, next);
  save({ files: getFiles().map((x) => (x.id === next.id ? next : x)), chain });
  return next;
}
// A document upload is recorded on-chain at once (hash, version, previous-version reference).
export function uploadDoc(f, doc, file, actor, desk) {
  const ver = makeVersion(f.docs[doc], { ...file, by: actor });
  const block = makeBlock(getChain().at(-1), docTx(f, doc, ver, actor, desk));
  ver.tx = block.txId;
  const next = { ...f, docs: { ...f.docs, [doc]: [...(f.docs[doc] || []), ver] } };
  save({ files: getFiles().map((x) => (x.id === f.id ? next : x)), chain: [...getChain(), block] });
  return next;
}
export const resetNoc = () => save(seed());
export const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
