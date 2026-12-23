// Punjab Blood Centre NOC workflow, built on the PSBTC documents shared by the department:
//  - Letter No. PSBTC/2026/141 dated 30.03.2026 (guidelines; who needs a NOC),
//  - Annexure-I (category-wise eligibility, grant and renewal criteria),
//  - Annexure-II (Two-Tier Scrutiny Mechanism: District committee → State committee → Health Minister, 3-month limit).
// Every document version, scrutiny decision, recommendation, approval and certificate is a block on a hash-linked ledger,
// and every application records the SHA-256 of the guideline documents it was assessed against.
// Persisted in this browser's localStorage only (no server in the prototype), like store.js.
import { sha256 } from "./sha256.js";
import { makeBlock, verifyChain } from "./ledger.js";

export const DAY = 86400000;

// ---------- source documents (PDFs not shipped; hashes recorded from sha256sum of the originals) ----------
export const GUIDELINES = [
  { id: "letter", short: "Letter No. PSBTC/2026/141", title: "PSBTC Letter No. PSBTC/2026/141 dated 30.03.2026 – Guidelines for issuance of NOC for grant/renewal of licence of Blood Centres in Punjab", sha256: "34a1ce10232de328861cb1e454f8c39ed185fa89ab6219851bb96171cbbdd4d8" },
  { id: "annex1", short: "Annexure-I", title: "Annexure-I – Criteria for issuance of NOC (Private / Charitable hospital-based and existing stand-alone NGO blood centres)", sha256: "bc8a53be6b6fb1b9c8cb24d24cd7b89fa82e55bad160af671638d1c4afad6a19" },
  { id: "annex2", short: "Annexure-II", title: "Annexure-II – Two-Tier Scrutiny Mechanism, committee composition and timelines", sha256: "3607b72b54586c556e4a1c6ff3a07b65195849b2a9ff2afc935140dc1bdb2cea" },
];
export const GUIDELINE_REF = "PSBTC/2026/141 dt 30.03.2026";

// Applicant types. Letter para 3(ii)/(iii): new stand-alone centres get no NOC; Government centres need none.
// page / renewalPage: where the category's criteria start in Annexure-I.
export const CATEGORIES = {
  private: { name: "Private hospital-based blood centre", types: ["Grant", "Renewal"], vbd: 90, page: 1, renewalPage: 2, hospital: true },
  charitable: { name: "Charitable hospital-based blood centre", types: ["Grant", "Renewal"], vbd: 90, page: 4, renewalPage: 5, hospital: true, ngo: true },
  standalone: { name: "Existing stand-alone charitable / voluntary (NGO) blood centre", types: ["Renewal"], vbd: 95, page: 7, renewalPage: 8, ngo: true },
};
export const NOT_ELIGIBLE = {
  government: { name: "Government blood centre (existing or new)", msg: "Government blood centres do not require a NOC for grant or renewal of licence.", ref: "Letter para 3(iii)" },
  newStandalone: { name: "New stand-alone private / charitable blood centre", msg: "No NOC shall be issued for establishment of new stand-alone private or charitable blood centres in Punjab.", ref: "Letter para 3(ii)" },
};

// Desks of Annexure-II (Tier-I members, Tier-II committee) plus the PSBTC cell and the Health Minister's approval.
export const DESKS = {
  applicant: "Applicant blood centre",
  dno: "District Nodal Officer (DACO / BTS)",
  ddi: "District Drugs Inspector",
  cs: "Civil Surgeon – Chair, District Scrutiny Committee",
  cell: "PSBTC HQ – NOC Cell",
  slc: "State Level NOC Review Committee",
  hm: "Hon'ble Health Minister, Punjab",
  senior: "View only (Director PSBTC / Drugs Control / NBTC)",
};
export const DESKS_BY_ROLE = {
  super: Object.keys(DESKS),
  state: ["cell", "slc", "hm", "senior"],
  district: ["dno", "ddi", "cs"],
  centre: ["applicant"],
  official: ["senior"],
};
export const STATE_COMMITTEE = "Chair: Special Secretary Health & FW-cum-Director PSBTC; members from Blood Transfusion Services, Drugs Control Administration and Transfusion Medicine experts.";
export const DISTRICT_COMMITTEE = "Chair: Civil Surgeon; members: District Programme Officer / Nodal Officer (DACO/BTS) and District Drugs Inspector.";

export const STAGES = [
  "Application submitted",
  "Tier-I: District scrutiny",
  "Tier-II: State Level Committee",
  "Health Minister approval",
  "NOC / rejection issued",
];
// Calendar days per stage, Annexure-II "Monthly Review Mechanism & Timelines". Stage 4 has no limit in the document.
export const SLA_DAYS = { 2: 30, 3: 60, 5: 30 };
export const TOTAL_DAYS = 90; // NBTC: whole process within three months
export const AMBER_AT = 0.75;
export const ESCALATE_AFTER = 7; // days past a stage limit before it shows on the Director PSBTC pendency review (monthly monitoring)
export const NOC_VALID_YEARS = 5; // assumption: tied to the 5-year licence; the documents do not fix NOC validity
export const RENEWAL_LEAD_DAYS = 180; // Annexure-I C: apply at least six months before licence expiry

