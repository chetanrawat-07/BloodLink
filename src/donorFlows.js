// Conversation engine for the AI Blood Donor Assistant.
// handle(state, input, ctx) → { state, replies } is pure with respect to the UI: it reads/writes only through
// donorStore (operational data) and returns bot messages. The UI persists `state` in sessionStorage.
//
// Message kinds keep the five categories apart: general · verified (operational data) · eligibility ·
// emergency · admin (account/administrative). Every operational reply carries demo:true while the
// portal runs on demonstration data.
import { T, STATE_NAMES, DISTRICT_NAMES } from "./donorStrings.js";
import * as DB from "./donorStore.js";
import { requestOtp, verifyOtp, markVerified, forgetVerified } from "./donorOtp.js";
import {
  toAscii, normalise, detectLang, is, detectIntent, retrieve, isReferral, parsePlace, placeFound, searchFacilities, placeLabel,
  parseGroup, parseComp, parseQty, COMP_OPTIONS, BLOOD_GROUPS, validName, normMobile, validEmail, validCity, parseDob, ageOn,
  maskMobile, fmtKey, facName,
} from "./donorBot.js";
import { STATES, DISTRICTS } from "./networkData.js";
import { now } from "./store.js";

const LI = { en: 0, hi: 1, pa: 2, ur: 3 };
const M = (kind, text, extra = {}) => ({ from: "bot", kind, text, ...extra });
const B = (label, value) => ({ label, value });
const rid = () => Math.random().toString(36).slice(2, 10);

export function initialState(lang = "en") {
  return { lang, flow: null, identity: null, sid: `s-${rid()}` };
}

export function menuButtons(L) {
  return [["qa_register", "register"], ["qa_elig", "elig"], ["qa_locate", "locate"], ["qa_book", "book"], ["qa_camps", "camps"], ["qa_emergency", "emergency"], ["qa_history", "history"], ["qa_faq", "faq"]]
    .map(([k, v]) => B(T(L, k), `qa:${v}`));
}
export function welcome(lang, cfg) {
  return M("general", cfg.welcome?.[lang]?.trim() || T(lang, "welcome"), { buttons: menuButtons(lang), welcome: true });
}
const cancelBtn = (L) => B(T(L, "ui_cancel"), "cancel");
const menuBtn = (L) => B(T(L, "ui_menu"), "menu");
const stateBtns = (L) => STATES.map((s) => B(STATE_NAMES[s.id][LI[L]], `state:${s.id}`));
const sName = (id, L) => (STATE_NAMES[id] ? STATE_NAMES[id][LI[L]] : id);
const dName = (id, L) => (DISTRICT_NAMES[id] ? DISTRICT_NAMES[id][LI[L]] : id || "—");
const today = () => DB.dateKey(now());

// ---------- entry point ----------
export function handle(prev, input, ctx) {
  const st = JSON.parse(JSON.stringify(prev));
  const out = [];
  try {
    if (input.type === "lang") {
      st.lang = input.lang;
      out.push(M("general", T(st.lang, "lang_switched")));
      if (st.flow && ASK[st.flow.name]) ASK[st.flow.name](st, out, ctx);
      else out.push(M("general", T(st.lang, "anything_else"), { buttons: menuButtons(st.lang) }));
    } else if (input.type === "geo") {
      const place = { coords: { lat: input.lat, lng: input.lng } };
      if (st.flow?.name === "emergency") { st.flow.data.place = place; nextEmergency(st, out, ctx); } else showBanks(st, out, ctx, place);
    } else if (input.type === "geo_error") {
      out.push(M("general", T(st.lang, input.denied ? "ui_geo_denied" : "ui_geo_unavail")));
    } else if (input.type === "action") {
      action(st, out, ctx, input.value);
    } else if (input.type === "text") {
      const text = toAscii(String(input.text || "")).trim().slice(0, 500);
      if (text) onText(st, out, ctx, text);
    }
  } catch (e) {
    console.error("[donor-assistant]", e);
    st.flow = null;
    out.push(M("general", T(st.lang, "ui_error"), { buttons: menuButtons(st.lang) }));
  }
  return { state: st, replies: out };
}

function action(st, out, ctx, v) {
  const L = st.lang;
  if (v === "menu") { st.flow = null; out.push(M("general", T(L, "anything_else"), { buttons: menuButtons(L) })); return; }
  if (v === "cancel") { st.flow = null; out.push(M("general", T(L, "cancelled"), { buttons: menuButtons(L) })); return; }
  if (v === "forget") {
    if (st.identity) forgetVerified(st.identity.donorId);
    st.identity = null; st.flow = null;
    out.push(M("admin", T(L, "id_forgotten"), { buttons: menuButtons(L) }));
    return;
  }
  if (v.startsWith("qa:")) { st.flow = null; start(st, out, ctx, v.slice(3)); return; }
  if (v.startsWith("kb:")) { answerKB(st, out, ctx, v.slice(3)); return; }
  if (v.startsWith("camp:")) { st.flow = null; start(st, out, ctx, "campReg", { campId: v.slice(5) }); return; }
  if (st.flow && STEP[st.flow.name]) { STEP[st.flow.name](st, out, ctx, { value: v }); return; }
  out.push(M("general", T(L, "not_understood"), { buttons: menuButtons(L) }));
}

function onText(st, out, ctx, text) {
  const norm = normalise(text);
  if (ctx.cfg.autoDetect) {
    const d = detectLang(text);
    if (d && d !== st.lang && ctx.cfg.languages[d]) { st.lang = d; out.push(M("general", T(d, "lang_switched"))); }
  }
  if (is("cancel", norm)) return action(st, out, ctx, st.flow ? "cancel" : "menu");
  if (is("menu", norm)) return action(st, out, ctx, "menu");
  // an emergency always interrupts whatever form is in progress
  if (detectIntent(norm) === "emergency" && st.flow?.name !== "emergency") { st.flow = null; return start(st, out, ctx, "emergency", { text }); }
  if (st.flow && STEP[st.flow.name]) return STEP[st.flow.name](st, out, ctx, { text, norm });
  route(st, out, ctx, text, norm);
}

// Free text with no active form: safety checks → operational intents → knowledge base → out of scope.
function route(st, out, ctx, text, norm) {
  const L = st.lang;
  const intent = detectIntent(norm);
  if (intent === "emergency") return start(st, out, ctx, "emergency", { text });
  if (intent === "donorSeek") {
    out.push(M("emergency", T(L, "em_nodonor"), { buttons: [B(T(L, "qa_emergency"), "qa:emergency"), B(T(L, "qa_locate"), "qa:locate"), menuBtn(L)] }));
    return;
  }
  if (isReferral(norm)) {
    // never assess or store a potentially disqualifying condition — refer to a medical officer
    DB.logEvent("eligibility_referral", { lang: L, sid: st.sid });
    out.push(M("eligibility", T(L, "el_serious"), { disclaimer: true, buttons: [B(T(L, "qa_locate"), "qa:locate"), B(T(L, "el_talk"), "qa:escalate"), menuBtn(L)] }));
    return;
  }
  if (is("greet", norm)) { out.push(welcome(L, ctx.cfg)); return; }
  if (is("thanks", norm)) { out.push(M("general", T(L, "ack_thanks"), { buttons: menuButtons(L) })); return; }
  if (intent) return start(st, out, ctx, intent, { text });
  const hits = retrieve(norm, ctx.kb);
  if (hits.length) return answerKB(st, out, ctx, hits[0].entry.id);
  if (placeFound(parsePlace(text))) return start(st, out, ctx, "locate", { text });
  DB.logUnanswered(text, L, st.sid);
  out.push(M("general", T(L, "oos"), { buttons: [...menuButtons(L).slice(0, 4), B(T(L, "el_talk"), "qa:escalate")] }));
}

