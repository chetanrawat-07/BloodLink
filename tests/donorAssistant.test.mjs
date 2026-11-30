// AI Blood Donor Assistant: NLU helpers + the seven end-to-end demonstration scenarios, run through the
// same conversation engine the UI uses (no browser needed). Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { demoUsers } = await import("../src/data.js");
localStorage.setItem("bloodlink_bl_users", JSON.stringify(demoUsers));
const F = await import("../src/donorFlows.js");
const DB = await import("../src/donorStore.js");
const Bot = await import("../src/donorBot.js");

function chat(lang = "en", user = null) {
  let st = F.initialState(lang);
  const ctx = () => { const d = DB.getDA(); return { user, cfg: d.config, kb: d.kb, sources: d.sources }; };
  const send = (input) => { const r = F.handle(st, input, ctx()); st = r.state; return r.replies; };
  return { say: (text) => send({ type: "text", text }), act: (value) => send({ type: "action", value }), get state() { return st; } };
}
const otpOf = (replies) => replies.find((m) => m.otpCode)?.otpCode;
const values = (replies) => replies.flatMap((m) => [...(m.buttons || []), ...(m.cards || []).flatMap((c) => c.actions || [])]).map((b) => b.value);
const allText = (replies) => replies.map((m) => m.text).join("\n");

test("language detection, entity parsing and validation", () => {
  assert.equal(Bot.detectLang("क्या मैं रक्तदान कर सकता हूँ"), "hi");
  assert.equal(Bot.detectLang("ਕੀ ਮੈਂ ਖੂਨਦਾਨ ਕਰ ਸਕਦਾ ਹਾਂ"), "pa");
  assert.equal(Bot.detectLang("کیا میں خون دے سکتا ہوں"), "ur");
  assert.equal(Bot.detectLang("can I donate"), null);
  assert.equal(Bot.parseGroup("I need O-negative blood"), "O-");
  assert.equal(Bot.parseGroup("b +ve"), "B+");
  assert.equal(Bot.parseGroup("AB-"), "AB-");
  assert.equal(Bot.parseGroup("मुझे ओ नेगेटिव खून चाहिए"), "O-");
  assert.equal(Bot.parsePlace("blood banks near 190011").pin, "190011");
  assert.deepEqual(Bot.parsePlace("ਜੰਮੂ ਵਿੱਚ ਬਲੱਡ ਬੈਂਕ"), { district: "jammu", state: "jk" });
  assert.equal(Bot.parsePlace("Jammu and Kashmir").state, "jk");
  assert.equal(Bot.parsePlace("Jammu and Kashmir").district, undefined);
  assert.equal(Bot.normMobile("+91 98765-43210"), "9876543210");
  assert.equal(Bot.normMobile("12345"), null);
  assert.equal(Bot.parseDob("31-02-1990", "2026-11-27"), null);
  assert.equal(Bot.parseDob("15-08-1995", "2026-11-27"), "1995-08-15");
  assert.equal(Bot.ageOn("2008-11-28", "2026-11-27"), 17);
  assert.equal(Bot.hasTerm(" can you send a message ", "age"), false);
  assert.equal(DB.scrub("call me on 98765 43210 or a@b.in"), "call me on [number] or [email]");
});

test("Scenario 1 — new donor registration with OTP, consent and donor ID", () => {
  const c = chat("en");
  assert.match(allText(c.act("qa:register")), /full name/);
  assert.match(allText(c.say("Aarav Kumar")), /date of birth/);
  assert.match(allText(c.say("1 Jan 2012")), /at least 18/); // validation: under-age stops the flow
  c.act("qa:register"); c.say("Aarav Kumar");
  c.say("15-08-1995");
  assert.match(allText(c.say("12345")), /valid 10-digit/);
  const otp = otpOf(c.say("98765 43210"));
  assert.ok(/^\d{6}$/.test(otp));
  assert.match(allText(c.say("000000")), /incorrect/);
  assert.match(allText(c.say(otp)), /verified/);
  c.act("skip");
  c.act("grp:O+"); c.act("state:jk"); c.act("dist:jammu"); c.say("Gandhi Nagar, Jammu"); c.act("fac:JK-JMU-GMC");
  const summary = c.act("comm:sms");
  assert.ok(summary.some((m) => m.card?.rows.some(([k, v]) => k === "Name" && v === "Aarav Kumar")));
  assert.ok(c.act("ok").some((m) => m.consent));
  assert.equal(DB.findDonorByMobile("9876543210"), null, "nothing stored before consent");
  const done = c.act("consent:yes");
  const donor = DB.findDonorByMobile("9876543210");
  assert.ok(donor && /^BL-DNR-\d{5}$/.test(donor.uid));
  assert.match(allText(done), new RegExp(donor.uid));
  assert.equal(donor.groupVerified, false);
  assert.equal(donor.preferredFacId, "JK-JMU-GMC");
  assert.ok(DB.getDA().consents.some((x) => x.donorId === donor.id));
  assert.ok(DB.notificationsOf(donor.id).some((n) => n.type === "registration_confirmation"));
  assert.equal(donor.dob, "1995-08-15");
  assert.equal("medical" in donor, false);
});

