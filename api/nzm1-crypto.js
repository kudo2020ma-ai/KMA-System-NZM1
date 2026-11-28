// نظام 1 — تشفير كلمات المرور (scrypt) — نسخة واحدة مشتركة.
// يستخدمها كل من server/src/actions.ts (عند الإقلاع/تسجيل الدخول) و api/_lib.js.
// الصيغة: scrypt$<salt hex>$<hash hex> — نفس صيغة الموقع الحالي تمامًا.
const crypto = require("node:crypto");

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(stored, candidate) {
  try {
    if (typeof stored !== "string") return false;
    const parts = stored.split("$");
    if (parts.length !== 3 || parts[0] !== "scrypt") return stored === candidate;
    const salt = parts[1];
    const hash = Buffer.from(parts[2], "hex");
    const candidateHash = crypto.scryptSync(candidate, salt, 64);
    return crypto.timingSafeEqual(hash, candidateHash);
  } catch {
    return false;
  }
}

module.exports = { hashPassword, verifyPassword };