function start(st, out, ctx, name, seed = {}) {
  const L = st.lang;
  switch (name) {
    case "register": {
      if (ctx.user?.role === "donor") { out.push(M("admin", T(L, "reg_mobile_exists"))); return start(st, out, ctx, "history"); }
      st.flow = { name: "register", step: "name", data: {} };
      out.push(M("admin", T(L, "reg_intro")));
      return ASK.register(st, out, ctx);
    }
    case "elig": {
      const items = ctx.kb.filter((e) => e.active && e.kind === "eligibility");
      out.push(M("eligibility", T(L, "el_intro"), { buttons: [...items.map((e) => B(e.q[LI[L]] || e.q[0], `kb:${e.id}`)), menuBtn(L)] }));
      return;
    }
    case "faq": {
      const items = ctx.kb.filter((e) => e.active).slice(0, 14);
      out.push(M("general", T(L, "faq_intro"), { buttons: [...items.map((e) => B(e.q[LI[L]] || e.q[0], `kb:${e.id}`)), menuBtn(L)] }));
      return;
    }
    case "locate": {
      const place = seed.text ? parsePlace(seed.text) : {};
      if (placeFound(place)) return showBanks(st, out, ctx, place);
      st.flow = { name: "locate", step: "place", data: {} };
      return ASK.locate(st, out, ctx);
    }
    case "camps": {
      const place = seed.text ? parsePlace(seed.text) : {};
      if (placeFound(place)) return showCamps(st, out, ctx, place);
      st.flow = { name: "camps", step: "place", data: {} };
      return ASK.camps(st, out, ctx);
    }
    case "emergency": {
      const t = seed.text || "";
      const place = t ? parsePlace(t) : {};
      st.flow = { name: "emergency", step: null, data: { group: t ? parseGroup(t) : null, comp: t ? parseComp(t) : null, qty: t ? parseQty(t) : null, place: placeFound(place) ? place : null } };
      out.push(M("emergency", T(L, "em_intro"), { urgent: true }));
      return nextEmergency(st, out, ctx);
    }
    case "book": case "manage": case "history": case "campReg": {
      const donor = withIdentity(st, out, ctx, { name, seed });
      if (!donor) return;
      if (name === "book") return bookStart(st, out, ctx, donor, {});
      if (name === "manage") return showAppointments(st, out, ctx, donor);
      if (name === "history") return showProfile(st, out, ctx, donor);
      return campRegister(st, out, ctx, donor, seed.campId);
    }
    case "escalate": {
      st.flow = { name: "escalate", step: "topic", data: {} };
      return ASK.escalate(st, out, ctx);
    }
    default:
      out.push(M("general", T(L, "not_understood"), { buttons: menuButtons(L) }));
  }
}

// ---------- identity (logged-in donor or OTP-verified mobile; records are only ever read for that donor) ----------
function currentDonor(st, ctx) {
  if (ctx.user?.role === "donor") return DB.getDonor(ctx.user.id);
  if (st.identity) {
    const d = DB.getDonor(st.identity.donorId);
    if (d) return d;
    st.identity = null;
  }
  return null;
}
function withIdentity(st, out, ctx, resume) {
  const d = currentDonor(st, ctx);
  if (d) return d;
  st.flow = { name: "identify", step: "mobile", data: { resume } };
  ASK.identify(st, out, ctx);
  return null;
}
function sendOtp(st, out, mobile) {
  const L = st.lang;
  const r = requestOtp(mobile);
  if (!r.ok) { out.push(M("admin", T(L, "otp_limit"), { buttons: [cancelBtn(L)] })); return false; }
  out.push(M("admin", T(L, "otp_sent", { mobile: maskMobile(mobile) }), { input: "otp", buttons: [B(T(L, "otp_resend"), "resend"), cancelBtn(L)] }));
  out.push(M("admin", T(L, "otp_demo", { code: r.code }), { demo: true, otpCode: r.code }));
  return true;
}
// shared OTP step: returns true when verified
function otpStep(st, out, input, mobile) {
  const L = st.lang;
  if (input.value === "resend") { sendOtp(st, out, mobile); return false; }
  if (!input.text) return false;
  const r = verifyOtp(mobile, input.text);
  if (r.ok) { out.push(M("admin", T(L, "otp_ok"))); return true; }
  if (r.expired) out.push(M("admin", T(L, "otp_expired"), { buttons: [B(T(L, "otp_resend"), "resend"), cancelBtn(L)] }));
  else out.push(M("admin", T(L, "otp_bad", { n: r.left }), { input: "otp", buttons: [B(T(L, "otp_resend"), "resend"), cancelBtn(L)] }));
  return false;
}

// ---------- knowledge base answers (retrieval-augmented: reply = retrieved approved passage + its sources) ----------
function sourcesOf(ctx, e) {
  return (e.sources || []).map((id) => ctx.sources.find((s) => s.id === id && s.approved)).filter(Boolean).map((s) => ({ title: s.title, url: s.url }));
}
function answerKB(st, out, ctx, id) {
  const L = st.lang;
  const e = ctx.kb.find((x) => x.id === id && x.active);
  if (!e) { out.push(M("general", T(L, "not_understood"), { buttons: menuButtons(L) })); return; }
  DB.logEvent("faq_hit", { lang: L, sid: st.sid, meta: { kbId: id } });
  const base = { sources: sourcesOf(ctx, e), disclaimer: e.kind === "eligibility", review: e.review, kbId: id };
  if (e.followUp?.length) {
    st.flow = { name: "kbfu", step: "pick", data: { id } };
    out.push(M(e.kind, e.a[LI[L]] || e.a[0], { ...base, buttons: [...e.followUp.map((f, i) => B(f.label[LI[L]] || f.label[0], `fu:${i}`)), menuBtn(L)] }));
  } else {
    st.flow = null;
    out.push(M(e.kind, e.a[LI[L]] || e.a[0], { ...base, feedback: true, buttons: afterKB(L, e) }));
  }
}
const afterKB = (L, e) => [e.kind === "eligibility" ? B(T(L, "el_more"), "qa:elig") : B(T(L, "qa_faq"), "qa:faq"), B(T(L, "qa_locate"), "qa:locate"), B(T(L, "qa_book"), "qa:book"), menuBtn(L)];

