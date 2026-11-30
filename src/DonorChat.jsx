// AI Blood Donor Assistant — conversational UI.
// <DonorChat> is shared by the floating widget (public pages + donor portal) and the dedicated
// "Donor Assistant" page. The conversation lives in sessionStorage only: it survives navigation and
// reloads in this tab, is cleared by "Reset conversation", and is never sent to the server.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLang } from "./i18n.jsx";
import { T, CHAT_LANGS, langDir } from "./donorStrings.js";
import { handle, initialState, welcome } from "./donorFlows.js";
import { useDonorStore, getDA, logEvent, addFeedback } from "./donorStore.js";
import { FACILITIES } from "./networkData.js";

const CHAT_KEY = "bloodlink_donor_chat_v1";
export const OPEN_EVENT = "bloodlink:open-donor-assistant";
const mid = () => Math.random().toString(36).slice(2, 10);

function readChat() {
  try { return JSON.parse(sessionStorage.getItem(CHAT_KEY)); } catch { return null; }
}
function writeChat(v) {
  try { v ? sessionStorage.setItem(CHAT_KEY, JSON.stringify(v)) : sessionStorage.removeItem(CHAT_KEY); } catch { /* storage blocked: conversation just won't survive a reload */ }
}

// A conversation belongs to whoever is signed in (or "public"). A public conversation in which the donor
// verified themselves carries over when that donor signs in; any other change of person starts afresh.
function loadFor(user) {
  const saved = readChat();
  if (!saved) return null;
  const owner = user?.id || "public";
  if (saved.owner === owner) return saved;
  if (user && saved.owner === "public" && saved.state?.identity?.donorId === user.id) return { ...saved, owner };
  writeChat(null);
  return null;
}

function useConversation(user, active) {
  const { lang: portalLang } = useLang();
  const cfg = useDonorStore((s) => s.config);
  const [conv, setConvState] = useState(() => loadFor(user));
  const [typing, setTyping] = useState(false);
  const convRef = useRef(conv);
  const ownerRef = useRef(user?.id || "public");
  // side effects (store writes) never run inside React state updaters, so StrictMode can't repeat them
  const setConv = useCallback((next) => { convRef.current = next; setConvState(next); writeChat(next); }, []);

  useEffect(() => { // sign-in / sign-out changes who owns the conversation
    const owner = user?.id || "public";
    if (owner !== ownerRef.current) { ownerRef.current = owner; setConv(loadFor(user)); }
  }, [user, setConv]);

  const fresh = useCallback(() => {
    const lang = cfg.languages[portalLang] ? portalLang : "en";
    const state = initialState(lang);
    logEvent("session_start", { lang, sid: state.sid });
    return { owner: user?.id || "public", state, messages: [{ ...welcome(lang, cfg), id: mid(), lang, ts: Date.now() }] };
  }, [cfg, portalLang, user]);

  useEffect(() => { if (active && !convRef.current) setConv(fresh()); }, [active, fresh, setConv]);

  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const echo = useCallback((label) => {
    const c = convRef.current;
    if (c && label) setConv({ ...c, messages: [...c.messages, { id: mid(), from: "user", text: label, ts: Date.now() }] });
  }, [setConv]);

  const send = useCallback((input, label) => {
    if (!convRef.current) return;
    echo(label);
    setTyping(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const c = convRef.current;
      const db = getDA();
      const { state, replies } = handle(c.state, input, { user, cfg: db.config, kb: db.kb, sources: db.sources });
      setConv({ ...c, state, messages: [...c.messages, ...replies.map((r) => ({ ...r, id: mid(), lang: state.lang, ts: Date.now() }))].slice(-200) });
      setTyping(false);
    }, 380 + Math.random() * 320);
  }, [echo, setConv, user]);

  const reset = useCallback(() => { clearTimeout(timer.current); setTyping(false); setConv(fresh()); }, [fresh, setConv]);
  const rate = useCallback((msgId, rating) => {
    const c = convRef.current;
    const m = c?.messages.find((x) => x.id === msgId);
    if (!m || m.rated) return;
    addFeedback({ rating, kbId: m.kbId, lang: c.state.lang, sid: c.state.sid });
    setConv({ ...c, messages: c.messages.map((x) => (x.id === msgId ? { ...x, rated: rating } : x)) });
  }, [setConv]);

  return { conv, typing, send, echo, reset, rate, cfg };
}

// ---------- small pieces ----------
const KIND_KEY = { general: "kind_general", verified: "kind_verified", eligibility: "kind_eligibility", emergency: "kind_emergency", admin: "kind_admin" };