// All 23 districts of Punjab (Tier-I committee in each).
export const DISTRICTS = [
  ["amritsar", "Amritsar", "ASR"], ["barnala", "Barnala", "BNL"], ["bathinda", "Bathinda", "BTI"], ["faridkot", "Faridkot", "FDK"],
  ["fatehgarh", "Fatehgarh Sahib", "FGS"], ["fazilka", "Fazilka", "FZK"], ["ferozepur", "Ferozepur", "FZR"], ["gurdaspur", "Gurdaspur", "GSP"],
  ["hoshiarpur", "Hoshiarpur", "HSP"], ["jalandhar", "Jalandhar", "JAL"], ["kapurthala", "Kapurthala", "KPT"], ["ludhiana", "Ludhiana", "LDH"],
  ["malerkotla", "Malerkotla", "MLK"], ["mansa", "Mansa", "MNS"], ["moga", "Moga", "MOG"], ["muktsar", "Sri Muktsar Sahib", "MKS"],
  ["pathankot", "Pathankot", "PTK"], ["patiala", "Patiala", "PTA"], ["rupnagar", "Rupnagar", "RPR"], ["mohali", "SAS Nagar (Mohali)", "SAS"],
  ["sbsnagar", "SBS Nagar", "SBS"], ["sangrur", "Sangrur", "SGR"], ["tarntaran", "Tarn Taran", "TTN"],
].map(([id, name, code]) => ({ id, name, code }));
export const districtName = (id) => DISTRICTS.find((d) => d.id === id)?.name || id;

// ---------- document checklist (Annexure-I, clause per category; R = renewal only; opt = "if applicable") ----------
const D = (label, clause, extra = {}) => ({ label, clause, ...extra });
export const DOC_LIST = [
  D("Undertaking on letterhead to abide by the NOC conditions", { private: "Note", charitable: "Note", standalone: "Note" }),
  D("Registration of charitable / voluntary organisation (≥ 2 years old, not family-controlled)", { charitable: "A.1(i–ii)", standalone: "A.1(i–ii)" }),
  D("Memorandum of Association (objectives include healthcare / blood transfusion services)", { charitable: "A.1(iii)", standalone: "A.1(iii)" }),
  D("Audited financial statements of the last two years", { charitable: "A.1(iv)", standalone: "A.1(iv)" }),
  D("Bed strength, bed occupancy and patient load", { private: "B.1", charitable: "B.1" }),
  D("Clinical specialties available", { private: "B.2", charitable: "B.2" }),
  D("Qualified hospital manpower (surgeons, anaesthetists, physicians, nursing)", { private: "B.3", charitable: "B.3" }),
  D("Projected annual requirement of blood & components (≥ 2000 units)", { private: "B.4", charitable: "B.4" }),
  D("Service area, documented demand and supply records to hospitals", { standalone: "B.1, B.9" }),
  D("Voluntary blood donation network and outdoor camp records", { standalone: "B.2" }),
  D("Blood centre medical & technical staff (MO in-charge, TS, lab technicians, nursing; MSW & counsellor where required)", { private: "B.5", charitable: "B.5", standalone: "B.3" }),
  D("Layout plan and area statement (WB ≥ 100 sqm, BCSU +50, apheresis +10)", { private: "B.6", charitable: "B.6", standalone: "B.4" }),
  D("Mandatory equipment list with supporting proof", { private: "B.7", charitable: "B.7", standalone: "B.5" }),
  D("BCSU equipment (Schedule F) or undertaking to establish within 2 years", { private: "B.8", charitable: "B.8", standalone: "B.6" }, { opt: true }),
  D("Apheresis facility: machine, trained manpower, SOPs, safety", { private: "B.9", charitable: "B.9", standalone: "B.7" }, { opt: true }),
  D("SOPs (donor selection, collection, TTI testing, storage, issue, haemovigilance, cold chain, QC)", { private: "B.10", charitable: "B.10", standalone: "B.8" }),
  D("Surgical load indicators (major and minor, monthly and annual)", { private: "B.11", charitable: "B.11" }),
  D("Biomedical waste authorisation and agreement with authorised agency", { private: "B.12", charitable: "B.12", standalone: "B.10" }),
  D("Processing charges as per NBTC / DGHS norms", { private: "B.13", charitable: "B.13", standalone: "B.11" }),
  D("Compliance undertaking (NBTC / DGHS / PSBTC directions)", { private: "B.14", charitable: "B.14", standalone: "B.12" }),
  D("Legal status: ownership / registration documents", { private: "B.15", charitable: "B.15", standalone: "B.13" }),
  D("Building ownership / lease documents", { private: "B.16", charitable: "B.16", standalone: "B.14" }),
  D("Records & registers as per Drugs & Cosmetics Rules", { private: "B.17", charitable: "B.17", standalone: "B.15" }),
  D("AMC / CAMC of equipment", { private: "B.18", charitable: "B.18", standalone: "B.16" }),
  D("Display: colour coding and rate display", { private: "B.19", charitable: "B.19", standalone: "B.17" }),
  D("Location & accessibility (complete address, connectivity)", { private: "B.20", charitable: "B.20", standalone: "B.18" }),
  D("Nearby blood centres with distance", { private: "B.21", charitable: "B.21", standalone: "B.19" }),
  D("Population coverage of the service area", { private: "B.22", charitable: "B.22", standalone: "B.20" }),
  D("Public need justification (patient need / demand-supply gap, avoidance of clustering)", { private: "B.23", charitable: "B.23", standalone: "B.21" }),
  D("MoUs / arrangements with hospitals for supply", { standalone: "B.22" }),
  D("Statutory compliance & operational readiness (D&C Act 1940, Rules 1945)", { private: "B.24", charitable: "B.24", standalone: "B.23" }),
  D("Existing blood centre licence", { private: "C.1", charitable: "C.1", standalone: "A.2" }, { renewal: true }),
  D("Performance indicators of the last 5 years (collection, VBD, separation, TTI, discard, EQAS, e-RaktKosh, charges audit)", { private: "C.2", charitable: "C.3", standalone: "B.25" }, { renewal: true }),
];
export const docsFor = (f) => DOC_LIST.filter((d) => d.clause[f.category] && (!d.renewal || f.type === "Renewal"));
export const mandatoryDocs = (f) => docsFor(f).filter((d) => !d.opt).map((d) => d.label);
export const docRef = (f, label) => DOC_LIST.find((d) => d.label === label)?.clause[f.category] || "";
const isFlagged = (c) => c && (c.s === "Invalid" || c.s === "Missing");