// ---------- prompts (ASK) and input handlers (STEP) per flow ----------
const ASK = {};
const STEP = {};

ASK.kbfu = (st, out, ctx) => answerKB(st, out, ctx, st.flow.data.id);
STEP.kbfu = (st, out, ctx, input) => {
  const L = st.lang;
  const e = ctx.kb.find((x) => x.id === st.flow.data.id);
  const i = input.value?.startsWith("fu:") ? Number(input.value.slice(3)) : e?.followUp.findIndex((f) => f.label.some((l) => input.norm?.includes(l.toLowerCase())));
  const f = e?.followUp?.[i];
  st.flow = null;
  if (!f) return input.text ? route(st, out, ctx, input.text, input.norm) : out.push(M("general", T(L, "not_understood"), { buttons: menuButtons(L) }));
  const buttons = f.refer ? [B(T(L, "qa_locate"), "qa:locate"), B(T(L, "el_talk"), "qa:escalate"), menuBtn(L)] : afterKB(L, e);
  out.push(M(e.kind, f.a[LI[L]] || f.a[0], { sources: sourcesOf(ctx, e), disclaimer: e.kind === "eligibility", review: e.review, kbId: e.id, feedback: true, buttons }));
};

// identify
ASK.identify = (st, out) => {
  const L = st.lang;
  if (st.flow.step === "mobile") out.push(M("admin", T(L, "id_need"), { input: "tel", buttons: [cancelBtn(L)] }));
  else sendOtp(st, out, st.flow.data.mobile);
};
STEP.identify = (st, out, ctx, input) => {
  const L = st.lang, f = st.flow;
  if (f.step === "mobile") {
    const m = input.text && normMobile(input.text);
    if (!m) { out.push(M("admin", T(L, "reg_mobile_bad"), { input: "tel", buttons: [cancelBtn(L)] })); return; }
    // send the OTP whether or not the number is registered, so the chat can't be used to test numbers
    f.data.mobile = m; f.step = "otp";
    if (!sendOtp(st, out, m)) st.flow = null;
    return;
  }
  if (!otpStep(st, out, input, f.data.mobile)) return;
  const donor = DB.findDonorByMobile(f.data.mobile);
  const resume = f.data.resume;
  st.flow = null;
  if (!donor) { out.push(M("admin", T(L, "id_notfound"), { buttons: [B(T(L, "qa_register"), "qa:register"), menuBtn(L)] })); return; }
  st.identity = { donorId: donor.id, via: "otp" };
  markVerified(donor.id);
  out.push(M("admin", T(L, "id_ok", { name: donor.name.split(" ")[0] })));
  start(st, out, ctx, resume.name, resume.seed);
};

