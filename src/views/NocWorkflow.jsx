import { useEffect, useState, useSyncExternalStore } from "react";
import QRCode from "qrcode";
import {
  DESKS, DESKS_BY_ROLE, STAGES, STATUSES, DOCS, INSPECTION_ITEMS, MEMBER_ROLES, CATEGORIES, DISTRICTS, SLA_DAYS, AMBER_AT, ESCALATE_AFTER,
  NOC_VALID_YEARS, districtName, stageOf, actionsFor, move, slaOf, timePerStage, intervals, visibleTo, inInbox, kpis, getFiles, subscribe,
  updateFile, addFile, resetNoc, newFile, OPTIONAL_DOCS, MANDATORY_DOCS, makeVersion, commitMove, uploadDoc, blocksOf, verifyLedger,
  verifyCertificate, findDocByHash, getChain, LEDGER_NOTE,
} from "../noc.js";
import { sha256 } from "../sha256.js";
import { audit } from "../store.js";
import { useLang } from "../i18n.jsx";
import { Stepper, Tabs, Bars, Empty, fmtDate, exportCSV, printPDF } from "../ui.jsx";

const useFiles = () => useSyncExternalStore(subscribe, getFiles, getFiles);
const d1 = (n) => (n == null ? "—" : n.toFixed(1));
const STATUS_CLS = { "NOC Issued": "ok", Rejected: "bad", Withdrawn: "neutral", "Suspended / Cancelled": "bad", "Deficiency Raised": "warn", "Sent Back": "warn", "Renewal Due": "warn", "Committee Not Recommended": "bad" };
const SLA_CLS = { "On time": "ok", "Due soon": "warn", Overdue: "bad", Escalated: "bad", "With applicant": "neutral", "—": "neutral" };
const day = (ts) => new Date(ts).toISOString().slice(0, 10);
const short = (h) => (h ? `${h.slice(0, 10)}…` : "—");
const DISCLAIMER = "This blockchain-backed certificate is tamper-evident proof of the registration, verification and approval record. It does not by itself grant permission to operate: the statutory licence is issued by the competent government authority.";

// SHA-256 of a file's bytes: WebCrypto where available (https), otherwise the bundled implementation (plain http).
async function hashFile(file) {
  const buf = await file.arrayBuffer();
  if (globalThis.crypto?.subtle) return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buf)), (b) => b.toString(16).padStart(2, "0")).join("");
  return sha256(new Uint8Array(buf));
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
        <div className="hint">{t("Workflow: ONDLS application → document checklist → District-Level Committee → verification and physical inspection → committee recommendation → NOC file processing → final approval and digital NOC.")}</div>
      </div>

      {tab === "new" && <NewApplication user={user} files={all} toast={toast} onDone={(id) => { setTab("inbox"); setOpenId(id); }} />}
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
  const today = s.filter((x) => x.sla && x.officerDays >= x.sla - 1 && x.officerDays <= x.sla).length;
  return (
    <div className="grid cols-4">
      <div className="kpi"><div className="num">{files.length}</div><div className="lbl">{t("In my inbox")} · {t(DESKS[desk])}</div></div>
      <div className="kpi"><div className="num">{today}</div><div className="lbl">{t("Due within a working day")}</div></div>
      <div className="kpi"><div className="num" style={{ color: s.some((x) => ["Overdue", "Escalated"].includes(x.flag)) ? "var(--critical)" : undefined }}>{s.filter((x) => ["Overdue", "Escalated"].includes(x.flag)).length}</div><div className="lbl">{t("Overdue")}</div></div>
      <div className="kpi"><div className="num">{files.filter((f) => f.status === "Sent Back").length}</div><div className="lbl">{t("Sent back")}</div></div>
    </div>
  );
}