// District Drugs Inspector's verification (Annexure-II Tier-I para 2).
export const INSPECTION_ITEMS = [
  "Premises and area as per layout plan (B.6)",
  "Mandatory equipment installed, with proof (B.7)",
  "BCSU / apheresis equipment where applicable (B.8–B.9)",
  "MO in-charge, technical supervisor, technicians; MSW & counsellor where required (B.5)",
  "SOPs, records and registers maintained (B.10, B.17)",
  "Biomedical waste authorisation in force (B.12)",
  "Colour coding and rate display (B.19)",
  "No pending complaint, suspension or non-compliance with NBTC norms",
];

// ---------- eligibility (Annexure-I A and renewal performance indicators) ----------
// Each rule: [label, clause, applies(f), ok(ind, f), shown value]
const num = (v) => (v === "" || v == null ? NaN : Number(v));
const yes = (v) => v === true || v === "yes";
const RULES = [
  ["Functional beds ≥ 50", "A: Bed strength", (f) => CATEGORIES[f.category].hospital, (i) => num(i.beds) >= 50, (i) => i.beds],
  ["Annual blood / component units ≥ 2000", "A: Minimum blood", () => true, (i) => num(i.units) >= 2000, (i) => i.units],
  ["Voluntary blood donation ≥ {vbd}% of collection", "A: VBD", () => true, (i, f) => num(i.vbd) >= CATEGORIES[f.category].vbd, (i) => i.vbd && `${i.vbd}%`],
  ["Component separation ≥ 80% (with BCSU)", "A: Component separation", (f) => yes(f.ind.bcsu), (i) => num(i.compSep) >= 80, (i) => i.compSep && `${i.compSep}%`],
  ["Whole-blood area ≥ 100 sqm", "B: Infrastructure", () => true, (i) => num(i.areaWB) >= 100, (i) => i.areaWB && `${i.areaWB} sqm`],
  ["Component separation area ≥ 50 sqm", "B: Infrastructure", (f) => yes(f.ind.bcsu), (i) => num(i.areaComp) >= 50, (i) => i.areaComp && `${i.areaComp} sqm`],
  ["Apheresis area ≥ 10 sqm", "B: Infrastructure", (f) => yes(f.ind.apheresis), (i) => num(i.areaAph) >= 10, (i) => i.areaAph && `${i.areaAph} sqm`],
  ["MSW and counsellor in position", "B: Staff", (f) => CATEGORIES[f.category].ngo, (i) => yes(i.msw), (i) => (yes(i.msw) ? "Yes" : "No")],
  ["Organisation ≥ 2 years old", "A.1(ii)", (f) => CATEGORIES[f.category].ngo, (i) => num(i.orgYears) >= 2, (i) => i.orgYears && `${i.orgYears} yrs`],
  ["Not a family-controlled trust / society", "A.1(ii)", (f) => CATEGORIES[f.category].ngo, (i) => i.family === "no", (i) => (i.family === "no" ? "Not family-controlled" : i.family ? "Family-controlled" : "")],
  ["Applied ≥ 6 months before licence expiry", "C: Timely submission", (f) => f.type === "Renewal", (i, f) => Date.parse(i.licenceExpiry) - (f.submittedAt || Date.now()) >= RENEWAL_LEAD_DAYS * DAY, (i) => i.licenceExpiry && `expires ${i.licenceExpiry}`],
  ["Discard rate, whole blood ≤ 5%", "C: Performance", (f) => f.type === "Renewal", (i) => num(i.discardWB) <= 5, (i) => i.discardWB && `${i.discardWB}%`],
  ["Discard rate, components ≤ 7%", "C: Performance", (f) => f.type === "Renewal" && yes(f.ind.bcsu), (i) => num(i.discardComp) <= 7, (i) => i.discardComp && `${i.discardComp}%`],
  ["TTI sero-reactivity within national benchmark", "C: Performance", (f) => f.type === "Renewal", (i) => yes(i.tti), (i) => (yes(i.tti) ? "Yes" : "No")],
  ["Counselling & referral of sero-reactive donors 100%", "C: Performance", (f) => f.type === "Renewal", (i) => num(i.counselling) >= 100, (i) => i.counselling && `${i.counselling}%`],
  ["BCSU utilisation ≥ 80%", "C: Performance", (f) => f.type === "Renewal" && yes(f.ind.bcsu), (i) => num(i.bcsuUtil) >= 80, (i) => i.bcsuUtil && `${i.bcsuUtil}%`],
  ["Haemovigilance compliance 100%", "C: Performance", (f) => f.type === "Renewal", (i) => num(i.haemo) >= 100, (i) => i.haemo && `${i.haemo}%`],
  ["e-RaktKosh reporting & daily stock update 100%", "C: Performance", (f) => f.type === "Renewal", (i) => num(i.eraktkosh) >= 100, (i) => i.eraktkosh && `${i.eraktkosh}%`],
  ["EQAS / BEQAS participation 100%", "C: Performance", (f) => f.type === "Renewal", (i) => num(i.eqas) >= 100, (i) => i.eqas && `${i.eqas}%`],
  ["No pending unresolved complaint / medico-legal case", "C: Performance", (f) => f.type === "Renewal", (i) => i.complaints === "no", (i) => (i.complaints === "no" ? "None pending" : i.complaints ? "Pending" : "")],
];
export function eligibility(f) {
  return RULES.filter(([, , applies]) => applies(f)).map(([label, clause, , ok, shown]) => ({
    label: label.replace("{vbd}", CATEGORIES[f.category].vbd), clause, ok: !!ok(f.ind, f), value: shown(f.ind) || "—",
  }));
}