// registration
const regFields = (L, d) => [
  [T(L, "f_name"), d.name], [T(L, "f_dob"), fmtKey(d.dob, L)], [T(L, "f_mobile"), `${d.mobile} ✔`], [T(L, "f_email"), d.email || "—"],
  ...(d.gender ? [[T(L, "f_gender"), T(L, `g_${d.gender}`)]] : []),
  [T(L, "f_group"), d.group ? `${d.group} (${T(L, "f_unverified")})` : T(L, "reg_group_unknown")],
  [T(L, "f_state"), sName(d.state, L)], [T(L, "f_district"), d.district ? dName(d.district, L) : T(L, "reg_other")], [T(L, "f_city"), d.city],
  [T(L, "f_bank"), d.preferredFacId ? facName(d.preferredFacId) : T(L, "reg_nopref")], [T(L, "f_comm"), commLabel(L, d.commPrefs)],
];
const commLabel = (L, prefs = []) => (prefs.length ? prefs.map((p) => T(L, `comm_${p}`)).join(" + ") : T(L, "comm_none"));
function commButtons(L, cfg, hasEmail) {
  const opts = [];
  if (cfg.comms.sms) opts.push(B(T(L, "comm_sms"), "comm:sms"));
  if (cfg.comms.sms && cfg.comms.email && hasEmail) opts.push(B(`${T(L, "comm_sms")} + ${T(L, "comm_email")}`, "comm:sms,email"));
  if (cfg.comms.email && hasEmail) opts.push(B(T(L, "comm_email"), "comm:email"));
  if (cfg.comms.whatsapp) opts.push(B(T(L, "comm_whatsapp"), "comm:whatsapp"));
  opts.push(B(T(L, "comm_none"), "comm:"));
  return opts;
}
ASK.register = (st, out, ctx) => {
  const L = st.lang, d = st.flow.data, c = [cancelBtn(L)];
  switch (st.flow.step) {
    case "name": return out.push(M("admin", T(L, "reg_name"), { buttons: c }));
    case "dob": return out.push(M("admin", T(L, "reg_dob"), { input: "date", buttons: c }));
    case "mobile": return out.push(M("admin", T(L, "reg_mobile"), { input: "tel", buttons: c }));
    case "otp": return sendOtp(st, out, d.mobile);
    case "email": return out.push(M("admin", T(L, "reg_email"), { input: "email", buttons: [B(T(L, "ui_skip"), "skip"), ...c] }));
    case "gender": return out.push(M("admin", T(L, "reg_gender"), { buttons: [...["female", "male", "other", "na"].map((g) => B(T(L, `g_${g}`), `g:${g}`)), ...c] }));
    case "group": return out.push(M("admin", T(L, "reg_group"), { buttons: [...BLOOD_GROUPS.map((g) => B(g, `grp:${g}`)), B(T(L, "reg_group_unknown"), "grp:"), ...c] }));
    case "state": return out.push(M("admin", T(L, "reg_state"), { buttons: [...stateBtns(L), ...c] }));
    case "district": return out.push(M("admin", T(L, "reg_district"), { buttons: [...DISTRICTS.filter((x) => x.state === d.state).map((x) => B(dName(x.id, L), `dist:${x.id}`)), B(T(L, "reg_other"), "dist:"), ...c] }));
    case "city": return out.push(M("admin", T(L, "reg_city"), { buttons: c }));
    case "bank": {
      const dir = DB.directory();
      const list = d.district ? dir.filter((f) => f.district === d.district) : [];
      const opts = (list.length ? list : dir.filter((f) => f.state === d.state)).slice(0, 8);
      return out.push(M("admin", T(L, "reg_bank"), { buttons: [...opts.map((f) => B(f.name, `fac:${f.id}`)), B(T(L, "reg_nopref"), "fac:"), ...c] }));
    }
    case "comm": return out.push(M("admin", T(L, "reg_comm"), { buttons: [...commButtons(L, ctx.cfg, !!d.email), ...c] }));
    case "summary": return out.push(M("admin", T(L, "reg_summary"), { card: { title: T(L, "qa_register"), rows: regFields(L, d) }, buttons: [B(T(L, "reg_continue"), "ok"), B(T(L, "reg_edit"), "restart"), ...c] }));
    case "consent": return out.push(M("admin", T(L, "reg_consent"), { consent: true, buttons: [B(T(L, "reg_consent_yes"), "consent:yes"), B(T(L, "reg_consent_no"), "consent:no")] }));
    default: return null;
  }
};
STEP.register = (st, out, ctx, input) => {
  const L = st.lang, f = st.flow, d = f.data, v = input.value || "", text = input.text || "";
  const go = (step) => { f.step = step; ASK.register(st, out, ctx); };
  const bad = (key) => { out.push(M("admin", T(L, key))); ASK.register(st, out, ctx); };
  switch (f.step) {
    case "name": if (!validName(text)) return bad("reg_name_bad"); d.name = text.trim().replace(/\s+/g, " "); return go("dob");
    case "dob": {
      const key = parseDob(text, today());
      if (!key) return bad("reg_dob_bad");
      const age = ageOn(key, today());
      if (age < 18) { st.flow = null; return out.push(M("admin", T(L, "reg_underage"), { buttons: [B(T(L, "qa_elig"), "qa:elig"), menuBtn(L)] })); }
      if (age >= 60) { st.flow = null; return out.push(M("admin", T(L, "reg_overage"), { buttons: [B(T(L, "qa_locate"), "qa:locate"), menuBtn(L)] })); }
      d.dob = key; return go("mobile");
    }
    case "mobile": { const m = normMobile(text); if (!m) return bad("reg_mobile_bad"); d.mobile = m; return go("otp"); }
    case "otp": {
      if (!otpStep(st, out, input, d.mobile)) return;
      const existing = DB.findDonorByMobile(d.mobile);
      if (existing) { // the person proved they own the number, so they may see that record
        st.flow = null; st.identity = { donorId: existing.id, via: "otp" }; markVerified(existing.id);
        return out.push(M("admin", T(L, "reg_mobile_exists"), { buttons: [B(T(L, "qa_history"), "qa:history"), B(T(L, "qa_book"), "qa:book"), menuBtn(L)] }));
      }
      return go("email");
    }
    case "email":
      if (v === "skip") d.email = "";
      else if (validEmail(text)) d.email = text.trim().toLowerCase();
      else return bad("reg_email_bad");
      return go(ctx.cfg.askGender ? "gender" : "group");
    case "gender": if (!v.startsWith("g:")) return ASK.register(st, out, ctx); d.gender = v.slice(2); return go("group");
    case "group": {
      if (v.startsWith("grp:")) d.group = v.slice(4) || null;
      else { const g = parseGroup(text); if (!g && !/know|pata|पता|ਪਤਾ|معلوم/.test(text.toLowerCase())) return ASK.register(st, out, ctx); d.group = g; }
      return go("state");
    }
    case "state": {
      const s = v.startsWith("state:") ? v.slice(6) : parsePlace(text).state;
      if (!s) return ASK.register(st, out, ctx);
      d.state = s; return go("district");
    }
    case "district": {
      if (v.startsWith("dist:")) d.district = v.slice(5) || null;
      else { const p = parsePlace(text); d.district = p.district && DISTRICTS.find((x) => x.id === p.district)?.state === d.state ? p.district : null; if (!d.district && !text) return ASK.register(st, out, ctx); }
      return go("city");
    }
    case "city": if (!validCity(text)) return bad("reg_city_bad"); d.city = text.trim(); return go("bank");
    case "bank": {
      if (v.startsWith("fac:")) d.preferredFacId = v.slice(4) || null;
      else { const hit = DB.directory().find((x) => text && x.name.toLowerCase().includes(text.toLowerCase())); if (!hit) return ASK.register(st, out, ctx); d.preferredFacId = hit.id; }
      return go("comm");
    }
    case "comm": if (!v.startsWith("comm:")) return ASK.register(st, out, ctx); d.commPrefs = v.slice(5).split(",").filter(Boolean); return go("summary");
    case "summary":
      if (v === "restart") { f.data = {}; return go("name"); }
      if (v === "ok") return go("consent");
      return ASK.register(st, out, ctx);
    case "consent": {
      if (v === "consent:no") { st.flow = null; return out.push(M("admin", T(L, "reg_no_consent"), { buttons: menuButtons(L) })); }
      if (v !== "consent:yes") return ASK.register(st, out, ctx);
      const res = DB.registerDonor(d, L, st.sid);
      st.flow = null;
      if (!res.ok) return out.push(M("admin", T(L, res.error === "email" ? "reg_email_bad" : "reg_mobile_exists"), { buttons: menuButtons(L) }));
      DB.queueNotification(res.donor, "registration_confirmation", T(L, "ntf_reg", { uid: res.donor.uid }));
      st.identity = { donorId: res.donor.id, via: "otp" };
      markVerified(res.donor.id);
      const buttons = [B(T(L, "qa_book"), "qa:book"), B(T(L, "qa_camps"), "qa:camps")];
      if (!ctx.user) buttons.push(B(T(L, "reg_signin"), "signin"));
      buttons.push(menuBtn(L));
      return out.push(M("admin", T(L, "reg_done", { uid: res.donor.uid }), { demo: true, card: { title: res.donor.name, rows: [[T(L, "f_uid"), res.donor.uid], [T(L, "f_mobile"), maskMobile(res.donor.mobile)], [T(L, "f_group"), d.group ? `${d.group} (${T(L, "f_unverified")})` : "—"]] }, buttons }));
    }
    default: return null;
  }
};

// locator
ASK.locate = (st, out) => {
  const L = st.lang;
  out.push(M("verified", T(L, "loc_ask"), { geo: true, buttons: [B(T(L, "loc_geo"), "geo"), ...stateBtns(L), menuBtn(L)] }));
};
STEP.locate = (st, out, ctx, input) => {
  const L = st.lang;
  if (input.value?.startsWith("state:")) return showBanks(st, out, ctx, { state: input.value.slice(6) });
  const p = input.text ? parsePlace(input.text) : {};
  if (placeFound(p)) return showBanks(st, out, ctx, p);
  if (input.text && detectIntent(input.norm)) { st.flow = null; return route(st, out, ctx, input.text, input.norm); }
  out.push(M("verified", T(L, "loc_none", { place: input.text || "—" })));
  ASK.locate(st, out, ctx);
};
function facCard(L, f) {
  const tags = [T(L, f.open24 ? "loc_hours24" : "loc_hoursday"), T(L, f.appointments ? "loc_appt_yes" : "loc_appt_no")];
  if (f.km != null) tags.unshift(T(L, "loc_km", { km: Math.round(f.km) }));
  return {
    title: f.name, badge: f.verified ? null : T(L, "loc_unverified"),
    rows: [[T(L, "f_place"), `${f.address}${f.pin ? ` – ${f.pin}` : ""}`], [T(L, "ui_call"), f.phone || T(L, "loc_nophone")]],
    tags, tel: f.phone || null, directions: `https://www.google.com/maps/dir/?api=1&destination=${f.lat},${f.lng}`,
  };
}
function showBanks(st, out, ctx, place) {
  const L = st.lang;
  const list = searchFacilities(DB.directory(), place);
  const label = placeLabel(place, L, T(L, "loc_nearyou"));
  DB.logEvent("locator_search", { lang: L, sid: st.sid });
  st.flow = null;
  if (!list.length) { out.push(M("verified", T(L, "loc_none", { place: label }), { buttons: [B(T(L, "loc_geo"), "geo"), ...stateBtns(L), menuBtn(L)], geo: true })); return; }
  out.push(M("verified", T(L, "loc_found", { n: list.length, place: label }), {
    demo: true, cards: list.map((f) => facCard(L, f)),
    map: { points: list.map((f, i) => ({ lat: f.lat, lng: f.lng, n: i + 1, label: f.name })), me: place.coords || null },
    note: T(L, "loc_note"),
    buttons: [B(T(L, "qa_book"), "qa:book"), B(T(L, "qa_camps"), "qa:camps"), menuBtn(L)],
  }));
}

