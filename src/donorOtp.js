// One-time-password service used by the Donor Assistant for mobile verification.
// SIMULATED: there is no SMS gateway in this prototype, so the code is returned to the caller and shown on
// screen as demonstration data. Codes live in memory only (a reload invalidates them), expire after 5 minutes,
// allow 3 attempts, and a number can request at most 3 codes per 10 minutes.
// Swap requestOtp/verifyOtp for the department's OTP service when it is available; callers don't change.

const OTP_TTL = 5 * 60000;
const WINDOW = 10 * 60000;
const MAX_REQUESTS = 3;
const MAX_ATTEMPTS = 3;
const VERIFIED_TTL = 15 * 60000;

const codes = new Map(); // mobile → { code, exp, attempts }
const requests = new Map(); // mobile → [timestamps]
const verified = new Map(); // donorId → expiry (lets the chat hand a verified donor to the portal login)

function sixDigits() {
  try {
    const a = new Uint32Array(1);
    globalThis.crypto.getRandomValues(a);
    return String(100000 + (a[0] % 900000));
  } catch {
    return String(100000 + Math.floor(Math.random() * 900000));
  }
}

export function requestOtp(mobile, clock = Date.now()) {
  const recent = (requests.get(mobile) || []).filter((t) => clock - t < WINDOW);
  if (recent.length >= MAX_REQUESTS) return { ok: false, error: "rate" };
  requests.set(mobile, [...recent, clock]);
  const code = sixDigits();
  codes.set(mobile, { code, exp: clock + OTP_TTL, attempts: 0 });
  return { ok: true, code, demo: true };
}

export function verifyOtp(mobile, input, clock = Date.now()) {
  const rec = codes.get(mobile);
  if (!rec || rec.exp < clock || rec.attempts >= MAX_ATTEMPTS) { codes.delete(mobile); return { ok: false, expired: true }; }
  if (String(input).replace(/\D/g, "") === rec.code) { codes.delete(mobile); return { ok: true }; }
  rec.attempts += 1;
  const left = MAX_ATTEMPTS - rec.attempts;
  if (left <= 0) { codes.delete(mobile); return { ok: false, expired: true }; }
  return { ok: false, left };
}

export function markVerified(donorId, clock = Date.now()) { verified.set(donorId, clock + VERIFIED_TTL); }
export function isRecentlyVerified(donorId, clock = Date.now()) { return (verified.get(donorId) || 0) > clock; }
export function forgetVerified(donorId) { verified.delete(donorId); }
