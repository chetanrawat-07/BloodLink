// Language detection, retrieval and parsing helpers for the AI Blood Donor Assistant.
// Retrieval-augmented answering: a question is matched against the ACTIVE entries of the administrator-managed
// knowledge base and the reply is composed only from the retrieved, approved passage (plus its source
// references). Nothing is generated freely, so the assistant cannot invent eligibility criteria.
// To add an LLM later, pass the retrieved passages to it as the only allowed context and keep this
// retriever + the operational tools (donorStore) as its grounding layer.
import { STATES, DISTRICTS, facById } from "./networkData.js";
import { STATE_NAMES, DISTRICT_NAMES, localeOf } from "./donorStrings.js";
import { REFER_TERMS, PLACE_ALIASES } from "./donorKB.js";
import { keyToTs } from "./donorStore.js";

// ---------- text ----------
const DIGIT_BLOCKS = [0x0966, 0x0a66, 0x0660, 0x06f0]; // Devanagari, Gurmukhi, Arabic-Indic, Extended Arabic-Indic
export function toAscii(s) {
  return String(s).replace(/[०-९੦-੯٠-٩۰-۹]/g, (ch) => {
    const c = ch.charCodeAt(0);
    const base = DIGIT_BLOCKS.find((b) => c >= b && c <= b + 9);
    return String(c - base);
  });
}
export const normalise = (s) => ` ${toAscii(s).toLowerCase().replace(/[’']/g, "").replace(/[^\p{L}\p{M}\p{N}+\-−]+/gu, " ").replace(/\s+/g, " ").trim()} `;

// Script-based detection; romanised text keeps the current language.
export function detectLang(s) {
  const counts = { hi: (s.match(/[ऀ-ॿ]/g) || []).length, pa: (s.match(/[਀-੿]/g) || []).length, ur: (s.match(/[؀-ۿ]/g) || []).length };
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best[1] >= 2 ? best[0] : null;
}

// Latin keywords match at a word start (so "age" doesn't match "message"); other scripts match as substrings.
const latin = (kw) => /^[\x20-\x7e]+$/.test(kw);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function hasTerm(norm, kw) {
  const k = kw.trim().toLowerCase();
  if (!k) return false;
  return latin(k) ? new RegExp(`(?:^|\\s)${esc(k)}`).test(norm) : norm.includes(k);
}

// ---------- retrieval over the knowledge base ----------
export function retrieve(norm, kb) {
  const hits = [];
  for (const e of kb) {
    if (!e.active) continue;
    let score = 0;
    for (const kw of e.keywords || []) if (hasTerm(norm, kw)) score += e.weak ? 1 : 2;
    if (score > 0) hits.push({ entry: e, score });
  }
  hits.sort((a, b) => b.score - a.score || (a.entry.weak ? 1 : 0) - (b.entry.weak ? 1 : 0));
  return hits.length && (hits[0].score >= 2 || hits[0].entry.weak) ? hits : [];
}
export const isReferral = (norm) => REFER_TERMS.some((t) => hasTerm(norm, t));