// appointment booking / rescheduling
function nextEligibleKey(donor) {
  const k = DB.dmyToKey(donor.nextEligible);
  return k && k > today() ? k : null;
}
function bookStart(st, out, ctx, donor, { rescheduleRef, facId }) {
  st.flow = { name: "book", step: rescheduleRef ? "date" : "bank", data: { donorId: donor.id, rescheduleRef: rescheduleRef || null, facId: facId || null } };
  ASK.book(st, out, ctx);
}
ASK.book = (st, out, ctx) => {
  const L = st.lang, d = st.flow.data, c = cancelBtn(L);
  const donor = DB.getDonor(d.donorId);
  if (st.flow.step === "bank") {
    const all = DB.directory().filter((f) => DB.schedulable(f.id));
    let list = all.filter((f) => f.state === donor.region);
    if (!list.length) { out.push(M("verified", T(L, "bk_no_banks_state"))); list = all; }
    list.sort((a, b) => (b.id === donor.preferredFacId) - (a.id === donor.preferredFacId));
    out.push(M("verified", T(L, "bk_choose_bank"), { demo: true, buttons: [...list.map((f) => B(`${f.id === donor.preferredFacId ? "★ " : ""}${f.name}`, `fac:${f.id}`)), c] }));
  } else if (st.flow.step === "date") {
    const notBefore = nextEligibleKey(donor);
    const dates = DB.openDates(d.facId, { notBefore, ignoreRef: d.rescheduleRef });
    if (notBefore) out.push(M("eligibility", T(L, "bk_eligible_from", { date: fmtKey(notBefore, L) })));
    if (!dates.length) {
      st.flow.step = "bank";
      out.push(M("verified", T(L, "bk_none_dates", { bank: facName(d.facId) })));
      if (!d.rescheduleRef) return ASK.book(st, out, ctx);
      st.flow = null; return out.push(M("verified", T(L, "anything_else"), { buttons: menuButtons(L) }));
    }
    out.push(M("verified", T(L, "bk_choose_date", { bank: facName(d.facId) }), { demo: true, buttons: [...dates.slice(0, 10).map((x) => B(fmtKey(x.date, L, false), `date:${x.date}`)), c] }));
  } else if (st.flow.step === "slot") {
    const slots = DB.openSlots(d.facId, d.date, d.rescheduleRef);
    if (!slots.length) { st.flow.step = "date"; out.push(M("verified", T(L, "bk_slot_gone"))); return ASK.book(st, out, ctx); }
    out.push(M("verified", T(L, "bk_choose_slot", { date: fmtKey(d.date, L) }), { demo: true, buttons: [...slots.map((s) => B(`${s.time} · ${T(L, "bk_slots_left", { n: s.left })}`, `time:${s.time}`)), c] }));
  } else if (st.flow.step === "confirm") {
    const f = DB.directory().find((x) => x.id === d.facId);
    out.push(M("verified", T(L, "bk_confirm"), {
      card: { title: f.name, rows: [[T(L, "f_place"), `${f.address} – ${f.pin}`], [T(L, "f_date"), fmtKey(d.date, L)], [T(L, "f_time"), d.time], [T(L, "f_uid"), donor.uid], ...(d.rescheduleRef ? [[T(L, "f_ref"), d.rescheduleRef]] : [])] },
      buttons: [B(T(L, "bk_confirm_yes"), "yes"), B(T(L, "bk_other_slot"), "other"), c],
    }));
  }
};
const apptTexts = (L) => {
  const vars = (a) => ({ ref: a.ref, bank: facName(a.facId), date: fmtKey(a.date, L), time: a.time });
  return { confirm: (a) => T(L, "ntf_appt", vars(a)), reminder: (a) => T(L, "ntf_reminder", vars(a)), cancel: (a) => T(L, "ntf_cancel", vars(a)) };
};
STEP.book = (st, out, ctx, input) => {
  const L = st.lang, f = st.flow, d = f.data, v = input.value || "";
  if (f.step === "bank") {
    const id = v.startsWith("fac:") ? v.slice(4) : DB.directory().find((x) => DB.schedulable(x.id) && input.text && x.name.toLowerCase().includes(input.text.toLowerCase()))?.id;
    if (!id || !DB.schedulable(id)) return ASK.book(st, out, ctx);
    d.facId = id; f.step = "date"; return ASK.book(st, out, ctx);
  }
  if (f.step === "date") { if (!v.startsWith("date:")) return ASK.book(st, out, ctx); d.date = v.slice(5); f.step = "slot"; return ASK.book(st, out, ctx); }
  if (f.step === "slot") { if (!v.startsWith("time:")) return ASK.book(st, out, ctx); d.time = v.slice(5); f.step = "confirm"; return ASK.book(st, out, ctx); }
  if (f.step === "confirm") {
    if (v === "other") { f.step = "date"; return ASK.book(st, out, ctx); }
    if (v !== "yes") return ASK.book(st, out, ctx);
    const texts = apptTexts(L);
    const res = d.rescheduleRef
      ? DB.rescheduleAppointment({ ref: d.rescheduleRef, donorId: d.donorId, date: d.date, time: d.time, lang: L, sid: st.sid }, texts)
      : DB.bookAppointment({ donorId: d.donorId, facId: d.facId, date: d.date, time: d.time, lang: L, sid: st.sid }, texts);
    if (!res.ok) { f.step = "date"; out.push(M("verified", T(L, "bk_slot_gone"))); return ASK.book(st, out, ctx); }
    st.flow = null;
    const a = res.appt, fac = DB.directory().find((x) => x.id === a.facId);
    const text = d.rescheduleRef ? T(L, "bk_rescheduled", { ref: a.ref, date: fmtKey(a.date, L), time: a.time }) : T(L, "bk_done", { ref: a.ref, h: ctx.cfg.comms.reminderHours });
    return out.push(M("verified", text, {
      demo: true, card: { title: fac.name, rows: [[T(L, "f_ref"), a.ref], [T(L, "f_date"), fmtKey(a.date, L)], [T(L, "f_time"), a.time], [T(L, "f_place"), fac.address]], directions: `https://www.google.com/maps/dir/?api=1&destination=${fac.lat},${fac.lng}`, tel: fac.phone },
      buttons: [B(T(L, "bk_manage"), "qa:manage"), menuBtn(L)],
    }));
  }
  return null;
};