function FileTable({ files, clock, onOpen, empty }) {
  const { t } = useLang();
  return (
    <div className="panel">
      <div className="panel-head">
        <h3>{t("NOC files")}</h3>
        <button className="btn sm" onClick={() => exportCSV("noc-files", ["File no.", "ONDLS no.", "Applicant", "Category", "District", "Status", "Stage", "Current holder", "Days held", "SLA"], files.map((f) => { const s = slaOf(f, clock); return [f.id, f.ondls, f.org, f.category, districtName(f.district), f.status, stageOf(f), f.holder ? DESKS[f.holder] : "–", d1(s.heldDays), s.flag]; }))}>{t("Export CSV")}</button>
      </div>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>{t("File no.")}</th><th>{t("Applicant")}</th><th>{t("District")}</th><th>{t("Status")}</th><th>{t("Current holder")}</th><th>{t("Days held")}</th><th>{t("SLA")}</th></tr></thead>
        <tbody>
          {files.map((f) => { const s = slaOf(f, clock); return (
            <tr key={f.id} className="clickable" onClick={() => onOpen(f.id)}>
              <td className="mono">{f.id}</td><td>{f.org}<div className="t-meta">{t(f.category)} · {f.ondls}</div></td><td>{t(districtName(f.district))}</td>
              <td><span className={`pill ${STATUS_CLS[f.status] || "neutral"}`}>{t(f.status)}</span></td>
              <td>{f.holder ? t(DESKS[f.holder]) : "–"}</td><td className="mono">{STATUSES[f.status].closed ? "–" : d1(s.heldDays)}</td>
              <td><span className={`pill ${SLA_CLS[s.flag]}`}>{t(s.flag)}</span></td>
            </tr>); })}
          {files.length === 0 && <tr><td colSpan={7}><Empty>{t(empty)}</Empty></td></tr>}
        </tbody>
      </table></div>
    </div>
  );
}

