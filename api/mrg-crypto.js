// النظام المدمج — تشفير كلمات المرور (scrypt) — نسخة واحدة مشتركة.
// يستخدمها كل من server/src/actions.ts و api/_lib.js.
// الصيغة: scrypt:<salt hex>:<hash hex> — نفس صيغة المساحة المدمجة تمامًا
// (privileged.ts: scryptSync بمفتاح 64 بايت والافتراضيات N=16384 r=8 p=1).
// التحقق يقبل الصيغة ذات النقطتين فقط؛ أي قيمة أخرى تُرفض.
const crypto = require("node:crypto");

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

function verifyPassword(stored, candidate) {
  try {
    if (typeof stored !== "string") return false;
    const parts = stored.split(":");
    if (parts.length !== 3 || parts[0] !== "scrypt") return false;
    const salt = parts[1];
    const expected = Buffer.from(parts[2], "hex");
    if (expected.length === 0) return false;
    // الملح نص hex كما في hashPassword (scryptSync يأخذه UTF-8 في الطرفين).
    const candidateHash = crypto.scryptSync(candidate, salt, expected.length);
    return crypto.timingSafeEqual(expected, candidateHash);
  } catch {
    return false;
  }
}

module.exports = { hashPassword, verifyPassword };
