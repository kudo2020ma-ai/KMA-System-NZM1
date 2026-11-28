// نظام 1 — أدوات مشتركة للـ API (مقتبسة من نمط الموقع الحالي مع تكييفها لنظام 1).
// - نفس صيغة scrypt وكلمات JWT (HMAC) وCORS.
// - companyId = "nzm1-default"، وجداول نظام 1 في Neon مسبوقة بـ nzm1_.
// - لا يطبع هذا الملف أي سر ولا يسجله.
const crypto = require("node:crypto");
const { hashPassword, verifyPassword } = require("./nzm1-crypto");

// @vercel/postgres تقرأ POSTGRES_URL؛ إن لم توجد (مثل بيئة الاختبار المحلية)
// نستخدم DATABASE_URL لنفس قاعدة neondb. يُنفَّذ عند التحميل قبل أي استخدام.
if (!process.env.POSTGRES_URL && process.env.DATABASE_URL) {
  process.env.POSTGRES_URL = process.env.DATABASE_URL;
}

const COMPANY_ID = "nzm1-default";

// الشاشات لكل دور — نسخة من منطق المساحة (الأدوار السبعة).
const ROLE_SCREENS = {
  admin: ["dashboard", "projects", "quotations", "approval", "disbursement", "returns", "invoices", "contracts", "accounts", "users", "settings", "notifications", "reports"],
  gm: ["dashboard", "projects", "quotations", "approval", "disbursement", "invoices", "contracts", "accounts", "notifications", "reports"],
  projects_manager: ["dashboard", "projects", "quotations", "disbursement", "notifications", "reports"],
  technician: ["dashboard", "projects", "notifications"],
  accounts: ["dashboard", "projects", "quotations", "invoices", "accounts", "notifications", "reports"],
  storekeeper: ["dashboard", "projects", "disbursement", "returns", "notifications"],
  secretariat: ["dashboard", "projects", "contracts", "notifications"],
};
const FULL_PERMS = Object.keys(ROLE_SCREENS).reduce((acc, r) => acc.concat(ROLE_SCREENS[r]), []);
const ALL_SCREENS = [...new Set(FULL_PERMS)];

function permissionsFor(role) {
  if (role === "admin") return [...ALL_SCREENS];
  return ROLE_SCREENS[role] || [];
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
  ROLE_SCREENS,
  ALL_SCREENS,
  permissionsFor,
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