// manage appointments
function showAppointments(st, out, ctx, donor) {
  const L = st.lang;
  const { upcoming, past } = DB.appointmentsOf(donor.id);
  st.flow = { name: "manage", step: "list", data: { donorId: donor.id } };
  out.push(M("verified", upcoming.length ? T(L, "bk_upcoming") : T(L, "bk_none"), {
    demo: true,
    cards: upcoming.map((a) => ({ title: facName(a.facId), rows: [[T(L, "f_ref"), a.ref], [T(L, "f_date"), fmtKey(a.date, L)], [T(L, "f_time"), a.time]], actions: [B(T(L, "bk_reschedule"), `re:${a.ref}`), B(T(L, "bk_cancel"), `x:${a.ref}`)] })),
    table: past.length ? { title: T(L, "bk_past"), columns: [T(L, "f_ref"), T(L, "f_centre"), T(L, "f_date"), T(L, "f_status")], rows: past.map((a) => [a.ref, facName(a.facId), fmtKey(a.date, L), T(L, a.status === "cancelled" ? "st_cancelled" : a.status === "attended" ? "st_attended" : "st_past")]) } : null,
    buttons: [B(T(L, "bk_new"), "qa:book"), menuBtn(L)],
  }));
}
STEP.manage = (st, out, ctx, input) => {
  const L = st.lang, f = st.flow, v = input.value || "";
  const donor = DB.getDonor(f.data.donorId);
  const appt = (ref) => DB.appointmentsOf(donor.id).upcoming.find((a) => a.ref === ref);
  if (v.startsWith("re:")) { const a = appt(v.slice(3)); if (!a) return showAppointments(st, out, ctx, donor); return bookStart(st, out, ctx, donor, { rescheduleRef: a.ref, facId: a.facId }); }
  if (v.startsWith("x:")) {
    const a = appt(v.slice(2)); if (!a) return showAppointments(st, out, ctx, donor);
    f.step = "confirmCancel"; f.data.ref = a.ref;
    return out.push(M("verified", T(L, "bk_cancel_confirm", { ref: a.ref, date: fmtKey(a.date, L), time: a.time }), { buttons: [B(T(L, "bk_cancel"), "yes"), B(T(L, "bk_keep"), "no")] }));
  }
  if (f.step === "confirmCancel") {
    if (v === "yes") {
      const res = DB.cancelAppointment({ ref: f.data.ref, donorId: donor.id, lang: L, sid: st.sid }, apptTexts(L).cancel);
      st.flow = null;
      if (res.ok) return out.push(M("verified", T(L, "bk_cancelled", { ref: res.appt.ref }), { buttons: [B(T(L, "bk_new"), "qa:book"), menuBtn(L)] }));
    }
    return showAppointments(st, out, ctx, donor);
  }
  if (input.text) { st.flow = null; return route(st, out, ctx, input.text, input.norm); }
  return showAppointments(st, out, ctx, donor);
};
ASK.manage = (st, out, ctx) => showAppointments(st, out, ctx, DB.getDonor(st.flow.data.donorId));

// profile & donation history (only the verified donor's own record)
function showProfile(st, out, ctx, donor) {
  const L = st.lang;
  const history = donor.history || [];
  const { upcoming } = DB.appointmentsOf(donor.id);
  const next = DB.dmyToKey(donor.nextEligible);
  st.flow = { name: "profile", step: "menu", data: { donorId: donor.id } };
  out.push(M("admin", T(L, "hi_profile"), {
    demo: true,
    card: { title: donor.name, rows: [
      [T(L, "f_uid"), donor.uid || "—"],
      [T(L, "f_group"), donor.bloodGroup ? `${donor.bloodGroup} (${T(L, donor.groupVerified ? "f_verified" : "f_unverified")})` : "—"],
      [T(L, "f_state"), sName(donor.region, L)], [T(L, "f_district"), donor.district ? dName(donor.district, L) : "—"], [T(L, "f_city"), donor.city || "—"],
      [T(L, "f_mobile"), donor.mobile ? maskMobile(donor.mobile) : "—"], [T(L, "f_email"), donor.email || "—"],
      [T(L, "f_bank"), donor.preferredFacId ? facName(donor.preferredFacId) : "—"], [T(L, "f_comm"), commLabel(L, donor.commPrefs)],
      ...(next ? [[T(L, "f_next"), fmtKey(next, L)]] : []),
    ] },
  }));
  out.push(M("verified", `${T(L, "hi_history")} (${history.length})`, {
    demo: true,
    table: history.length ? { columns: [T(L, "f_date"), T(L, "f_centre"), T(L, "f_comp"), T(L, "f_status")], rows: history.map((h) => [h.date, h.centre, h.comp, h.status]) } : null,
    text2: history.length ? null : T(L, "hi_none"),
    cards: upcoming.map((a) => ({ title: `${T(L, "bk_upcoming")}: ${facName(a.facId)}`, rows: [[T(L, "f_ref"), a.ref], [T(L, "f_date"), fmtKey(a.date, L)], [T(L, "f_time"), a.time]] })),
    buttons: [
      B(T(L, "hi_update"), "upd"), B(T(L, "hi_prefs"), "prefs"), B(T(L, "hi_correct"), "cor"), B(T(L, "bk_manage"), "qa:manage"),
      ...(!ctx.user ? [B(T(L, "reg_signin"), "signin")] : []), ...(st.identity && !ctx.user ? [B(T(L, "id_forget"), "forget")] : []), menuBtn(L),
    ],
  }));
}
ASK.profile = (st, out, ctx) => {
  const L = st.lang, f = st.flow, c = cancelBtn(L);
  if (f.step === "menu") return showProfile(st, out, ctx, DB.getDonor(f.data.donorId));
  if (f.step === "updWhich") return out.push(M("admin", T(L, "up_which"), { buttons: [B(T(L, "f_email"), "field:email"), B(T(L, "f_city"), "field:city"), c] }));
  if (f.step === "updValue") return out.push(M("admin", T(L, f.data.field === "email" ? "up_email" : "up_city"), { input: f.data.field === "email" ? "email" : null, buttons: [c] }));
  if (f.step === "prefs") { const donor = DB.getDonor(f.data.donorId); return out.push(M("admin", T(L, "pref_ask"), { buttons: [...commButtons(L, ctx.cfg, !!donor.email), c] })); }
  if (f.step === "corWhich") return out.push(M("admin", T(L, "cr_which"), { buttons: [["f_name", "name"], ["f_dob", "dob"], ["f_group", "group"], ["f_mobile", "mobile"], ["reg_other", "other"]].map(([k, v]) => B(T(L, k), `field:${v}`)).concat(c) }));
  if (f.step === "corDesc") return out.push(M("admin", T(L, "cr_desc"), { buttons: [c] }));
  return null;
};
STEP.profile = (st, out, ctx, input) => {
  const L = st.lang, f = st.flow, v = input.value || "", text = input.text || "";
  const donor = DB.getDonor(f.data.donorId);
  if (!donor) { st.flow = null; return out.push(M("general", T(L, "ui_error"), { buttons: menuButtons(L) })); }
  const go = (step) => { f.step = step; ASK.profile(st, out, ctx); };
  if (f.step === "menu") {
    if (v === "upd") return go("updWhich");
    if (v === "prefs") return go("prefs");
    if (v === "cor") return go("corWhich");
    if (text) { st.flow = null; return route(st, out, ctx, text, input.norm); }
    return ASK.profile(st, out, ctx);
  }
  if (f.step === "updWhich") { if (!v.startsWith("field:")) return ASK.profile(st, out, ctx); f.data.field = v.slice(6); return go("updValue"); }
  if (f.step === "updValue") {
    const field = f.data.field;
    const ok = field === "email" ? validEmail(text) : validCity(text);
    if (!ok) { out.push(M("admin", T(L, field === "email" ? "reg_email_bad" : "reg_city_bad"))); return ASK.profile(st, out, ctx); }
    const res = DB.updateDonor(donor.id, { [field]: field === "email" ? text.trim().toLowerCase() : text.trim() });
    if (!res.ok) { out.push(M("admin", T(L, "reg_email_bad"))); return ASK.profile(st, out, ctx); }
    out.push(M("admin", T(L, "up_saved")));
    return go("menu");
  }
  if (f.step === "prefs") {
    if (!v.startsWith("comm:")) return ASK.profile(st, out, ctx);
    const prefs = v.slice(5).split(",").filter(Boolean);
    DB.updateDonor(donor.id, { commPrefs: prefs });
    out.push(M("admin", T(L, "pref_saved", { prefs: commLabel(L, prefs) })));
    return go("menu");
  }
  if (f.step === "corWhich") { if (!v.startsWith("field:")) return ASK.profile(st, out, ctx); f.data.field = v.slice(6); return go("corDesc"); }
  if (f.step === "corDesc") {
    if (text.length < 3) return ASK.profile(st, out, ctx);
    const rec = DB.createCorrection(donor.id, f.data.field, text);
    out.push(M("admin", T(L, "cr_done", { ref: rec.ref })));
    return go("menu");
  }
  return null;
};

