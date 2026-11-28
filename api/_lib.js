// النظام المدمج — أدوات مشتركة للـ API (مقتبسة من نمط تحويل نظام 1).
// - نفس صيغة scrypt (هنا scrypt:salt:hash كما في المساحة المدمجة) وكلمات
//   JWT (HMAC، 7 أيام) وCORS.
// - companyId = "mrg-default"، وجداول النظام المدمج في Neon مسبوقة بـ mrg_.
// - الصلاحيات هنا لكل مستخدم مخزّنة JSON في mrg_users.permissions (18 شاشة)،
//   لا تُشتق من الدور؛ لذلك لا يوجد ROLE_SCREENS — الموزّع يقرأ صلاحيات
//   المستخدم من قاعدة البيانات ويمرّرها في التوكن.
// - لا يطبع هذا الملف أي سر ولا يسجله.
const crypto = require("node:crypto");
const { hashPassword, verifyPassword } = require("./mrg-crypto");

// @vercel/postgres تقرأ POSTGRES_URL؛ إن لم توجد (مثل بيئة الاختبار المحلية)
// نستخدم DATABASE_URL لنفس قاعدة neondb. يُنفَّذ عند التحميل قبل أي استخدام.
if (!process.env.POSTGRES_URL && process.env.DATABASE_URL) {
  process.env.POSTGRES_URL = process.env.DATABASE_URL;
}

const COMPANY_ID = "mrg-default";

// الشاشات الـ18 في النظام المدمج (العملاء صلاحية مستقلة — 18/18).
const ALL_PERMISSIONS = [
  "dashboard",
  "projects",
  "clients",
  "my_tasks",
  "quotations",
  "approval",
  "disbursement",
  "returns",
  "contracts",
  "finance_approval",
  "accounts",
  "reports",
  "items",
  "audit",
  "users",
  "hr",
  "notifications",
  "settings",
];

function parsePermissions(stored) {
  try {
    const parsed = JSON.parse(stored || "[]");
    return Array.isArray(parsed) ? parsed.filter((p) => typeof p === "string") : [];
  } catch {
    return [];
  }
}

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not configured");
  return secret;
}

function base64url(input) {
  return Buffer.from(input).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function base64urlDecode(input) {
  const pad = (4 - (input.length % 4)) % 4;
  return Buffer.from(input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(pad), "base64");
}

function createToken(user, companyId) {
  const header = { alg: "HS256", typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: user.username,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    permissions: user.permissions,
    userId: user.userId,
    companyId: companyId || COMPANY_ID,
    rev: user.rev ?? 1,
    jti: crypto.randomBytes(12).toString("hex"),
    iat: now,
    exp: now + 7 * 24 * 60 * 60,
  };
  const encodedHeader = base64url(JSON.stringify(header));
  const encodedPayload = base64url(JSON.stringify(payload));
  const signature = crypto.createHmac("sha256", getJwtSecret()).update(encodedHeader + "." + encodedPayload).digest();
  return encodedHeader + "." + encodedPayload + "." + base64url(signature);
}

function verifyToken(token) {
  if (!token) return null;
  const parts = String(token).split(".");
  if (parts.length !== 3) return null;
  const [encodedHeader, encodedPayload, signature] = parts;
  const expected = crypto.createHmac("sha256", getJwtSecret()).update(encodedHeader + "." + encodedPayload).digest();
  let actual;
  try {
    actual = base64urlDecode(signature);
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  let payload;
  try {
    payload = JSON.parse(base64urlDecode(encodedPayload).toString("utf8"));
  } catch {
    return null;
  }
  if (!payload || payload.exp * 1000 < Date.now()) return null;
  return payload;
}

function readBearerToken(req) {
  const h = req.headers.authorization || req.headers.Authorization;
  if (!h || typeof h !== "string") return null;
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1] : null;
}

function setCors(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

function sendJson(res, status, obj) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(obj));
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function getDb() {
  // drizzle على @vercel/postgres (يقرأ POSTGRES_URL من البيئة — انظر أعلى الملف).
  const { drizzle } = require("drizzle-orm/vercel-postgres");
  const { sql } = require("@vercel/postgres");
  return drizzle(sql);
}

module.exports = {
  COMPANY_ID,
  ALL_PERMISSIONS,
  parsePermissions,
  hashPassword,
  verifyPassword,
  createToken,
  verifyToken,
  readBearerToken,
  setCors,
  sendJson,
  readJsonBody,
  getDb,
};