// ---------- statuses and transitions ----------
export const STATUSES = {
  Submitted: { stage: 1, holder: "dno" },
  "Under District Scrutiny": { stage: 2, holder: "dno" },
  "Deficiency Raised": { stage: 2, holder: "applicant" },
  Resubmitted: { stage: 2, holder: "dno" },
  "Drugs Inspector Verification": { stage: 2, holder: "ddi" },
  "District Committee Decision": { stage: 2, holder: "cs" },
  "Forwarded to PSBTC": { stage: 3, holder: "cell" },
  "Listed for State Committee": { stage: 3, holder: "slc" },
  "Pending Minister Approval": { stage: 4, holder: "hm" },
  "Approved by Minister": { stage: 5, holder: "cell" },
  "NOC Issued": { stage: 5, closed: true },
  Rejected: { stage: 5, closed: true },
  Withdrawn: { closed: true },
  "Renewal Due": { stage: 5, holder: "applicant" },
  "Suspended / Cancelled": { stage: 5, closed: true },
};
export const stageOf = (f) => STATUSES[f.status]?.stage || 1;
export const STATE_RECS = ["Grant", "Conditional approval", "Rejection"];

// Every allowed move from a file's current state. `by` = desk that must act (default: current holder); `rec` = recommendation recorded.
// This is the only place transitions are defined; the UI and move() both read it.
export function actionsFor(f, clock = Date.now()) {
  switch (f.status) {
    case "Submitted": return [{ to: "Under District Scrutiny", label: "Start Tier-I district scrutiny" }];
    case "Under District Scrutiny": return [
      { to: "Drugs Inspector Verification", label: "Documents complete and valid: send to District Drugs Inspector", need: "allValid" },
      f.queries
        ? { to: "Drugs Inspector Verification", label: "Deficiency already raised once: send on with deficiencies noted", need: "allMarked" }
        : { to: "Deficiency Raised", label: "Raise the one-time deficiency memo", need: "someFlagged" },
    ];
    case "Deficiency Raised": return [
      { to: "Resubmitted", label: "Resubmit corrected documents", need: "reuploaded" },
      { to: "Withdrawn", label: "Withdraw application" },
    ];
    case "Resubmitted": return [{ to: "Under District Scrutiny", label: "Re-check resubmitted documents" }];
    case "Drugs Inspector Verification": return [{ to: "District Committee Decision", label: "Submit verification report to the Committee", need: "inspected" }];
    case "District Committee Decision": return [
      { to: "Forwarded to PSBTC", rec: "Recommended", label: "Recommend and forward to PSBTC HQ", need: "minutes" },
      { to: "Forwarded to PSBTC", rec: "Not recommended", label: "Not recommended: forward to PSBTC HQ with reasons", need: "minutes" },
    ];
    case "Forwarded to PSBTC": return [{ to: "Listed for State Committee", label: "List for the monthly State Committee meeting", need: "meetingDate" }];
    case "Listed for State Committee": return STATE_RECS.map((rec) => ({ to: "Pending Minister Approval", rec, label: `Recommend ${rec.toLowerCase()}: put up for Health Minister approval`, need: rec === "Conditional approval" ? "conditions" : "stateMinutes" }));
    case "Pending Minister Approval": return [
      { to: "Approved by Minister", label: "Approve the State Committee recommendation" },
      { to: "Listed for State Committee", label: "Return to State Committee for reconsideration" },
    ];
    case "Approved by Minister": return f.decision?.state?.rec === "Rejection"
      ? [{ to: "Rejected", label: "Issue rejection letter" }]
      : [{ to: "NOC Issued", label: "Issue written NOC (e-sign)" }];
    case "NOC Issued": return [
      ...(f.noc && f.noc.validTill - clock <= RENEWAL_LEAD_DAYS * DAY ? [{ to: "Renewal Due", by: "cell", label: "Notify renewal due (6 months before expiry)" }] : []),
      { to: "Suspended / Cancelled", by: "cell", label: "Suspend / cancel NOC" },
    ];
    case "Renewal Due": return [{ to: "Submitted", label: "Submit renewal application", need: "reuploaded" }];
    default: return [];
  }
}

// What must be true before an action can be taken; returns an error message or "".
export function checkNeed(need, f) {
  const docs = docsFor(f);
  const flagged = docs.filter((d) => isFlagged(f.checklist[d.label])).map((d) => d.label);
  switch (need) {
    case "allValid": return docs.every((d) => f.checklist[d.label]?.s === "Valid" || (d.opt && f.checklist[d.label]?.s === "Not applicable")) ? "" : "Mark every document Valid (optional ones may be Not applicable) first.";
    case "allMarked": return docs.every((d) => f.checklist[d.label]) ? "" : "Mark every document first.";
    case "someFlagged": return docs.every((d) => f.checklist[d.label]) && flagged.length ? "" : "Mark every document, with at least one Invalid or Missing.";
    case "reuploaded": {
      const since = f.events[f.events.length - 1].ts;
      const due = f.status === "Renewal Due" ? mandatoryDocs({ ...f, type: "Renewal" }) : flagged;
      const left = due.filter((d) => !(f.docs[d] || []).some((v) => v.ts >= since));
      return left.length ? `Upload a new version of: ${left.join(", ")}.` : "";
    }
    case "inspected": return INSPECTION_ITEMS.every((i) => f.inspection.items[i]) ? "" : "Answer every verification item.";
    case "minutes": return f.decision?.district?.minutes?.trim() ? "" : "Record the District Committee minutes first.";
    case "meetingDate": return f.meetingDate ? "" : "Set the State Committee meeting date.";
    case "stateMinutes": return f.decision?.state?.minutes?.trim() ? "" : "Record the State Committee minutes first.";
    case "conditions": return f.decision?.state?.minutes?.trim() && f.decision?.state?.conditions?.trim() ? "" : "Record the minutes and the conditions first.";
    default: return "";
  }
}