// Every movement notifies the new holder (SMS, email, in-app); SLA breaches alert the holder.
function Notifications({ files, desk, clock, onOpen }) {
  const { t } = useLang();
  const items = [
    ...files.flatMap((f) => f.events.filter((e) => e.toDesk === desk).map((e) => ({ ts: e.ts, id: f.id, text: `${e.action}: ${e.to}`, tone: "info" }))),
    ...files.filter((f) => f.holder === desk).map((f) => ({ f, s: slaOf(f, clock) })).filter(({ s }) => ["Due soon", "Overdue", "Escalated"].includes(s.flag))
      .map(({ f, s }) => ({ ts: clock, id: f.id, text: `${s.flag}: ${d1(s.officerDays)} of ${s.sla} working days used at stage ${s.stage}`, tone: s.flag === "Due soon" ? "demo" : "critical" })),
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

function NewApplication({ user, files, toast, onDone }) {
  const { t } = useLang();
  const [nf, setNf] = useState({ ondls: "", org: user?.facility || "", category: CATEGORIES[0], district: DISTRICTS[0].id, address: "", regNo: "", existingLicence: "", repName: user?.name || "", repDesignation: "", phone: "", email: user?.email || "" });
  const [docs, setDocs] = useState({});
  const field = (k, label, props = {}) => <label {...(props.wide && { style: { gridColumn: "span 2" } })}>{t(label)}<input value={nf[k]} maxLength={props.max || 120} type={props.type || "text"} onChange={(e) => setNf({ ...nf, [k]: e.target.value })} /></label>;
  function submit() {
    const v = Object.fromEntries(Object.entries(nf).map(([k, x]) => [k, x.trim()]));
    if (!/^[A-Za-z0-9-/]{5,}$/.test(v.ondls)) return toast(t("Enter the licence application (ONDLS) reference number."));
    if (!v.org || !v.address || !v.regNo) return toast(t("Organisation name, registration number and registered address are required."));
    if (!v.repName || !v.repDesignation) return toast(t("Authorised representative name and designation are required."));
    if (!/^[6-9]\d{9}$/.test(v.phone) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) return toast(t("Enter a valid 10-digit mobile number and email."));
    const f = newFile({ ...v, applicantId: user.id, applicantName: user.name, docs }, files);
    addFile(f);
    audit(user, "noc.submitted", `${f.id} (ONDLS ${f.ondls}) submitted`);
    toast(t("Submitted. File number {id}. SMS and email sent.", { id: f.id }));
    onDone(f.id);
  }
  return (
    <div className="panel">
      <div className="panel-head"><h3>{t("Blood Bank NOC application")}</h3><span className="hint">{t("Apply on ONDLS first, then enter its application number here (ONDLS Option B until API access is granted).")}</span></div>
      <div className="form-grid">
        {field("org", "Organisation name")}
        {field("regNo", "Organisation registration no. (trust / society / company)")}
        {field("ondls", "Licence application / ONDLS reference no.", { max: 40 })}
        {field("existingLicence", "Existing licence no. (Form 28-C), if any", { max: 40 })}
        <label>{t("Blood bank category")}<select value={nf.category} onChange={(e) => setNf({ ...nf, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select></label>
        <label>{t("District")}<select value={nf.district} onChange={(e) => setNf({ ...nf, district: e.target.value })}>{DISTRICTS.map((d) => <option key={d.id} value={d.id}>{t(d.name)}</option>)}</select></label>
        {field("address", "Registered address", { max: 200, wide: true })}
        {field("repName", "Authorised representative")}
        {field("repDesignation", "Representative designation")}
        {field("phone", "Mobile", { type: "tel", max: 10 })}
        {field("email", "Email", { type: "email" })}
      </div>
      <h4 style={{ margin: "14px 0 6px" }}>{t("Documents")}</h4>
      <p className="hint">{t("Each file's SHA-256 hash is recorded on the blockchain when you submit; the file itself stays off-chain.")}</p>
      <DocUploads docs={docs} only={DOCS} onUpload={(d, v) => setDocs({ ...docs, [d]: [...(docs[d] || []), makeVersion(docs[d], { ...v, by: user.name })] })} />
      <div className="row-actions"><button className="btn primary sm" onClick={submit}>{t("Submit application")}</button></div>
    </div>
  );
}

// shortcut: stores name, size and SHA-256 only (no bytes) in localStorage; needs encrypted off-chain document storage before go-live.
function DocUploads({ docs, only, onUpload }) {
  const { t } = useLang();
  const MAX = 10 * 1024 * 1024;
  return (
    <div className="table-wrap"><table className="data">
      <tbody>{only.map((d) => (
        <tr key={d}><td>{t(d)}</td>
          <td>{(docs[d] || []).length ? <>{docs[d].at(-1).name} (v{docs[d].length}) <span className="mono t-meta">{short(docs[d].at(-1).hash)}</span></> : <span className={`pill ${OPTIONAL_DOCS.includes(d) ? "neutral" : "warn"}`}>{t(OPTIONAL_DOCS.includes(d) ? "Optional" : "Not uploaded")}</span>}</td>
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
  const canEdit = actions.length > 0;
  const patch = (p) => updateFile({ ...f, ...p });
  const stage = stageOf(f);
  const flagged = DOCS.filter((d) => ["Invalid", "Missing"].includes(f.checklist[d]?.s));
  const reupload = (d, v) => { uploadDoc(f, d, v, user.name, desk); toast(t("{d}: version recorded on the blockchain.", { d: t(d) })); };

  function act(a) {
    try {
      const next = commitMove(f, move(f, a.to, { desk, by: user.name, remark }));
      audit(user, "noc.moved", `${f.id}: ${f.status} → ${a.to} (${DESKS[desk]}): ${remark.trim()}`);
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
            <div className="hint">{f.org} · {t(f.category)} · {t(districtName(f.district))} · ONDLS {f.ondls}{f.renewal ? ` · ${t("Renewal")} ${f.renewal}` : ""}</div>
          </div>
          <div className="row-actions">
            <span className={`pill ${STATUS_CLS[f.status] || "neutral"}`}>{t(f.status)}</span>
            <span className={`pill ${SLA_CLS[s.flag]}`}>{t(s.flag)}</span>
            <button className="btn sm ghost" onClick={onClose}>← {t("Back")}</button>
          </div>
        </div>
        <Stepper steps={STAGES} current={STAGES[stage - 1]} />
        <div className="grid cols-4" style={{ marginTop: 14 }}>
          <div className="kpi"><div className="lbl">{t("Current holder")}</div><div className="t-title">{f.holder ? t(DESKS[f.holder]) : t("Closed")}</div><div className="t-meta">{f.holder === "convener" || f.holder === "member" ? `${t("District Committee")} ${t(districtName(f.district))}` : f.holder === "applicant" ? f.applicantName : t("State Blood Bank cell")}</div></div>
          <div className="kpi"><div className="lbl">{t("Since")}</div><div className="t-title">{fmtDate(s.since)}</div><div className="t-meta">{d1(s.heldDays)} {t("working days held")}</div></div>
          <div className="kpi"><div className="lbl">{t("Stage {n} SLA", { n: stage })}</div><div className="t-title">{s.sla ? `${d1(s.officerDays)} / ${s.sla} ${t("working days")}` : "—"}</div><div className="t-meta">{t("Amber at {a}%, escalated {e} days after SLA", { a: AMBER_AT * 100, e: ESCALATE_AFTER })}</div></div>
          <div className="kpi"><div className="lbl">{t("With applicant (not counted)")}</div><div className="t-title">{d1(s.applicantDays)} {t("working days")}</div><div className="t-meta">{t("Deficiency queries")}: {f.queries || 0}</div></div>
        </div>
      </div>

      {canEdit && (
        <div className="panel">
          <div className="panel-head"><h3>{t("Action")} · {t(DESKS[desk])}</h3></div>

          {f.status === "Under Document Check" && <Checklist f={f} patch={patch} />}
          {(f.status === "Deficiency Raised" && f.defStage === 2) && <><p className="hint">{t("Deficiency memo")}: {flagged.map((d) => `${t(d)} (${t(f.checklist[d].s)}${f.checklist[d].r ? `: ${f.checklist[d].r}` : ""})`).join("; ")}</p><DocUploads docs={f.docs} only={flagged} onUpload={reupload} /></>}
          {(f.status === "Deficiency Raised" && f.defStage === 4) && <p className="hint">{t("Inspection deficiency")}: {INSPECTION_ITEMS.filter((i) => f.inspection.items[i] === "No").map((i) => t(i)).join("; ")}. {f.inspection.obs} — {t("describe compliance in the remark; re-inspection follows.")}</p>}
          {f.status === "Renewal Due" && <><p className="hint">{t("Upload current versions of the documents for renewal.")}</p><DocUploads docs={f.docs} only={DOCS} onUpload={reupload} /></>}
          {f.status === "With District Committee" && (
            <div className="form-grid">
              <fieldset style={{ gridColumn: "span 2", border: 0, padding: 0 }}><legend className="t-meta">{t("Assign committee members")}</legend>
                {MEMBER_ROLES.map((m) => <label key={m} style={{ marginRight: 12 }}><input type="checkbox" checked={f.members.includes(m)} onChange={(e) => patch({ members: e.target.checked ? [...f.members, m] : f.members.filter((x) => x !== m) })} /> {t(m)}</label>)}
              </fieldset>
              <label>{t("Inspection date")}<input type="date" min={day(clock)} value={f.inspectionDate} onChange={(e) => patch({ inspectionDate: e.target.value })} /></label>
            </div>
          )}
          {f.status === "Resubmitted" && f.defStage === 4 && <div className="form-grid"><label>{t("Re-inspection date")}<input type="date" min={day(clock)} value={f.inspectionDate} onChange={(e) => patch({ inspectionDate: e.target.value })} /></label></div>}
          {f.status === "Inspection Scheduled" && <Inspection f={f} patch={patch} />}
          {f.status === "Inspection Completed" && (
            <div className="form-grid"><label style={{ gridColumn: "span 3" }}>{t("Meeting minutes and members' approval")}<textarea rows={3} maxLength={2000} value={f.recommendation.minutes || ""} onChange={(e) => patch({ recommendation: { ...f.recommendation, minutes: e.target.value } })} /></label>
              <label style={{ gridColumn: "span 3" }}>{t("Conditions (if recommending with conditions)")}<input maxLength={300} value={f.recommendation.conditions || ""} onChange={(e) => patch({ recommendation: { ...f.recommendation, conditions: e.target.value } })} /></label></div>
          )}
          {f.status === "Pending Final Approval" && (
            <div className="form-grid"><label>{t("Licence no. as issued by the authority (if issued)")}<input maxLength={40} value={f.licenceNo || ""} onChange={(e) => patch({ licenceNo: e.target.value })} /></label>
              <p className="hint" style={{ gridColumn: "span 2" }}>{t("On approval the approved document versions, the decision and the certificate hash are recorded on the blockchain.")}</p></div>
          )}
          {f.status === "Under NOC Processing" && f.holder === "da" && (
            <div className="form-grid"><label style={{ gridColumn: "span 3" }}>{t("Draft NOC (from template)")}<textarea rows={3} maxLength={2000} value={f.draft || ""} placeholder={`No Objection Certificate is granted to ${f.org}, ${f.address}, for a ${f.category} blood centre, valid ${NOC_VALID_YEARS} years, subject to licence under the Drugs & Cosmetics Act 1940.`} onChange={(e) => patch({ draft: e.target.value })} /></label></div>
          )}

          <div className="form-grid" style={{ marginTop: 10 }}>
            <label style={{ gridColumn: "span 3" }}>{t("Remark (required, becomes part of the audit trail)")}<textarea rows={2} maxLength={1000} value={remark} onChange={(e) => setRemark(e.target.value)} /></label>
          </div>
          <div className="row-actions">
            {actions.map((a) => <button key={a.to + a.label} className={`btn sm ${/Reject|Not recommended|Withdraw|Suspend|deficiency/i.test(a.label) ? "" : "primary"}`} onClick={() => act(a)}>{t(a.label)}</button>)}
          </div>
        </div>
      )}

      {f.noc && <NocCertificate f={f} />}

      <div className="two-col">
        <div className="panel">
          <div className="panel-head"><h3>{t("Movement timeline")}</h3><span className="hint">{t("Every hop, remark and approval. Append-only.")}</span></div>
          <div className="timeline">
            {[...f.events].reverse().map((e, i, arr) => { const iv = intervals(f, clock)[arr.length - 1 - i]; return (
              <div key={i} className="t-row">
                <span className="t-dot" style={{ background: STATUS_CLS[e.to] === "bad" ? "var(--critical)" : STATUS_CLS[e.to] === "warn" ? "var(--warning)" : "var(--primary)" }} />
                <div className="t-body">
                  <div className="t-title">{t(e.action)} → {t(e.to)}</div>
                  <div className="t-meta">{e.by} ({t(DESKS[e.desk])}) → {e.toDesk ? t(DESKS[e.toDesk]) : t("Closed")} · {fmtDate(e.ts)}{e.toDesk ? ` · ${t("held")} ${d1(iv.days)} ${t("wd")}` : ""}</div>
                  <div className="t-meta">“{e.remark}”</div>
                  {e.tx?.length > 0 && <div className="t-meta mono">⛓ {e.tx.join(" · ")}</div>}
                </div>
              </div>); })}
          </div>
        </div>
        <div>
          <div className="panel">
            <div className="panel-head"><h3>{t("Time per stage")}</h3><span className="hint">{t("Working days; SLA days are placeholders")}</span></div>
            <table className="data"><thead><tr><th>{t("Stage")}</th><th>{t("Officers")}</th><th>{t("SLA")}</th><th>{t("Applicant")}</th></tr></thead>
              <tbody>{timePerStage(f, clock).map((r) => (
                <tr key={r.stage}><td>{r.stage}. {t(r.name)}</td>
                  <td className="mono" style={{ color: r.sla && r.officer > r.sla ? "var(--critical)" : undefined }}>{r.visited ? d1(r.officer) : "—"}</td>
                  <td className="mono">{r.sla ?? "—"}</td><td className="mono">{r.applicant ? d1(r.applicant) : "—"}</td></tr>))}
              </tbody></table>
          </div>
          <DocumentsPanel f={f} />
          {Object.keys(f.inspection.items).length > 0 && (
            <div className="panel">
              <div className="panel-head"><h3>{t("Inspection report")}</h3><span className="hint">{f.members.map((m) => t(m)).join(", ")} · {f.inspectionDate}</span></div>
              <table className="data"><tbody>{INSPECTION_ITEMS.map((i) => <tr key={i}><td>{t(i)}</td><td>{f.inspection.items[i] ? <span className={`pill ${f.inspection.items[i] === "Yes" ? "ok" : "bad"}`}>{t(f.inspection.items[i])}</span> : "—"}</td></tr>)}</tbody></table>
              {f.inspection.obs && <p className="t-meta">{f.inspection.obs}</p>}
              {(f.inspection.photos || []).length > 0 && <p className="t-meta">{t("Photos")}: {f.inspection.photos.map((p) => `${p.name} (${fmtDate(p.ts)}${p.geo ? `, ${p.geo}` : ""})`).join("; ")}</p>}
            </div>
          )}
          {f.recommendation.kind && (
            <div className="panel">
              <div className="panel-head"><h3>{t("Committee recommendation")}</h3><span className={`pill ${f.recommendation.kind === "Committee Recommended" ? "ok" : "bad"}`}>{t(f.recommendation.kind)}</span></div>
              <p className="t-meta">{f.recommendation.reasons}{f.recommendation.conditions ? ` · ${t("Conditions")}: ${f.recommendation.conditions}` : ""}</p>
              <p className="t-meta">{t("Minutes")}: {f.recommendation.minutes}</p>
            </div>
          )}
        </div>
      </div>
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
      <div className="panel-head"><h3>{t("Documents")}</h3><span className="hint">{t("SHA-256 on-chain, files off-chain")}</span></div>
      <table className="data"><tbody>{DOCS.map((d) => { const vs = f.docs[d] || []; return (
        <tr key={d}><td>{t(d)}<div className="t-meta mono">{vs.length ? `${f.id}/D${DOCS.indexOf(d) + 1}` : ""}</div></td>
          <td>{vs.length ? <>{vs.at(-1).name} (v{vs.length})<div className="t-meta mono" title={vs.at(-1).hash}>#{short(vs.at(-1).hash)} ⛓ {vs.at(-1).tx || "—"}</div></> : "—"}</td>
          <td>{f.checklist[d] ? <span className={`pill ${f.checklist[d].s === "Valid" ? "ok" : f.checklist[d].s === "Not applicable" ? "neutral" : "bad"}`}>{t(f.checklist[d].s)}</span> : "—"}</td>
          <td>{vs.length > 0 && <label className="t-meta">{t("Check a copy")}<input type="file" aria-label={t("Check a copy of {d}", { d: t(d) })} onChange={(e) => { compare(d, e.target.files[0]); e.target.value = ""; }} /></label>}
            {check[d] && <div><span className={`pill ${check[d].ok ? "ok" : "bad"}`}>{t(check[d].msg)}</span></div>}</td>
        </tr>); })}
      </tbody></table>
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
            <td className="t-meta">{[b.payload.docId, b.payload.version && `v${b.payload.version}`, b.payload.hash && `#${short(b.payload.hash)}`, b.payload.decision, b.payload.from && `${b.payload.from} → ${b.payload.to}`, b.payload.outcome, b.payload.certId, b.payload.certHash && `#${short(b.payload.certHash)}`].filter(Boolean).join(" · ")}</td>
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
      <thead><tr><th>{t("Document")}</th><th>{t("Uploaded")}</th><th>{t("Result")}</th><th>{t("Remark")}</th></tr></thead>
      <tbody>{DOCS.map((d) => (
        <tr key={d}><td>{t(d)}</td><td>{(f.docs[d] || []).length ? `${f.docs[d].at(-1).name} (v${f.docs[d].length})` : <span className="pill warn">{t("Not uploaded")}</span>}</td>
          <td><select aria-label={t(d)} value={f.checklist[d]?.s || ""} onChange={(e) => set(d, "s", e.target.value)}><option value="">—</option>{["Valid", "Invalid", "Missing", ...(OPTIONAL_DOCS.includes(d) ? ["Not applicable"] : [])].map((x) => <option key={x} value={x}>{t(x)}</option>)}</select></td>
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
      <p className="hint">{t("Inspection on {d} by {m}. Checklist per Drugs & Cosmetics Rules requirements.", { d: f.inspectionDate, m: f.members.map((m) => t(m)).join(", ") })}</p>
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
<img src="${qr}" width="140" alt="QR"><h1>No Objection Certificate – Blood Centre</h1><p>Blockchain-backed verification certificate · Blood Link</p>
<p><b>Certificate ID:</b> ${esc(n.certId)} (version ${esc(n.version)}${n.renewalOf ? `, renews ${esc(n.renewalOf)}` : ""})<br><b>NOC no.:</b> ${esc(n.no)}<br><b>Blood bank:</b> ${esc(n.org)} · <b>Registration:</b> ${esc(n.regNo || "—")}<br><b>Category:</b> ${esc(n.category)} · <b>District:</b> ${esc(districtName(n.district))}<br><b>Licence no.:</b> ${esc(n.licenceNo || "Not yet issued")}<br><b>File no.:</b> ${esc(f.id)} · <b>ONDLS:</b> ${esc(f.ondls)}</p>
<p>${esc(f.draft || "")}</p><p><b>Issuing authority:</b> ${esc(n.authority)}<br><b>Date of approval:</b> ${esc(fmtDate(n.issuedAt))} · <b>Valid till:</b> ${esc(fmtDate(n.validTill))}</p>
<p><b>Blockchain transaction:</b> ${esc(n.tx)}<br><b>Certificate hash (SHA-256):</b> <span style="font-size:10px">${esc(n.certHash)}</span></p>
<p>Digitally signed by ${esc(n.signedBy)}. Scan the QR code to verify authenticity and current status.</p><p style="font-size:11px;color:#6B585B">${esc(DISCLAIMER)}</p></div><script>window.onload=()=>window.print()</script></body></html>`);
    w.document.close();
  }
  return (
    <div className="panel">
      <div className="panel-head"><h3>{t("Digital NOC certificate")} · <span className="mono">{n.certId}</span></h3>
        <div className="row-actions"><span className={`pill ${valid ? "ok" : "bad"}`}>{t(v.status)}</span><button className="btn sm" onClick={print}>{t("Download / print PDF")}</button></div></div>
      <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
        {qr && <img src={qr} width={120} height={120} alt={t("QR code to verify this certificate")} />}
        <div className="t-meta">{t("NOC no.")} {n.no} · {t("Licence no.")} {n.licenceNo || t("Not yet issued")}<br />{t("Issued")} {fmtDate(n.issuedAt)} · {t("Valid till")} {fmtDate(n.validTill)} · {t("e-signed by")} {n.signedBy}
          <br /><span className="mono">⛓ {n.tx} · #{short(n.certHash)}</span>{(f.certs || []).length > 1 && ` · ${t("Version")} ${n.version} ${t("of")} ${f.certs.length}`}
          <br /><a href={verifyUrl(n.certId)} target="_blank" rel="noreferrer">{verifyUrl(n.certId)}</a>
          <br /><span className="badge demo">{t("Simulated digital signature: PKI / DSC integration needed before go-live")}</span></div>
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
      <div className="form-grid"><label style={{ gridColumn: "span 2" }}>{t("Certificate ID or NOC number")}<input value={no} maxLength={60} onChange={(e) => setNo(e.target.value)} placeholder="BL-CERT-2026-0047-V1" /></label></div>
      {r?.notFound && <div className="auth-error">{t("No certificate found with this ID.")}</div>}
      {n && (
        <table className="data" style={{ marginTop: 10 }}><tbody>
          <tr><td>{t("Authenticity")}</td><td><span className={`pill ${r.authentic ? "ok" : "bad"}`}>{r.authentic ? t("Authentic: matches the blockchain record") : t("Not authentic: record does not match the blockchain")}</span></td></tr>
          <tr><td>{t("Current status")}</td><td><span className={`pill ${r.status === "Valid" ? "ok" : "bad"}`}>{t(r.status)}</span></td></tr>
          <tr><td>{t("Blood bank")}</td><td>{n.org}{n.regNo ? ` · ${n.regNo}` : ""}</td></tr>
          <tr><td>{t("Certificate ID")}</td><td className="mono">{n.certId} · {t("NOC no.")} {n.no}</td></tr>
          <tr><td>{t("Issuing authority")}</td><td>{n.authority}</td></tr>
          <tr><td>{t("Licence number")}</td><td>{n.licenceNo || t("Not yet issued")}</td></tr>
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
        <div className="panel-head"><h3>{t("Blood Link certificate verification")}</h3><a className="btn sm ghost" href={location.pathname}>{t("Home")}</a></div>
        <VerifyBox initial={no} />
      </div>
    </div>
  );
}

function Mis({ files, clock, onOpen }) {
  const { t } = useLang();
  const k = kpis(files, clock);
  const pc = (n) => (k.total ? ` (${Math.round((100 * n) / k.total)}%)` : "");
  const register = () => [["File no.", "ONDLS no.", "Applicant", "Category", "District", "Status", "Stage", "Holder", "Officer days at stage", "SLA", "SLA status", "NOC no."],
    files.map((f) => { const s = slaOf(f, clock); return [f.id, f.ondls, f.org, f.category, districtName(f.district), f.status, stageOf(f), f.holder ? DESKS[f.holder] : "–", d1(s.officerDays), s.sla ?? "", s.flag, f.noc?.no || ""]; })];
  return (
    <>
      <div className="grid cols-5">
        <div className="kpi"><div className="num">{k.total}</div><div className="lbl">{t("Applications received")}</div></div>
        <div className="kpi"><div className="num">{k.approved}</div><div className="lbl">{t("Approved")}{pc(k.approved)}</div></div>
        <div className="kpi"><div className="num">{k.rejected}</div><div className="lbl">{t("Rejected")}{pc(k.rejected)}</div></div>
        <div className="kpi"><div className="num">{k.pending}</div><div className="lbl">{t("Pending")}{pc(k.pending)}</div></div>
        <div className="kpi"><div className="num" style={{ color: k.delayed.some((x) => x.s.flag !== "Due soon") ? "var(--critical)" : undefined }}>{k.delayed.filter((x) => x.s.flag !== "Due soon").length}</div><div className="lbl">{t("Overdue / escalated")}</div></div>
      </div>

      <div className="two-col">
        <div className="panel">
          <div className="panel-head"><h3>{t("Stage-wise status (open files)")}</h3></div>
          <Bars rows={STAGES.map((s, i) => ({ label: `${i + 1}. ${t(s)}`, value: k.perStage[i] }))} />
        </div>
        <div className="panel">
          <div className="panel-head"><h3>{t("Officer-wise pendency")}</h3><span className="hint">{t("Oldest first")}</span></div>
          <table className="data"><thead><tr><th>{t("Desk")}</th><th>{t("Files held")}</th><th>{t("Oldest")}</th></tr></thead>
            <tbody>{k.perDesk.map((r) => <tr key={r.desk}><td>{t(DESKS[r.desk])}</td><td className="mono">{r.count}</td><td>{r.oldest ? <a href="#" onClick={(e) => { e.preventDefault(); onOpen(r.oldest.id); }}>{r.oldest.id} · {d1(r.oldest.days)} {t("wd")}</a> : "—"}</td></tr>)}</tbody></table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head"><h3>{t("Delayed applications and escalation alerts")}</h3><span className="hint">{t("Amber at {a}% of stage SLA; red when crossed; escalated to the Competent Authority after {e} more working days", { a: AMBER_AT * 100, e: ESCALATE_AFTER })}</span></div>
        <table className="data"><thead><tr><th>{t("File no.")}</th><th>{t("District")}</th><th>{t("Status")}</th><th>{t("Holder")}</th><th>{t("Used / SLA")}</th><th>{t("Flag")}</th></tr></thead>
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
          <div className="panel-head"><h3>{t("Time spent at each stage")}</h3><span className="hint">{t("Officer working days, all files")}</span></div>
          <table className="data"><thead><tr><th>{t("Stage")}</th><th>{t("Avg")}</th><th>{t("Max")}</th><th>{t("SLA")}</th></tr></thead>
            <tbody>{k.stageTimes.map((r, i) => <tr key={i}><td>{i + 1}. {t(r.name)}</td><td className="mono">{d1(r.avg)}</td><td className="mono" style={{ color: r.sla && r.max > r.sla ? "var(--critical)" : undefined }}>{d1(r.max)}</td><td className="mono">{r.sla ?? "—"}</td></tr>)}</tbody></table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head"><h3>{t("NOC certificates issued")}: {k.issued}</h3>
          <div className="row-actions">
            <button className="btn sm" onClick={() => { const [c, r] = register(); exportCSV("noc-mis-register", c, r, [`Generated ${fmtDate(clock)}`, `SLA days (placeholders): ${JSON.stringify(SLA_DAYS)}`]); }}>{t("Export Excel (CSV)")}</button>
            <button className="btn sm" onClick={() => { const [c, r] = register(); printPDF("Blood Bank NOC – MIS register", [`Generated ${fmtDate(clock)}`], c, r, ["SLA days are placeholders until confirmed by the department.", "Time with the applicant is not counted against officers."]); }}>{t("Export PDF")}</button>
          </div></div>
        <div className="t-meta">{t("Expiring within 90 days")}: {k.expiring.length ? k.expiring.map((f) => f.noc.no).join(", ") : t("none")}</div>
      </div>
    </>
  );
}