function MiniMap({ map, L }) {
  const pts = [...map.points, ...(map.me ? [{ ...map.me, me: true }] : [])];
  const all = [...FACILITIES, ...pts];
  const lats = pts.map((p) => p.lat), lngs = pts.map((p) => p.lng);
  const pad = 0.35;
  let [minLat, maxLat, minLng, maxLng] = [Math.min(...lats) - pad, Math.max(...lats) + pad, Math.min(...lngs) - pad, Math.max(...lngs) + pad];
  if (maxLat - minLat < 1.2) { const c = (maxLat + minLat) / 2; minLat = c - 0.6; maxLat = c + 0.6; }
  if (maxLng - minLng < 1.6) { const c = (maxLng + minLng) / 2; minLng = c - 0.8; maxLng = c + 0.8; }
  const W = 300, H = 170;
  const x = (lng) => ((lng - minLng) / (maxLng - minLng)) * (W - 24) + 12;
  const y = (lat) => H - (((lat - minLat) / (maxLat - minLat)) * (H - 24) + 12);
  const inView = (p) => p.lat >= minLat && p.lat <= maxLat && p.lng >= minLng && p.lng <= maxLng;
  return (
    <figure className="dchat-map" aria-label={T(L, "ui_map")}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        <title>{T(L, "ui_map")}</title>
        {all.filter((p) => !p.n && !p.me && inView(p)).map((p) => <circle key={p.id} cx={x(p.lng)} cy={y(p.lat)} r="2.5" className="dchat-map-bg" />)}
        {map.me && <g><circle cx={x(map.me.lng)} cy={y(map.me.lat)} r="7" className="dchat-map-me" /><text x={x(map.me.lng) + 10} y={y(map.me.lat) + 4} className="dchat-map-label">{T(L, "ui_you")}</text></g>}
        {map.points.map((p) => (
          <a key={p.n} href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`} target="_blank" rel="noopener noreferrer">
            <circle cx={x(p.lng)} cy={y(p.lat)} r="9" className="dchat-map-pt"><title>{p.label}</title></circle>
            <text x={x(p.lng)} y={y(p.lat) + 3.5} textAnchor="middle" className="dchat-map-n">{p.n}</text>
          </a>
        ))}
      </svg>
      <figcaption>{T(L, "ui_demo")} · {T(L, "ui_map")} · {T(L, "ui_directions")} ↗</figcaption>
    </figure>
  );
}

function Card({ c, L, enabled, onAction, n }) {
  return (
    <div className="dchat-card">
      <div className="dchat-card-head">
        {n != null && <span className="dchat-card-n">{n}</span>}
        <strong>{c.title}</strong>
        {c.badge && <span className="dchat-badge">{c.badge}</span>}
      </div>
      {c.rows?.length > 0 && (
        <dl className="dchat-rows">
          {c.rows.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      )}
      {c.tags?.length > 0 && <div className="dchat-tags">{c.tags.map((t) => <span key={t}>{t}</span>)}</div>}
      {(c.tel || c.directions || c.actions?.length > 0) && (
        <div className="dchat-card-actions">
          {c.tel && <a className="dchat-link" href={`tel:${c.tel.replace(/[^\d+]/g, "")}`}>📞 {T(L, "ui_call")}</a>}
          {c.directions && <a className="dchat-link" href={c.directions} target="_blank" rel="noopener noreferrer">🧭 {T(L, "ui_directions")}</a>}
          {c.actions?.map((a) => <button key={a.value} type="button" className="dchat-qr" disabled={!enabled} onClick={() => onAction(a)}>{a.label}</button>)}
        </div>
      )}
    </div>
  );
}

function BotMessage({ m, enabled, onAction, onRate, signedIn }) {
  const L = m.lang || "en";
  const numbered = !!m.map;
  return (
    <div className={`dchat-msg bot kind-${m.kind}${m.urgent ? " urgent" : ""}`} dir={langDir(L)} lang={L}>
      {!m.welcome && (
        <div className="dchat-meta">
          <span className={`dchat-kind k-${m.kind}`}>{T(L, KIND_KEY[m.kind] || "kind_general")}</span>
          {m.demo && <span className="dchat-demo">{T(L, "ui_demo")}</span>}
        </div>
      )}
      <div className="dchat-text">{m.text}</div>
      {m.otpCode && <div className="dchat-otp mono" aria-label="OTP">{m.otpCode}</div>}
      {m.text2 && <div className="dchat-text muted">{m.text2}</div>}
      {m.card && <Card c={m.card} L={L} enabled={enabled} onAction={onAction} />}
      {m.map && <MiniMap map={m.map} L={L} />}
      {m.cards?.map((c, i) => <Card key={i} c={c} L={L} enabled={enabled} onAction={onAction} n={numbered ? i + 1 : null} />)}
      {m.table && (
        <div className="dchat-table">
          {m.table.title && <div className="dchat-table-title">{m.table.title}</div>}
          <table className="data"><thead><tr>{m.table.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{m.table.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody></table>
        </div>
      )}
      {m.contacts?.length > 0 && (
        <div className="dchat-contacts">
          {m.contactsTitle && <div className="dchat-table-title">{m.contactsTitle}</div>}
          {m.contacts.map((c) => (
            <div key={c.id}>
              <strong>{c.name}</strong> · {c.role} · {/^[\d\s+-]+$/.test(c.phone) ? <a href={`tel:${c.phone.replace(/\s/g, "")}`}>{c.phone}</a> : <em>{c.phone}</em>}
              {c.demo && <span className="dchat-demo">{T(L, "ui_demo")}</span>}
            </div>
          ))}
        </div>
      )}
      {m.note && <div className="dchat-note">{m.note}</div>}
      {m.sources?.length > 0 && (
        <div className="dchat-sources">
          <span>{T(L, "ui_sources")}:</span>
          {m.sources.map((s) => (s.url ? <a key={s.title} href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a> : <span key={s.title}>{s.title}</span>))}
          {m.review && <span className="dchat-review">{m.review}</span>}
        </div>
      )}
      {m.disclaimer && <div className="dchat-disclaimer" role="note">⚕️ {T(L, "disclaimer")}</div>}
      {m.feedback && (
        <div className="dchat-fb">
          {m.rated ? <span>{T(L, "ui_thanks_fb")}</span> : (
            <>
              <span>{T(L, "ui_helpful")}</span>
              <button type="button" aria-label="👍" onClick={() => onRate(m.id, "up")}>👍</button>
              <button type="button" aria-label="👎" onClick={() => onRate(m.id, "down")}>👎</button>
            </>
          )}
        </div>
      )}
      {m.buttons?.length > 0 && (
        <div className="dchat-qrs">
          {m.buttons.filter((b) => !(signedIn && b.value === "signin")).map((b) => <button key={b.value} type="button" className="dchat-qr" disabled={!enabled} onClick={() => onAction(b)}>{b.label}</button>)}
        </div>
      )}
    </div>
  );
}

const HINTS = { tel: ["tel", "numeric", "98XXXXXXXX"], otp: ["text", "numeric", "••••••"], date: ["text", "numeric", "DD-MM-YYYY"], email: ["email", "email", "name@example.com"] };

// ---------- the chat ----------
export default function DonorChat({ user, mode = "widget", onClose, onMinimise, maximised, onToggleMax, onSignin, active = true }) {
  const { conv, typing, send, echo, reset, rate, cfg } = useConversation(user, active);
  const [text, setText] = useState("");
  const logRef = useRef(null);
  const inputRef = useRef(null);
  const L = conv?.state.lang || "en";
  const messages = conv?.messages || [];

  useEffect(() => { const el = logRef.current; if (el) el.scrollTop = el.scrollHeight; }, [messages.length, typing]);
  useEffect(() => { if (active) inputRef.current?.focus({ preventScroll: true }); }, [active]);

  const lastUser = useMemo(() => messages.map((m) => m.from).lastIndexOf("user"), [messages]);
  const hintMsg = messages.slice(lastUser + 1).reverse().find((m) => m.input);
  const hint = HINTS[hintMsg?.input] || null;

  function onAction(b) {
    if (b.value === "geo") {
      if (!navigator.geolocation) return send({ type: "geo_error" }, b.label);
      echo(b.label); // the position (or an error) arrives separately
      navigator.geolocation.getCurrentPosition(
        (pos) => send({ type: "geo", lat: pos.coords.latitude, lng: pos.coords.longitude }),
        (err) => send({ type: "geo_error", denied: err.code === 1 }),
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
      );
      return;
    }
    if (b.value === "signin") {
      const id = conv?.state.identity?.donorId;
      if (id && onSignin) onSignin(id);
      return;
    }
    send({ type: "action", value: b.value }, b.label);
  }
  function submit(e) {
    e.preventDefault();
    const v = text.trim();
    if (!v || typing) return;
    const masked = hintMsg?.input === "otp" ? "••••••" : v;
    send({ type: "text", text: v }, masked);
    setText("");
  }
  function changeLang(code) { if (code !== L) send({ type: "lang", lang: code }, CHAT_LANGS.find((x) => x.code === code)?.label); }
  function doReset() { if (window.confirm(T(L, "ui_reset_confirm"))) reset(); }

  const langs = CHAT_LANGS.filter((x) => cfg.languages[x.code] || x.code === "en");

  return (
    <div className={`dchat dchat--${mode}${maximised ? " max" : ""}`} dir="ltr">
      <header className="dchat-head">
        <div className="dchat-brand">
          <div className="dchat-avatar" aria-hidden="true">🩸</div>
          <div className="dchat-title">
            <strong>{T(L, "title")}</strong>
            <span>{T(L, "tagline")}</span>
          </div>
        </div>
        <label className="dchat-lang">
          <span className="sr-only">{T(L, "ui_language")}</span>
          <select value={L} onChange={(e) => changeLang(e.target.value)} aria-label={T(L, "ui_language")} disabled={typing}>
            {langs.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
          </select>
        </label>
        <div className="dchat-ctrls">
          <button type="button" onClick={() => send({ type: "action", value: "menu" }, T(L, "ui_menu"))} title={T(L, "ui_menu")} aria-label={T(L, "ui_menu")}>☰</button>
          <button type="button" onClick={doReset} title={T(L, "ui_reset")} aria-label={T(L, "ui_reset")}>↺</button>
          {onToggleMax && (
            <button type="button" onClick={onToggleMax} title={T(L, maximised ? "ui_restore" : "ui_maximise")} aria-label={T(L, maximised ? "ui_restore" : "ui_maximise")}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                {maximised ? <><rect x="1.5" y="4.5" width="8" height="8" rx="1" /><path d="M4.5 4.5V1.5h8v8h-3" /></> : <rect x="1.5" y="1.5" width="11" height="11" rx="1.5" />}
              </svg>
            </button>
          )}
          {onMinimise && <button type="button" onClick={onMinimise} title={T(L, "ui_minimise")} aria-label={T(L, "ui_minimise")}>–</button>}
          {onClose && <button type="button" onClick={onClose} title={T(L, "ui_close")} aria-label={T(L, "ui_close")}>✕</button>}
        </div>
      </header>

      <div className="dchat-log" ref={logRef} role="log" aria-live="polite" aria-relevant="additions">
        {messages.map((m, i) => (m.from === "user"
          ? <div key={m.id} className="dchat-msg user" dir="auto">{m.text}</div>
          : <BotMessage key={m.id} m={m} enabled={i > lastUser && !typing} onAction={onAction} onRate={rate} signedIn={!!user} />
        ))}
        {typing && <div className="dchat-typing" aria-label={T(L, "ui_typing")}><span /><span /><span /></div>}
      </div>

      <form className="dchat-input" onSubmit={submit}>
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={hint ? hint[2] : T(L, "ui_placeholder")}
          type={hint ? hint[0] : "text"}
          inputMode={hint ? hint[1] : "text"}
          autoComplete={hint?.[0] === "tel" ? "tel" : hintMsg?.input === "otp" ? "one-time-code" : "off"}
          aria-label={T(L, "ui_placeholder")}
          maxLength={300}
          dir="auto"
          lang={L}
        />
        <button className="btn primary" type="submit" disabled={!text.trim() || typing}>{T(L, "ui_send")}</button>
      </form>
      <div className="dchat-foot">{T(L, "brandLine")}</div>
    </div>
  );
}

// ---------- floating widget ----------
export function DonorAssistantWidget({ user, onSignin }) {
  const { lang } = useLang();
  const [mode, setMode] = useState(() => { try { return sessionStorage.getItem("bloodlink_donor_widget") || "closed"; } catch { return "closed"; } });
  const [max, setMax] = useState(false);
  useEffect(() => { try { sessionStorage.setItem("bloodlink_donor_widget", mode); } catch { /* ignore */ } }, [mode]);
  useEffect(() => {
    const open = (e) => { setMode("open"); setMax(!!e.detail?.max); };
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
  }, []);
  useEffect(() => {
    if (mode !== "open") return;
    const esc = (e) => { if (e.key === "Escape") setMode("closed"); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [mode]);
  const l = CHAT_LANGS.some((x) => x.code === lang) ? lang : "en";

  return (
    <>
      {mode === "open" && (
        <div className={`dchat-pop${max ? " max" : ""}`} role="dialog" aria-label={T(l, "title")}>
          <DonorChat user={user} mode="widget" maximised={max} onToggleMax={() => setMax((v) => !v)} onMinimise={() => setMode("min")} onClose={() => setMode("closed")} onSignin={onSignin} active />
        </div>
      )}
      {mode === "min" && (
        <button type="button" className="dchat-minbar" onClick={() => setMode("open")} aria-label={T(l, "ui_open")}>
          <span aria-hidden="true">🩸</span> {T(l, "title")} <span aria-hidden="true">▴</span>
        </button>
      )}
      {mode === "closed" && (
        <button type="button" className="dchat-fab" onClick={() => setMode("open")} aria-label={T(l, "ui_open")} title={T(l, "title")}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 5h16v11H9l-5 4V5z" fill="#fff" /><path d="M12 7.2c-1.3 1.7-2.3 3-2.3 4.1a2.3 2.3 0 0 0 4.6 0c0-1.1-1-2.4-2.3-4.1z" fill="var(--primary)" /></svg>
        </button>
      )}
    </>
  );
}
