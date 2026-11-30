// Data layer for the AI Blood Donor Assistant.
// Reuses the portal's existing entities: donors are the role:"donor" accounts in the user registry (useAuth.js),
// blood banks come from the facility master (networkData FACILITIES), camps from the campaign list (data.js),
// and audit entries go to the shared audit trail (store.js). New assistant-only records live under one
// localStorage key, mirroring the proposed tables:
//   consents (donor_consent_records), appointments (donor_appointments), campRegs (donor_campaign_registrations),
//   feedback (chatbot_feedback), escalations (chatbot_escalations), kb/sources (chatbot_knowledge_sources),
//   events (anonymised analytics — no message text, no medical answers), unanswered (scrubbed question text),
//   corrections (profile correction requests), outbox (notification queue).
// Chat transcripts themselves are NOT stored here — they stay in the visitor's sessionStorage only.
import { useSyncExternalStore } from "react";
import { getUsers, saveUsers } from "./useAuth.js";
import { now, audit } from "./store.js";
import { FACILITIES, facById, DAY } from "./networkData.js";
import { camps as CAMPS, donors as DONOR_ROSTER } from "./data.js";
import { KB_SEED, KB_SOURCES, DIRECTORY, SLOT_TIMES, SLOT_CAPACITY, BOOKING_WINDOW_DAYS } from "./donorKB.js";

const KEY = "bloodlink_donor_assistant_v1";
const VERSION = 1;
const listeners = new Set();
const IST = 5.5 * 3600000;