// Apply one action: validates actor, need and remark, logs the movement. Pure: returns a new file.
export function move(f, to, { desk, by, remark, rec, ts = Date.now() }) {
  const a = actionsFor(f, ts).find((x) => x.to === to && (!rec || x.rec === rec));
  if (!a) throw new Error(`Not allowed: ${f.status} → ${to}`);
  const actor = a.by || f.holder;
  if (desk !== actor) throw new Error(`Only the ${DESKS[actor]} can do this.`);
  if (!remark?.trim()) throw new Error("A remark is required for every action.");
  const err = checkNeed(a.need, f);
  if (err) throw new Error(err);

  const next = { ...f, status: to };
  if (to === "Deficiency Raised") { next.defDesk = desk; next.queries = (f.queries || 0) + 1; }
  if (to === "Submitted") { next.renewal = (f.renewal || 0) + 1; next.type = "Renewal"; next.submittedAt = ts; next.queries = 0; next.checklist = {}; next.inspection = { items: {}, obs: "" }; next.decision = {}; next.meetingDate = ""; }
  if (a.rec && f.status === "District Committee Decision") next.decision = { ...f.decision, district: { ...f.decision?.district, rec: a.rec, reasons: remark.trim(), at: ts } };
  if (a.rec && f.status === "Listed for State Committee") next.decision = { ...f.decision, state: { ...f.decision?.state, rec: a.rec, reasons: remark.trim(), at: ts } };
  if (to === "Approved by Minister") next.decision = { ...f.decision, minister: { by, at: ts } };
  if (to === "NOC Issued") {
    const seq = String(f.id.split("/").pop()).padStart(4, "0");
    const version = (f.certs?.length || 0) + 1;
    const cert = {
      certId: `PSBTC-NOC-${new Date(ts).getFullYear()}-${seq}-V${version}`, version, renewalOf: f.noc?.certId || null,
      no: `PSBTC/NOC/${new Date(ts).getFullYear()}/${seq}${f.renewal ? `-R${f.renewal}` : ""}`, org: f.org, regNo: f.regNo || "", category: CATEGORIES[f.category].name, type: f.type, district: f.district,
      licenceNo: f.licenceNo?.trim() || "", conditions: f.decision?.state?.rec === "Conditional approval" ? f.decision.state.conditions : "",
      authority: "Punjab State Blood Transfusion Council", signedBy: by, ministerApprovalAt: f.decision?.minister?.at || null, guideline: GUIDELINE_REF,
      issuedAt: ts, validTill: ts + NOC_VALID_YEARS * 365 * DAY,
      docs: docsFor(f).filter((d) => f.docs[d.label]?.length).map((d) => ({ docId: docIdOf(f.id, d.label), doc: d.label, v: f.docs[d.label].length, hash: f.docs[d.label].at(-1).hash })),
    };
    cert.certHash = certHash(cert);
    next.noc = cert;
    next.certs = [...(f.certs || []).map((c) => (c.supersededAt ? c : { ...c, supersededAt: ts })), cert];
  }
  if (to === "Suspended / Cancelled") {
    next.noc = { ...f.noc, cancelledAt: ts, cancelReason: remark.trim() };
    next.certs = f.certs.map((c) => (c.certId === f.noc.certId ? next.noc : c));
  }
  next.holder = to === "Resubmitted" ? f.defDesk : STATUSES[to].holder || null;
  next.events = [...f.events, { ts, by, desk, action: a.label, from: f.status, to, rec: a.rec, toDesk: next.holder, stage: stageOf(next), remark: remark.trim() }];
  return next;
}

// ---------- time (calendar days, as the documents state limits in months) ----------
// One interval per logged movement: who held the file, in which stage, for how long.
export function intervals(f, clock = Date.now()) {
  const closed = STATUSES[f.status]?.closed;
  return f.events.map((e, i) => {
    const end = f.events[i + 1]?.ts ?? (closed ? e.ts : clock);
    return { stage: e.stage, desk: e.toDesk, from: e.ts, to: end, days: (end - e.ts) / DAY };
  });
}

// Stage limit and the overall three-month limit; time with the applicant is not counted against officers.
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
  const round = iv.slice(iv.findLastIndex((x, k) => f.events[k].to === "Submitted"));
  const totalDays = round.filter((x) => x.desk && x.desk !== "applicant").reduce((s, x) => s + x.days, 0);
  let flag = "On time";
  if (STATUSES[f.status].closed || f.holder === "applicant" || !sla) flag = f.holder === "applicant" ? "With applicant" : "—";
  else if (officerDays > sla + ESCALATE_AFTER) flag = "Escalated";
  else if (officerDays > sla) flag = "Overdue";
  else if (officerDays >= AMBER_AT * sla) flag = "Due soon";
  return { stage, sla, officerDays, applicantDays, heldDays: held.days, since: held.from, flag, totalDays, totalOver: !STATUSES[f.status].closed && totalDays > TOTAL_DAYS };
}

