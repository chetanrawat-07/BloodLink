// Donor Assistant Management — analytics, knowledge base, unresolved queries, escalations and configuration
// for the AI Blood Donor Assistant. Analytics are aggregate counts only: no chat transcripts, no medical
// answers and no donor identities appear here. Call-back contact details are shown only to roles that
// may manage the assistant (assistant.manage).
import { useMemo, useState } from "react";
import { useLang } from "../i18n.jsx";
import { can } from "../access.js";
import { Tabs, Bars, Empty, fmtDate, exportCSV } from "../ui.jsx";
import {
  useDonorStore, analytics, saveKBEntry, setKBActive, saveSource, setAssistantConfig, resolveUnanswered,
  updateEscalation, resolveCorrection, verifyDirectoryEntry, directory, resetDonorAssistantDemo,
} from "../donorStore.js";
import { CHAT_LANGS, S } from "../donorStrings.js";

const LANG_NAMES = { en: "English", hi: "Hindi", pa: "Punjabi", ur: "Urdu" };
const TABS = [["analytics", "Analytics"], ["kb", "Knowledge base & FAQs"], ["unanswered", "Unresolved queries"], ["escalations", "Escalations & corrections"], ["config", "Configuration"]];

function Kpi({ n, label, sub }) {
  return <div className="kpi"><div className="num">{n}</div><div className="lbl">{label}</div>{sub && <div className="delta">{sub}</div>}</div>;
}

function Analytics() {
  const { t } = useLang();
  const [days, setDays] = useState(30);
  const [demo, setDemo] = useState(true);
  useDonorStore((s) => s.events.length + s.escalations.length + s.unanswered.length); // re-render on new activity
  const kb = useDonorStore((s) => s.kb);
  const a = analytics({ includeDemo: demo, days });
  const topic = (id) => kb.find((e) => e.id === id)?.topic || id;
  return (
    <>
      <div className="panel">
        <div className="panel-head">
          <h3>{t("Assistant usage")}</h3>
          <div className="chip-row">
            {[7, 30, 90].map((d) => <button key={d} className={`chip${days === d ? " active" : ""}`} onClick={() => setDays(d)}>{t("{n} days", { n: d })}</button>)}
            <label className="chip" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} /> {t("Include seeded demonstration activity")}
            </label>
          </div>
        </div>
        <div className="grid cols-4">
          <Kpi n={a.conversations} label={t("Chatbot conversations")} />
          <Kpi n={a.uniqueUsers} label={t("Unique users served (anonymous sessions)")} />
          <Kpi n={a.registrations} label={t("New donor registrations via chatbot")} />
          <Kpi n={a.bookings} label={t("Appointment bookings via chatbot")} />
          <Kpi n={a.locator} label={t("Blood bank locator searches")} />
          <Kpi n={a.emergency} label={t("Emergency assistance queries")} />
          <Kpi n={`${a.unanswered}`} label={t("Unanswered queries")} sub={t("{n} still open", { n: a.unansweredOpen })} />
          <Kpi n={a.escalations} label={t("Escalated conversations")} />
          <Kpi n={a.satisfaction == null ? "—" : `${Math.round(a.satisfaction * 100)}%`} label={t("User satisfaction (helpful votes)")} sub={t("{n} ratings", { n: a.feedbackCount })} />
          <Kpi n={a.camps} label={t("Camp searches & registrations")} />
        </div>
        <p className="hint" style={{ marginTop: 10, fontSize: 11.5 }}>
          {t("Anonymised counts only — conversations are not stored, and no donor identities or medical answers appear in analytics.")}
          {demo && a.demoRows > 0 && ` ${t("Includes {n} seeded demonstration events.", { n: a.demoRows })}`}
        </p>
      </div>
      <div className="two-col">
        <div className="panel">
          <div className="panel-head"><h3>{t("Language-wise usage")}</h3></div>
          {Object.keys(a.byLang).length ? <Bars rows={Object.entries(a.byLang).sort((x, y) => y[1] - x[1]).map(([l, v]) => ({ label: LANG_NAMES[l] || l, value: v }))} /> : <Empty>{t("No conversations in this period.")}</Empty>}
        </div>
        <div className="panel">
          <div className="panel-head"><h3>{t("Most frequently asked")}</h3></div>
          {a.topFaq.length ? <Bars rows={a.topFaq.map(([id, v]) => ({ label: topic(id), value: v }))} /> : <Empty>{t("No knowledge-base answers in this period.")}</Empty>}
        </div>
      </div>
    </>
  );
}