// ---------- intents ----------
const RX = {
  greet: /^ (hi|hello|hey|namaste|namaskar|sat sri akal|salaam|assalam\S*|नमस्ते|नमस्कार|ਸਤ ਸ੍ਰੀ ਅਕਾਲ|سلام|آداب|ہیلو)( there)? $/,
  thanks: /^ (thanks|thank you|thank you so much|thx|ok thanks|dhanyavad|shukriya|धन्यवाद|शुक्रिया|ਧੰਨਵਾਦ|شکریہ) $/,
  cancel: /^ (cancel|stop|exit|quit|रद्द|रद्द करें|बंद करो|ਰੱਦ|ਰੱਦ ਕਰੋ|منسوخ|بند کرو) $/,
  menu: /^ (menu|main menu|start|home|मेनू|ਮੀਨੂ|مینو) $/,
  urgent: /(?:^| )(urgent\S*|emergency|asap|immediately|critical)|तुरंत|आपात|ਤੁਰੰਤ|ਐਮਰਜੈਂਸੀ|فوری|ہنگامی/,
  need: /(?:^| )(need|needs|needed|require\S*|looking for|chahiye|chahie|chaiye)(?: |$)|चाहिए|ज़रूरत|जरूरत|ਚਾਹੀਦਾ|ਚਾਹੀਦੀ|ਲੋੜ|چاہیے|ضرورت/,
  needBlood: /(?:^| )needs? (some )?blood|blood (is )?(needed|required)|(खून|रक्त|ब्लड)\S* \S*\s?(चाहिए|ज़रूरत|जरूरत)|(ਖੂਨ|ਬਲੱਡ) \S*\s?(ਚਾਹੀਦਾ|ਲੋੜ)|(خون|بلڈ) \S*\s?(چاہیے|ضرورت)/,
  donorSeek: /donors? (number|contact|phone|details|list)|find (me )?(a )?donor|donor for (my|a|the) patient|contact (a )?donor|donor ka number|दाता का (नंबर|नम्बर)|डोनर का नंबर|ਦਾਨੀ ਦਾ ਨੰਬਰ|ڈونر کا نمبر/,
  register: /(?:^| )(register|registration|sign ?up|enrol\S*|become a donor|panjikaran)|पंजीकरण|रजिस्टर|ਰਜਿਸਟਰ|ਰਜਿਸਟ੍ਰੇਸ਼ਨ|رجسٹر/,
  manage: /(?:^| )(reschedul\S*|my appointments?|upcoming appointments?|cancel (my )?appointment|change (my )?appointment)|अपॉइंटमेंट रद्द|मेरे अपॉइंटमेंट|ਮੁਲਾਕਾਤ ਰੱਦ|ਮੇਰੀਆਂ ਮੁਲਾਕਾਤਾਂ|اپوائنٹمنٹ منسوخ|میری اپوائنٹمنٹ/,
  book: /(?:^| )(appointment|book|booking|slot)|अपॉइंटमेंट|बुक|ਮੁਲਾਕਾਤ|ਬੁੱਕ|اپوائنٹمنٹ|بکنگ/,
  camps: /(?:^| )(camps?|blood drives?|donation drives?|campaigns?)(?: |$)|शिविर|कैंप|ਕੈਂਪ|کیمپ/,
  history: /(?:^| )(history|my donations|past donations|previous donations?|my profile|my record|donor id)|इतिहास|प्रोफ़ाइल|प्रोफाइल|ਇਤਿਹਾਸ|ਪ੍ਰੋਫਾਈਲ|ہسٹری|پروفائل/,
  locate: /(?:^| )(blood ?banks?|blood cent(re|er)s?|near me|nearby|nearest|where can i donate|where to donate|hospitals? in)|ब्लड बैंक|नज़दीक|नजदीक|पास में|ਬਲੱਡ ਬੈਂਕ|ਨੇੜੇ|ਨੇੜਲੇ|بلڈ بینک|قریب/,
  faq: /(?:^| )(faqs?|frequently asked|common questions)/,
  escalate: /talk to (a |an )?(person|human|someone|officer|doctor)|help ?desk|customer care|call me back/,
};
export const is = (name, norm) => RX[name].test(norm);

export function detectIntent(norm) {
  const group = parseGroup(norm);
  const aboutDonating = /donat|दान|ਦਾਨ|عطی/.test(norm);
  if (is("urgent", norm) || (!aboutDonating && (is("needBlood", norm) || (group && is("need", norm))))) return "emergency";
  if (is("donorSeek", norm)) return "donorSeek";
  for (const k of ["register", "manage", "book", "camps", "history", "locate", "faq", "escalate"]) if (is(k, norm)) return k;
  return null;
}