// Actual vs limit for each stage (officer time only), plus applicant time separately.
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
// Who sees a file: district desks only their district; applicant only their own; state and view-only desks all.
export function visibleTo(f, desk, user) {
  if (user?.role === "super") return true;
  if (desk === "applicant") return f.applicantId === user?.id;
  if (["dno", "ddi", "cs"].includes(desk)) return f.district === user?.district;
  return true;
}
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
  }).filter((d) => d.total);
  const perCategory = Object.entries(CATEGORIES).map(([id, c]) => ({ id, name: c.name, total: count((f) => f.category === id), grant: count((f) => f.category === id && f.type === "Grant"), renewal: count((f) => f.category === id && f.type === "Renewal") }));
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
    overThreeMonths: count((f) => sla.get(f.id).totalOver),
    perStage, perDistrict, perDesk, perCategory, stageTimes,
    delayed: files.filter((f) => ["Due soon", "Overdue", "Escalated"].includes(sla.get(f.id).flag)).map((f) => ({ f, s: sla.get(f.id) })).sort((a, b) => b.s.officerDays / b.s.sla - a.s.officerDays / a.s.sla),
    expiring: issued.filter((f) => f.status !== "Suspended / Cancelled" && f.noc.validTill - clock <= RENEWAL_LEAD_DAYS * DAY),
    issued: issued.length,
  };
}

// ---------- blockchain ----------
// shortcut: signatures are SHA-256 over signer + payload, not PKI; swap for DSC/e-Sign keys on the permissioned network.
export const LEDGER_NOTE = "Simulated permissioned ledger in this browser: real SHA-256 hashes and hash links, simulated signatures, no distributed network yet.";
const MSP = { applicant: "BloodCentreMSP", dno: "DistrictCommitteeMSP", ddi: "DrugsControlMSP", cs: "DistrictCommitteeMSP", hm: "HealthMinisterOfficeMSP" };
const mspOf = (desk) => MSP[desk] || "PSBTCMSP";
export const docIdOf = (appId, doc) => `${appId}/D${DOC_LIST.findIndex((d) => d.label === doc) + 1}`;
export const ref = (text) => sha256(String(text ?? "")).slice(0, 16); // remarks stay off-chain; only their hash goes on-chain
const CERT_FIELDS = ["certId", "version", "renewalOf", "no", "org", "regNo", "category", "type", "district", "licenceNo", "conditions", "authority", "signedBy", "ministerApprovalAt", "guideline", "issuedAt", "validTill", "docs"];
export const certHash = (c) => sha256(JSON.stringify(CERT_FIELDS.map((k) => c[k])));
const signed = (actor, p) => ({ ...p, signer: actor, signature: sha256(`SIG|${actor}|${JSON.stringify(p)}`).slice(0, 32) });
const guidelineHashes = () => GUIDELINES.map((g) => ({ id: g.id, sha256: g.sha256 }));

// A new document version: keeps every earlier version and points to the previous hash.
export const makeVersion = (list = [], { name, size = 0, hash, ts = Date.now(), by }) => ({ v: list.length + 1, name, size, hash, ts, by, prevHash: list.at(-1)?.hash || null });

function docTx(f, doc, ver, actor, desk) {
  return { ts: ver.ts, type: ver.v > 1 ? "DOC_RESUBMITTED" : "DOC_SUBMITTED", org: mspOf(desk), payload: signed(actor, {
    appId: f.id, docId: docIdOf(f.id, doc), category: doc, clause: docRef(f, doc), version: ver.v, hash: ver.hash, prevHash: ver.prevHash, submitter: actor, submittedAt: ver.ts,
  }) };
}