// camps
ASK.camps = (st, out) => {
  const L = st.lang;
  out.push(M("verified", T(L, "cp_ask"), { buttons: [...stateBtns(L), B(T(L, "cp_all"), "state:all"), menuBtn(L)] }));
};
STEP.camps = (st, out, ctx, input) => {
  const v = input.value || "";
  if (v.startsWith("state:")) return showCamps(st, out, ctx, v === "state:all" ? {} : { state: v.slice(6) });
  if (v.startsWith("camp:")) return start(st, out, ctx, "campReg", { campId: v.slice(5) });
  const p = input.text ? parsePlace(input.text) : {};
  if (placeFound(p)) return showCamps(st, out, ctx, p);
  if (input.text) { st.flow = null; return route(st, out, ctx, input.text, input.norm); }
  return ASK.camps(st, out, ctx);
};
function showCamps(st, out, ctx, place) {
  const L = st.lang;
  let list = DB.upcomingCamps();
  if (place.district) list = list.filter((c) => c.district === place.district || (!c.district && c.region === place.state));
  else if (place.state) list = list.filter((c) => c.region === place.state);
  const label = place.state || place.district ? placeLabel(place, L, "") : T(L, "cp_all");
  DB.logEvent("camp_search", { lang: L, sid: st.sid });
  st.flow = { name: "camps", step: "list", data: {} };
  if (!list.length) { out.push(M("verified", T(L, "cp_none", { place: label }), { buttons: [...stateBtns(L), B(T(L, "cp_all"), "state:all"), menuBtn(L)] })); return; }
  out.push(M("verified", T(L, "cp_found", { n: list.length, place: label }), {
    demo: true, note: T(L, "cp_note"),
    cards: list.slice(0, 8).map((c) => {
      const left = DB.campSeatsLeft(c);
      return {
        title: c.location,
        rows: [[T(L, "f_date"), fmtKey(DB.dmyToKey(c.date), L)], [T(L, "f_timing"), c.time || "—"], [T(L, "f_venue"), `${c.location}${c.district ? `, ${dName(c.district, L)}` : ""} (${sName(c.region, L)})`], [T(L, "f_org"), c.organiser]],
        tags: left == null ? [] : [left > 0 ? T(L, "cp_seats", { n: left }) : T(L, "cp_full")],
        actions: left == null || left > 0 ? [B(T(L, "cp_register"), `camp:${c.id}`)] : [],
      };
    }),
    buttons: [menuBtn(L)],
  }));
}
function campRegister(st, out, ctx, donor, campId) {
  const L = st.lang;
  const camp = DB.upcomingCamps().find((c) => c.id === campId);
  st.flow = null;
  if (!camp) return out.push(M("general", T(L, "not_understood"), { buttons: menuButtons(L) }));
  const text = T(L, "ntf_camp", { camp: camp.location, date: fmtKey(DB.dmyToKey(camp.date), L), time: camp.time || "" });
  const res = DB.registerCampInterest(campId, donor.id, L, st.sid, text);
  const key = res.ok ? "cp_registered" : res.error === "already" ? "cp_already" : "cp_full";
  out.push(M("verified", T(L, key, { camp: camp.location, date: fmtKey(DB.dmyToKey(camp.date), L) }), { demo: true, buttons: [B(T(L, "qa_camps"), "qa:camps"), menuBtn(L)] }));
}