// ---------- dates (all appointment dates are IST calendar days, "YYYY-MM-DD") ----------
export const dateKey = (ts) => new Date(ts + IST).toISOString().slice(0, 10);
export const keyToTs = (key, time = "00:00") => Date.parse(`${key}T${time}:00+05:30`);
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
// "13 Nov 2026" → "2026-11-13" (format used by the existing donor records and camp list)
export function dmyToKey(s) {
  const m = String(s || "").match(/(\d{1,2})\s+([A-Za-z]{3})\w*\s+(\d{4})/);
  if (!m || MONTHS[m[2].toLowerCase()] == null) return null;
  return `${m[3]}-${String(MONTHS[m[2].toLowerCase()] + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}
const weekday = (key) => new Date(`${key}T12:00:00Z`).getUTCDay(); // 0 = Sunday

// ---------- seed ----------
const DEFAULT_CONFIG = {
  welcome: { en: "", hi: "", pa: "", ur: "" }, // empty → built-in welcome text
  languages: { en: true, hi: true, pa: true, ur: true },
  autoDetect: true,
  askGender: false, // only ask gender if the approved registration workflow requires it
  comms: { sms: true, email: true, whatsapp: false, reminderHours: 24, gatewayConnected: false },
  retentionDays: 90,
  escalationContacts: [
    { id: "ec1", name: "National ambulance service", role: "Ambulance", phone: "108", region: "all", demo: false },
    { id: "ec2", name: "Emergency response (ERSS)", role: "Emergency", phone: "112", region: "all", demo: false },
    { id: "ec3", name: "J&K blood transfusion escalation desk", role: "Escalation desk", phone: "Configure in Donor Assistant Management", region: "jk", demo: true },
    { id: "ec4", name: "Ladakh blood transfusion escalation desk", role: "Escalation desk", phone: "Configure in Donor Assistant Management", region: "ladakh", demo: true },
    { id: "ec5", name: "Punjab blood transfusion escalation desk", role: "Escalation desk", phone: "Configure in Donor Assistant Management", region: "punjab", demo: true },
  ],
};

// Deterministic demo analytics so the management dashboard is not empty; every row carries demo:true.
function seedEvents() {
  let s = 20261130;
  const r = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const langs = ["en", "en", "en", "hi", "hi", "pa", "pa", "ur"];
  const kb = KB_SEED.map((e) => e.id);
  const base = Date.parse("2026-11-27T09:00:00+05:30");
  const ev = [];
  for (let i = 0; i < 160; i++) {
    const ts = base - Math.floor(r() * 30) * DAY - Math.floor(r() * 12) * 3600000;
    const lang = langs[Math.floor(r() * langs.length)];
    const sid = `demo-${i}`;
    ev.push({ ts, type: "session_start", lang, sid, demo: true });
    const x = r();
    if (x < 0.32) ev.push({ ts: ts + 60000, type: "faq_hit", lang, sid, meta: { kbId: kb[Math.floor(r() * kb.length)] }, demo: true });
    if (x < 0.1) ev.push({ ts: ts + 90000, type: "registration", lang, sid, demo: true });
    else if (x < 0.22) ev.push({ ts: ts + 90000, type: "booking", lang, sid, demo: true });
    else if (x < 0.52) ev.push({ ts: ts + 90000, type: "locator_search", lang, sid, demo: true });
    else if (x < 0.58) ev.push({ ts: ts + 90000, type: "emergency_query", lang, sid, meta: { group: ["O-", "B+", "A+", "O+"][Math.floor(r() * 4)] }, demo: true });
    else if (x < 0.66) ev.push({ ts: ts + 90000, type: "camp_search", lang, sid, demo: true });
    if (r() < 0.4) ev.push({ ts: ts + 120000, type: "feedback", lang, sid, meta: { rating: r() < 0.86 ? "up" : "down" }, demo: true });
  }
  return ev.sort((a, b) => b.ts - a.ts);
}

function seed() {
  const t = Date.parse("2026-11-27T09:00:00+05:30");
  return {
    version: VERSION,
    config: DEFAULT_CONFIG,
    kb: KB_SEED,
    sources: KB_SOURCES,
    directoryVerified: {}, // facId → { by, ts } once an administrator verifies the directory entry
    consents: [],
    appointments: [
      { ref: "APT-2026-0001", donorId: "u2", facId: "LA-LEH-SNM", date: "2026-08-14", time: "10:30", status: "attended", createdAt: Date.parse("2026-08-10T10:00:00+05:30"), channel: "chatbot", demo: true },
    ],
    campRegs: [],
    outbox: [],
    escalations: [
      { ref: "ESC-2026-0001", ts: t - 2 * DAY, type: "query", topic: "medical", lang: "hi", status: "Open", contact: null, demo: true },
      { ref: "ESC-2026-0002", ts: t - 5 * DAY, type: "emergency-callback", topic: "emergency", lang: "en", status: "Closed", contact: { name: "Demo attendant", mobile: "9000000000" }, need: { group: "O-", comp: "PRBC", qty: 2, place: "Srinagar" }, demo: true },
    ],
    corrections: [],
    feedback: [],
    events: seedEvents(),
    unanswered: [
      { id: "UQ-1", ts: t - 1 * DAY, text: "Do I get a certificate after donating?", lang: "en", status: "open", demo: true },
      { id: "UQ-2", ts: t - 3 * DAY, text: "क्या रक्तदान के बाद छुट्टी मिलती है?", lang: "hi", status: "open", demo: true },
      { id: "UQ-3", ts: t - 4 * DAY, text: "Can I donate during Ramzan fasting?", lang: "en", status: "open", demo: true },
      { id: "UQ-4", ts: t - 9 * DAY, text: "ਕੀ ਖੂਨਦਾਨ ਤੋਂ ਬਾਅਦ ਗੱਡੀ ਚਲਾ ਸਕਦਾ ਹਾਂ?", lang: "pa", status: "open", demo: true },
    ],
  };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.version === VERSION) {
      // add knowledge entries introduced after this browser was seeded, keep administrator edits
      const have = new Set(s.kb.map((e) => e.id));
      return { ...s, config: { ...DEFAULT_CONFIG, ...s.config, comms: { ...DEFAULT_CONFIG.comms, ...s.config?.comms } }, kb: [...s.kb, ...KB_SEED.filter((e) => !have.has(e.id))] };
    }
  } catch { /* unavailable or corrupted storage → fresh seed */ }
  return seed();
}

let state = load();
function commit(patch) {
  state = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: keep in memory */ }
  listeners.forEach((l) => l());
}
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const getDA = () => state;
export function useDonorStore(selector) { return useSyncExternalStore(subscribe, () => selector(state)); }
export function resetDonorAssistantDemo() { state = seed(); commit({}); }

const actor = (donor) => ({ name: donor ? `Donor ${donor.uid}` : "Donor Assistant (public)", role: "donor", id: donor?.id });

// Remove things that look like phone numbers, emails or ID numbers before a question is kept for review.
export const scrub = (text) => String(text).replace(/\S+@\S+/g, "[email]").replace(/\d[\d\s-]{5,}\d/g, "[number]").slice(0, 200);

// ---------- configuration / knowledge base (administrators) ----------
export function setAssistantConfig(patch, user) {
  commit({ config: { ...state.config, ...patch } });
  audit(user, "assistant.config", Object.keys(patch).join(", "));
}
export function saveKBEntry(entry, user) {
  const exists = state.kb.some((e) => e.id === entry.id);
  const next = { ...entry, version: (entry.version || 0) + 1, review: `Edited by ${user.name}`, updatedAt: now() };
  commit({ kb: exists ? state.kb.map((e) => (e.id === entry.id ? next : e)) : [...state.kb, next] });
  audit(user, exists ? "assistant.kb_updated" : "assistant.kb_created", `${entry.id}: ${entry.q[0]}`);
}
export function setKBActive(id, active, user) {
  commit({ kb: state.kb.map((e) => (e.id === id ? { ...e, active } : e)) });
  audit(user, "assistant.kb_status", `${id} → ${active ? "active" : "withdrawn"}`);
}
export function saveSource(src, user) {
  const exists = state.sources.some((s) => s.id === src.id);
  commit({ sources: exists ? state.sources.map((s) => (s.id === src.id ? src : s)) : [...state.sources, src] });
  audit(user, "assistant.source_saved", src.title);
}
export function verifyDirectoryEntry(facId, user) {
  commit({ directoryVerified: { ...state.directoryVerified, [facId]: { by: user.name, ts: now() } } });
  audit(user, "assistant.directory_verified", facById[facId]?.name || facId);
}

// ---------- facility directory ----------
export function directory() {
  return FACILITIES.map((f) => ({ ...f, ...DIRECTORY[f.id], verified: state.directoryVerified[f.id] || null }));
}

// ---------- donors (existing user registry) ----------
export const getDonor = (id) => getUsers().find((u) => u.id === id && u.role === "donor") || null;
export const findDonorByMobile = (mobile) => getUsers().find((u) => u.role === "donor" && u.mobile === mobile) || null;

function nextDonorUid(users) {
  const nums = [...users.map((u) => u.uid), ...DONOR_ROSTER.map((d) => d.uid)].map((x) => Number(String(x || "").replace(/\D/g, "")) || 0);
  return `BL-DNR-${String(Math.max(1600, ...nums) + 1).padStart(5, "0")}`;
}

// data: { name, dob, mobile, email, gender, group, state, district, city, preferredFacId, commPrefs }
export function registerDonor(data, lang, sid) {
  const users = getUsers();
  if (users.some((u) => u.role === "donor" && u.mobile === data.mobile)) return { ok: false, error: "exists" };
  const email = (data.email || "").trim().toLowerCase();
  if (email && users.some((u) => u.email?.toLowerCase() === email)) return { ok: false, error: "email" };
  const donor = {
    id: "u" + Math.random().toString(36).slice(2, 9), name: data.name, email, password: null, role: "donor", facility: null,
    region: data.state, district: data.district || null, city: data.city, bloodGroup: data.group || null, groupVerified: false,
    uid: nextDonorUid(users), mobile: data.mobile, mobileVerified: true, dob: data.dob, gender: data.gender || undefined,
    preferredFacId: data.preferredFacId || null, commPrefs: data.commPrefs || [], history: [], source: "chatbot", createdAt: now(), lang,
  };
  saveUsers([...users, donor]);
  const consent = { id: `CNS-${state.consents.length + 1}`, donorId: donor.id, uid: donor.uid, purpose: "donor-registry-and-contact", textVersion: "2026-11-v1", lang, channel: "chatbot", ts: now() };
  commit({ consents: [consent, ...state.consents] });
  audit(actor(donor), "donor.registered", `${donor.uid} registered via Donor Assistant (consent ${consent.id})`);
  logEvent("registration", { lang, sid });
  return { ok: true, donor };
}

// Only contact details and notification preferences are self-service; identity and blood group go through correction requests.
const SELF_SERVICE_FIELDS = ["email", "city", "commPrefs"];
export function updateDonor(id, patch) {
  const users = getUsers();
  const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => SELF_SERVICE_FIELDS.includes(k)));
  if (clean.email && users.some((u) => u.id !== id && u.email?.toLowerCase() === clean.email.toLowerCase())) return { ok: false, error: "email" };
  const next = users.map((u) => (u.id === id && u.role === "donor" ? { ...u, ...clean } : u));
  saveUsers(next);
  const donor = next.find((u) => u.id === id);
  audit(actor(donor), "donor.profile_updated", `${donor.uid}: ${Object.keys(clean).join(", ")}`);
  commit({}); // notify subscribers (e.g. My Dashboard)
  return { ok: true, donor };
}

export function createCorrection(donorId, field, description) {
  const donor = getDonor(donorId);
  const rec = { ref: `COR-2026-${String(state.corrections.length + 1).padStart(4, "0")}`, ts: now(), donorId, uid: donor?.uid, field, description: scrub(description), status: "Open" };
  commit({ corrections: [rec, ...state.corrections] });
  audit(actor(donor), "donor.correction_requested", `${rec.ref}: ${field}`);
  return rec;
}
export function resolveCorrection(ref, user) {
  commit({ corrections: state.corrections.map((c) => (c.ref === ref ? { ...c, status: "Resolved", resolvedBy: user.name } : c)) });
  audit(user, "donor.correction_resolved", ref);
}

// ---------- notifications (queued — no gateway in the prototype) ----------
export function queueNotification(donor, type, text, sendAt = now()) {
  if (!donor) return null;
  const channels = (donor.commPrefs || []).filter((c) => state.config.comms[c]);
  const n = { id: `NTF-${state.outbox.length + 1}`, donorId: donor.id, type, text, channels: channels.length ? channels : ["in-app"], ts: now(), sendAt, status: state.config.comms.gatewayConnected ? "queued" : "queued (no gateway connected — demo)" };
  commit({ outbox: [n, ...state.outbox].slice(0, 1000) });
  return n;
}
export const notificationsOf = (donorId) => state.outbox.filter((n) => n.donorId === donorId);

// ---------- appointment scheduling ----------
export const schedulable = (facId) => !!DIRECTORY[facId]?.appointments;
const active = (a) => a.status === "booked";
function taken(facId, date, time, ignoreRef) {
  return state.appointments.filter((a) => active(a) && a.facId === facId && a.date === date && a.time === time && a.ref !== ignoreRef).length;
}
// Published slots: next BOOKING_WINDOW_DAYS days from tomorrow; no Sunday slots at facilities that aren't 24×7.
export function openDates(facId, { notBefore, ignoreRef } = {}) {
  if (!schedulable(facId)) return [];
  const today = dateKey(now());
  const out = [];
  for (let i = 1; i <= BOOKING_WINDOW_DAYS; i++) {
    const key = dateKey(keyToTs(today, "12:00") + i * DAY);
    if (notBefore && key < notBefore) continue;
    if (weekday(key) === 0 && !DIRECTORY[facId].open24) continue;
    const free = SLOT_TIMES.reduce((n, t) => n + Math.max(0, SLOT_CAPACITY - taken(facId, key, t, ignoreRef)), 0);
    if (free > 0) out.push({ date: key, free });
  }
  return out;
}
export const openSlots = (facId, date, ignoreRef) => SLOT_TIMES.map((time) => ({ time, left: SLOT_CAPACITY - taken(facId, date, time, ignoreRef) })).filter((s) => s.left > 0);

function reminder(donor, appt, text) {
  const at = keyToTs(appt.date, appt.time) - state.config.comms.reminderHours * 3600000;
  if (at > now()) queueNotification(donor, "appointment_reminder", text, at);
}

export function bookAppointment({ donorId, facId, date, time, lang, sid }, texts) {
  const donor = getDonor(donorId);
  if (!donor || !schedulable(facId)) return { ok: false, error: "invalid" };
  if (!openSlots(facId, date).some((s) => s.time === time)) return { ok: false, error: "taken" };
  const appt = { ref: `APT-2026-${String(state.appointments.length + 1).padStart(4, "0")}`, donorId, facId, date, time, status: "booked", createdAt: now(), channel: "chatbot", lang };
  commit({ appointments: [appt, ...state.appointments] });
  queueNotification(donor, "appointment_confirmation", texts.confirm(appt));
  reminder(donor, appt, texts.reminder(appt));
  audit(actor(donor), "appointment.booked", `${appt.ref} at ${facById[facId].name}, ${date} ${time}`);
  logEvent("booking", { lang, sid });
  return { ok: true, appt };
}

export function rescheduleAppointment({ ref, donorId, date, time, lang, sid }, texts) {
  const appt = state.appointments.find((a) => a.ref === ref && a.donorId === donorId && active(a));
  if (!appt) return { ok: false, error: "invalid" };
  if (!openSlots(appt.facId, date, ref).some((s) => s.time === time)) return { ok: false, error: "taken" };
  const next = { ...appt, date, time, rescheduledAt: now() };
  commit({ appointments: state.appointments.map((a) => (a.ref === ref ? next : a)) });
  const donor = getDonor(donorId);
  queueNotification(donor, "appointment_rescheduled", texts.confirm(next));
  reminder(donor, next, texts.reminder(next));
  audit(actor(donor), "appointment.rescheduled", `${ref} → ${date} ${time}`);
  logEvent("reschedule", { lang, sid });
  return { ok: true, appt: next };
}

export function cancelAppointment({ ref, donorId, lang, sid }, text) {
  const appt = state.appointments.find((a) => a.ref === ref && a.donorId === donorId && active(a));
  if (!appt) return { ok: false };
  commit({ appointments: state.appointments.map((a) => (a.ref === ref ? { ...a, status: "cancelled", cancelledAt: now() } : a)) });
  const donor = getDonor(donorId);
  queueNotification(donor, "appointment_cancellation", text(appt));
  audit(actor(donor), "appointment.cancelled", ref);
  logEvent("cancellation", { lang, sid });
  return { ok: true, appt };
}

export function appointmentsOf(donorId) {
  const today = dateKey(now());
  const mine = state.appointments.filter((a) => a.donorId === donorId);
  return {
    upcoming: mine.filter((a) => active(a) && a.date >= today).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)),
    past: mine.filter((a) => !(active(a) && a.date >= today)).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)),
  };
}

// ---------- camps ----------
export function upcomingCamps() {
  const today = dateKey(now());
  return CAMPS.filter((c) => c.status !== "Completed" && (dmyToKey(c.date) || "") >= today).sort((a, b) => dmyToKey(a.date).localeCompare(dmyToKey(b.date)));
}
export const campSeatsLeft = (camp) => (camp.capacity ? camp.capacity - camp.registered - state.campRegs.filter((r) => r.campId === camp.id).length : null);
export function registerCampInterest(campId, donorId, lang, sid, reminderText) {
  const camp = CAMPS.find((c) => c.id === campId);
  if (!camp) return { ok: false, error: "invalid" };
  if (state.campRegs.some((r) => r.campId === campId && r.donorId === donorId)) return { ok: false, error: "already" };
  if (campSeatsLeft(camp) !== null && campSeatsLeft(camp) <= 0) return { ok: false, error: "full" };
  const reg = { id: `CRG-${state.campRegs.length + 1}`, campId, donorId, ts: now(), lang };
  commit({ campRegs: [reg, ...state.campRegs] });
  const donor = getDonor(donorId);
  queueNotification(donor, "camp_registration", reminderText);
  const at = keyToTs(dmyToKey(camp.date), "08:00") - DAY;
  if (at > now()) queueNotification(donor, "camp_reminder", reminderText, at);
  audit(actor(donor), "camp.interest_registered", `${camp.id} ${camp.location}`);
  logEvent("camp_registration", { lang, sid });
  return { ok: true, camp };
}

// ---------- escalations, feedback, analytics ----------
export function createEscalation(rec) {
  const e = { ref: `ESC-2026-${String(state.escalations.length + 1).padStart(4, "0")}`, ts: now(), status: "Open", ...rec };
  commit({ escalations: [e, ...state.escalations] });
  audit({ name: "Donor Assistant (public)", role: "donor" }, "assistant.escalated", `${e.ref}: ${e.type}${e.topic ? ` / ${e.topic}` : ""}`);
  logEvent("escalation", { lang: rec.lang, sid: rec.sid, meta: { type: rec.type } });
  return e;
}
export function updateEscalation(ref, status, user) {
  commit({ escalations: state.escalations.map((e) => (e.ref === ref ? { ...e, status, handledBy: user.name } : e)) });
  audit(user, "assistant.escalation_status", `${ref} → ${status}`);
}

export function addFeedback({ rating, kbId, lang, sid }) {
  commit({ feedback: [{ ts: now(), rating, kbId, lang }, ...state.feedback].slice(0, 5000) });
  logEvent("feedback", { lang, sid, meta: { rating, kbId } });
}

export function logEvent(type, { lang = "en", sid = null, meta } = {}) {
  commit({ events: [{ ts: now(), type, lang, sid, ...(meta && { meta }) }, ...state.events].slice(0, 20000) });
}

export function logUnanswered(text, lang, sid) {
  const rec = { id: `UQ-${Date.now().toString(36)}`, ts: now(), text: scrub(text), lang, status: "open" };
  commit({ unanswered: [rec, ...state.unanswered].slice(0, 1000) });
  logEvent("unanswered", { lang, sid });
}
export function resolveUnanswered(id, user, note) {
  commit({ unanswered: state.unanswered.map((u) => (u.id === id ? { ...u, status: "resolved", note, resolvedBy: user.name } : u)) });
  audit(user, "assistant.unanswered_resolved", id);
}

// Aggregate, anonymised analytics for the management dashboard.
export function analytics({ includeDemo = true, days = 30 } = {}) {
  const since = now() - days * DAY;
  const ev = state.events.filter((e) => e.ts >= since && (includeDemo || !e.demo));
  const count = (t) => ev.filter((e) => e.type === t).length;
  const byLang = {};
  ev.filter((e) => e.type === "session_start").forEach((e) => { byLang[e.lang] = (byLang[e.lang] || 0) + 1; });
  const faq = {};
  ev.filter((e) => e.type === "faq_hit").forEach((e) => { faq[e.meta.kbId] = (faq[e.meta.kbId] || 0) + 1; });
  const fb = ev.filter((e) => e.type === "feedback");
  const up = fb.filter((e) => e.meta?.rating === "up").length;
  const esc = state.escalations.filter((e) => e.ts >= since && (includeDemo || !e.demo));
  const unans = state.unanswered.filter((u) => u.ts >= since && (includeDemo || !u.demo));
  return {
    conversations: count("session_start"),
    uniqueUsers: new Set(ev.filter((e) => e.sid).map((e) => e.sid)).size,
    registrations: count("registration"),
    bookings: count("booking"),
    locator: count("locator_search"),
    emergency: count("emergency_query"),
    camps: count("camp_search") + count("camp_registration"),
    unanswered: unans.length,
    unansweredOpen: unans.filter((u) => u.status === "open").length,
    escalations: esc.length,
    satisfaction: fb.length ? up / fb.length : null,
    feedbackCount: fb.length,
    byLang,
    topFaq: Object.entries(faq).sort((a, b) => b[1] - a[1]).slice(0, 8),
    demoRows: state.events.filter((e) => e.demo).length,
  };
}