// On-chain records for the latest movement of a file (or its creation when prev is null). Pure.
export function txsFor(prev, next) {
  const e = next.events.at(-1);
  const base = { appId: next.id };
  const out = [];
  const add = (type, p) => out.push({ ts: e.ts, type, org: mspOf(e.desk), payload: signed(e.by, { ...base, ...p }) });
  const elig = () => ({ eligibilityHash: sha256(JSON.stringify(next.ind)), failed: eligibility(next).filter((r) => !r.ok).map((r) => r.label) });
  if (!prev) {
    add("APPLICATION_CREATED", { applicant: next.applicantName, org: next.org, regNo: next.regNo || "", category: next.category, type: next.type, district: next.district, guideline: GUIDELINE_REF, guidelineHashes: guidelineHashes(), ...elig() });
    for (const d of DOC_LIST) for (const ver of next.docs[d.label] || []) out.push(docTx(next, d.label, ver, e.by, e.desk));
    return out;
  }
  add("WORKFLOW_ACTION", { from: e.from, to: e.to, rec: e.rec || null, holder: e.toDesk, actorDesk: e.desk, remarkRef: ref(e.remark) });
  if (e.to === "Submitted") add("RENEWAL_APPLIED", { renewal: next.renewal, guideline: GUIDELINE_REF, guidelineHashes: guidelineHashes(), ...elig() });
  if (e.from === "Under District Scrutiny") {
    for (const d of docsFor(next)) {
      const c = next.checklist[d.label];
      if (c) add("DOC_VERIFIED", { docId: docIdOf(next.id, d.label), clause: d.clause[next.category], version: next.docs[d.label]?.length || 0, hash: next.docs[d.label]?.at(-1)?.hash || null, decision: c.s, remarkRef: ref(c.r), verifier: e.by });
    }
    add("ELIGIBILITY_ASSESSED", elig());
  }
  if (e.to === "Deficiency Raised") add("DEFICIENCY_RAISED", { oneTime: true, count: next.queries, remarkRef: ref(e.remark) });
  if (e.from === "Drugs Inspector Verification") {
    add("INSPECTION_RECORDED", { inspectionId: `${next.id}/DDI-${next.events.filter((x) => x.from === "Drugs Inspector Verification").length}`, officer: e.by,
      outcome: INSPECTION_ITEMS.every((i) => next.inspection.items[i] === "Yes") ? "Compliant" : "Non-compliance noted", reportHash: sha256(JSON.stringify(next.inspection)), photoCount: next.inspection.photos?.length || 0 });
  }
  if (e.from === "District Committee Decision") add("DISTRICT_RECOMMENDATION", { recommendation: e.rec, minutesHash: sha256(next.decision.district.minutes || ""), committee: "Tier-I District Scrutiny Committee" });
  if (e.from === "Listed for State Committee" && e.rec) add("STATE_COMMITTEE_RECOMMENDATION", { recommendation: e.rec, meetingDate: next.meetingDate, minutesHash: sha256(next.decision.state.minutes || ""), conditionsRef: ref(next.decision.state.conditions) });
  if (e.to === "Approved by Minister") add("MINISTER_APPROVAL", { approved: next.decision.state.rec, approvedBy: e.by });
  if (e.to === "NOC Issued") {
    const c = next.noc;
    add("APPLICATION_APPROVED", { status: "Approved", authority: c.authority, approvedBy: e.by, licenceNo: c.licenceNo, validTill: c.validTill, approvedDocs: c.docs.map(({ docId, v, hash }) => ({ docId, v, hash })) });
    add(c.renewalOf ? "CERTIFICATE_RENEWED" : "CERTIFICATE_ISSUED", { certId: c.certId, certHash: c.certHash, version: c.version, renewalOf: c.renewalOf, issuedAt: c.issuedAt, validTill: c.validTill });
  }
  if (e.to === "Rejected") add("APPLICATION_REJECTED", { authority: "Punjab State Blood Transfusion Council", issuedBy: e.by, reasonRef: ref(next.decision?.state?.reasons) });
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
// The guideline documents are registered on-chain first, so every later application can point to their exact hashes.
const genesis = (ts) => appendTxs([makeBlock(null, { ts, type: "GENESIS", org: "OrdererMSP", payload: { channel: "psbtc-noc", chaincode: "psbtc-noc-cc v0.2 (simulated)" } })],
  GUIDELINES.map((g) => ({ ts, type: "GUIDELINE_REGISTERED", org: "PSBTCMSP", payload: signed("PSBTC HQ", { guidelineId: g.id, title: g.title, sha256: g.sha256, ref: GUIDELINE_REF }) })));

// ---------- verification ----------
export const verifyLedger = () => verifyChain(getChain());
export const blocksOf = (appId, chain = getChain()) => chain.filter((b) => b.payload?.appId === appId);
export const findDocByHash = (hash, chain = getChain()) => chain.filter((b) => (b.type === "DOC_SUBMITTED" || b.type === "DOC_RESUBMITTED") && b.payload.hash === hash);
export const guidelineBlock = (id, chain = getChain()) => chain.find((b) => b.type === "GUIDELINE_REGISTERED" && b.payload.guidelineId === id);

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
const KEY = "bloodlink_noc_v3"; // v3: PSBTC two-tier model (v2 data used the earlier 7-stage note and is not migrated)
const listeners = new Set();
let db = null; // { files, chain }

export function newFile({ org, category, type, district, address, applicantId, applicantName, docs = {}, ind = {}, ...registration }, list, ts = Date.now()) {
  if (!CATEGORIES[category]?.types.includes(type)) throw new Error("This category cannot apply for this NOC type.");
  const n = (list?.length || 0) + 41;
  const code = DISTRICTS.find((d) => d.id === district)?.code || "PB";
  return {
    ...registration, id: `PSBTC-NOC/${code}/${new Date(ts).getFullYear()}/${String(n).padStart(4, "0")}`, org, category, type, district, address, applicantId, applicantName, ind,
    status: "Submitted", holder: "dno", docs, checklist: {}, inspection: { items: {}, obs: "" }, decision: {}, meetingDate: "", createdAt: ts, submittedAt: ts, queries: 0,
    events: [{ ts, by: applicantName, desk: "applicant", action: `${type} application submitted`, from: null, to: "Submitted", toDesk: "dno", stage: 1, remark: `Received for Tier-I scrutiny by the ${districtName(district)} District Committee` }],
  };
}

const GOOD = { beds: "120", occupancy: "72", units: "4200", vbd: "93", bcsu: "yes", compSep: "86", apheresis: "no", areaWB: "140", areaComp: "60", areaAph: "", msw: "yes", orgYears: "12", family: "no", licenceExpiry: "", discardWB: "2.1", discardComp: "4.5", tti: "yes", counselling: "100", bcsuUtil: "88", haemo: "100", eraktkosh: "100", eqas: "100", complaints: "no" };

function seed() {
  const out = [];
  const t0 = Date.now();
  const at = (d) => t0 - d * DAY;
  let chain = genesis(at(200));
  // seed documents are not real files: their hash is of a placeholder string
  const up = (f, d) => Object.fromEntries(mandatoryDocs(f).map((x) => { const name = `${x.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}.pdf`; return [x, [makeVersion([], { name, size: 0, hash: sha256(`seed|${f.org}|${name}`), ts: at(d), by: f.org })]]; }));
  const validFor = (f) => Object.fromEntries(docsFor(f).map((d) => [d.label, d.opt ? { s: "Not applicable", r: "" } : { s: "Valid", r: "Verified against original" }]));
  const S = (desk, by) => ({ desk, by });
  const make = (fields, d, steps) => {
    const skel = { ...fields, ind: { ...GOOD, ...fields.ind } };
    let f = newFile({ regNo: `REG/PB/${String(out.length + 101)}`, repName: "Authorised representative", repDesignation: "Medical Director", phone: "9876500000", email: "noc@example.org", ...skel, applicantName: fields.org, docs: up(skel, d) }, out, at(d));
    chain = recordMove(chain, null, f);
    for (const [to, actor, remark, dd, patch = {}, rec] of steps) {
      const p = typeof patch === "function" ? patch(f) : patch;
      const n = move({ ...f, ...p }, to, { ...actor, remark, rec, ts: at(dd) });
      chain = recordMove(chain, f, n);
      f = n;
    }
    out.push(f);
  };
  const NO = S("dno", "District Nodal Officer"), DI = S("ddi", "District Drugs Inspector"), CS = S("cs", "Civil Surgeon"), CL = S("cell", "PSBTC NOC Cell"), SL = S("slc", "State Level NOC Review Committee"), HM = S("hm", "Health Minister, Punjab");
  const okIns = { inspection: { items: Object.fromEntries(INSPECTION_ITEMS.map((i) => [i, "Yes"])), obs: "Facility as per layout plan; staff present" } };
  const dMin = (m) => ({ decision: { district: { minutes: m } } });
  const sMin = (f, m, conditions) => ({ decision: { ...f.decision, state: { minutes: m, conditions } } });
  const toDistrictDecision = (d) => [
    ["Under District Scrutiny", NO, "Scrutiny opened", d],
    ["Drugs Inspector Verification", NO, "All documents and eligibility verified", d - 2, (f) => ({ checklist: validFor(f) })],
    ["District Committee Decision", DI, "Site verified; compliant", d - 6, okIns],
  ];
  const toState = (d) => [...toDistrictDecision(d), ["Forwarded to PSBTC", CS, "Eligible; recommended", d - 9, dMin("Committee met; all three members present; recommended."), "Recommended"]];
  const exp = (days) => new Date(at(-days)).toISOString().slice(0, 10);

  make({ org: "Sant Nirankari Charitable Hospital Blood Centre", category: "charitable", type: "Grant", district: "ludhiana", address: "Ferozepur Road, Ludhiana" }, 2, []);
  make({ org: "Guru Ram Das Hospital Blood Centre", category: "private", type: "Grant", district: "amritsar", address: "Majitha Road, Amritsar" }, 12, [
    ["Under District Scrutiny", NO, "Scrutiny opened", 11],
  ]);
  make({ org: "Lifeline Hospital Blood Centre", category: "private", type: "Grant", district: "patiala", address: "Leela Bhawan, Patiala", ind: { beds: "60", vbd: "84" } }, 20, [
    ["Under District Scrutiny", NO, "Scrutiny opened", 19],
    ["Deficiency Raised", NO, "Lease deed unsigned; MSW appointment letter missing; VBD below 90%", 16, (f) => ({ checklist: { ...validFor(f), "Building ownership / lease documents": { s: "Invalid", r: "Not signed by lessor" }, "Undertaking on letterhead to abide by the NOC conditions": { s: "Missing", r: "" } } })],
  ]);
  make({ org: "Doaba Hospital Blood Centre", category: "private", type: "Renewal", district: "jalandhar", address: "GT Road, Jalandhar", licenceNo: "PB/BC/2021/077", ind: { apheresis: "yes", areaAph: "12", licenceExpiry: exp(230) } }, 26, [
    ["Under District Scrutiny", NO, "Scrutiny opened", 25],
    ["Drugs Inspector Verification", NO, "All documents and performance indicators verified", 22, (f) => ({ checklist: validFor(f) })],
  ]);
  make({ org: "Malwa Blood Donors Society Blood Centre", category: "standalone", type: "Renewal", district: "bathinda", address: "Mansa Road, Bathinda", licenceNo: "PB/BC/2020/041", ind: { vbd: "97", licenceExpiry: exp(250) } }, 48, [
    ...toState(46),
  ]);
  make({ org: "Amar Charitable Hospital Blood Centre", category: "charitable", type: "Grant", district: "mohali", address: "Phase 7, SAS Nagar" }, 70, [
    ...toState(68),
    ["Listed for State Committee", CL, "Listed for the monthly meeting", 55, { meetingDate: exp(-50) }],
    ["Pending Minister Approval", SL, "Recommended subject to BCSU within 2 years", 50, (f) => sMin(f, "State Committee met on the fixed monthly day; quorum present.", "Establish BCSU within 2 years (Annexure-I charitable B.8)"), "Conditional approval"],
  ]);
  make({ org: "Ludhiana Red Cross Hospital Blood Centre", category: "charitable", type: "Grant", district: "ludhiana", address: "Civil Lines, Ludhiana", licenceNo: "PB/BC/2026/118" }, 110, [
    ...toState(108),
    ["Listed for State Committee", CL, "Listed for the monthly meeting", 95, { meetingDate: exp(-90) }],
    ["Pending Minister Approval", SL, "Recommended grant", 90, (f) => sMin(f, "Unanimous recommendation for grant."), "Grant"],
    ["Approved by Minister", HM, "Approved", 84],
    ["NOC Issued", CL, "Written NOC issued; forwarded for licensing to DCGI / CDSCO", 80],
  ]);
  make({ org: "City Care Hospital Blood Centre", category: "private", type: "Grant", district: "amritsar", address: "Lawrence Road, Amritsar", ind: { beds: "40" } }, 120, [
    ["Under District Scrutiny", NO, "Scrutiny opened", 119],
    ["Drugs Inspector Verification", NO, "Documents valid; bed strength below 50 noted", 115, (f) => ({ checklist: validFor(f) })],
    ["District Committee Decision", DI, "Site verified", 110, okIns],
    ["Forwarded to PSBTC", CS, "Only 40 functional beds (Annexure-I A.1 requires 50)", 105, dMin("Committee met; not recommended for want of bed strength."), "Not recommended"],
    ["Listed for State Committee", CL, "Listed", 95, { meetingDate: exp(-90) }],
    ["Pending Minister Approval", SL, "Fails minimum eligibility A.1", 90, (f) => sMin(f, "Rejection recommended: minimum bed strength not met."), "Rejection"],
    ["Approved by Minister", HM, "Approved", 85],
    ["Rejected", CL, "Rejection letter issued", 82],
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
// Drafting edits (checklist ticks, minutes, verification answers) are not ledger events; decisions are recorded when the file moves.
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