test("Scenario 2 — eligibility guidance from the approved knowledge base", () => {
  const c = chat("en");
  const r = c.say("Can I donate blood after recovering from an illness?");
  const m = r.find((x) => x.kind === "eligibility");
  assert.ok(m && m.disclaimer && m.sources.length > 0, "eligibility answer with sources + disclaimer");
  assert.ok(values(r).some((v) => v.startsWith("fu:")), "asks which illness");
  const malaria = c.act("fu:1");
  assert.match(allText(malaria), /3 months/);
  // same guidance in Hindi; the language switches automatically
  const h = chat("en");
  const hr = h.say("क्या टैटू के बाद रक्तदान कर सकता हूँ?");
  assert.equal(h.state.lang, "hi");
  assert.match(allText(hr), /12 महीने/);
  // potentially disqualifying condition → referral, not stored
  const before = DB.getDA().unanswered.length;
  const ref = chat("en").say("I have hepatitis B, can I donate?");
  assert.ok(ref.some((x) => x.kind === "eligibility" && /medical officer/.test(x.text)));
  assert.equal(DB.getDA().unanswered.length, before);
});

test("Scenario 3 — nearby blood banks in Jammu with directory details and no stock claims", () => {
  const r = chat("en").say("Show me nearby blood banks in Jammu");
  const m = r.find((x) => x.cards);
  assert.equal(m.kind, "verified");
  assert.equal(m.cards[0].title, "GMC Jammu Blood Bank");
  assert.ok(m.cards[0].rows.some(([, v]) => /Bakshi Nagar/.test(v)));
  assert.equal(m.cards[0].tel, "0191-2584290");
  assert.ok(m.map.points.length === m.cards.length);
  assert.match(m.note, /not shown/);
  assert.ok(m.demo);
  // PIN code search
  const p = chat("en").say("blood bank 190011");
  assert.equal(p.find((x) => x.cards).cards[0].title, "SKIMS Srinagar");
});

test("Scenario 4 — registered donor books, reschedules and cancels an appointment", () => {
  const tenzin = demoUsers.find((u) => u.id === "u2");
  const c = chat("en", tenzin);
  const banks = values(c.act("qa:book"));
  assert.equal(banks[0], "fac:LA-LEH-SNM", "preferred blood bank first");
  const dates = values(c.act("fac:LA-LEH-SNM")).filter((v) => v.startsWith("date:"));
  assert.ok(dates.length > 0);
  const slots = values(c.act(dates[0])).filter((v) => v.startsWith("time:"));
  c.act(slots[0]);
  const done = c.act("yes");
  const ref = allText(done).match(/APT-2026-\d{4}/)[0];
  const { upcoming } = DB.appointmentsOf("u2");
  assert.equal(upcoming[0].ref, ref);
  assert.ok(DB.notificationsOf("u2").some((n) => n.type === "appointment_confirmation"));
  // fill the same slot to capacity → the scheduling system stops offering it
  const other = chat("en", demoUsers.find((u) => u.id === "u4"));
  other.act("qa:book"); other.act("fac:LA-LEH-SNM"); other.act(dates[0]); other.act(slots[0]); other.act("yes");
  assert.equal(DB.openSlots("LA-LEH-SNM", dates[0].slice(5)).some((s) => s.time === slots[0].slice(5)), false);
  // reschedule then cancel
  const list = c.act("qa:manage");
  assert.ok(values(list).includes(`re:${ref}`));
  const reDates = values(c.act(`re:${ref}`)).filter((v) => v.startsWith("date:"));
  const d2 = reDates.find((v) => v !== dates[0]);
  const s2 = values(c.act(d2)).find((v) => v.startsWith("time:"));
  c.act(s2);
  assert.match(allText(c.act("yes")), new RegExp(`${ref} moved to`));
  assert.equal(DB.appointmentsOf("u2").upcoming[0].date, d2.slice(5));
  c.act("qa:manage"); c.act(`x:${ref}`);
  assert.match(allText(c.act("yes")), /cancelled/);
  assert.equal(DB.appointmentsOf("u2").upcoming.some((a) => a.ref === ref), false);
});