// ---------- entities ----------
export const BLOOD_GROUPS = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];
const INDIC_LETTER = [[/(एबी|ਏਬੀ|اے بی)/, "AB"], [/(ए|ਏ|اے)/, "A"], [/(बी|ਬੀ|بی)/, "B"], [/(ओ|ਓ|او)/, "O"]];
const POS = /(पॉज़िटिव|पॉजिटिव|पोजिटिव|पॉजीटिव|ਪਾਜ਼ੇਟਿਵ|ਪਾਜ਼ਿਟਿਵ|ਪੋਜ਼ਿਟਿਵ|پازیٹو|پازیٹیو)/;
const NEG = /(नेगेटिव|निगेटिव|ਨੈਗੇਟਿਵ|ਨੇਗੇਟਿਵ|نیگیٹو|نیگیٹیو)/;
export function parseGroup(text) {
  const s = ` ${String(text).toLowerCase().replace(/−/g, "-")} `;
  const m = s.match(/(?:^|[^a-z])(ab|a|b|o)\s*(?:(\+\s*ve|\+|-?\s*pos(?:itive)?\b|ve\+)|(-\s*ve|-?\s*neg(?:ative)?\b|-))/);
  if (m) return m[1].toUpperCase() + (m[2] ? "+" : "-");
  const sign = POS.test(s) ? "+" : NEG.test(s) ? "-" : null;
  if (!sign) return null;
  const head = s.split(sign === "+" ? POS : NEG)[0].trim().split(/\s+/).pop() || "";
  for (const [re, g] of INDIC_LETTER) if (re.test(head)) return g + sign;
  return null;
}

export const COMP_OPTIONS = [
  { id: "WB", label: "Whole Blood", re: /whole blood|पूर्ण रक्त|संपूर्ण रक्त|ਪੂਰਾ ਖੂਨ|مکمل خون/ },
  { id: "PRBC", label: "PRBC (Packed Red Cells)", re: /prbc|packed|red cells?|\brbc\b|लाल रक्त|ਲਾਲ ਖੂਨ|سرخ خلی/ },
  { id: "PLT", label: "Platelets", re: /platelet|\bplt\b|प्लेटलेट|ਪਲੇਟਲੈੱਟ|ਪਲੇਟਲੇਟ|پلیٹ لیٹ/ },
  { id: "FFP", label: "FFP (Fresh Frozen Plasma)", re: /\bffp\b|plasma|प्लाज़्मा|प्लाज्मा|ਪਲਾਜ਼ਮਾ|پلازما/ },
  { id: "CRYO", label: "Cryoprecipitate", re: /cryo|क्रायो|ਕ੍ਰਾਇਓ|کرائیو/ },
];
export const parseComp = (text) => COMP_OPTIONS.find((c) => c.re.test(String(text).toLowerCase()))?.id || null;
export function parseQty(text) {
  const m = toAscii(text).match(/(\d{1,2})\s*(units?|bags?|pints?|यूनिट|ਯੂਨਿਟ|یونٹ|بوتل)/i);
  return m ? Number(m[1]) : null;
}

// Place → { pin, state, district } using names in all four languages, aliases and PIN codes.
export function parsePlace(text) {
  const norm = normalise(text);
  const out = {};
  const pin = toAscii(text).match(/(?:^|\D)([1-9]\d{5})(?:\D|$)/);
  if (pin) out.pin = pin[1];
  let rest = norm;
  const stateRx = { jk: /jammu (and|&)? ?kashmir|j ?& ?k|(?:^| )jk(?: |$)|kashmir|जम्मू[- ]?(और )?कश्मीर|ਜੰਮੂ (ਅਤੇ )?ਕਸ਼ਮੀਰ|جموں (و )?کشمیر|کشمیر/, ladakh: /ladakh|लद्दाख|ਲੱਦਾਖ|لداخ/, punjab: /punjab|पंजाब|ਪੰਜਾਬ|پنجاب/ };
  for (const [id, re] of Object.entries(stateRx)) if (re.test(rest)) { out.state = id; rest = rest.replace(re, " "); break; }
  for (const d of DISTRICTS) {
    if (DISTRICT_NAMES[d.id].some((n) => hasTerm(rest, n))) { out.district = d.id; break; }
  }
  if (!out.district) for (const [alias, d] of Object.entries(PLACE_ALIASES)) if (hasTerm(rest, alias)) { out.district = d; break; }
  if (out.district && !out.state) out.state = DISTRICTS.find((d) => d.id === out.district).state;
  return out;
}
export const placeFound = (p) => !!(p && (p.pin || p.state || p.district || p.coords));