// emergency assistance — never claims availability, never makes clinical decisions
function nextEmergency(st, out, ctx) {
  const d = st.flow.data;
  st.flow.step = !d.group ? "group" : !d.comp ? "comp" : !d.qty ? "qty" : !d.place ? "loc" : "results";
  if (st.flow.step === "results") return emergencyResults(st, out, ctx);
  ASK.emergency(st, out, ctx);
}
ASK.emergency = (st, out, ctx) => {
  const L = st.lang, f = st.flow, c = cancelBtn(L);
  const ns = B(T(L, "em_notsure"), "ns");
  switch (f.step) {
    case "group": return out.push(M("emergency", T(L, "em_group"), { buttons: [...BLOOD_GROUPS.map((g) => B(g, `grp:${g}`)), ns, c] }));
    case "comp": return out.push(M("emergency", T(L, "em_comp"), { buttons: [...COMP_OPTIONS.map((o) => B(o.label, `comp:${o.id}`)), ns, c] }));
    case "qty": return out.push(M("emergency", T(L, "em_qty"), { buttons: [...["1", "2", "3", "4+"].map((q) => B(q, `qty:${q}`)), ns, c] }));
    case "loc": return out.push(M("emergency", T(L, "em_loc"), { geo: true, buttons: [B(T(L, "loc_geo"), "geo"), ...stateBtns(L), c] }));
    case "results": return emergencyResults(st, out, ctx);
    case "cbName": return out.push(M("emergency", T(L, "em_cb_name"), { buttons: [c] }));
    case "cbMobile": return out.push(M("emergency", T(L, "em_cb_mobile"), { input: "tel", buttons: [c] }));
    case "cbConsent": return out.push(M("emergency", T(L, "em_cb_consent"), { buttons: [B(T(L, "yes"), "yes"), B(T(L, "no"), "no")] }));
    default: return null;
  }
};
STEP.emergency = (st, out, ctx, input) => {
  const L = st.lang, f = st.flow, d = f.data, v = input.value || "", text = input.text || "";
  switch (f.step) {
    case "group": d.group = v.startsWith("grp:") ? v.slice(4) : v === "ns" ? "?" : parseGroup(text); if (!d.group) return ASK.emergency(st, out, ctx); return nextEmergency(st, out, ctx);
    case "comp": d.comp = v.startsWith("comp:") ? v.slice(5) : v === "ns" ? "?" : parseComp(text); if (!d.comp) return ASK.emergency(st, out, ctx); return nextEmergency(st, out, ctx);
    case "qty": d.qty = v.startsWith("qty:") ? v.slice(4) : v === "ns" ? "?" : (toAscii(text).match(/\d{1,2}/) || [])[0]; if (!d.qty) return ASK.emergency(st, out, ctx); return nextEmergency(st, out, ctx);
    case "loc": {
      const p = v.startsWith("state:") ? { state: v.slice(6) } : parsePlace(text);
      if (!placeFound(p)) { out.push(M("emergency", T(L, "loc_none", { place: text || "—" }))); return ASK.emergency(st, out, ctx); }
      d.place = p; return nextEmergency(st, out, ctx);
    }
    case "results": if (v === "cb") { f.step = "cbName"; return ASK.emergency(st, out, ctx); } if (text) { st.flow = null; return route(st, out, ctx, text, input.norm); } return null;
    case "cbName": if (!validName(text)) { out.push(M("emergency", T(L, "reg_name_bad"))); return ASK.emergency(st, out, ctx); } d.cbName = text.trim(); f.step = "cbMobile"; return ASK.emergency(st, out, ctx);
    case "cbMobile": { const m = normMobile(text); if (!m) { out.push(M("emergency", T(L, "reg_mobile_bad"))); return ASK.emergency(st, out, ctx); } d.cbMobile = m; f.step = "cbConsent"; return ASK.emergency(st, out, ctx); }
    case "cbConsent": {
      if (v !== "yes") { f.step = "results"; return out.push(M("emergency", T(L, "cancelled"), { buttons: [B(T(L, "em_escalate"), "cb"), menuBtn(L)] })); }
      const e = DB.createEscalation({ type: "emergency-callback", topic: "emergency", lang: L, sid: st.sid, contact: { name: d.cbName, mobile: d.cbMobile }, need: { group: d.group, comp: d.comp, qty: d.qty, place: placeLabel(d.place, "en", "shared location") } });
      st.flow = null;
      return out.push(M("emergency", T(L, "em_cb_done", { ref: e.ref }), { urgent: true, contacts: contactsFor(ctx, d.place), buttons: [menuBtn(L)] }));
    }
    default: return null;
  }
};
function contactsFor(ctx, place) {
  const state = place?.state || null;
  return ctx.cfg.escalationContacts.filter((c) => c.region === "all" || !state || c.region === state);
}
function emergencyResults(st, out, ctx) {
  const L = st.lang, d = st.flow.data;
  const list = searchFacilities(DB.directory(), d.place, 5);
  const group = d.group === "?" ? T(L, "em_notsure") : d.group;
  const comp = d.comp === "?" ? "" : COMP_OPTIONS.find((o) => o.id === d.comp)?.label || "";
  const label = placeLabel(d.place, L, T(L, "loc_nearyou"));
  // anonymised operational analytics only — no names or numbers
  DB.logEvent("emergency_query", { lang: L, sid: st.sid, meta: { group: d.group, comp: d.comp, state: d.place.state || null, district: d.place.district || null } });
  st.flow.step = "results";
  out.push(M("emergency", T(L, "em_noavail", { group }), { urgent: true }));
  out.push(M("emergency", T(L, "em_result", { need: [group, comp].filter(Boolean).join(" "), place: label }), {
    demo: true, cards: list.map((f) => facCard(L, f)),
    map: list.length ? { points: list.map((f, i) => ({ lat: f.lat, lng: f.lng, n: i + 1, label: f.name })), me: d.place.coords || null } : null,
  }));
  out.push(M("emergency", T(L, "em_steps"), { contactsTitle: T(L, "em_contacts"), contacts: contactsFor(ctx, d.place), buttons: [B(T(L, "em_escalate"), "cb"), menuBtn(L)] }));
}

// escalation to a person
ASK.escalate = (st, out) => {
  const L = st.lang, f = st.flow, c = cancelBtn(L);
  if (f.step === "topic") return out.push(M("admin", T(L, "esc_intro"), { buttons: [["esc_med", "medical"], ["esc_reg", "registration"], ["esc_appt", "appointment"], ["esc_other", "other"]].map(([k, v]) => B(T(L, k), `topic:${v}`)).concat(c) }));
  if (f.step === "contact") return out.push(M("admin", T(L, "esc_contact"), { input: "tel", buttons: [B(T(L, "ui_skip"), "skip"), c] }));
  if (f.step === "consent") return out.push(M("admin", T(L, "em_cb_consent"), { buttons: [B(T(L, "yes"), "yes"), B(T(L, "no"), "no")] }));
  return null;
};
STEP.escalate = (st, out, ctx, input) => {
  const L = st.lang, f = st.flow, v = input.value || "";
  const finish = (contact) => {
    const e = DB.createEscalation({ type: "query", topic: f.data.topic, lang: L, sid: st.sid, contact });
    st.flow = null;
    out.push(M("admin", T(L, "esc_done", { ref: e.ref }), { contacts: contactsFor(ctx, null), buttons: menuButtons(L) }));
  };
  if (f.step === "topic") { if (!v.startsWith("topic:")) return ASK.escalate(st, out, ctx); f.data.topic = v.slice(6); f.step = "contact"; return ASK.escalate(st, out, ctx); }
  if (f.step === "contact") {
    if (v === "skip") return finish(null);
    const m = input.text && normMobile(input.text);
    if (!m) { out.push(M("admin", T(L, "reg_mobile_bad"))); return ASK.escalate(st, out, ctx); }
    f.data.mobile = m; f.step = "consent"; return ASK.escalate(st, out, ctx);
  }
  if (f.step === "consent") return finish(v === "yes" ? { mobile: f.data.mobile } : null);
  return null;
};

export const _test = { route, start };
