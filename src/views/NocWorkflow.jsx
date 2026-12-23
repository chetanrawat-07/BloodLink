import { useEffect, useState, useSyncExternalStore } from "react";
import QRCode from "qrcode";
import {
  DESKS, DESKS_BY_ROLE, STAGES, STATUSES, INSPECTION_ITEMS, CATEGORIES, NOT_ELIGIBLE, DISTRICTS, SLA_DAYS, TOTAL_DAYS, AMBER_AT, ESCALATE_AFTER,
  NOC_VALID_YEARS, RENEWAL_LEAD_DAYS, GUIDELINES, GUIDELINE_REF, STATE_COMMITTEE, DISTRICT_COMMITTEE, districtName, stageOf, actionsFor, slaOf,
  timePerStage, intervals, visibleTo, inInbox, kpis, getFiles, subscribe, updateFile, addFile, resetNoc, newFile, makeVersion, commitMove, move,
  uploadDoc, blocksOf, verifyLedger, verifyCertificate, findDocByHash, getChain, guidelineBlock, LEDGER_NOTE, docsFor, docIdOf, docRef, eligibility,
} from "../noc.js";
import { sha256 } from "../sha256.js";
import { audit } from "../store.js";
import { useLang } from "../i18n.jsx";
import { Stepper, Tabs, Bars, Empty, fmtDate, exportCSV, printPDF } from "../ui.jsx";
// The three documents the department shared (docs/). Inlined into the single-file build, served as files in dev.
import letterPdf from "../../docs/letter no. 141 guidelines for NoC gor grant _ renewal of blood centre license .pdf?url";
import annex1Pdf from "../../docs/Annexure I Criteria for NOC.pdf?url";
import annex2Pdf from "../../docs/Annexure II Two Tier Committee (1).pdf?url";

const PDF = { letter: letterPdf, annex1: annex1Pdf, annex2: annex2Pdf };
const useFiles = () => useSyncExternalStore(subscribe, getFiles, getFiles);
const d1 = (n) => (n == null ? "—" : n.toFixed(1));
const STATUS_CLS = { "NOC Issued": "ok", "Approved by Minister": "ok", Rejected: "bad", Withdrawn: "neutral", "Suspended / Cancelled": "bad", "Deficiency Raised": "warn", "Renewal Due": "warn" };
const SLA_CLS = { "On time": "ok", "Due soon": "warn", Overdue: "bad", Escalated: "bad", "With applicant": "neutral", "—": "neutral" };
const REC_CLS = { Recommended: "ok", Grant: "ok", "Conditional approval": "warn", "Not recommended": "bad", Rejection: "bad" };
const day = (ts) => new Date(ts).toISOString().slice(0, 10);
const short = (h) => (h ? `${h.slice(0, 10)}…` : "—");
const DISCLAIMER = "This blockchain-backed NOC is tamper-evident proof of the scrutiny and approval record. It is not a licence: the licence is granted by DCGI / CDSCO under the Drugs & Cosmetics Act, 1940, and no proposal is forwarded to them without this written NOC.";

// SHA-256 of bytes: WebCrypto where available (https), otherwise the bundled implementation (plain http).
async function hashBuf(buf) {
  if (globalThis.crypto?.subtle) return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buf)), (b) => b.toString(16).padStart(2, "0")).join("");
  return sha256(new Uint8Array(buf));
}
const hashFile = async (file) => hashBuf(await file.arrayBuffer());
const pdfBlob = async (id) => (await fetch(PDF[id])).blob();