export function haversine(a, b) {
  const R = 6371, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// dir = donorStore.directory(); returns participating facilities for a place, nearest first where possible.
export function searchFacilities(dir, place, limit = 6) {
  if (place.coords) {
    return dir.map((f) => ({ ...f, km: haversine(place.coords, f) })).sort((a, b) => a.km - b.km).slice(0, limit);
  }
  if (place.district) {
    const inD = dir.filter((f) => f.district === place.district);
    const anchor = inD[0] || null;
    const rest = dir.filter((f) => f.state === place.state && f.district !== place.district)
      .map((f) => ({ ...f, km: anchor ? haversine(anchor, f) : null })).sort((a, b) => (a.km ?? 0) - (b.km ?? 0));
    return [...inD, ...rest].slice(0, limit);
  }
  if (place.pin) {
    for (const n of [6, 3, 2]) {
      const hit = dir.filter((f) => f.pin && f.pin.slice(0, n) === place.pin.slice(0, n));
      if (hit.length) return hit.sort((a, b) => Math.abs(+a.pin - +place.pin) - Math.abs(+b.pin - +place.pin)).slice(0, limit);
    }
    return [];
  }
  if (place.state) return dir.filter((f) => f.state === place.state).slice(0, limit);
  return [];
}

export function placeLabel(place, lang, nearYou) {
  const i = { en: 0, hi: 1, pa: 2, ur: 3 }[lang] ?? 0;
  if (place.coords) return nearYou;
  if (place.district) return DISTRICT_NAMES[place.district][i];
  if (place.state) return STATE_NAMES[place.state][i];
  if (place.pin) return `PIN ${place.pin}`;
  return "";
}

// ---------- validation ----------
export const validName = (s) => /^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,59}$/u.test(s.trim()) && (s.match(/\p{L}/gu) || []).length >= 2;
export function normMobile(s) {
  const d = toAscii(s).replace(/[\s()-]/g, "").replace(/^(\+?91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}
export const validEmail = (s) => /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());
export const validCity = (s) => /^[\p{L}\p{M}][\p{L}\p{M}\p{N} .,'()-]{1,59}$/u.test(s.trim());

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
export function parseDob(input, todayKey) {
  const s = toAscii(input).trim().toLowerCase();
  let y, m, d, x;
  if ((x = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) [, y, m, d] = x.map(Number);
  else if ((x = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/))) [, d, m, y] = x.map(Number);
  else if ((x = s.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\s+(\d{4})$/)) && MON[x[2]]) { d = +x[1]; m = MON[x[2]]; y = +x[3]; }
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  const key = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  if (key > todayKey || y < 1900) return null;
  return key;
}
export function ageOn(dobKey, todayKey) {
  const [y, m, d] = dobKey.split("-").map(Number), [ty, tm, td] = todayKey.split("-").map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

export const maskMobile = (m) => `••••••${m.slice(-4)}`;
export function fmtKey(key, lang, withYear = true) {
  return new Date(keyToTs(key, "12:00")).toLocaleDateString(localeOf(lang), { weekday: "short", day: "numeric", month: "short", ...(withYear && { year: "numeric" }), timeZone: "Asia/Kolkata" });
}
export const facName = (id) => facById[id]?.name || id;
export const stateIds = () => STATES.map((s) => s.id);