test("Scenario 5 — upcoming camps in Punjab and registering interest after OTP", () => {
  const c = chat("en");
  const r = c.say("Any upcoming blood donation camps in Punjab?");
  const m = r.find((x) => x.cards);
  assert.ok(m.cards.length >= 2);
  assert.ok(m.cards.every((card) => /Punjab/.test(card.rows.find(([k]) => k === "Venue")[1])));
  assert.match(m.note, /campaign database/);
  const ask = c.act("camp:CMP-1009");
  assert.match(allText(ask), /verify/);
  const otp = otpOf(c.say("9000001310"));
  const done = c.say(otp);
  assert.match(allText(done), /registered for Jalandhar/);
  assert.match(allText(c.act("camp:CMP-1009")), /already registered/);
});

test("Scenario 6 — emergency O-negative in Srinagar: verified contacts, no invented availability", () => {
  const c = chat("en");
  const r1 = c.say("I need O-negative blood urgently in Srinagar");
  assert.ok(r1.some((m) => m.kind === "emergency" && /108/.test(m.text)));
  assert.ok(values(r1).some((v) => v.startsWith("comp:")), "asks the component");
  c.act("comp:PRBC");
  const res = c.act("qty:2");
  const text = allText(res);
  assert.match(text, /cannot tell you which blood bank has O- in stock/);
  assert.doesNotMatch(text, /\b\d+ units? (available|in stock)/i);
  const cards = res.find((m) => m.cards).cards.map((x) => x.title);
  assert.deepEqual(cards.slice(0, 2).sort(), ["SKIMS Srinagar", "SMHS Hospital Srinagar"]);
  assert.ok(res.some((m) => m.contacts?.some((x) => x.phone === "112")));
  const ev = DB.getDA().events.find((e) => e.type === "emergency_query" && !e.demo);
  assert.deepEqual(Object.keys(ev.meta).sort(), ["comp", "district", "group", "state"], "analytics hold no contact details");
  // no donor-to-patient matching
  assert.match(allText(chat("en").say("Give me a donor's number for my patient")), /can't connect patients with individual donors/);
});

test("Scenario 7 — donation history only after ownership is verified", () => {
  const c = chat("en");
  assert.match(allText(c.act("qa:history")), /verify it's you/);
  const otp = otpOf(c.say("9000000981"));
  assert.doesNotMatch(allText(c.say("111111")), /Tenzin/);
  const r = c.say(otp);
  const profile = r.find((m) => m.card);
  assert.equal(profile.card.title, "Tenzin Dolma");
  assert.ok(profile.card.rows.some(([, v]) => /verified by blood bank/.test(v)));
  const hist = r.find((m) => m.table);
  assert.equal(hist.table.rows.length, 4);
  assert.ok(hist.table.rows.every((row) => !/Gurpreet|Amritsar/.test(row.join(" "))), "only this donor's records");
  // an unregistered number learns nothing until OTP, then gets the register option
  const u = chat("en"); u.act("qa:history");
  const o2 = otpOf(u.say("9123456789"));
  assert.match(allText(u.say(o2)), /No donor is registered/);
});

test("out-of-scope questions are logged scrubbed and offer escalation", () => {
  const r = chat("en").say("What is the cricket score? call 9876543210");
  assert.match(allText(r), /can help only with blood donation/);
  assert.ok(DB.getDA().unanswered[0].text.includes("[number]"));
  assert.ok(values(r).includes("qa:escalate"));
});