const blankEntry = () => ({ id: `faq-${Date.now().toString(36)}`, kind: "general", topic: "", sources: ["portal"], keywords: [], q: ["", "", "", ""], a: ["", "", "", ""], active: true, version: 0 });

function KnowledgeBase({ user, toast, draft, clearDraft }) {
  const { t } = useLang();
  const kb = useDonorStore((s) => s.kb);
  const sources = useDonorStore((s) => s.sources);
  const verified = useDonorStore((s) => s.directoryVerified);
  const manage = can(user, "assistant.manage");
  const [edit, setEdit] = useState(null);
  const [src, setSrc] = useState({ title: "", url: "" });
  const current = edit || (draft ? { ...blankEntry(), q: [draft.text, "", "", ""] } : null);

  function save(e) {
    e.preventDefault();
    if (!current.topic.trim() || !current.q[0].trim() || !current.a[0].trim()) return toast(t("Topic, English question and English answer are required."));
    if (current.a.some((x, i) => i > 0 && !x.trim())) return toast(t("Add the answer in all four languages so guidance stays consistent across languages."));
    if (!current.sources.length) return toast(t("Link at least one approved source."));
    saveKBEntry({ ...current, keywords: current.keywords.map((k) => k.trim()).filter(Boolean) }, user);
    setEdit(null); clearDraft();
    toast(t("Knowledge base entry saved."));
  }
  const set = (patch) => setEdit({ ...current, ...patch });
  const setArr = (field, i, v) => set({ [field]: current[field].map((x, j) => (j === i ? v : x)) });

  return (
    <>
      <div className="panel">
        <div className="panel-head">
          <h3>{t("Approved knowledge base")}</h3>
          {manage && <button className="btn primary sm" onClick={() => setEdit(blankEntry())}>{t("Add FAQ")}</button>}
        </div>
        <p className="hint" style={{ marginBottom: 10 }}>{t("The assistant answers knowledge questions only from active entries below, in the user's language, with the linked sources. Withdrawn entries are never used.")}</p>
        <div className="table-wrap"><table className="data">
          <thead><tr><th>{t("Topic")}</th><th>{t("Type")}</th><th>{t("Question (English)")}</th><th>{t("Sources")}</th><th>{t("Review status")}</th><th>{t("Status")}</th><th /></tr></thead>
          <tbody>{kb.map((e) => (
            <tr key={e.id}>
              <td><strong>{e.topic}</strong><div className="hint mono" style={{ fontSize: 10.5 }}>{e.id} · v{e.version}</div></td>
              <td>{e.kind === "eligibility" ? t("Eligibility guidance") : t("General information")}</td>
              <td>{e.q[0]}{e.followUp?.length ? <div className="hint">{t("{n} follow-up options", { n: e.followUp.length })}</div> : null}</td>
              <td style={{ fontSize: 11.5 }}>{e.sources.map((s) => sources.find((x) => x.id === s)?.title || s).join("; ")}</td>
              <td style={{ fontSize: 11.5 }}>{e.review}</td>
              <td>{e.active ? <span className="pill ok">{t("Active")}</span> : <span className="pill neutral">{t("Withdrawn")}</span>}</td>
              <td>{manage && <div className="row-actions">
                <button className="btn sm" onClick={() => setEdit(JSON.parse(JSON.stringify(e)))}>{t("Edit")}</button>
                <button className="btn sm ghost" onClick={() => setKBActive(e.id, !e.active, user)}>{e.active ? t("Withdraw") : t("Activate")}</button>
              </div>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </div>

      {current && manage && (
        <form className="panel" onSubmit={save}>
          <div className="panel-head"><h3>{edit?.version ? t("Edit entry") : t("New entry")}</h3><span className="hint mono">{current.id}</span></div>
          <div className="form-grid">
            <label>{t("Topic")}<input value={current.topic} onChange={(e) => set({ topic: e.target.value })} /></label>
            <label>{t("Type")}<select value={current.kind} onChange={(e) => set({ kind: e.target.value })}><option value="general">{t("General information")}</option><option value="eligibility">{t("Eligibility guidance (shows medical disclaimer)")}</option></select></label>
            <label style={{ gridColumn: "1 / -1" }}>{t("Match keywords (comma-separated, any language)")}<input value={current.keywords.join(", ")} onChange={(e) => set({ keywords: e.target.value.split(",") })} /></label>
          </div>
          <div className="dadmin-langs">
            {CHAT_LANGS.map((l, i) => (
              <fieldset key={l.code} dir={l.dir}>
                <legend>{l.label}</legend>
                <label>{t("Question")}<input value={current.q[i]} onChange={(e) => setArr("q", i, e.target.value)} lang={l.code} /></label>
                <label>{t("Approved answer")}<textarea rows={3} value={current.a[i]} onChange={(e) => setArr("a", i, e.target.value)} lang={l.code} /></label>
              </fieldset>
            ))}
          </div>
          <div className="chip-row" style={{ marginTop: 10 }}>
            {sources.filter((s) => s.approved).map((s) => (
              <label key={s.id} className={`chip${current.sources.includes(s.id) ? " active" : ""}`} style={{ display: "inline-flex", gap: 6 }}>
                <input type="checkbox" checked={current.sources.includes(s.id)} onChange={(e) => set({ sources: e.target.checked ? [...current.sources, s.id] : current.sources.filter((x) => x !== s.id) })} />{s.title}
              </label>
            ))}
          </div>
          {current.followUp?.length > 0 && <p className="hint" style={{ marginTop: 8 }}>{t("Follow-up options on this entry are kept as they are.")}</p>}
          <div className="row-actions" style={{ marginTop: 12 }}>
            <button className="btn primary sm" type="submit">{t("Save entry")}</button>
            <button className="btn sm" type="button" onClick={() => { setEdit(null); clearDraft(); }}>{t("Cancel")}</button>
          </div>
        </form>
      )}

      <div className="two-col">
        <div className="panel">
          <div className="panel-head"><h3>{t("Approved source documents")}</h3></div>
          <ul className="dadmin-list">{sources.map((s) => (
            <li key={s.id}>
              <strong>{s.title}</strong> {s.url && <a href={s.url} target="_blank" rel="noopener noreferrer">{s.url}</a>}
              {manage && <button className="btn sm ghost" onClick={() => saveSource({ ...s, approved: !s.approved }, user)}>{s.approved ? t("Revoke approval") : t("Approve")}</button>}
              {!s.approved && <span className="pill warn">{t("Not approved")}</span>}
            </li>
          ))}</ul>
          {manage && (
            <form className="form-grid" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); if (!src.title.trim()) return; saveSource({ id: `src-${Date.now().toString(36)}`, title: src.title.trim(), url: src.url.trim(), approved: true }, user); setSrc({ title: "", url: "" }); toast(t("Source added.")); }}>
              <label>{t("Document title")}<input value={src.title} onChange={(e) => setSrc({ ...src, title: e.target.value })} /></label>
              <label>{t("Link")}<input value={src.url} onChange={(e) => setSrc({ ...src, url: e.target.value })} placeholder="https://" /></label>
              <button className="btn sm" type="submit">{t("Add source")}</button>
            </form>
          )}
        </div>
        <div className="panel">
          <div className="panel-head"><h3>{t("Blood bank directory verification")}</h3></div>
          <p className="hint" style={{ marginBottom: 8 }}>{t("The locator labels every entry as unverified until an administrator confirms its address, phone and hours.")}</p>
          <div className="table-wrap"><table className="data">
            <thead><tr><th>{t("Blood bank")}</th><th>{t("Phone")}</th><th>{t("Verified")}</th></tr></thead>
            <tbody>{directory().map((f) => (
              <tr key={f.id}><td>{f.name}<div className="hint" style={{ fontSize: 11 }}>{f.address} – {f.pin}</div></td><td className="mono">{f.phone || "—"}</td>
                <td>{verified[f.id] ? <span className="pill ok">{t("by {n}", { n: verified[f.id].by })}</span> : manage ? <button className="btn sm" onClick={() => verifyDirectoryEntry(f.id, user)}>{t("Mark verified")}</button> : <span className="pill warn">{t("Unverified")}</span>}</td></tr>
            ))}</tbody>
          </table></div>
        </div>
      </div>
    </>
  );
}

function Unanswered({ user, onMakeFaq }) {
  const { t } = useLang();
  const rows = useDonorStore((s) => s.unanswered);
  const manage = can(user, "assistant.manage");
  const [show, setShow] = useState("open");
  const list = rows.filter((r) => show === "all" || r.status === show);
  return (
    <div className="panel">
      <div className="panel-head">
        <h3>{t("Unresolved queries")}</h3>
        <div className="chip-row">{["open", "resolved", "all"].map((s) => <button key={s} className={`chip${show === s ? " active" : ""}`} onClick={() => setShow(s)}>{t(s === "open" ? "Open" : s === "resolved" ? "Resolved" : "All")}</button>)}</div>
      </div>
      <p className="hint" style={{ marginBottom: 8 }}>{t("Questions the assistant could not answer. Phone numbers, emails and long digit strings are removed before storage.")}</p>
      {list.length === 0 ? <Empty>{t("Nothing here.")}</Empty> : (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>{t("Received")}</th><th>{t("Language")}</th><th>{t("Question (scrubbed)")}</th><th>{t("Status")}</th><th /></tr></thead>
          <tbody>{list.map((r) => (
            <tr key={r.id}>
              <td>{fmtDate(r.ts)}</td><td>{LANG_NAMES[r.lang] || r.lang}</td>
              <td dir="auto">{r.text}{r.demo && <span className="pill neutral" style={{ marginLeft: 6 }}>{t("demo")}</span>}</td>
              <td>{r.status === "open" ? <span className="pill warn">{t("Open")}</span> : <span className="pill ok">{t("Resolved")}</span>}</td>
              <td>{manage && r.status === "open" && <div className="row-actions">
                <button className="btn sm" onClick={() => onMakeFaq(r)}>{t("Add as FAQ")}</button>
                <button className="btn sm ghost" onClick={() => resolveUnanswered(r.id, user, "Reviewed")}>{t("Mark resolved")}</button>
              </div>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}

function Escalations({ user }) {
  const { t } = useLang();
  const esc = useDonorStore((s) => s.escalations);
  const cor = useDonorStore((s) => s.corrections);
  const manage = can(user, "assistant.manage");
  const need = (n) => (n ? [n.group, n.comp, n.qty && `${n.qty} u`, n.place].filter(Boolean).join(" · ") : "—");
  return (
    <>
      <div className="panel">
        <div className="panel-head"><h3>{t("Escalated conversations")}</h3>
          {manage && <button className="btn sm" onClick={() => exportCSV("donor-assistant-escalations", ["Ref", "Time", "Type", "Topic", "Language", "Status"], esc.map((e) => [e.ref, fmtDate(e.ts), e.type, e.topic, e.lang, e.status]))}>{t("Export CSV")}</button>}
        </div>
        {!manage && <p className="hint" style={{ marginBottom: 8 }}>{t("Call-back contact details are visible only to assistant administrators.")}</p>}
        {esc.length === 0 ? <Empty>{t("No escalations.")}</Empty> : (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>{t("Reference")}</th><th>{t("Received")}</th><th>{t("Type")}</th><th>{t("Requirement")}</th><th>{t("Call-back")}</th><th>{t("Status")}</th><th /></tr></thead>
            <tbody>{esc.map((e) => (
              <tr key={e.ref}>
                <td className="mono">{e.ref}{e.demo && <span className="pill neutral" style={{ marginLeft: 6 }}>{t("demo")}</span>}</td>
                <td>{fmtDate(e.ts)}</td>
                <td>{e.type === "emergency-callback" ? t("Emergency call-back") : t("Query")}{e.topic ? ` · ${e.topic}` : ""}</td>
                <td>{need(e.need)}</td>
                <td className="mono">{e.contact ? (manage ? `${e.contact.name || ""} ${e.contact.mobile || ""}`.trim() : "••••") : "—"}</td>
                <td><span className={`pill ${e.status === "Closed" ? "ok" : e.status === "In progress" ? "neutral" : "warn"}`}>{t(e.status)}</span></td>
                <td>{manage && e.status !== "Closed" && <div className="row-actions">
                  {e.status === "Open" && <button className="btn sm" onClick={() => updateEscalation(e.ref, "In progress", user)}>{t("Take up")}</button>}
                  <button className="btn sm ghost" onClick={() => updateEscalation(e.ref, "Closed", user)}>{t("Close")}</button>
                </div>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
      <div className="panel">
        <div className="panel-head"><h3>{t("Donor profile correction requests")}</h3></div>
        {cor.length === 0 ? <Empty>{t("No correction requests.")}</Empty> : (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>{t("Reference")}</th><th>{t("Received")}</th><th>{t("Donor ID")}</th><th>{t("Field")}</th><th>{t("Description")}</th><th>{t("Status")}</th><th /></tr></thead>
            <tbody>{cor.map((c) => (
              <tr key={c.ref}><td className="mono">{c.ref}</td><td>{fmtDate(c.ts)}</td><td className="mono">{manage ? c.uid : "••••"}</td><td>{c.field}</td><td dir="auto">{manage ? c.description : "••••"}</td>
                <td><span className={`pill ${c.status === "Open" ? "warn" : "ok"}`}>{t(c.status)}</span></td>
                <td>{manage && c.status === "Open" && <button className="btn sm" onClick={() => resolveCorrection(c.ref, user)}>{t("Mark resolved")}</button>}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </>
  );
}

function Config({ user, toast }) {
  const { t } = useLang();
  const cfg = useDonorStore((s) => s.config);
  const manage = can(user, "assistant.manage");
  const [f, setF] = useState(() => JSON.parse(JSON.stringify(cfg)));
  const [contact, setContact] = useState({ name: "", role: "Escalation desk", phone: "", region: "all" });
  const dirty = useMemo(() => JSON.stringify(f) !== JSON.stringify(cfg), [f, cfg]);

  function save() {
    if (!f.languages.en) return toast(t("English must stay enabled."));
    const h = Number(f.comms.reminderHours);
    if (!(h >= 1 && h <= 168)) return toast(t("Reminder lead time must be 1–168 hours."));
    setAssistantConfig({ ...f, comms: { ...f.comms, reminderHours: h } }, user);
    toast(t("Donor Assistant configuration saved."));
  }
  const ro = !manage;
  return (
    <>
      <div className="panel">
        <div className="panel-head"><h3>{t("Welcome message")}</h3><span className="hint">{t("Leave empty to use the standard approved welcome text.")}</span></div>
        <div className="dadmin-langs">
          {CHAT_LANGS.map((l, i) => (
            <fieldset key={l.code} dir={l.dir}>
              <legend>{l.label}</legend>
              <textarea rows={4} disabled={ro} lang={l.code} placeholder={S.welcome[i]} value={f.welcome[l.code] || ""} onChange={(e) => setF({ ...f, welcome: { ...f.welcome, [l.code]: e.target.value } })} />
            </fieldset>
          ))}
        </div>
      </div>
      <div className="two-col">
        <div className="panel">
          <div className="panel-head"><h3>{t("Languages & behaviour")}</h3></div>
          <div className="dadmin-checks">
            {CHAT_LANGS.map((l) => (
              <label key={l.code}><input type="checkbox" disabled={ro || l.code === "en"} checked={!!f.languages[l.code]} onChange={(e) => setF({ ...f, languages: { ...f.languages, [l.code]: e.target.checked } })} /> {l.label} ({LANG_NAMES[l.code]})</label>
            ))}
            <label><input type="checkbox" disabled={ro} checked={f.autoDetect} onChange={(e) => setF({ ...f, autoDetect: e.target.checked })} /> {t("Detect the user's language from their script and switch automatically")}</label>
            <label><input type="checkbox" disabled={ro} checked={f.askGender} onChange={(e) => setF({ ...f, askGender: e.target.checked })} /> {t("Ask gender during registration (only if the approved form requires it)")}</label>
            <label>{t("Anonymised analytics retention (days)")} <input type="number" min={7} max={730} disabled={ro} value={f.retentionDays} onChange={(e) => setF({ ...f, retentionDays: Number(e.target.value) })} style={{ width: 80 }} /></label>
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><h3>{t("Communication settings")}</h3></div>
          <div className="dadmin-checks">
            {["sms", "email", "whatsapp"].map((c) => (
              <label key={c}><input type="checkbox" disabled={ro} checked={!!f.comms[c]} onChange={(e) => setF({ ...f, comms: { ...f.comms, [c]: e.target.checked } })} /> {t(c === "sms" ? "SMS" : c === "email" ? "Email" : "WhatsApp")}</label>
            ))}
            <label>{t("Reminder lead time (hours before appointment)")} <input type="number" min={1} max={168} disabled={ro} value={f.comms.reminderHours} onChange={(e) => setF({ ...f, comms: { ...f.comms, reminderHours: e.target.value } })} style={{ width: 80 }} /></label>
            <p className="hint">{t("Gateway status: not connected — notifications are queued and shown in the donor's portal, but no SMS, email or WhatsApp message is sent in this prototype.")}</p>
          </div>
        </div>
      </div>
      <div className="panel">
        <div className="panel-head"><h3>{t("Escalation contacts")}</h3><span className="hint">{t("Shown to users in emergency and escalation replies. Rows marked demo are placeholders to replace.")}</span></div>
        <div className="table-wrap"><table className="data">
          <thead><tr><th>{t("Name")}</th><th>{t("Role")}</th><th>{t("Phone")}</th><th>{t("Region")}</th><th /></tr></thead>
          <tbody>{f.escalationContacts.map((c, i) => (
            <tr key={c.id}>
              <td><input disabled={ro} value={c.name} onChange={(e) => setF({ ...f, escalationContacts: f.escalationContacts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} /></td>
              <td><input disabled={ro} value={c.role} onChange={(e) => setF({ ...f, escalationContacts: f.escalationContacts.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)) })} /></td>
              <td><input disabled={ro} value={c.phone} onChange={(e) => setF({ ...f, escalationContacts: f.escalationContacts.map((x, j) => (j === i ? { ...x, phone: e.target.value, demo: false } : x)) })} />{c.demo && <span className="pill neutral" style={{ marginLeft: 6 }}>{t("demo")}</span>}</td>
              <td><select disabled={ro} value={c.region} onChange={(e) => setF({ ...f, escalationContacts: f.escalationContacts.map((x, j) => (j === i ? { ...x, region: e.target.value } : x)) })}>
                {[["all", "All"], ["jk", "Jammu & Kashmir"], ["ladakh", "Ladakh"], ["punjab", "Punjab"]].map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
              </select></td>
              <td>{manage && <button className="btn sm ghost" onClick={() => setF({ ...f, escalationContacts: f.escalationContacts.filter((_, j) => j !== i) })}>{t("Remove")}</button>}</td>
            </tr>
          ))}</tbody>
        </table></div>
        {manage && (
          <div className="form-grid" style={{ marginTop: 10 }}>
            <label>{t("Name")}<input value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} /></label>
            <label>{t("Role")}<input value={contact.role} onChange={(e) => setContact({ ...contact, role: e.target.value })} /></label>
            <label>{t("Phone")}<input value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} /></label>
            <label>{t("Region")}<select value={contact.region} onChange={(e) => setContact({ ...contact, region: e.target.value })}>{[["all", "All"], ["jk", "Jammu & Kashmir"], ["ladakh", "Ladakh"], ["punjab", "Punjab"]].map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select></label>
            <button className="btn sm" type="button" onClick={() => { if (!contact.name.trim() || !contact.phone.trim()) return toast(t("Name and phone are required.")); setF({ ...f, escalationContacts: [...f.escalationContacts, { ...contact, id: `ec-${Date.now().toString(36)}`, demo: false }] }); setContact({ name: "", role: "Escalation desk", phone: "", region: "all" }); }}>{t("Add contact")}</button>
          </div>
        )}
      </div>
      {manage && (
        <div className="row-actions">
          <button className="btn primary" disabled={!dirty} onClick={save}>{t("Save configuration")}</button>
          {dirty && <button className="btn" onClick={() => setF(JSON.parse(JSON.stringify(cfg)))}>{t("Discard changes")}</button>}
          {user.role === "super" && <button className="btn ghost" onClick={() => { if (window.confirm(t("Reset all Donor Assistant demonstration data (appointments, escalations, analytics, knowledge-base edits)?"))) { resetDonorAssistantDemo(); setF(JSON.parse(JSON.stringify(cfg))); toast(t("Donor Assistant data reset.")); } }}>{t("Reset assistant demo data")}</button>}
        </div>
      )}
    </>
  );
}

export default function DonorAssistantAdmin({ user, toast }) {
  const { t } = useLang();
  const [tab, setTab] = useState("analytics");
  const [draft, setDraft] = useState(null);
  return (
    <>
      <div className="panel">
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
        {!can(user, "assistant.manage") && <p className="hint" style={{ marginTop: 6 }}>{t("Read-only: your role can review the assistant but not change it.")}</p>}
      </div>
      {tab === "analytics" && <Analytics />}
      {tab === "kb" && <KnowledgeBase user={user} toast={toast} draft={draft} clearDraft={() => setDraft(null)} />}
      {tab === "unanswered" && <Unanswered user={user} onMakeFaq={(r) => { setDraft(r); setTab("kb"); }} />}
      {tab === "escalations" && <Escalations user={user} />}
      {tab === "config" && <Config user={user} toast={toast} />}
    </>
  );
}