// Opens a guideline PDF at a page. The window opens inside the click so it is not blocked; blob URLs also work for inlined data: URLs.
function openGuideline(id, page) {
  const w = window.open("", "_blank");
  pdfBlob(id).then((b) => { const u = URL.createObjectURL(new Blob([b], { type: "application/pdf" })); if (w) w.location.href = `${u}${page ? `#page=${page}` : ""}`; else location.href = u; });
}
function DocLink({ id, page, children }) {
  return <a href="#" onClick={(e) => { e.preventDefault(); openGuideline(id, page); }}>{children}</a>;
}

export const verifyUrl = (no) => `${location.origin}${location.pathname}#/verify-noc/${encodeURIComponent(no)}`;

function useQR(text) {
  const [src, setSrc] = useState("");
  useEffect(() => { if (text) QRCode.toDataURL(text, { margin: 1, width: 160 }).then(setSrc).catch(() => setSrc("")); }, [text]);
  return src;
}

export default function NocWorkflow({ user, toast }) {
  const { t } = useLang();
  const all = useFiles();
  const desks = DESKS_BY_ROLE[user?.role] || ["senior"];
  const [desk, setDesk] = useState(desks[0]);
  const [tab, setTab] = useState(desk === "senior" ? "mis" : "inbox");
  const [openId, setOpenId] = useState(null);
  const files = all.filter((f) => visibleTo(f, desk, user));
  const clock = Date.now();
  const inbox = files.filter((f) => inInbox(f, desk));
  const cur = files.find((f) => f.id === openId);
  const shown = tab === "inbox" ? inbox : files;

  const tabs = [
    ...(desk !== "senior" ? [["inbox", "My inbox"]] : []),
    ["files", "All files"], ["mis", "Dashboard & MIS"],
    ...(desk === "applicant" ? [["new", "New application"]] : []),
    ["guidelines", "Guidelines & documents"],
    ["verify", "Verify NOC"],
  ];

  return (
    <>
      <div className="panel">
        <div className="panel-head">
          <div className="row-actions">
            <label className="fsel"><span>{t("Acting as")}</span>
              <select value={desk} onChange={(e) => { setDesk(e.target.value); setOpenId(null); setTab(e.target.value === "senior" ? "mis" : "inbox"); }}>
                {desks.map((d) => <option key={d} value={d}>{t(DESKS[d])}</option>)}
              </select>
            </label>
            <Tabs value={tab} onChange={(v) => { setTab(v); setOpenId(null); }} tabs={tabs} />
          </div>
          {user?.role === "super" && <button className="btn sm ghost" onClick={() => { resetNoc(); setOpenId(null); toast(t("NOC demo files reset.")); }}>{t("Reset demo files")}</button>}
        </div>
        <div className="hint">
          {t("Two-Tier Scrutiny (Annexure-II): application → Tier-I District Scrutiny Committee (30 days) → Tier-II State Level NOC Review Committee (60 days) → Health Minister approval → written NOC or rejection (30 days). Whole process within three months.")}{" "}
          <DocLink id="letter">{GUIDELINE_REF}</DocLink> · <DocLink id="annex1">{t("Annexure-I")}</DocLink> · <DocLink id="annex2">{t("Annexure-II")}</DocLink>
        </div>
      </div>

      {tab === "new" && <NewApplication user={user} files={all} toast={toast} onDone={(id) => { setTab("inbox"); setOpenId(id); }} />}
      {tab === "guidelines" && <Guidelines />}
      {tab === "verify" && <div className="panel"><VerifyBox /></div>}
      {tab === "mis" && !cur && <Mis files={files} clock={clock} onOpen={setOpenId} />}

      {(tab === "inbox" || tab === "files") && !cur && (
        <>
          {tab === "inbox" && <InboxKpis files={inbox} desk={desk} clock={clock} />}
          <FileTable files={shown} clock={clock} onOpen={setOpenId} empty={tab === "inbox" ? "Nothing waiting at this desk." : "No files visible to this desk."} />
          {tab === "inbox" && <Notifications files={files} desk={desk} clock={clock} onOpen={setOpenId} />}
        </>
      )}

      {cur && <FileDetail key={cur.id} f={cur} desk={desk} user={user} toast={toast} clock={clock} onClose={() => setOpenId(null)} />}
    </>
  );
}

function InboxKpis({ files, desk, clock }) {
  const { t } = useLang();
  const s = files.map((f) => slaOf(f, clock));
  const bad = s.filter((x) => ["Overdue", "Escalated"].includes(x.flag)).length;
  return (
    <div className="grid cols-4">
      <div className="kpi"><div className="num">{files.length}</div><div className="lbl">{t("In my inbox")} · {t(DESKS[desk])}</div></div>
      <div className="kpi"><div className="num">{s.filter((x) => x.flag === "Due soon").length}</div><div className="lbl">{t("Due soon (≥ {a}% of stage limit)", { a: AMBER_AT * 100 })}</div></div>
      <div className="kpi"><div className="num" style={{ color: bad ? "var(--critical)" : undefined }}>{bad}</div><div className="lbl">{t("Overdue")}</div></div>
      <div className="kpi"><div className="num">{s.filter((x) => x.totalOver).length}</div><div className="lbl">{t("Past the 3-month limit")}</div></div>
    </div>
  );
}

function FileTable({ files, clock, onOpen, empty }) {
  const { t } = useLang();
  return (
    <div className="panel">
      <div className="panel-head">
        <h3>{t("NOC files")}</h3>
        <button className="btn sm" onClick={() => exportCSV("noc-files", ["File no.", "Applicant", "Category", "Type", "District", "Status", "Stage", "Current holder", "Days held", "Stage limit", "Days of 90"], files.map((f) => { const s = slaOf(f, clock); return [f.id, f.org, CATEGORIES[f.category].name, f.type, districtName(f.district), f.status, stageOf(f), f.holder ? DESKS[f.holder] : "–", d1(s.heldDays), s.flag, d1(s.totalDays)]; }))}>{t("Export CSV")}</button>
      </div>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>{t("File no.")}</th><th>{t("Applicant")}</th><th>{t("District")}</th><th>{t("Status")}</th><th>{t("Current holder")}</th><th>{t("Days held")}</th><th>{t("Stage limit")}</th><th>{t("Days of 90")}</th></tr></thead>
        <tbody>
          {files.map((f) => { const s = slaOf(f, clock); return (
            <tr key={f.id} className="clickable" onClick={() => onOpen(f.id)}>
              <td className="mono">{f.id}</td><td>{f.org}<div className="t-meta">{t(CATEGORIES[f.category].name)} · {t(f.type)}</div></td><td>{t(districtName(f.district))}</td>
              <td><span className={`pill ${STATUS_CLS[f.status] || "neutral"}`}>{t(f.status)}</span></td>
              <td>{f.holder ? t(DESKS[f.holder]) : "–"}</td><td className="mono">{STATUSES[f.status].closed ? "–" : d1(s.heldDays)}</td>
              <td><span className={`pill ${SLA_CLS[s.flag]}`}>{t(s.flag)}</span></td>
              <td className="mono" style={{ color: s.totalOver ? "var(--critical)" : undefined }}>{d1(s.totalDays)}</td>
            </tr>); })}
          {files.length === 0 && <tr><td colSpan={8}><Empty>{t(empty)}</Empty></td></tr>}
        </tbody>
      </table></div>
    </div>
  );
}

// Every movement notifies the new holder (SMS, email, in-app); limit breaches alert the holder.
function Notifications({ files, desk, clock, onOpen }) {
  const { t } = useLang();
  const items = [
    ...files.flatMap((f) => f.events.filter((e) => e.toDesk === desk).map((e) => ({ ts: e.ts, id: f.id, text: `${e.action}: ${e.to}`, tone: "info" }))),
    ...files.filter((f) => f.holder === desk).map((f) => ({ f, s: slaOf(f, clock) })).filter(({ s }) => ["Due soon", "Overdue", "Escalated"].includes(s.flag))
      .map(({ f, s }) => ({ ts: clock, id: f.id, text: `${s.flag}: ${d1(s.officerDays)} of ${s.sla} days used at stage ${s.stage}`, tone: s.flag === "Due soon" ? "demo" : "critical" })),
  ].sort((a, b) => b.ts - a.ts).slice(0, 10);
  return (
    <div className="panel">
      <div className="panel-head"><h3>{t("Notifications")}</h3><span className="hint">{t("Sent by SMS, email and in-app (simulated in this prototype)")}</span></div>
      <div className="timeline">
        {items.map((n, i) => (
          <div key={i} className="t-row clickable" onClick={() => onOpen(n.id)}>
            <span className={`badge ${n.tone}`}>{n.tone === "info" ? t("Update") : t("Alert")}</span>
            <div className="t-body"><div className="t-title">{n.id} · {t(n.text)}</div><div className="t-meta">{fmtDate(n.ts)}</div></div>
          </div>
        ))}
        {items.length === 0 && <Empty>{t("No notifications.")}</Empty>}
      </div>
    </div>
  );
}

// Eligibility and performance figures (Annexure-I A and C). Shared by the application and the renewal step.
function Indicators({ f, set }) {
  const { t } = useLang();
  const c = CATEGORIES[f.category];
  const i = f.ind;
  const fld = (k, label, show = true, type = "number") => show && <label key={k}>{t(label)}<input type={type} min="0" value={i[k] || ""} onChange={(e) => set({ ...i, [k]: e.target.value })} /></label>;
  const yn = (k, label, show = true) => show && <label key={k}>{t(label)}<select value={i[k] || ""} onChange={(e) => set({ ...i, [k]: e.target.value })}><option value="">—</option><option value="yes">{t("Yes")}</option><option value="no">{t("No")}</option></select></label>;
  const ren = f.type === "Renewal";
  const bcsu = i.bcsu === "yes";
  return (
    <div className="form-grid">
      {fld("beds", "Functional beds", c.hospital)}
      {fld("occupancy", "Bed occupancy %", c.hospital)}
      {fld("units", ren || f.category === "standalone" ? "Annual collection (units)" : "Projected / annual requirement (units)")}
      {fld("vbd", `Voluntary blood donation % (min ${c.vbd})`)}
      {yn("bcsu", "Blood component separation unit (BCSU)")}
      {fld("compSep", "Component separation %", bcsu)}
      {yn("apheresis", "Apheresis facility")}
      {fld("areaWB", "Area, whole blood (sqm)")}
      {fld("areaComp", "Area, component separation (sqm)", bcsu)}
      {fld("areaAph", "Area, apheresis (sqm)", i.apheresis === "yes")}
      {yn("msw", "MSW and counsellor in position", c.ngo)}
      {fld("orgYears", "Organisation age (years)", c.ngo)}
      {c.ngo && <label>{t("Family-controlled trust / society?")}<select value={i.family || ""} onChange={(e) => set({ ...i, family: e.target.value })}><option value="">—</option><option value="no">{t("No")}</option><option value="yes">{t("Yes")}</option></select></label>}
      {fld("licenceExpiry", "Current licence expiry date", ren, "date")}
      {fld("discardWB", "Discard rate, whole blood %", ren)}
      {fld("discardComp", "Discard rate, components %", ren && bcsu)}
      {yn("tti", "TTI sero-reactivity within national benchmark", ren)}
      {fld("counselling", "Counselling & referral of sero-reactive donors %", ren)}
      {fld("bcsuUtil", "BCSU utilisation %", ren && bcsu)}
      {fld("haemo", "Haemovigilance compliance %", ren)}
      {fld("eraktkosh", "e-RaktKosh reporting & daily stock update %", ren)}
      {fld("eqas", "EQAS / BEQAS participation %", ren)}
      {ren && <label>{t("Pending unresolved complaint / medico-legal case?")}<select value={i.complaints || ""} onChange={(e) => set({ ...i, complaints: e.target.value })}><option value="">—</option><option value="no">{t("No")}</option><option value="yes">{t("Yes")}</option></select></label>}
    </div>
  );
}

function EligibilityTable({ f }) {
  const { t } = useLang();
  const rows = eligibility(f);
  const c = CATEGORIES[f.category];
  const failed = rows.filter((r) => !r.ok).length;
  return (
    <div className="panel">
      <div className="panel-head"><h3>{t("Eligibility check")} · {t(c.name)} · {t(f.type)}</h3>
        <span className={`pill ${failed ? "bad" : "ok"}`}>{failed ? t("{n} criteria not met", { n: failed }) : t("All minimum criteria met")}</span></div>
      <table className="data"><tbody>{rows.map((r) => (
        <tr key={r.label}><td>{t(r.label)}<div className="t-meta"><DocLink id="annex1" page={r.clause.startsWith("C") ? c.renewalPage : c.page}>{t("Annexure-I")} {r.clause}</DocLink></div></td>
          <td className="mono">{r.value}</td><td><span className={`pill ${r.ok ? "ok" : "bad"}`}>{r.ok ? t("Met") : t("Not met")}</span></td></tr>))}
      </tbody></table>
      <p className="t-meta">{t("Computed from the applicant's declared figures; the District Committee verifies them against documents. The figures' hash is recorded on the blockchain with each assessment.")}</p>
    </div>
  );
}

function NewApplication({ user, files, toast, onDone }) {
  const { t } = useLang();
  const [kind, setKind] = useState("private");
  const [nf, setNf] = useState({ org: user?.facility || "", type: "Grant", district: DISTRICTS[0].id, address: "", regNo: "", licenceNo: "", repName: user?.name || "", repDesignation: "", phone: "", email: user?.email || "" });
  const [ind, setInd] = useState({ bcsu: "no", apheresis: "no" });
  const [docs, setDocs] = useState({});
  const blocked = NOT_ELIGIBLE[kind];
  const draft = { ...nf, category: kind, type: CATEGORIES[kind]?.types.includes(nf.type) ? nf.type : "Renewal", ind };
  const field = (k, label, props = {}) => <label {...(props.wide && { style: { gridColumn: "span 2" } })}>{t(label)}<input value={nf[k]} maxLength={props.max || 120} type={props.type || "text"} onChange={(e) => setNf({ ...nf, [k]: e.target.value })} /></label>;
  function submit() {
    const v = Object.fromEntries(Object.entries(nf).map(([k, x]) => [k, x.trim()]));
    if (!v.org || !v.address || !v.regNo) return toast(t("Organisation name, registration number and address are required."));
    if (draft.type === "Renewal" && !v.licenceNo) return toast(t("Enter the existing licence number for a renewal."));
    if (!v.repName || !v.repDesignation) return toast(t("Authorised representative name and designation are required."));
    if (!/^[6-9]\d{9}$/.test(v.phone) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) return toast(t("Enter a valid 10-digit mobile number and email."));
    const missing = docsFor(draft).filter((d) => !d.opt && !docs[d.label]?.length);
    if (missing.length) return toast(t("Upload all mandatory documents ({n} missing).", { n: missing.length }));
    const f = newFile({ ...v, category: kind, type: draft.type, ind, applicantId: user.id, applicantName: user.name, docs }, files);
    addFile(f);
    audit(user, "noc.submitted", `${f.id} (${draft.type}, ${kind}) submitted`);
    toast(t("Submitted. File number {id}. Sent to the {d} District Scrutiny Committee.", { id: f.id, d: t(districtName(f.district)) }));
    onDone(f.id);
  }
  return (
    <>
      <div className="panel">
        <div className="panel-head"><h3>{t("Blood Centre NOC application")}</h3><span className="hint">{t("As per {r}, Annexure-I", { r: GUIDELINE_REF })}</span></div>
        <div className="form-grid">
          <label style={{ gridColumn: "span 2" }}>{t("Applicant type")}<select value={kind} onChange={(e) => setKind(e.target.value)}>
            {Object.entries(CATEGORIES).map(([k, c]) => <option key={k} value={k}>{t(c.name)}</option>)}
            {Object.entries(NOT_ELIGIBLE).map(([k, c]) => <option key={k} value={k}>{t(c.name)}</option>)}
          </select></label>
          {!blocked && <label>{t("NOC for")}<select value={draft.type} onChange={(e) => setNf({ ...nf, type: e.target.value })}>{CATEGORIES[kind].types.map((x) => <option key={x} value={x}>{t(x === "Grant" ? "Grant of licence (new)" : "Renewal of licence")}</option>)}</select></label>}
        </div>
        {blocked && <div className="auth-error" style={{ marginTop: 10 }}>{t(blocked.msg)} (<DocLink id="letter">{t(blocked.ref)}</DocLink>)</div>}
      </div>
      {!blocked && (
        <>
          <div className="panel">
            <div className="panel-head"><h3>{t("Organisation")}</h3></div>
            <div className="form-grid">
              {field("org", "Hospital / blood centre name")}
              {field("regNo", "Registration no. (hospital / trust / society)")}
              {draft.type === "Renewal" && field("licenceNo", "Existing licence no.", { max: 40 })}
              <label>{t("District")}<select value={nf.district} onChange={(e) => setNf({ ...nf, district: e.target.value })}>{DISTRICTS.map((d) => <option key={d.id} value={d.id}>{t(d.name)}</option>)}</select></label>
              {field("address", "Complete address with connectivity", { max: 200, wide: true })}
              {field("repName", "Authorised representative")}
              {field("repDesignation", "Representative designation")}
              {field("phone", "Mobile", { type: "tel", max: 10 })}
              {field("email", "Email", { type: "email" })}
            </div>
          </div>
          <div className="panel">
            <div className="panel-head"><h3>{t("Eligibility and performance figures")}</h3><span className="hint"><DocLink id="annex1" page={CATEGORIES[kind].page}>{t("Annexure-I, section A")}</DocLink>{draft.type === "Renewal" && <> · <DocLink id="annex1" page={CATEGORIES[kind].renewalPage}>{t("performance indicators (last 5 years)")}</DocLink></>}</span></div>
            <Indicators f={draft} set={setInd} />
          </div>
          <EligibilityTable f={draft} />
          <div className="panel">
            <div className="panel-head"><h3>{t("Documentary evidence")}</h3><span className="hint">{t("Each file's SHA-256 hash is recorded on the blockchain; the file stays off-chain.")}</span></div>
            <DocUploads f={draft} docs={docs} only={docsFor(draft).map((d) => d.label)} onUpload={(d, v) => setDocs({ ...docs, [d]: [...(docs[d] || []), makeVersion(docs[d], { ...v, by: user.name })] })} />
            <div className="row-actions"><button className="btn primary sm" onClick={submit}>{t("Submit application")}</button></div>
          </div>
        </>
      )}
    </>
  );
}

// shortcut: stores name, size and SHA-256 only (no bytes) in localStorage; needs encrypted off-chain document storage before go-live.
function DocUploads({ f, docs, only, onUpload }) {
  const { t } = useLang();
  const MAX = 10 * 1024 * 1024;
  const opt = new Set(docsFor(f).filter((d) => d.opt).map((d) => d.label));
  return (
    <div className="table-wrap"><table className="data">
      <tbody>{only.map((d) => (
        <tr key={d}><td>{t(d)}<div className="t-meta"><DocLink id="annex1" page={CATEGORIES[f.category].page}>{t("Annexure-I")} {docRef(f, d)}</DocLink></div></td>
          <td>{(docs[d] || []).length ? <>{docs[d].at(-1).name} (v{docs[d].length}) <span className="mono t-meta">{short(docs[d].at(-1).hash)}</span></> : <span className={`pill ${opt.has(d) ? "neutral" : "warn"}`}>{t(opt.has(d) ? "If applicable" : "Not uploaded")}</span>}</td>
          <td><input type="file" accept=".pdf,.jpg,.jpeg,.png" aria-label={t(d)} onChange={async (e) => {
            const file = e.target.files[0]; e.target.value = "";
            if (!file) return;
            if (file.size > MAX) return alert(t("Each file must be 10 MB or smaller."));
            onUpload(d, { name: file.name, size: file.size, ts: Date.now(), hash: await hashFile(file) });
          }} /></td>
        </tr>))}
      </tbody>
    </table></div>
  );
}

function FileDetail({ f, desk, user, toast, clock, onClose }) {
  const { t } = useLang();
  const [remark, setRemark] = useState("");
  const s = slaOf(f, clock);
  const actions = desk === "senior" ? [] : actionsFor(f, clock).filter((a) => (a.by || f.holder) === desk);
  const patch = (p) => updateFile({ ...f, ...p });
  const dec = f.decision || {};
  const setDec = (tier, p) => patch({ decision: { ...dec, [tier]: { ...dec[tier], ...p } } });
  const stage = stageOf(f);
  const flagged = docsFor(f).map((d) => d.label).filter((d) => ["Invalid", "Missing"].includes(f.checklist[d]?.s));
  const reupload = (d, v) => { uploadDoc(f, d, v, user.name, desk); toast(t("{d}: version recorded on the blockchain.", { d: t(d) })); };

  function act(a) {
    try {
      const next = commitMove(f, move(f, a.to, { desk, by: user.name, remark, rec: a.rec }));
      audit(user, "noc.moved", `${f.id}: ${f.status} → ${a.to}${a.rec ? ` (${a.rec})` : ""} (${DESKS[desk]}): ${remark.trim()}`);
      setRemark("");
      toast(t("{id} → {s}. {h} notified.", { id: f.id, s: t(a.to), h: next.holder ? t(DESKS[next.holder]) : t("Applicant") }));
    } catch (e) { toast(t(e.message)); }
  }

  return (
    <>
      <div className="panel">
        <div className="panel-head">
          <div>
            <h3 className="mono">{f.id}</h3>
            <div className="hint">{f.org} · {t(CATEGORIES[f.category].name)} · {t(f.type)}{f.renewal ? ` ${f.renewal}` : ""} · {t(districtName(f.district))}{f.licenceNo ? ` · ${t("Licence")} ${f.licenceNo}` : ""}</div>
          </div>
          <div className="row-actions">
            <span className={`pill ${STATUS_CLS[f.status] || "neutral"}`}>{t(f.status)}</span>
            <span className={`pill ${SLA_CLS[s.flag]}`}>{t(s.flag)}</span>
            <button className="btn sm ghost" onClick={onClose}>← {t("Back")}</button>
          </div>
        </div>
        <Stepper steps={STAGES} current={STAGES[stage - 1]} />
        <div className="grid cols-4" style={{ marginTop: 14 }}>
          <div className="kpi"><div className="lbl">{t("Current holder")}</div><div className="t-title">{f.holder ? t(DESKS[f.holder]) : t("Closed")}</div><div className="t-meta">{["dno", "ddi", "cs"].includes(f.holder) ? `${t("District Scrutiny Committee")}, ${t(districtName(f.district))}` : f.holder === "applicant" ? f.applicantName : t("PSBTC Headquarters, Chandigarh")}</div></div>
          <div className="kpi"><div className="lbl">{t("Since")}</div><div className="t-title">{fmtDate(s.since)}</div><div className="t-meta">{d1(s.heldDays)} {t("days held")}</div></div>
          <div className="kpi"><div className="lbl">{t("Stage {n} limit", { n: stage })}</div><div className="t-title">{s.sla ? `${d1(s.officerDays)} / ${s.sla} ${t("days")}` : t("No limit set")}</div><div className="t-meta">{t("Annexure-II timelines; amber at {a}%", { a: AMBER_AT * 100 })}</div></div>
          <div className="kpi"><div className="lbl">{t("Overall (NBTC 3-month limit)")}</div><div className="t-title" style={{ color: s.totalOver ? "var(--critical)" : undefined }}>{d1(s.totalDays)} / {TOTAL_DAYS} {t("days")}</div><div className="t-meta">{t("Applicant time excluded")}: {d1(s.applicantDays)} · {t("Deficiency memos")}: {f.queries || 0}/1</div></div>
        </div>
      </div>

      {actions.length > 0 && (
        <div className="panel">
          <div className="panel-head"><h3>{t("Action")} · {t(DESKS[desk])}</h3></div>

          {f.status === "Under District Scrutiny" && <Checklist f={f} patch={patch} />}
          {f.status === "Under District Scrutiny" && f.queries > 0 && <p className="hint">{t("The one-time deficiency memo has already been issued (Annexure-II Tier-I para 3). Remaining deficiencies go to the Committee as they are.")}</p>}
          {f.status === "Deficiency Raised" && <><p className="hint">{t("Deficiency memo (one time only)")}: {flagged.map((d) => `${t(d)} (${t(f.checklist[d].s)}${f.checklist[d].r ? `: ${f.checklist[d].r}` : ""})`).join("; ")}</p><DocUploads f={f} docs={f.docs} only={flagged} onUpload={reupload} /></>}
          {f.status === "Renewal Due" && <><p className="hint">{t("Apply at least six months before licence expiry. Update the last 5 years' figures and upload current documents.")}</p><Indicators f={{ ...f, type: "Renewal" }} set={(ind) => patch({ ind })} /><DocUploads f={{ ...f, type: "Renewal" }} docs={f.docs} only={docsFor({ ...f, type: "Renewal" }).map((d) => d.label)} onUpload={reupload} /></>}
          {f.status === "Drugs Inspector Verification" && <Inspection f={f} patch={patch} />}
          {f.status === "District Committee Decision" && (
            <div className="form-grid">
              <p className="hint" style={{ gridColumn: "span 3" }}>{t(DISTRICT_COMMITTEE)} {t("Check eligibility, VBD performance, MSW / counsellor, complaints and suspensions; for new centres, geographic need and avoidance of clustering.")}</p>
              <label style={{ gridColumn: "span 3" }}>{t("Committee minutes and members' views")}<textarea rows={3} maxLength={2000} value={dec.district?.minutes || ""} onChange={(e) => setDec("district", { minutes: e.target.value })} /></label>
            </div>
          )}
          {f.status === "Forwarded to PSBTC" && (
            <div className="form-grid"><label>{t("State Committee meeting date (fixed monthly day)")}<input type="date" min={day(clock)} value={f.meetingDate || ""} onChange={(e) => patch({ meetingDate: e.target.value })} /></label></div>
          )}
          {f.status === "Listed for State Committee" && (
            <div className="form-grid">
              <p className="hint" style={{ gridColumn: "span 3" }}>{t(STATE_COMMITTEE)} {t("Meeting on {d}.", { d: f.meetingDate })}</p>
              <label style={{ gridColumn: "span 3" }}>{t("State Committee minutes")}<textarea rows={3} maxLength={2000} value={dec.state?.minutes || ""} onChange={(e) => setDec("state", { minutes: e.target.value })} /></label>
              <label style={{ gridColumn: "span 3" }}>{t("Conditions (for conditional approval)")}<input maxLength={300} value={dec.state?.conditions || ""} onChange={(e) => setDec("state", { conditions: e.target.value })} /></label>
            </div>
          )}
          {f.status === "Pending Minister Approval" && <p className="hint">{t("State Committee recommends")}: <b>{t(dec.state?.rec)}</b>{dec.state?.conditions ? ` · ${dec.state.conditions}` : ""}. {t("District Committee")}: {t(dec.district?.rec)}.</p>}
          {f.status === "Approved by Minister" && (
            <div className="form-grid"><label>{t("Licence no. (renewals, or when known)")}<input maxLength={40} value={f.licenceNo || ""} onChange={(e) => patch({ licenceNo: e.target.value })} /></label>
              <p className="hint" style={{ gridColumn: "span 2" }}>{t("Issue within 1 month of the Minister's approval. The approved document versions, the decision and the certificate hash are recorded on the blockchain; the NOC then goes to DCGI / CDSCO with the licence application.")}</p></div>
          )}

          <div className="form-grid" style={{ marginTop: 10 }}>
            <label style={{ gridColumn: "span 3" }}>{t("Remark (required, becomes part of the audit trail)")}<textarea rows={2} maxLength={1000} value={remark} onChange={(e) => setRemark(e.target.value)} /></label>
          </div>
          <div className="row-actions">
            {actions.map((a) => <button key={a.to + a.label} className={`btn sm ${/Reject|Not recommended|Withdraw|Suspend|deficien|Return/i.test(a.label) ? "" : "primary"}`} onClick={() => act(a)}>{t(a.label)}</button>)}
          </div>
        </div>
      )}

      {f.noc && <NocCertificate f={f} />}
      <EligibilityTable f={f} />

      <div className="two-col">
        <div className="panel">
          <div className="panel-head"><h3>{t("Movement timeline")}</h3><span className="hint">{t("Every hop, remark and approval. Append-only.")}</span></div>
          <div className="timeline">
            {[...f.events].reverse().map((e, i, arr) => { const iv = intervals(f, clock)[arr.length - 1 - i]; return (
              <div key={i} className="t-row">
                <span className="t-dot" style={{ background: STATUS_CLS[e.to] === "bad" ? "var(--critical)" : STATUS_CLS[e.to] === "warn" ? "var(--warning)" : "var(--primary)" }} />
                <div className="t-body">
                  <div className="t-title">{t(e.action)} → {t(e.to)}{e.rec && <> <span className={`pill ${REC_CLS[e.rec]}`}>{t(e.rec)}</span></>}</div>
                  <div className="t-meta">{e.by} ({t(DESKS[e.desk])}) → {e.toDesk ? t(DESKS[e.toDesk]) : t("Closed")} · {fmtDate(e.ts)}{e.toDesk ? ` · ${t("held")} ${d1(iv.days)} ${t("days")}` : ""}</div>
                  <div className="t-meta">“{e.remark}”</div>
                  {e.tx?.length > 0 && <div className="t-meta mono">⛓ {e.tx.join(" · ")}</div>}
                </div>
              </div>); })}
          </div>
        </div>
        <div>
          <div className="panel">
            <div className="panel-head"><h3>{t("Time per stage")}</h3><span className="hint"><DocLink id="annex2">{t("Annexure-II timelines")}</DocLink></span></div>
            <table className="data"><thead><tr><th>{t("Stage")}</th><th>{t("Officers")}</th><th>{t("Limit")}</th><th>{t("Applicant")}</th></tr></thead>
              <tbody>{timePerStage(f, clock).map((r) => (
                <tr key={r.stage}><td>{r.stage}. {t(r.name)}</td>
                  <td className="mono" style={{ color: r.sla && r.officer > r.sla ? "var(--critical)" : undefined }}>{r.visited ? d1(r.officer) : "—"}</td>
                  <td className="mono">{r.sla ?? "—"}</td><td className="mono">{r.applicant ? d1(r.applicant) : "—"}</td></tr>))}
              </tbody></table>
          </div>
          {(dec.district?.rec || dec.state?.rec) && (
            <div className="panel">
              <div className="panel-head"><h3>{t("Committee decisions")}</h3></div>
              <table className="data"><tbody>
                {dec.district?.rec && <tr><td>{t("Tier-I District Committee")}<div className="t-meta">{dec.district.minutes}</div></td><td><span className={`pill ${REC_CLS[dec.district.rec]}`}>{t(dec.district.rec)}</span><div className="t-meta">{dec.district.reasons}</div></td></tr>}
                {dec.state?.rec && <tr><td>{t("Tier-II State Committee")} · {f.meetingDate}<div className="t-meta">{dec.state.minutes}</div></td><td><span className={`pill ${REC_CLS[dec.state.rec]}`}>{t(dec.state.rec)}</span><div className="t-meta">{dec.state.reasons}{dec.state.conditions ? ` · ${t("Conditions")}: ${dec.state.conditions}` : ""}</div></td></tr>}
                {dec.minister && <tr><td>{t("Health Minister, Punjab")}</td><td><span className="pill ok">{t("Approved")}</span><div className="t-meta">{fmtDate(dec.minister.at)}</div></td></tr>}
              </tbody></table>
            </div>
          )}
          {Object.keys(f.inspection.items).length > 0 && (
            <div className="panel">
              <div className="panel-head"><h3>{t("Drugs Inspector verification")}</h3></div>
              <table className="data"><tbody>{INSPECTION_ITEMS.map((i) => <tr key={i}><td>{t(i)}</td><td>{f.inspection.items[i] ? <span className={`pill ${f.inspection.items[i] === "Yes" ? "ok" : "bad"}`}>{t(f.inspection.items[i])}</span> : "—"}</td></tr>)}</tbody></table>
              {f.inspection.obs && <p className="t-meta">{f.inspection.obs}</p>}
              {(f.inspection.photos || []).length > 0 && <p className="t-meta">{t("Photos")}: {f.inspection.photos.map((p) => `${p.name} (${fmtDate(p.ts)}${p.geo ? `, ${p.geo}` : ""})`).join("; ")}</p>}
            </div>
          )}
        </div>
      </div>
      <DocumentsPanel f={f} />
      <ChainPanel f={f} />
    </>
  );
}

// Off-chain copy check: hash the file in the browser and compare it with the on-chain hash of each recorded version.
function DocumentsPanel({ f }) {
  const { t } = useLang();
  const [check, setCheck] = useState({});
  async function compare(d, file) {
    if (!file) return;
    const h = await hashFile(file);
    const hit = (f.docs[d] || []).find((v) => v.hash === h);
    const latest = f.docs[d]?.length;
    setCheck({ ...check, [d]: hit ? (hit.v === latest ? { ok: true, msg: `Identical to v${hit.v} (current)` } : { ok: true, msg: `Identical to v${hit.v} (superseded by v${latest})` }) : { ok: false, msg: "Does not match any recorded version: modified or different file" } });
  }
  return (
    <div className="panel">
      <div className="panel-head"><h3>{t("Documentary evidence")}</h3><span className="hint">{t("Annexure-I clause · SHA-256 on-chain, files off-chain")}</span></div>
      <div className="table-wrap"><table className="data"><tbody>{docsFor(f).map(({ label: d }) => { const vs = f.docs[d] || []; return (
        <tr key={d}><td>{t(d)}<div className="t-meta"><DocLink id="annex1" page={CATEGORIES[f.category].page}>{docRef(f, d)}</DocLink>{vs.length ? <span className="mono"> · {docIdOf(f.id, d)}</span> : ""}</div></td>
          <td>{vs.length ? <>{vs.at(-1).name} (v{vs.length})<div className="t-meta mono" title={vs.at(-1).hash}>#{short(vs.at(-1).hash)} ⛓ {vs.at(-1).tx || "—"}</div></> : "—"}</td>
          <td>{f.checklist[d] ? <span className={`pill ${f.checklist[d].s === "Valid" ? "ok" : f.checklist[d].s === "Not applicable" ? "neutral" : "bad"}`}>{t(f.checklist[d].s)}</span> : "—"}</td>
          <td>{vs.length > 0 && <label className="t-meta">{t("Check a copy")}<input type="file" aria-label={t("Check a copy of {d}", { d: t(d) })} onChange={(e) => { compare(d, e.target.files[0]); e.target.value = ""; }} /></label>}
            {check[d] && <div><span className={`pill ${check[d].ok ? "ok" : "bad"}`}>{t(check[d].msg)}</span></div>}</td>
        </tr>); })}
      </tbody></table></div>
    </div>
  );
}

function ChainPanel({ f }) {
  const { t } = useLang();
  const blocks = blocksOf(f.id, useSyncExternalStore(subscribe, getChain, getChain));
  const integrity = verifyLedger();
  return (
    <div className="panel">
      <div className="panel-head"><h3>{t("Blockchain record")} · {blocks.length} {t("transactions")}</h3>
        <span className={`pill ${integrity.ok ? "ok" : "bad"}`}>{integrity.ok ? t("Ledger intact: {n} blocks verified", { n: integrity.count }) : t(integrity.reason)}</span></div>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>#</th><th>{t("Record")}</th><th>{t("Transaction ID")}</th><th>{t("Details")}</th><th>{t("Signed by")}</th><th>{t("Time")}</th></tr></thead>
        <tbody>{[...blocks].reverse().map((b) => (
          <tr key={b.hash}><td className="mono">{b.index}</td><td><span className="badge info">{b.type.replace(/_/g, " ")}</span></td><td className="mono">{b.txId}</td>
            <td className="t-meta">{[b.payload.docId, b.payload.clause, b.payload.version && `v${b.payload.version}`, b.payload.hash && `#${short(b.payload.hash)}`, b.payload.decision, b.payload.from && `${b.payload.from} → ${b.payload.to}`, b.payload.recommendation, b.payload.outcome, b.payload.failed && (b.payload.failed.length ? `${b.payload.failed.length} criteria not met` : "eligible"), b.payload.guideline && `per ${b.payload.guideline}`, b.payload.certId, b.payload.certHash && `#${short(b.payload.certHash)}`].filter(Boolean).join(" · ")}</td>
            <td className="t-meta">{b.payload.signer}<div className="mono">{short(b.payload.signature)}</div></td><td className="t-meta">{fmtDate(b.ts)}</td></tr>))}
        </tbody>
      </table></div>
      <p className="t-meta">{t(LEDGER_NOTE)}</p>
    </div>
  );
}

function Checklist({ f, patch }) {
  const { t } = useLang();
  const set = (d, k, v) => patch({ checklist: { ...f.checklist, [d]: { s: "Valid", r: "", ...f.checklist[d], [k]: v } } });
  return (
    <div className="table-wrap"><table className="data">
      <thead><tr><th>{t("Document (Annexure-I clause)")}</th><th>{t("Uploaded")}</th><th>{t("Result")}</th><th>{t("Remark")}</th></tr></thead>
      <tbody>{docsFor(f).map(({ label: d, opt }) => (
        <tr key={d}><td>{t(d)}<div className="t-meta">{docRef(f, d)}</div></td><td>{(f.docs[d] || []).length ? `${f.docs[d].at(-1).name} (v${f.docs[d].length})` : <span className="pill warn">{t("Not uploaded")}</span>}</td>
          <td><select aria-label={t(d)} value={f.checklist[d]?.s || ""} onChange={(e) => set(d, "s", e.target.value)}><option value="">—</option>{["Valid", "Invalid", "Missing", ...(opt ? ["Not applicable"] : [])].map((x) => <option key={x} value={x}>{t(x)}</option>)}</select></td>
          <td><input aria-label={t("Remark")} maxLength={200} value={f.checklist[d]?.r || ""} onChange={(e) => set(d, "r", e.target.value)} /></td></tr>))}
      </tbody>
    </table></div>
  );
}

function Inspection({ f, patch }) {
  const { t } = useLang();
  const ins = f.inspection;
  const set = (p) => patch({ inspection: { ...ins, ...p } });
  function addPhoto(file) {
    if (!file) return;
    const p = { name: file.name, ts: Date.now() };
    const save = (geo) => set({ photos: [...(ins.photos || []), { ...p, geo }] });
    if (!navigator.geolocation) return save("");
    navigator.geolocation.getCurrentPosition((pos) => save(`${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`), () => save(""), { timeout: 5000 });
  }
  return (
    <>
      <p className="hint">{t("Verification of compliance with the Drugs & Cosmetics Act 1940, Rules 1945 and NBTC norms (Annexure-II Tier-I para 2).")}</p>
      <div className="table-wrap"><table className="data"><tbody>{INSPECTION_ITEMS.map((i) => (
        <tr key={i}><td>{t(i)}</td><td>{["Yes", "No"].map((v) => <label key={v} style={{ marginRight: 10 }}><input type="radio" name={i} checked={ins.items[i] === v} onChange={() => set({ items: { ...ins.items, [i]: v } })} /> {t(v)}</label>)}</td></tr>))}
      </tbody></table></div>
      <div className="form-grid" style={{ marginTop: 10 }}>
        <label style={{ gridColumn: "span 2" }}>{t("Observations")}<textarea rows={2} maxLength={1000} value={ins.obs || ""} onChange={(e) => set({ obs: e.target.value })} /></label>
        <label>{t("Site photo (geo-tagged, time-stamped)")}<input type="file" accept="image/*" capture="environment" onChange={(e) => { addPhoto(e.target.files[0]); e.target.value = ""; }} /></label>
      </div>
      {(ins.photos || []).length > 0 && <p className="t-meta">{ins.photos.length} {t("photo(s) attached")}</p>}
    </>
  );
}

// The department's documents: open each one, and prove the copy served is the one registered on-chain.
function Guidelines() {
  const { t } = useLang();
  const [res, setRes] = useState({});
  useSyncExternalStore(subscribe, getChain, getChain);
  async function check(g) {
    try { const h = await hashBuf(await (await pdfBlob(g.id)).arrayBuffer()); setRes((r) => ({ ...r, [g.id]: h === guidelineBlock(g.id)?.payload.sha256 })); }
    catch { setRes((r) => ({ ...r, [g.id]: false })); }
  }
  return (
    <>
      <div className="panel">
        <div className="panel-head"><h3>{t("Guidelines and criteria from PSBTC")}</h3><span className="hint">{t("Registered on the blockchain; every application records the hashes it was assessed against")}</span></div>
        <div className="table-wrap"><table className="data">
          <thead><tr><th>{t("Document")}</th><th>{t("SHA-256")}</th><th>{t("On-chain")}</th><th /></tr></thead>
          <tbody>{GUIDELINES.map((g) => { const b = guidelineBlock(g.id); return (
            <tr key={g.id}><td><DocLink id={g.id}>{t(g.title)}</DocLink></td><td className="mono t-meta" title={g.sha256}>{short(g.sha256)}</td>
              <td className="mono t-meta">{b ? `#${b.index} · ${b.txId}` : "—"}</td>
              <td><button className="btn sm" onClick={() => check(g)}>{t("Verify copy")}</button>{g.id in res && <div><span className={`pill ${res[g.id] ? "ok" : "bad"}`}>{t(res[g.id] ? "Matches on-chain hash" : "Does not match")}</span></div>}</td></tr>); })}
          </tbody>
        </table></div>
      </div>
      <div className="two-col">
        <div className="panel">
          <div className="panel-head"><h3>{t("Who needs a NOC")}</h3><span className="hint"><DocLink id="letter">{t("Letter para 3")}</DocLink></span></div>
          <table className="data"><tbody>
            {Object.entries(CATEGORIES).map(([k, c]) => <tr key={k}><td>{t(c.name)}</td><td>{c.types.map((x) => t(x)).join(" / ")}</td><td><DocLink id="annex1" page={c.page}>{t("Annexure-I p.{p}", { p: c.page })}</DocLink></td></tr>)}
            {Object.entries(NOT_ELIGIBLE).map(([k, c]) => <tr key={k}><td>{t(c.name)}</td><td colSpan={2}><span className="pill neutral">{t(c.msg)}</span></td></tr>)}
          </tbody></table>
        </div>
        <div className="panel">
          <div className="panel-head"><h3>{t("Two-Tier Scrutiny and timelines")}</h3><span className="hint"><DocLink id="annex2">{t("Annexure-II")}</DocLink></span></div>
          <table className="data"><tbody>
            <tr><td>{t("Tier-I District Scrutiny Committee")}<div className="t-meta">{t(DISTRICT_COMMITTEE)}</div></td><td className="mono">{SLA_DAYS[2]} {t("days")}</td></tr>
            <tr><td>{t("Tier-II State Level NOC Review Committee (meets monthly)")}<div className="t-meta">{t(STATE_COMMITTEE)}</div></td><td className="mono">{SLA_DAYS[3]} {t("days")}</td></tr>
            <tr><td>{t("Health Minister approval, then written NOC / rejection")}</td><td className="mono">{SLA_DAYS[5]} {t("days")}</td></tr>
            <tr><td>{t("Whole process (NBTC D.O. IM11016/08/2025-NBTC/BTS)")}</td><td className="mono">{TOTAL_DAYS} {t("days")}</td></tr>
            <tr><td>{t("Deficiency communicated to the applicant")}</td><td>{t("Only once, within Tier-I")}</td></tr>
            <tr><td>{t("Renewal application")}</td><td>{t("At least {n} days before licence expiry", { n: RENEWAL_LEAD_DAYS })}</td></tr>
          </tbody></table>
          <p className="t-meta">{t("Amber at {a}% of a stage limit; red when crossed; flagged for the Director PSBTC's monthly pendency review {e} days later.", { a: AMBER_AT * 100, e: ESCALATE_AFTER })}</p>
        </div>
      </div>
    </>
  );
}

function NocCertificate({ f }) {
  const { t } = useLang();
  const n = f.noc;
  const qr = useQR(verifyUrl(n.certId));
  const v = verifyCertificate(n.certId);
  const valid = v.status === "Valid";
  function print() {
    const w = window.open("", "_blank");
    if (!w) return;
    const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(n.no)}</title><style>body{font-family:system-ui,sans-serif;margin:40px;color:#2B1114}h1{color:#8B1538;font-size:20px}.box{border:2px solid #8B1538;padding:28px;border-radius:8px}img{float:right}</style></head><body><div class="box">
<img src="${qr}" width="140" alt="QR"><h1>No Objection Certificate – ${esc(n.type)} of Blood Centre licence</h1><p>${esc(n.authority)} · issued under ${esc(n.guideline)}</p>
<p><b>Certificate ID:</b> ${esc(n.certId)} (version ${esc(n.version)}${n.renewalOf ? `, renews ${esc(n.renewalOf)}` : ""})<br><b>NOC no.:</b> ${esc(n.no)}<br><b>Blood centre:</b> ${esc(n.org)} · <b>Registration:</b> ${esc(n.regNo || "—")}<br><b>Category:</b> ${esc(n.category)} · <b>District:</b> ${esc(districtName(n.district))}<br><b>Licence no.:</b> ${esc(n.licenceNo || "To be granted by DCGI / CDSCO")}<br><b>File no.:</b> ${esc(f.id)}</p>
${n.conditions ? `<p><b>Conditions:</b> ${esc(n.conditions)}</p>` : ""}
<p>Scrutinised by the ${esc(districtName(n.district))} District Scrutiny Committee and the State Level NOC Review Committee; approved by the Hon'ble Health Minister, Punjab on ${esc(n.ministerApprovalAt ? fmtDate(n.ministerApprovalAt) : "—")}.</p>
<p><b>Date of issue:</b> ${esc(fmtDate(n.issuedAt))} · <b>Valid till:</b> ${esc(fmtDate(n.validTill))}</p>
<p><b>Blockchain transaction:</b> ${esc(n.tx)}<br><b>Certificate hash (SHA-256):</b> <span style="font-size:10px">${esc(n.certHash)}</span></p>
<p>Digitally signed by ${esc(n.signedBy)}. Scan the QR code to verify authenticity and current status.</p><p style="font-size:11px;color:#6B585B">${esc(DISCLAIMER)}</p></div><script>window.onload=()=>window.print()</script></body></html>`);
    w.document.close();
  }
  return (
    <div className="panel">
      <div className="panel-head"><h3>{t("Written NOC")} · <span className="mono">{n.certId}</span></h3>
        <div className="row-actions"><span className={`pill ${valid ? "ok" : "bad"}`}>{t(v.status)}</span><button className="btn sm" onClick={print}>{t("Download / print PDF")}</button></div></div>
      <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
        {qr && <img src={qr} width={120} height={120} alt={t("QR code to verify this certificate")} />}
        <div className="t-meta">{t("NOC no.")} {n.no} · {t(n.type)}{n.conditions ? ` · ${t("Conditions")}: ${n.conditions}` : ""}<br />{t("Issued")} {fmtDate(n.issuedAt)} · {t("Valid till")} {fmtDate(n.validTill)} · {t("e-signed by")} {n.signedBy}
          <br /><span className="mono">⛓ {n.tx} · #{short(n.certHash)}</span>{(f.certs || []).length > 1 && ` · ${t("Version")} ${n.version} ${t("of")} ${f.certs.length}`}
          <br /><a href={verifyUrl(n.certId)} target="_blank" rel="noreferrer">{verifyUrl(n.certId)}</a>
          <br /><span className="badge demo">{t("Simulated digital signature: DSC / e-Sign integration needed before go-live")}</span></div>
      </div>
      <p className="t-meta">{t(DISCLAIMER)}</p>
    </div>
  );
}

// External verifier: certificate authenticity and status, plus "is this document the one submitted?"
export function VerifyBox({ initial = "" }) {
  const { t } = useLang();
  const [no, setNo] = useState(initial);
  const [doc, setDoc] = useState(null);
  const r = verifyCertificate(no);
  const n = r?.cert;
  async function checkDoc(file) {
    if (!file) return;
    const hash = await hashFile(file);
    setDoc({ name: file.name, hash, hits: findDocByHash(hash) });
  }
  return (
    <>
      <div className="form-grid"><label style={{ gridColumn: "span 2" }}>{t("Certificate ID or NOC number")}<input value={no} maxLength={60} onChange={(e) => setNo(e.target.value)} placeholder="PSBTC-NOC-2026-0047-V1" /></label></div>
      {r?.notFound && <div className="auth-error">{t("No certificate found with this ID.")}</div>}
      {n && (
        <table className="data" style={{ marginTop: 10 }}><tbody>
          <tr><td>{t("Authenticity")}</td><td><span className={`pill ${r.authentic ? "ok" : "bad"}`}>{r.authentic ? t("Authentic: matches the blockchain record") : t("Not authentic: record does not match the blockchain")}</span></td></tr>
          <tr><td>{t("Current status")}</td><td><span className={`pill ${r.status === "Valid" ? "ok" : "bad"}`}>{t(r.status)}</span></td></tr>
          <tr><td>{t("Blood centre")}</td><td>{n.org}{n.regNo ? ` · ${n.regNo}` : ""}<div className="t-meta">{t(n.category)} · {t(n.type)}</div></td></tr>
          <tr><td>{t("Certificate ID")}</td><td className="mono">{n.certId} · {t("NOC no.")} {n.no}</td></tr>
          <tr><td>{t("Issuing authority")}</td><td>{n.authority} · {n.guideline}</td></tr>
          {n.conditions && <tr><td>{t("Conditions")}</td><td>{n.conditions}</td></tr>}
          <tr><td>{t("Licence number")}</td><td>{n.licenceNo || t("To be granted by DCGI / CDSCO")}</td></tr>
          <tr><td>{t("Issue date / validity")}</td><td>{fmtDate(n.issuedAt)} → {fmtDate(n.validTill)}</td></tr>
          <tr><td>{t("Blockchain reference")}</td><td className="mono">tx {r.tx} · {t("block")} #{r.block}<div className="t-meta">#{n.certHash}</div></td></tr>
        </tbody></table>
      )}
      {n && <p className="t-meta">{t(DISCLAIMER)}</p>}
      <div className="form-grid" style={{ marginTop: 14 }}>
        <label style={{ gridColumn: "span 2" }}>{t("Verify a document: is this file identical to the one submitted?")}<input type="file" onChange={(e) => { checkDoc(e.target.files[0]); e.target.value = ""; }} /></label>
      </div>
      {doc && (doc.hits.length
        ? doc.hits.map((b) => <div key={b.txId} className="pill ok" style={{ marginTop: 6 }}>{t("Match")}: {b.payload.docId} · {t(b.payload.category)} v{b.payload.version} · {t("recorded")} {fmtDate(b.ts)} · tx {b.txId}</div>)
        : <div className="auth-error">{t("No match: this file's SHA-256 is not on the blockchain, so it was modified or never submitted.")} <span className="mono">#{short(doc.hash)}</span></div>)}
    </>
  );
}

// Public page opened from the NOC's QR code (no login).
// shortcut: reads this browser's localStorage, so it only verifies NOCs issued on the same device; needs the server API before go-live.
export function NocVerifyPage({ no }) {
  const { t } = useLang();
  return (
    <div style={{ maxWidth: 560, margin: "48px auto", padding: 16 }}>
      <div className="panel">
        <div className="panel-head"><h3>{t("PSBTC Blood Centre NOC verification")}</h3><a className="btn sm ghost" href={location.pathname}>{t("Home")}</a></div>
        <VerifyBox initial={no} />
      </div>
    </div>
  );
}

function Mis({ files, clock, onOpen }) {
  const { t } = useLang();
  const k = kpis(files, clock);
  const pc = (n) => (k.total ? ` (${Math.round((100 * n) / k.total)}%)` : "");
  const register = () => [["File no.", "Applicant", "Category", "Type", "District", "Status", "Stage", "Holder", "Officer days at stage", "Stage limit", "Status vs limit", "Days of 90", "District rec.", "State rec.", "NOC no."],
    files.map((f) => { const s = slaOf(f, clock); return [f.id, f.org, CATEGORIES[f.category].name, f.type, districtName(f.district), f.status, stageOf(f), f.holder ? DESKS[f.holder] : "–", d1(s.officerDays), s.sla ?? "", s.flag, d1(s.totalDays), f.decision?.district?.rec || "", f.decision?.state?.rec || "", f.noc?.no || ""]; })];
  return (
    <>
      <div className="grid cols-5">
        <div className="kpi"><div className="num">{k.total}</div><div className="lbl">{t("Applications received")}</div></div>
        <div className="kpi"><div className="num">{k.approved}</div><div className="lbl">{t("NOC issued")}{pc(k.approved)}</div></div>
        <div className="kpi"><div className="num">{k.rejected}</div><div className="lbl">{t("Rejected")}{pc(k.rejected)}</div></div>
        <div className="kpi"><div className="num">{k.pending}</div><div className="lbl">{t("Pending")}{pc(k.pending)}</div></div>
        <div className="kpi"><div className="num" style={{ color: k.overThreeMonths ? "var(--critical)" : undefined }}>{k.overThreeMonths}</div><div className="lbl">{t("Past the 3-month limit")}</div></div>
      </div>

      <div className="two-col">
        <div className="panel">
          <div className="panel-head"><h3>{t("Stage-wise status (open files)")}</h3></div>
          <Bars rows={STAGES.map((s, i) => ({ label: `${i + 1}. ${t(s)}`, value: k.perStage[i] }))} />
        </div>
        <div className="panel">
          <div className="panel-head"><h3>{t("Desk-wise pendency")}</h3><span className="hint">{t("Oldest first")}</span></div>
          <table className="data"><thead><tr><th>{t("Desk")}</th><th>{t("Files held")}</th><th>{t("Oldest")}</th></tr></thead>
            <tbody>{k.perDesk.map((r) => <tr key={r.desk}><td>{t(DESKS[r.desk])}</td><td className="mono">{r.count}</td><td>{r.oldest ? <a href="#" onClick={(e) => { e.preventDefault(); onOpen(r.oldest.id); }}>{r.oldest.id} · {d1(r.oldest.days)} {t("days")}</a> : "—"}</td></tr>)}</tbody></table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head"><h3>{t("Delayed applications (monthly pendency review at PSBTC HQ)")}</h3><span className="hint">{t("Amber at {a}% of the stage limit; red when crossed; escalated {e} days later", { a: AMBER_AT * 100, e: ESCALATE_AFTER })}</span></div>
        <table className="data"><thead><tr><th>{t("File no.")}</th><th>{t("District")}</th><th>{t("Status")}</th><th>{t("Holder")}</th><th>{t("Used / limit")}</th><th>{t("Flag")}</th></tr></thead>
          <tbody>{k.delayed.map(({ f, s }) => <tr key={f.id} className="clickable" onClick={() => onOpen(f.id)}><td className="mono">{f.id}</td><td>{t(districtName(f.district))}</td><td>{t(f.status)}</td><td>{t(DESKS[f.holder])}</td><td className="mono">{d1(s.officerDays)} / {s.sla}</td><td><span className={`pill ${SLA_CLS[s.flag]}`}>{t(s.flag)}</span></td></tr>)}
            {k.delayed.length === 0 && <tr><td colSpan={6}><Empty>{t("No delayed files.")}</Empty></td></tr>}</tbody></table>
      </div>

      <div className="two-col">
        <div className="panel">
          <div className="panel-head"><h3>{t("District-wise status")}</h3></div>
          <table className="data"><thead><tr><th>{t("District")}</th><th>{t("Received")}</th><th>{t("Pending")}</th><th>{t("NOC issued")}</th><th>{t("Delayed")}</th></tr></thead>
            <tbody>{k.perDistrict.map((d) => <tr key={d.id}><td>{t(d.name)}</td><td className="mono">{d.total}</td><td className="mono">{d.pending}</td><td className="mono">{d.issued}</td><td className="mono" style={{ color: d.delayed ? "var(--critical)" : undefined }}>{d.delayed}</td></tr>)}</tbody></table>
        </div>
        <div className="panel">
          <div className="panel-head"><h3>{t("Category-wise applications")}</h3></div>
          <table className="data"><thead><tr><th>{t("Category")}</th><th>{t("Grant")}</th><th>{t("Renewal")}</th></tr></thead>
            <tbody>{k.perCategory.map((c) => <tr key={c.id}><td>{t(c.name)}</td><td className="mono">{c.grant}</td><td className="mono">{c.renewal}</td></tr>)}</tbody></table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head"><h3>{t("Time spent at each stage")}</h3><span className="hint">{t("Officer days, all files")}</span></div>
        <table className="data"><thead><tr><th>{t("Stage")}</th><th>{t("Avg")}</th><th>{t("Max")}</th><th>{t("Limit")}</th></tr></thead>
          <tbody>{k.stageTimes.map((r, i) => <tr key={i}><td>{i + 1}. {t(r.name)}</td><td className="mono">{d1(r.avg)}</td><td className="mono" style={{ color: r.sla && r.max > r.sla ? "var(--critical)" : undefined }}>{d1(r.max)}</td><td className="mono">{r.sla ?? "—"}</td></tr>)}</tbody></table>
      </div>

      <div className="panel">
        <div className="panel-head"><h3>{t("NOCs issued")}: {k.issued}</h3>
          <div className="row-actions">
            <button className="btn sm" onClick={() => { const [c, r] = register(); exportCSV("psbtc-noc-register", c, r, [`Generated ${fmtDate(clock)}`, `As per ${GUIDELINE_REF}`]); }}>{t("Export Excel (CSV)")}</button>
            <button className="btn sm" onClick={() => { const [c, r] = register(); printPDF("PSBTC Blood Centre NOC – register", [`Generated ${fmtDate(clock)}`, `As per ${GUIDELINE_REF}`], c, r, ["Stage limits from Annexure-II; time with the applicant is not counted against officers."]); }}>{t("Export PDF")}</button>
          </div></div>
        <div className="t-meta">{t("Renewal due within 6 months")}: {k.expiring.length ? k.expiring.map((f) => f.noc.no).join(", ") : t("none")} · {t("NOC validity assumed {n} years (not fixed in the guidelines)", { n: NOC_VALID_YEARS })}</div>
      </div>
    </>
  );
}
