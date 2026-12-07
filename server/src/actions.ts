// Actions — نظام إدارة المشاريع (شركة بصمة المشاعر المتطورة)
//
// Security model (fixes the old system's defects by construction):
// - ALL state lives in this one server database. The browser keeps only an
//   opaque session token — there is no local data mode and no sync/merge,
//   so a failed connection can never silently fork the data, and a deleted
//   row is deleted for every device at once.
// - Login is checked server-side against the shared users table, so any
//   registered user can sign in from any device.
// - Passwords are stored only as salted scrypt hashes.
// - usernames are UNIQUE in the database — duplicates cannot be created.
// - Every action re-validates the session (active user + rev match) and
//   re-checks the caller's screen permission on the server.

import { randomBytes } from "node:crypto";
import { z } from "zod";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import * as schema from "./schema";
import { formatContractSerial, hijriYearYY } from "./contract-serial";
import {
  addHijriMonths,
  computeVisitDates,
  formatHijriDate,
  isVisitDue,
  normalizeHijriInput,
  parseHijriToGregorian,
} from "./visits-schedule";
import { validateTemplateUpload } from "./contract-templates";
import { defineAction, type Ctx } from "./define-action";
// @ts-ignore — وحدة JS بلا أنواع؛ الإعلان في mrg-crypto.d.ts
import { hashPassword, verifyPassword } from "../../api/mrg-crypto";

type DB = Ctx["db"];
type UserRow = typeof schema.users.$inferSelect;

// ------------------------------------------------------------------ perms
export const ALL_PERMISSIONS = [
  "dashboard",
  "projects",
  "clients",
  "reps",
  "my_tasks",
  "quotations",
  "approval",
  "disbursement",
  "returns",
  "contracts",
  "contract_template_edit",
  "visits",
  "visit_survey",
  "finance_approval",
  "accounts",
  "reports",
  "items",
  "audit",
  "users",
  "hr",
  "notifications",
  "settings",
] as const;

const permEnum = z.enum(ALL_PERMISSIONS);
const roleEnum = z.enum([
  "admin",
  "gm",
  "projects_manager",
  "accounts",
  "storekeeper",
  "technician",
  "hr",
  "secretariat",
]);

export const ROLE_DEFAULT_PERMISSIONS: Record<string, string[]> = {
  admin: [...ALL_PERMISSIONS],
  gm: [
    "dashboard",
    "projects",
    "clients",
    "reps",
    "quotations",
    "approval",
    "finance_approval",
    "accounts",
    "reports",
    "notifications",
    "items",
    "visits",
    "visit_survey",
  ],
  projects_manager: [
    "dashboard",
    "projects",
    "clients",
    "reps",
    "my_tasks",
    "quotations",
    "notifications",
    "items",
    "visits",
    "visit_survey",
  ],
  accounts: [
    "dashboard",
    "clients",
    "reps",
    "disbursement",
    "returns",
    "finance_approval",
    "accounts",
    "reports",
    "notifications",
    "items",
    "users",
  ],
  storekeeper: ["disbursement", "returns", "notifications", "items"],
  technician: ["my_tasks", "notifications", "visits", "visit_survey"],
  hr: ["hr", "notifications"],
  secretariat: ["contracts", "notifications", "visits"],
};

// ------------------------------------------------------------------ crypto
// التشفير مباشر هنا (api/mrg-crypto.js): scrypt بصيغة scrypt:<salt hex>:<hash hex>
// كما في المساحة المدمجة (privileged.ts). لا توجد دوال privileged على Vercel.
function hashSecret(secret: string): string {
  return hashPassword(secret);
}

function verifySecret(secret: string, stored: string): boolean {
  return verifyPassword(stored, secret);
}

// حقول privileged: في تعريفات الأكشنات أدناه تُترك فارغة — لا معنى لها خارج
// المساحة، وتُقبلها define-action المحلية كحقل اختياري.
const PRIV_HASH: unknown[] = [];
const PRIV_VERIFY: unknown[] = [];
const PRIV_HASH_VERIFY: unknown[] = [];
const PRIV_LOGIN: unknown[] = [];

// ------------------------------------------------------------------ helpers
function permsOf(user: UserRow): string[] {
  try {
    const parsed: unknown = JSON.parse(user.permissions);
    return Array.isArray(parsed)
      ? parsed.filter((p): p is string => typeof p === "string")
      : [];
  } catch {
    return [];
  }
}

function userOut(user: UserRow) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    phone: user.phone,
    permissions: permsOf(user),
    active: user.active,
    rev: user.rev,
    createdAt: user.createdAt.toISOString(),
  };
}

const userOutSchema = z.object({
  id: z.number(),
  username: z.string(),
  fullName: z.string(),
  role: roleEnum,
  phone: z.string(),
  permissions: z.array(z.string()),
  active: z.boolean(),
  rev: z.number(),
  createdAt: z.string(),
});

const okSchema = z.object({ ok: z.literal(true) });

async function audit(
  db: DB,
  userId: number | null,
  username: string,
  action: string,
  details = "",
) {
  await db.insert(schema.auditLog).values({ userId, username, action, details });
}

/** Create the settings row and the protected admin account (1/1) once. */
async function ensureSeed(ctx: Ctx, db: DB) {
  const existingSettings = await db
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.id, 1));
  if (!existingSettings[0]) {
    await db.insert(schema.settings).values({
      id: 1,
      setupCodeHash: await hashSecret("1805"),
    });
  }
  const admins = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.username, "1"));
  if (!admins[0]) {
    await db.insert(schema.users).values({
      username: "1",
      passwordHash: await hashSecret("1"),
      fullName: "مدير النظام",
      role: "admin",
      phone: "",
      permissions: JSON.stringify([...ALL_PERMISSIONS]),
      active: true,
      rev: 1,
    });
  }
  await ensureAccounts(db);
  await ensureRepsSchema(db);
  await ensureSeedRep(db);
  await ensureTemplatesSchema(db);
  await ensureVisitsSchema(db);
  await ensureVisitSurveySchema(db);
  await ensureClientsSchema(db);
  await ensureContractsSchema(db);
  await ensureProjectsSchema(db);
  await ensureBranchesSchema(db);
  await ensureQuotationKindSchema(db);
  await ensureQuotationOriginSchema(db);
}

/** The account "1" is always the active system admin with full permissions. */
async function enforceAdminIntegrity(db: DB) {
  const rows = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.username, "1"));
  const admin = rows[0];
  if (!admin) return;
  const perms = permsOf(admin);
  const broken =
    admin.role !== "admin" ||
    !admin.active ||
    admin.fullName !== "مدير النظام" ||
    perms.length !== ALL_PERMISSIONS.length ||
    !ALL_PERMISSIONS.every((p) => perms.includes(p));
  if (broken) {
    await db
      .update(schema.users)
      .set({
        role: "admin",
        active: true,
        fullName: "مدير النظام",
        permissions: JSON.stringify([...ALL_PERMISSIONS]),
        rev: admin.rev + 1,
      })
      .where(eq(schema.users.id, admin.id));
  }
}

async function getAuth(ctx: Ctx, _token: string): Promise<UserRow> {
  // على Vercel لا توجد جلسات في جدول sessions: الموزّع api/actions.js تحقق
  // من JWT ومن مطابقة rev قبل الوصول إلى هنا، فيُعاد تحميل المستخدم من
  // ctx.user (هوية التوكن) والتحقق من أنه ما زال نشطًا فقط.
  const db = ctx.db;
  const id = ctx.user?.id;
  if (!id) throw new Error("انتهت الجلسة — سجّل الدخول من جديد");
  const users = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, id));
  const user = users[0];
  if (!user || !user.active) {
    throw new Error("انتهت الجلسة — سجّل الدخول من جديد");
  }
  return user;
}

function requirePerm(user: UserRow, screen: string) {
  if (user.role === "admin") return;
  if (!permsOf(user).includes(screen)) {
    throw new Error("ليست لديك صلاحية الوصول إلى هذه الشاشة");
  }
}

function requireAnyPerm(user: UserRow, screens: string[]) {
  if (user.role === "admin") return;
  const perms = permsOf(user);
  if (!screens.some((s) => perms.includes(s))) {
    throw new Error("ليست لديك صلاحية الوصول إلى هذه البيانات");
  }
}

async function notifyUsers(
  db: DB,
  userIds: number[],
  title: string,
  body: string,
) {
  const unique = [...new Set(userIds)];
  for (const userId of unique) {
    await db.insert(schema.notifications).values({ userId, title, body });
  }
}

/** Notify every active user whose permissions include the given screen. */
async function notifyByPermission(
  db: DB,
  screen: string,
  title: string,
  body: string,
  excludeUserId?: number,
) {
  const all = await db.select().from(schema.users);
  const targets = all
    .filter((u) => u.active && u.id !== excludeUserId)
    .filter((u) => u.role === "admin" || permsOf(u).includes(screen))
    .map((u) => u.id);
  await notifyUsers(db, targets, title, body);
}

async function nextSerial(
  db: DB,
  counterName: string,
  prefix: string,
  isUsed: (serial: string) => Promise<boolean>,
): Promise<string> {
  const rows = await db
    .select()
    .from(schema.counters)
    .where(eq(schema.counters.name, counterName));
  let value = (rows[0]?.value ?? 0) + 1;
  let serial = `${prefix}-${String(value).padStart(4, "0")}`;
  while (await isUsed(serial)) {
    value += 1;
    serial = `${prefix}-${String(value).padStart(4, "0")}`;
  }
  if (rows[0]) {
    await db
      .update(schema.counters)
      .set({ value })
      .where(eq(schema.counters.name, counterName));
  } else {
    await db.insert(schema.counters).values({ name: counterName, value });
  }
  return serial;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const tokenField = z.string().min(10).max(200);

// ------------------------------------------------------------------ ledger
// Chart of accounts merged from نظام 1: 13 default accounts, created once.
export const DEFAULT_ACCOUNTS: [string, string, string][] = [
  ["12101001", "الصندوق", "asset"],
  ["12201001", "البنك", "asset"],
  ["12301", "العملاء", "asset"],
  ["12401001", "المخزون", "asset"],
  ["12501", "المشاريع تحت التنفيذ WIP", "asset"],
  ["22101", "الموردون", "liability"],
  ["22106001", "ضريبة القيمة المضافة المستحقة", "liability"],
  ["31101001", "تكلفة المبيعات / المواد", "expense"],
  ["31201001", "الرواتب والأجور", "expense"],
  ["31301", "مصروفات تشغيلية", "expense"],
  ["41101001", "إيرادات المبيعات والمشاريع", "revenue"],
  ["41201", "إيرادات عقود الصيانة", "revenue"],
  ["10101", "رأس المال", "equity"],
];

async function ensureAccounts(db: DB) {
  const existing = await db.select().from(schema.accounts);
  if (existing.length > 0) return;
  for (const [code, name, type] of DEFAULT_ACCOUNTS) {
    await db.insert(schema.accounts).values({
      code,
      name,
      type: type as "asset" | "liability" | "equity" | "revenue" | "expense",
    });
  }
}

/** Creates mrg_visits (if missing) and the Hijri date columns on mrg_contracts. Idempotent. */
async function ensureVisitsSchema(db: DB) {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS mrg_visits (
      id SERIAL PRIMARY KEY,
      contract_id INTEGER NOT NULL,
      visit_no INTEGER NOT NULL,
      scheduled_date_hijri TEXT NOT NULL,
      scheduled_date_gregorian DATE NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled',
      technician_id INTEGER,
      assignment_id INTEGER,
      notes TEXT NOT NULL DEFAULT '',
      quotation_id INTEGER,
      notified_secretariat_at TIMESTAMPTZ,
      notified_pm_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await db.execute(sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS start_date_hijri TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS end_date_hijri TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_visits_contract ON mrg_visits (contract_id)`);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_visits_due ON mrg_visits (scheduled_date_gregorian)`);
}

// ------------------------------------------------------------------ visit survey (note 8 — v001.003)
// بنود استبيان الزيارة الميدانية — 19 بندًا بترتيب ثابت: مجموعة الحريق ثم
// مجموعة السلامة. الخيارات: installation (تركيب) / maintenance (صيانة) /
// ok (سليم) / note (ملاحظة).
export const VISIT_SURVEY_ITEMS: {
  key: string;
  label: string;
  group: "fire" | "safety";
  order: number;
}[] = [
  { key: "fire_boxes", label: "صناديق الحريق مع التمديد", group: "fire", order: 1 },
  { key: "auto_sprinkler", label: "الرش الآلي مع التمديد", group: "fire", order: 2 },
  { key: "dry_network", label: "الشبكة الجافة مع التمديد", group: "fire", order: 3 },
  { key: "wet_network", label: "الشبكة الرطبة مع التمديد", group: "fire", order: 4 },
  { key: "kitchen_suppression", label: "نظام إطفاء خاص بالمطابخ رش آلي", group: "fire", order: 5 },
  { key: "electrical_rooms", label: "نظام إطفاء خاص بغرف الكهرباء أتوماتيك", group: "fire", order: 6 },
  { key: "jockey_pump", label: "مضخة جوكي + ديزل + كهرباء", group: "fire", order: 7 },
  { key: "lightning_rod", label: "مانع الصواعق", group: "fire", order: 8 },
  { key: "gas_leak", label: "مانع شرب الغاز", group: "fire", order: 9 },
  { key: "early_warning", label: "نظام الإنذار المبكر بكامل المبنى", group: "safety", order: 10 },
  { key: "emergency_lights", label: "كشافات طوارئ", group: "safety", order: 11 },
  { key: "generator", label: "مولد كهربائي", group: "safety", order: 12 },
  { key: "pressure_points", label: "مواضع ضغط", group: "safety", order: 13 },
  { key: "suction_points", label: "مواضع شفط", group: "safety", order: 14 },
  { key: "emergency_doors", label: "أبواب طوارئ مطابقة للمواصفات", group: "safety", order: 15 },
  { key: "alarm_exits", label: "مخارج إنذار", group: "safety", order: 16 },
  { key: "fire_exits", label: "مخارج الحريق", group: "safety", order: 17 },
  { key: "emergency_stairs", label: "سلم الطوارئ", group: "safety", order: 18 },
  { key: "fire_extinguishers", label: "طفايات حريق (فحص كل ستة أشهر)", group: "safety", order: 19 },
];

const visitSurveyChoiceEnum = z.enum(["installation", "maintenance", "ok", "note"]);

/** Creates mrg_visit_surveys / mrg_visit_survey_items / mrg_visit_survey_media (if missing). Idempotent. */
async function ensureVisitSurveySchema(db: DB) {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS mrg_visit_surveys (
      id SERIAL PRIMARY KEY,
      visit_id INTEGER NOT NULL UNIQUE,
      contract_id INTEGER NOT NULL,
      technician_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'submitted',
      submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      reviewed_at TIMESTAMPTZ,
      reviewed_by INTEGER,
      review_note TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS mrg_visit_survey_items (
      id SERIAL PRIMARY KEY,
      survey_id INTEGER NOT NULL,
      item_key TEXT NOT NULL,
      item_label TEXT NOT NULL,
      item_group TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      choice TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS mrg_visit_survey_media (
      id SERIAL PRIMARY KEY,
      survey_id INTEGER NOT NULL,
      blob_key TEXT NOT NULL,
      kind TEXT NOT NULL,
      file_name TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL DEFAULT '',
      uploaded_by INTEGER NOT NULL DEFAULT 0,
      uploaded_by_name TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_visit_surveys_visit ON mrg_visit_surveys (visit_id)`);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_visit_surveys_contract ON mrg_visit_surveys (contract_id)`);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_visit_survey_items_survey ON mrg_visit_survey_items (survey_id)`);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_visit_survey_media_survey ON mrg_visit_survey_media (survey_id)`);
}

/**
 * v001.003 (ملاحظات التعديلات 4): حقول العميل الجديدة على mrg_clients.
 * Idempotent — يرحّل قاعدة موجودة (كالحية) دون مسح بياناتها.
 */
async function ensureClientsSchema(db: DB) {
  await db.execute(sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS client_type TEXT NOT NULL DEFAULT 'شركة'`);
  await db.execute(sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS cr_number TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS district TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS street TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS building_number TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS sub_number TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS postal_code TEXT NOT NULL DEFAULT ''`);
  // v001.005 (بند 1): رابط موقع العميل من الخريطة (باركود) — تشغيلي بحت.
  await db.execute(sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS location_url TEXT NOT NULL DEFAULT ''`);
}

/** v001.003 (ملاحظة 2): عنوان العقد والسجل التجاري على mrg_contracts. Idempotent. */
async function ensureContractsSchema(db: DB) {
  await db.execute(sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS district TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS street TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS cr_number TEXT NOT NULL DEFAULT ''`);
}

/** v001.003 (ملاحظة 3): عمود «عدم الإسناد» على mrg_projects. Idempotent. */
async function ensureProjectsSchema(db: DB) {
  await db.execute(sql`
    ALTER TABLE mrg_projects ADD COLUMN IF NOT EXISTS no_assignment BOOLEAN NOT NULL DEFAULT FALSE`);
}

/** v001.004 (ق-003/E-07): جدول فروع العملاء + عمودا branch_id على العروض والعقود + الفرع ولقطة عنوانه على الفواتير. Idempotent. */
async function ensureBranchesSchema(db: DB) {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS mrg_client_branches (
      id SERIAL PRIMARY KEY,
      client_id INTEGER NOT NULL REFERENCES mrg_clients(id) ON DELETE CASCADE,
      name TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL DEFAULT '',
      street TEXT NOT NULL DEFAULT '',
      building_number TEXT NOT NULL DEFAULT '',
      sub_number TEXT NOT NULL DEFAULT '',
      postal_code TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      location_url TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  // v001.005 (بند 1): جوال الفرع + رابط موقعه — لترقية قواعد 001.004 القائمة.
  await db.execute(sql`
    ALTER TABLE mrg_client_branches ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    ALTER TABLE mrg_client_branches ADD COLUMN IF NOT EXISTS location_url TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_client_branches_client ON mrg_client_branches (client_id)`);
  // E-07: بلا اسمين متماثلين لعميل واحد.
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_mrg_client_branches_client_name ON mrg_client_branches (client_id, name)`);
  await db.execute(sql`
    ALTER TABLE mrg_quotations ADD COLUMN IF NOT EXISTS branch_id INTEGER`);
  await db.execute(sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS branch_id INTEGER`);
  await db.execute(sql`
    ALTER TABLE mrg_invoices ADD COLUMN IF NOT EXISTS branch_id INTEGER`);
  await db.execute(sql`
    ALTER TABLE mrg_invoices ADD COLUMN IF NOT EXISTS branch_name TEXT NOT NULL DEFAULT ''`);
  await db.execute(sql`
    ALTER TABLE mrg_invoices ADD COLUMN IF NOT EXISTS branch_address TEXT NOT NULL DEFAULT ''`);
}

/** v001.004 (ق-001): عمود kind على mrg_quotations + قيد نوع صريح. Idempotent. */
async function ensureQuotationKindSchema(db: DB) {
  await db.execute(sql`
    ALTER TABLE mrg_quotations ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'assigned'`);
  await db.execute(sql`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mrg_quotations_kind_check') THEN
        ALTER TABLE mrg_quotations ADD CONSTRAINT mrg_quotations_kind_check CHECK (kind IN ('assigned', 'preliminary'));
      END IF;
    END $$`);
}

/** v001.005 (ق-010): عمود origin على mrg_quotations + قيد مصدر صريح. Idempotent. */
async function ensureQuotationOriginSchema(db: DB) {
  await db.execute(sql`
    ALTER TABLE mrg_quotations ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'project'`);
  await db.execute(sql`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mrg_quotations_origin_check') THEN
        ALTER TABLE mrg_quotations ADD CONSTRAINT mrg_quotations_origin_check CHECK (origin IN ('project', 'visit'));
      END IF;
    END $$`);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_quotations_project_origin ON mrg_quotations (project_id, origin)`);
}

// ------------------------------------------------------- v001.005 — حراس القفل والعرض الواحد (بند 7، ق-011..ق-013)
/**
 * قفل المشروع (ق-011): بعد إنشاء أي عرض سعر للمشروع — أي نوع، أي حالة،
 * وأي مصدر، بما فيه المراجعة المستبدَلة — يُقفل المشروع في شاشة إدارة
 * المشاريع: لا تعديل (updateProject) ولا تبديل «عدم الإسناد»
 * (setNoAssignment) ولا إسناد فنيين جدد (assignTechnicians).
 * القفل مُشتق من وجود العرض نفسه، لا من عمود حالة — فلا يمكن أن
 * يُنسى مفتوحاً ولا أن يُفتح بأثر رجعي.
 * ما لا يقفله القفل أبداً: تعديل مسودة العرض نفسها، إصدار مراجعة،
 * الإرسال/الرد/التعميد/الصرف/الاعتماد المالي/الفاتورة/الدفعات،
 * ومهام الفنيين المسندين أصلاً (قبول المهمة، المعاينة، الاستبيان).
 */
async function assertProjectEditable(
  db: DB,
  projectId: number,
  deny?: { caller: { id: number; username: string }; action: string; detail: string },
) {
  const quotes = await db
    .select()
    .from(schema.quotations)
    .where(eq(schema.quotations.projectId, projectId));
  if (quotes.length > 0) {
    // ق-م06: كل رفض قفل يُسجَّل في التدقيق قبل رمي الخطأ.
    if (deny) await audit(db, deny.caller.id, deny.caller.username, deny.action, deny.detail);
    throw new Error(
      "هذا المشروع مقيّد — صدر له عرض سعر، ولا يقبل أي تعديل في شاشة إدارة المشاريع. للتعديل على العرض راجع شاشة عروض الأسعار.",
    );
  }
}

/**
 * حارس العرض الواحد (ق-012 + د-25 — ق-ر03/ق-دمج-ر05): «قبل المعاينة» معناها
 * عرض السعر: المشروع الذي قَبِل عرض السعر لا يُعمل له إلا عرض مسند واحد.
 * عرض مشروع واحد (origin='project') من كل نوع لكل مشروع —
 * عرض مسند (assigned) واحد وعرض مبدئي واحد كحد أقصى. المراجعات
 * (R2+) لا تُحتسب (تحل محل الأصل ولا تضيف عرضاً)، وعروض الزيارات
 * (origin='visit') مستثناة صراحةً (عمل لاحق على عقد قائم).
 * بعد قبول المبدئي (وتعميدِه الآن بموجب ق-ر02) يجوز مسند واحد فقط؛
 * وبعد وجود المسند فلا مسند ثانٍ ولا مبدئي جديد؛ والمراجعات (R2+)
 * للسلسلة الواحدة هي طريق إعادة التسعير الوحيد.
 */
async function assertSingleRootQuotation(
  db: DB,
  projectId: number,
  kind: "assigned" | "preliminary",
) {
  const roots = await db
    .select()
    .from(schema.quotations)
    .where(
      and(
        eq(schema.quotations.projectId, projectId),
        eq(schema.quotations.revision, "R1"),
        eq(schema.quotations.origin, "project"),
      ),
    );
  if (kind === "assigned") {
    if (roots.some((q) => (q.kind ?? "assigned") === "assigned")) {
      throw new Error(
        "المشروع قَبِل عرض السعر — لا يُعمل له إلا عرض مسند واحد (عرض سعر واحد فقط لهذا المشروع)؛ أُنشئ له عرض مسند مسبقاً، استخدم المراجعة لإعادة التسعير",
      );
    }
  } else {
    if (roots.some((q) => (q.kind ?? "assigned") === "assigned")) {
      throw new Error(
        "يوجد عرض سعر مسند لهذا المشروع — لا يُنشأ عرض مبدئي بعده",
      );
    }
    if (roots.some((q) => (q.kind ?? "assigned") === "preliminary")) {
      throw new Error(
        "يوجد عرض سعر مبدئي واحد لهذا المشروع — استخدم المراجعة لإعادة التسعير",
      );
    }
  }
}

/**
 * حارس العرض الفارغ (ق-009/F-01): عرض بلا بنود أو بإجمالي صفر لا
 * يُرسل ولا يمرّ في التعميد ولا في الاعتماد المالي — وإلا صدرت
 * فاتورة بقيمة صفر (كان فحص اكتمال الصرف في approveFinancial يمرّ
 * فراغياً بلا بنود). المراجعة الفارغة وعرض الزيارة يُملآن أولاً عبر
 * updateQuotation. ملاحظة: المنع هنا على العرض الفارغ (ق-009) في
 * النقاط الثلاث؛ أما المبدئي المملوء المقبول من العميل فيُعمَّد
 * (ق-013 المراجَع).
 */
async function assertQuotationNotEmpty(db: DB, quotationId: number) {
  const lines = await db
    .select()
    .from(schema.quotationItems)
    .where(eq(schema.quotationItems.quotationId, quotationId));
  if (lines.length === 0) {
    throw new Error("عرض السعر فارغ — أدخل بنوده أولاً قبل المتابعة");
  }
  const quoteRows = await db
    .select()
    .from(schema.quotations)
    .where(eq(schema.quotations.id, quotationId));
  if (!quoteRows[0] || quoteRows[0].total <= 0) {
    throw new Error("عرض السعر بإجمالي صفر — أدخل بنوده وأسعارها أولاً قبل المتابعة");
  }
}

/**
 * يتحقق أن الفرع موجود ويتبع العميل المحدد (لعرض سعر أو عقد).
 * يعيد صف الفرع أو null عندما لا يُمرَّر branchId.
 */
async function getBranchForClient(
  db: DB,
  branchId: number | null | undefined,
  clientId: number,
) {
  if (!branchId) return null;
  const rows = await db
    .select()
    .from(schema.clientBranches)
    .where(eq(schema.clientBranches.id, branchId));
  const branch = rows[0];
  if (!branch) throw new Error("الفرع غير موجود");
  if (branch.clientId !== clientId) {
    throw new Error("الفرع المختار لا يتبع عميل هذا المشروع");
  }
  return branch;
}

/**
 * (إعادة) توليد زيارات عقد: تحذف زياراته التي ما زالت 'scheduled' فقط
 * (المُشعَر بها أو المسندة أو المنجزة تبقى)، ثم تُدرج التواريخ المحسوبة
 * من نوع العقد وتاريخي بدايته ونهايته الهجريين.
 */
async function generateVisitsForContract(db: DB, contractId: number) {
  const rows = await db
    .select()
    .from(schema.contracts)
    .where(eq(schema.contracts.id, contractId));
  const contract = rows[0];
  if (!contract) return;
  await db
    .delete(schema.visits)
    .where(
      and(
        eq(schema.visits.contractId, contractId),
        eq(schema.visits.status, "scheduled"),
      ),
    );
  const dates = computeVisitDates(
    contract.startDateHijri,
    contract.endDateHijri,
    contract.type,
  );
  for (let i = 0; i < dates.length; i++) {
    await db.insert(schema.visits).values({
      contractId,
      visitNo: i + 1,
      scheduledDateHijri: dates[i].hijri,
      scheduledDateGregorian: dates[i].gregorian,
      status: "scheduled",
      notes: "",
    });
  }
}

/** تواريخ عقد افتراضية: البداية اليوم هجريًا، والنهاية بعد N شهرًا هجريًا. */
function defaultContractDates(maintenanceMonths: number): {
  startDateHijri: string;
  endDateHijri: string;
} {
  const start = formatHijriDate(new Date());
  const months = maintenanceMonths > 0 ? maintenanceMonths : 12;
  return {
    startDateHijri: start,
    endDateHijri: addHijriMonths(start, months) ?? start,
  };
}

/** يتحقق من تاريخي عقد هجريين ويعيد نسختيهما المطبّعتين. */
function validateContractDates(
  startRaw: string | undefined,
  endRaw: string | undefined,
  fallbackMonths: number,
): { startDateHijri: string; endDateHijri: string } {
  if (startRaw === undefined && endRaw === undefined) {
    return defaultContractDates(fallbackMonths);
  }
  const start = startRaw !== undefined ? normalizeHijriInput(startRaw) : null;
  const end = endRaw !== undefined ? normalizeHijriInput(endRaw) : null;
  if (startRaw !== undefined && !start) throw new Error("تاريخ هجري غير صحيح");
  if (endRaw !== undefined && !end) throw new Error("تاريخ هجري غير صحيح");
  const startDateHijri = start ?? defaultContractDates(fallbackMonths).startDateHijri;
  const endDateHijri =
    end ?? addHijriMonths(startDateHijri, fallbackMonths > 0 ? fallbackMonths : 12) ?? startDateHijri;
  const startG = parseHijriToGregorian(startDateHijri);
  const endG = parseHijriToGregorian(endDateHijri);
  if (!startG || !endG || endG.getTime() < startG.getTime()) {
    throw new Error("تاريخ نهاية العقد قبل تاريخ بدايته");
  }
  return { startDateHijri, endDateHijri };
}

async function getVisitOrThrow(db: DB, visitId: number) {
  const rows = await db
    .select()
    .from(schema.visits)
    .where(eq(schema.visits.id, visitId));
  const visit = rows[0];
  if (!visit) throw new Error("الزيارة غير موجودة");
  return visit;
}

/** سياق الزيارة: عقدها ومشروعها وعميلها وعرض سعرها الأصلي. */
async function getVisitContext(db: DB, visit: typeof schema.visits.$inferSelect) {
  const contractRows = await db
    .select()
    .from(schema.contracts)
    .where(eq(schema.contracts.id, visit.contractId));
  const contract = contractRows[0];
  const quoteRows = contract?.quotationId
    ? await db
        .select()
        .from(schema.quotations)
        .where(eq(schema.quotations.id, contract.quotationId))
    : [];
  const quotation = quoteRows[0];
  const projectId = contract?.projectId ?? quotation?.projectId ?? null;
  const projectRows = projectId
    ? await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, projectId))
    : [];
  const project = projectRows[0];
  const clientRows = project
    ? await db
        .select()
        .from(schema.clients)
        .where(eq(schema.clients.id, project.clientId))
    : [];
  return { contract, quotation, project, client: clientRows[0] };
}

/** Notify every active user holding the given role. */
async function notifyRoleUsers(
  db: DB,
  role: string,
  title: string,
  body: string,
  excludeUserId?: number,
) {
  const all = await db.select().from(schema.users);
  const ids = all
    .filter((u) => u.active && u.role === role && u.id !== excludeUserId)
    .map((u) => u.id);
  await notifyUsers(db, ids, title, body);
}

/** Creates mrg_reps (if missing) and the rep_id column on mrg_contracts. Idempotent. */
async function ensureRepsSchema(db: DB) {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS mrg_reps (
      id SERIAL PRIMARY KEY,
      letter TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      mobile TEXT NOT NULL DEFAULT '',
      national_id TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL DEFAULT '',
      street TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await db.execute(sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS rep_id INTEGER`);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_contracts_rep ON mrg_contracts (rep_id)`);
}

/** Creates mrg_contract_templates (if missing). Idempotent. */
async function ensureTemplatesSchema(db: DB) {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS mrg_contract_templates (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      contract_type TEXT NOT NULL DEFAULT '',
      file_name TEXT NOT NULL DEFAULT '',
      file_data TEXT NOT NULL DEFAULT '',
      is_default BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
}

/** Seeds the default rep (بصمة المشاعر، حرف س) once; never overwrites existing rows. */
async function ensureSeedRep(db: DB) {
  const existing = await db
    .select()
    .from(schema.reps)
    .where(eq(schema.reps.letter, "س"));
  if (existing[0]) return;
  await db.insert(schema.reps).values({
    letter: "س",
    name: "بصمة المشاعر",
    mobile: "",
    nationalId: "",
    city: "",
    district: "",
    street: "",
  });
}

/**
 * Next contract serial for a rep: س-{letter}/{Hijri yy}/{per-rep seq},
 * counted via mrg_counters under REP-{repId} (same pattern as nextSerial),
 * skipping any serial already used in mrg_contracts.
 */
async function nextRepSerial(
  db: DB,
  repId: number,
  letter: string,
): Promise<string> {
  const counterName = `REP-${repId}`;
  const rows = await db
    .select()
    .from(schema.counters)
    .where(eq(schema.counters.name, counterName));
  let value = (rows[0]?.value ?? 0) + 1;
  let serial = formatContractSerial(letter, hijriYearYY(), value);
  while (true) {
    const used = await db
      .select()
      .from(schema.contracts)
      .where(eq(schema.contracts.serial, serial));
    if (!used[0]) break;
    value += 1;
    serial = formatContractSerial(letter, hijriYearYY(), value);
  }
  if (rows[0]) {
    await db
      .update(schema.counters)
      .set({ value })
      .where(eq(schema.counters.name, counterName));
  } else {
    await db.insert(schema.counters).values({ name: counterName, value });
  }
  return serial;
}

function todayStrServer(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/**
 * v001.003 (ملاحظة 1): حالات العقود العربية الجديدة.
 * يمرّر القيم العربية كما هي، ويحوّل القيم القديمة المخزّنة (prepared /
 * signed / cancelled) إلى مقابلها العربي عند القراءة والكتابة.
 */
function mapContractStatus(status: string): string {
  switch (status) {
    case "prepared":
      return "لم يبدأ";
    case "signed":
      return "ساري";
    case "cancelled":
      return "ملغي";
    default:
      return status;
  }
}

/** v001.003: يركّب العنوان المعروض من المدينة والحي والشارع ورقم المبنى. */
function composeAddress(parts: (string | undefined)[]): string {
  return parts.filter((p) => p && p.trim().length > 0).join("، ");
}

type JournalLine = { accountCode: string; debit: number; credit: number };

/** Posts one balanced double-entry journal (all lines share date/description/ref). */
async function postJournal(
  db: DB,
  opts: {
    dateStr: string;
    description: string;
    refType: string;
    refId: number | null;
    createdBy: number;
    lines: JournalLine[];
  },
) {
  const accountRows = await db.select().from(schema.accounts);
  const nameByCode = new Map(accountRows.map((a) => [a.code, a.name]));
  // E-09: لا قيد غير متوازن إطلاقاً — مجموع المدين = مجموع الدائن
  // (بعد round2؛ السطور الصفرية تُتجاهل كما قبل).
  const totalDebit = round2(
    opts.lines
      .filter((l) => l.debit !== 0 || l.credit !== 0)
      .reduce((s, l) => s + l.debit, 0),
  );
  const totalCredit = round2(
    opts.lines
      .filter((l) => l.debit !== 0 || l.credit !== 0)
      .reduce((s, l) => s + l.credit, 0),
  );
  if (totalDebit !== totalCredit) {
    throw new Error(
      `قيد يومية غير متوازن — مدين ${totalDebit} ≠ دائن ${totalCredit}: ${opts.description}`,
    );
  }
  for (const line of opts.lines) {
    if (line.debit === 0 && line.credit === 0) continue;
    await db.insert(schema.journalEntries).values({
      entryDate: opts.dateStr,
      description: opts.description,
      accountCode: line.accountCode,
      accountName: nameByCode.get(line.accountCode) ?? "",
      debit: round2(line.debit),
      credit: round2(line.credit),
      refType: opts.refType,
      refId: opts.refId,
      createdBy: opts.createdBy,
    });
  }
}

// ================================================================== actions
export const Actions = {
  // -------------------------------------------------------------- auth
  login: defineAction({
    privileged: PRIV_LOGIN,
    description:
      "Signs a user in with username and password against the shared server database and returns a session token.",
    request: z.object({
      username: z.string().trim().min(1).max(60),
      password: z.string().min(1).max(200),
    }),
    response: z.object({ token: z.string(), user: userOutSchema }),
    async handler(ctx, args) {
      const db = ctx.db;
      await ensureSeed(ctx, db);
      await enforceAdminIntegrity(db);
      const rows = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.username, args.username));
      const user = rows[0];
      if (!user || !(await verifySecret(args.password, user.passwordHash))) {
        await audit(db, user?.id ?? null, args.username, "login_failed", "محاولة دخول فاشلة");
        throw new Error("اسم المستخدم أو كلمة المرور غير صحيحة");
      }
      if (!user.active) {
        await audit(db, user.id, user.username, "login_failed", "حساب موقوف");
        throw new Error("هذا الحساب موقوف — راجع مدير النظام");
      }
      // لا صف جلسة: التوكن الحقيقي (JWT) يحقنه الموزّع api/actions.js
      // في result.token بعد نجاح الدخول.
      const token = "";
      await audit(db, user.id, user.username, "login", "تسجيل دخول ناجح");
      ctx.invalidateQueries();
      return { token, user: userOut(user) };
    },
  }),

  logout: defineAction({
    description: "Signs the current session out and records it in the audit log.",
    request: z.object({ token: tokenField }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const user = await getAuth(ctx, args.token);
      await audit(db, user.id, user.username, "logout", "تسجيل خروج");
      return { ok: true as const };
    },
  }),

  me: defineAction({
    description: "Returns the signed-in user and their unread notification count.",
    request: z.object({ token: tokenField }),
    response: z.object({ user: userOutSchema, unread: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const user = await getAuth(ctx, args.token);
      const notes = await db
        .select()
        .from(schema.notifications)
        .where(eq(schema.notifications.userId, user.id));
      return {
        user: userOut(user),
        unread: notes.filter((n) => !n.read).length,
      };
    },
  }),

  // -------------------------------------------------------------- users
  listUsers: defineAction({
    description: "Lists all user accounts (Users screen permission required).",
    request: z.object({ token: tokenField }),
    response: z.object({ users: z.array(userOutSchema) }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "users");
      const rows = await db
        .select()
        .from(schema.users)
        .orderBy(asc(schema.users.id));
      return { users: rows.map(userOut) };
    },
  }),

  createUser: defineAction({
    privileged: PRIV_HASH,
    description:
      "Creates a user account with a unique username, a hashed password, a role and screen permissions.",
    request: z.object({
      token: tokenField,
      username: z.string().trim().min(1).max(60),
      password: z.string().min(1).max(200),
      fullName: z.string().trim().min(1).max(120),
      role: roleEnum,
      phone: z.string().max(30).default(""),
      permissions: z.array(permEnum).max(21),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "users");
      if (caller.role !== "admin") {
        if (args.role === "admin") {
          await audit(db, caller.id, caller.username, "create_user_denied", "محاولة تعيين دور مدير النظام");
          throw new Error("لا يمكنك تعيين دور مدير النظام");
        }
        if (args.permissions.includes("audit")) {
          await audit(db, caller.id, caller.username, "create_user_denied", "محاولة منح صلاحية التقارير الرقابية");
          throw new Error("صلاحية التقارير الرقابية يمنحها مدير النظام فقط");
        }
      }
      const existing = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.username, args.username));
      if (existing[0]) {
        throw new Error("اسم المستخدم مستخدم مسبقًا — اختر اسمًا آخر");
      }
      const inserted = await db
        .insert(schema.users)
        .values({
          username: args.username,
          passwordHash: await hashSecret(args.password),
          fullName: args.fullName,
          role: args.role,
          phone: args.phone,
          permissions: JSON.stringify(args.permissions),
          active: true,
          rev: 1,
        })
        .returning({ id: schema.users.id });
      const row = inserted[0];
      if (!row) throw new Error("تعذّر إنشاء المستخدم");
      await audit(db, caller.id, caller.username, "create_user", `إنشاء مستخدم: ${args.username} (${args.fullName})`);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  updateUser: defineAction({
    privileged: PRIV_HASH,
    description:
      "Edits a user account; any edit bumps the user's rev and revokes their existing sessions.",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive(),
      fullName: z.string().trim().min(1).max(120),
      role: roleEnum,
      phone: z.string().max(30).default(""),
      permissions: z.array(permEnum).max(21),
      active: z.boolean(),
      password: z.string().max(200).optional(),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "users");
      const rows = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, args.id));
      const target = rows[0];
      if (!target) throw new Error("المستخدم غير موجود");
      if (target.username === "1") {
        // Account "1" is protected: only the admin himself may change its
        // password; name, role, permissions and active state never change.
        if (caller.role !== "admin") {
          throw new Error("حساب مدير النظام (1) محمي ولا يمكن تعديله");
        }
        if (!args.password || args.password.length === 0) {
          throw new Error("لحساب مدير النظام يمكن تغيير كلمة المرور فقط");
        }
        await db
          .update(schema.users)
          .set({ passwordHash: await hashSecret(args.password), rev: target.rev + 1 })
          .where(eq(schema.users.id, args.id));
        await audit(db, caller.id, caller.username, "update_user", "تغيير كلمة مرور مدير النظام");
        ctx.invalidateQueries();
        return { ok: true as const };
      }
      if (caller.role !== "admin") {
        if (args.role === "admin") {
          await audit(db, caller.id, caller.username, "update_user_denied", `محاولة تعيين دور مدير النظام للمستخدم ${target.username}`);
          throw new Error("لا يمكنك تعيين دور مدير النظام");
        }
        if (args.permissions.includes("audit") && !permsOf(target).includes("audit")) {
          await audit(db, caller.id, caller.username, "update_user_denied", `محاولة منح الرقابية للمستخدم ${target.username}`);
          throw new Error("صلاحية التقارير الرقابية يمنحها مدير النظام فقط");
        }
      }
      const patch: Partial<typeof schema.users.$inferInsert> = {
        fullName: args.fullName,
        role: args.role,
        phone: args.phone,
        permissions: JSON.stringify(args.permissions),
        active: args.active,
        rev: target.rev + 1,
      };
      if (args.password && args.password.length > 0) {
        patch.passwordHash = await hashSecret(args.password);
      }
      await db.update(schema.users).set(patch).where(eq(schema.users.id, args.id));
      await audit(db, caller.id, caller.username, "update_user", `تعديل مستخدم: ${target.username}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  deleteUser: defineAction({
    description:
      "Deletes a user account permanently (system admin only; account 1 and users with assigned tasks are protected).",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "users");
      const rows = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, args.id));
      const target = rows[0];
      if (!target) throw new Error("المستخدم غير موجود");
      if (target.username === "1") {
        throw new Error("حساب مدير النظام (1) محمي ولا يمكن حذفه");
      }
      if (caller.role !== "admin") {
        await audit(db, caller.id, caller.username, "delete_user_denied", `محاولة حذف المستخدم ${target.username}`);
        throw new Error("حذف المستخدمين من صلاحية مدير النظام فقط");
      }
      const tasks = await db
        .select()
        .from(schema.assignments)
        .where(eq(schema.assignments.technicianId, args.id));
      if (tasks.length > 0) {
        throw new Error("لا يمكن حذف مستخدم لديه مهام مسندة — أوقفه بدلًا من حذفه");
      }
      await db.delete(schema.users).where(eq(schema.users.id, args.id));
      await audit(db, caller.id, caller.username, "delete_user", `حذف مستخدم: ${target.username}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- settings
  getSettings: defineAction({
    privileged: PRIV_HASH,
    description: "Returns the company settings used across screens and print templates.",
    request: z.object({ token: tokenField }),
    response: z.object({
      companyName: z.string(),
      ownerName: z.string(),
      ownerPhone: z.string(),
      taxNumber: z.string(),
      crNumber: z.string(),
      city: z.string(),
      district: z.string(),
      street: z.string(),
      building: z.string(),
      postalCode: z.string(),
      subNumber: z.string(),
      currency: z.string(),
      taxRate: z.number(),
      openingBank: z.number(),
      openingCash: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      await getAuth(ctx, args.token);
      await ensureSeed(ctx, db);
      const rows = await db
        .select()
        .from(schema.settings)
        .where(eq(schema.settings.id, 1));
      const s = rows[0];
      if (!s) throw new Error("الإعدادات غير موجودة");
      return {
        companyName: s.companyName,
        ownerName: s.ownerName,
        ownerPhone: s.ownerPhone,
        taxNumber: s.taxNumber,
        crNumber: s.crNumber,
        city: s.city,
        district: s.district,
        street: s.street,
        building: s.building,
        postalCode: s.postalCode,
        subNumber: s.subNumber,
        currency: s.currency,
        taxRate: s.taxRate,
        openingBank: s.openingBank,
        openingCash: s.openingCash,
      };
    },
  }),

  verifySetupCode: defineAction({
    privileged: PRIV_VERIFY,
    description: "Checks the system-setup code (default 1805) before opening system setup.",
    request: z.object({ token: tokenField, code: z.string().min(1).max(40) }),
    response: z.object({ valid: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "settings");
      const rows = await db
        .select()
        .from(schema.settings)
        .where(eq(schema.settings.id, 1));
      const s = rows[0];
      const valid = s ? await verifySecret(args.code, s.setupCodeHash) : false;
      if (!valid) {
        await audit(db, caller.id, caller.username, "setup_code_failed", "رمز تهيئة غير صحيح");
      }
      return { valid };
    },
  }),

  updateSettings: defineAction({
    privileged: PRIV_VERIFY,
    description:
      "Saves company data, tax rate and opening balances — requires the system-setup code.",
    request: z.object({
      token: tokenField,
      code: z.string().min(1).max(40),
      companyName: z.string().trim().min(1).max(160),
      ownerName: z.string().max(120).default(""),
      ownerPhone: z.string().max(30).default(""),
      taxNumber: z.string().max(40).default(""),
      crNumber: z.string().max(40).default(""),
      city: z.string().max(80).default(""),
      district: z.string().max(80).default(""),
      street: z.string().max(120).default(""),
      building: z.string().max(40).default(""),
      postalCode: z.string().max(20).default(""),
      subNumber: z.string().max(20).default(""),
      currency: z.string().max(20).default("ر.س"),
      taxRate: z.number().min(0).max(100),
      openingBank: z.number().min(0),
      openingCash: z.number().min(0),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "settings");
      const rows = await db
        .select()
        .from(schema.settings)
        .where(eq(schema.settings.id, 1));
      const s = rows[0];
      if (!s || !(await verifySecret(args.code, s.setupCodeHash))) {
        await audit(db, caller.id, caller.username, "setup_code_failed", "محاولة حفظ إعدادات برمز خاطئ");
        throw new Error("رمز تهيئة النظام غير صحيح");
      }
      await db
        .update(schema.settings)
        .set({
          companyName: args.companyName,
          ownerName: args.ownerName,
          ownerPhone: args.ownerPhone,
          taxNumber: args.taxNumber,
          crNumber: args.crNumber,
          city: args.city,
          district: args.district,
          street: args.street,
          building: args.building,
          postalCode: args.postalCode,
          subNumber: args.subNumber,
          currency: args.currency,
          taxRate: args.taxRate,
          openingBank: args.openingBank,
          openingCash: args.openingCash,
        })
        .where(eq(schema.settings.id, 1));
      await audit(db, caller.id, caller.username, "update_settings", "حفظ بيانات تهيئة النظام");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  changeSetupCode: defineAction({
    privileged: PRIV_HASH_VERIFY,
    description: "Changes the system-setup code after verifying the current one.",
    request: z.object({
      token: tokenField,
      currentCode: z.string().min(1).max(40),
      newCode: z.string().trim().min(4).max(40),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "settings");
      const rows = await db
        .select()
        .from(schema.settings)
        .where(eq(schema.settings.id, 1));
      const s = rows[0];
      if (!s || !(await verifySecret(args.currentCode, s.setupCodeHash))) {
        throw new Error("الرمز الحالي غير صحيح");
      }
      await db
        .update(schema.settings)
        .set({ setupCodeHash: await hashSecret(args.newCode) })
        .where(eq(schema.settings.id, 1));
      await audit(db, caller.id, caller.username, "change_setup_code", "تغيير رمز تهيئة النظام");
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- clients
  listClients: defineAction({
    description: "Lists all clients.",
    request: z.object({ token: tokenField }),
    response: z.object({
      clients: z.array(
        z.object({
          id: z.number(),
          code: z.string(),
          name: z.string(),
          clientType: z.string(),
          phone: z.string(),
          crNumber: z.string(),
          taxNumber: z.string(),
          email: z.string(),
          city: z.string(),
          district: z.string(),
          street: z.string(),
          buildingNumber: z.string(),
          subNumber: z.string(),
          postalCode: z.string(),
          address: z.string(),
          locationUrl: z.string(),
          openingBalance: z.number(),
          contractsCount: z.number(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients", "reports", "finance_approval", "accounts", "quotations"]);
      await ensureClientsSchema(db);
      const rows = await db
        .select()
        .from(schema.clients)
        .orderBy(asc(schema.clients.name));
      // عدد عقود كل عميل: العقود التي مشروعها (مباشرة أو عبر عرض السعر) لهذا العميل.
      const contractRows = await db.select().from(schema.contracts);
      const projectRows = await db.select().from(schema.projects);
      const quoteRows = await db.select().from(schema.quotations);
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const contractsByClient = new Map<number, number>();
      for (const c of contractRows) {
        const project =
          (c.projectId ? projectById.get(c.projectId) : undefined) ??
          (c.quotationId ? projectById.get(quoteById.get(c.quotationId)?.projectId ?? -1) : undefined);
        if (project) {
          contractsByClient.set(project.clientId, (contractsByClient.get(project.clientId) ?? 0) + 1);
        }
      }
      return {
        clients: rows.map((c) => ({
          id: c.id,
          // ق-ر01 (ق-م05 — من A): رقم العميل تلقائي متسلسل بلا تكرار —
          // يُشتق من معرّف قاعدة البيانات (مفتاح أساسي لا يُعاد
          // استخدامه بعد الحذف)، ولا يوجد أي مسار API يقبل رقماً
          // يدوياً (createClient وupdateClient بلا حقل رقم إطلاقاً).
          code: `CL-${String(c.id).padStart(4, "0")}`,
          name: c.name,
          clientType: c.clientType,
          phone: c.phone,
          crNumber: c.crNumber,
          taxNumber: c.taxNumber,
          email: c.email,
          city: c.city,
          district: c.district,
          street: c.street,
          buildingNumber: c.buildingNumber,
          subNumber: c.subNumber,
          postalCode: c.postalCode,
          address: c.address,
          locationUrl: c.locationUrl ?? "",
          openingBalance: c.openingBalance,
          contractsCount: contractsByClient.get(c.id) ?? 0,
          createdAt: c.createdAt.toISOString(),
        })),
      };
    },
  }),

  createClient: defineAction({
    description: "Registers a new client in Projects management.",
    request: z.object({
      token: tokenField,
      name: z.string().trim().min(1).max(160),
      clientType: z.enum(["شركة", "مؤسسة", "جهة حكومية", "فرد (شخص)"]).default("شركة"),
      phone: z.string().max(30).default(""),
      crNumber: z.string().max(40).default(""),
      taxNumber: z.string().max(40).default(""),
      email: z.string().max(120).default(""),
      city: z.string().max(80).default(""),
      district: z.string().max(80).default(""),
      street: z.string().max(120).default(""),
      buildingNumber: z.string().max(20).default(""),
      subNumber: z.string().max(20).default(""),
      postalCode: z.string().max(20).default(""),
      // v001.005 (بند 1): رابط موقع العميل من الخريطة — اختياري، تشغيلي بحت.
      locationUrl: z.string().max(500).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients"]);
      // ق-ر01 (ق-م05 — من A): لا يقبل هذا الأكشن أي رقم عميل —
      // مخطط الطلب بلا حقل رقم إطلاقاً، والرقم يُشتق تلقائياً في
      // listClients من معرّف الصف (CL-<id>)، متسلسلاً بلا تكرار.
      await ensureClientsSchema(db);
      const inserted = await db
        .insert(schema.clients)
        .values({
          name: args.name,
          clientType: args.clientType,
          phone: args.phone,
          crNumber: args.crNumber,
          taxNumber: args.taxNumber,
          email: args.email,
          city: args.city,
          district: args.district,
          street: args.street,
          buildingNumber: args.buildingNumber,
          subNumber: args.subNumber,
          postalCode: args.postalCode,
          locationUrl: args.locationUrl,
          address: composeAddress([args.city, args.district, args.street, args.buildingNumber]),
        })
        .returning({ id: schema.clients.id });
      const row = inserted[0];
      if (!row) throw new Error("تعذّر إنشاء العميل");
      await audit(db, caller.id, caller.username, "create_client", `عميل جديد: ${args.name}`);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  updateClient: defineAction({
    description: "Edits a client's data.",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(160),
      clientType: z.enum(["شركة", "مؤسسة", "جهة حكومية", "فرد (شخص)"]).optional(),
      phone: z.string().max(30).optional(),
      crNumber: z.string().max(40).default(""),
      taxNumber: z.string().max(40).default(""),
      email: z.string().max(120).optional(),
      city: z.string().max(80).default(""),
      district: z.string().max(80).default(""),
      street: z.string().max(120).default(""),
      buildingNumber: z.string().max(20).default(""),
      subNumber: z.string().max(20).default(""),
      postalCode: z.string().max(20).default(""),
      locationUrl: z.string().max(500).optional(),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients", "finance_approval", "accounts"]);
      await ensureClientsSchema(db);
      await db
        .update(schema.clients)
        .set({
          name: args.name,
          ...(args.clientType !== undefined ? { clientType: args.clientType } : {}),
          ...(args.phone !== undefined ? { phone: args.phone } : {}),
          crNumber: args.crNumber,
          taxNumber: args.taxNumber,
          ...(args.email !== undefined ? { email: args.email } : {}),
          city: args.city,
          district: args.district,
          street: args.street,
          buildingNumber: args.buildingNumber,
          subNumber: args.subNumber,
          postalCode: args.postalCode,
          ...(args.locationUrl !== undefined ? { locationUrl: args.locationUrl } : {}),
          address: composeAddress([args.city, args.district, args.street, args.buildingNumber]),
        })
        .where(eq(schema.clients.id, args.id));
      await audit(db, caller.id, caller.username, "update_client", `تعديل عميل: ${args.name}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  deleteClient: defineAction({
    description: "Deletes a client that has no projects yet (delete protection).",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients"]);
      await ensureBranchesSchema(db);
      const linked = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.clientId, args.id));
      if (linked.length > 0) {
        await audit(db, caller.id, caller.username, "delete_client_denied", `محاولة حذف عميل لديه مشاريع مسجلة رقم ${args.id}`);
        throw new Error("لا يمكن حذف عميل لديه مشاريع مسجلة");
      }
      // E-07: فحص الفروع صراحةً بدل الاعتماد على ON DELETE CASCADE وحده —
      // العميل ذو الفروع لا يُحذف قبل حذف فروعه (وإلا حُذفت بصمت).
      const branches = await db
        .select()
        .from(schema.clientBranches)
        .where(eq(schema.clientBranches.clientId, args.id));
      if (branches.length > 0) {
        await audit(db, caller.id, caller.username, "delete_client_denied", `محاولة حذف عميل لديه فروع مسجلة رقم ${args.id}`);
        throw new Error("لا يمكن حذف عميل لديه فروع مسجلة — احذف الفروع أولًا");
      }
      await db.delete(schema.clients).where(eq(schema.clients.id, args.id));
      await audit(db, caller.id, caller.username, "delete_client", `حذف عميل رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- client branches (فروع العملاء — v001.004، ق-003)
  // الفرع يختلف عن العميل الأب بالعنوان فقط؛ الرقم الضريبي والسجل
  // التجاري يُعرضان من العميل الأب ولا يُخزنان على الفرع. إضافة الفرع
  // بنفس صلاحية إدارة العملاء الحالية (لا صلاحية جديدة).
  listBranches: defineAction({
    description: "Lists a client's branches with the parent client's tax/CR numbers (inherited, read-only).",
    request: z.object({ token: tokenField, clientId: z.number().int().positive() }),
    response: z.object({
      branches: z.array(
        z.object({
          id: z.number(),
          clientId: z.number(),
          name: z.string(),
          city: z.string(),
          district: z.string(),
          street: z.string(),
          buildingNumber: z.string(),
          subNumber: z.string(),
          postalCode: z.string(),
          address: z.string(),
          phone: z.string(),
          locationUrl: z.string(),
          taxNumber: z.string(),
          crNumber: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients"]);
      await ensureBranchesSchema(db);
      const clientRows = await db
        .select()
        .from(schema.clients)
        .where(eq(schema.clients.id, args.clientId));
      const client = clientRows[0];
      if (!client) throw new Error("العميل غير موجود");
      const rows = await db
        .select()
        .from(schema.clientBranches)
        .where(eq(schema.clientBranches.clientId, args.clientId))
        .orderBy(asc(schema.clientBranches.name));
      return {
        branches: rows.map((b) => ({
          id: b.id,
          clientId: b.clientId,
          name: b.name,
          city: b.city,
          district: b.district,
          street: b.street,
          buildingNumber: b.buildingNumber,
          subNumber: b.subNumber,
          postalCode: b.postalCode,
          address: b.address,
          phone: b.phone ?? "",
          locationUrl: b.locationUrl ?? "",
          taxNumber: client.taxNumber,
          crNumber: client.crNumber,
          createdAt: b.createdAt.toISOString(),
        })),
      };
    },
  }),

  createBranch: defineAction({
    description: "Adds a branch to a client (name + address only; tax/CR inherited from the parent client).",
    request: z.object({
      token: tokenField,
      clientId: z.number().int().positive(),
      name: z.string().trim().min(1).max(160),
      city: z.string().max(80).default(""),
      district: z.string().max(80).default(""),
      street: z.string().max(120).default(""),
      buildingNumber: z.string().max(20).default(""),
      subNumber: z.string().max(20).default(""),
      postalCode: z.string().max(20).default(""),
      // v001.005 (بند 1): جوال الفرع + رابط موقعه من الخريطة (باركود).
      phone: z.string().max(30).default(""),
      locationUrl: z.string().max(500).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients"]);
      await ensureBranchesSchema(db);
      const clientRows = await db
        .select()
        .from(schema.clients)
        .where(eq(schema.clients.id, args.clientId));
      if (!clientRows[0]) throw new Error("العميل غير موجود");
      // E-07: قيد UNIQUE(client_id, name) — بلا اسمين متماثلين لعميل واحد.
      const clash = await db
        .select()
        .from(schema.clientBranches)
        .where(
          and(
            eq(schema.clientBranches.clientId, args.clientId),
            eq(schema.clientBranches.name, args.name),
          ),
        );
      if (clash[0]) throw new Error("يوجد فرع بهذا الاسم لهذا العميل");
      let inserted;
      try {
        inserted = await db
          .insert(schema.clientBranches)
          .values({
            clientId: args.clientId,
            name: args.name,
            city: args.city,
            district: args.district,
            street: args.street,
            buildingNumber: args.buildingNumber,
            subNumber: args.subNumber,
            postalCode: args.postalCode,
            phone: args.phone,
            locationUrl: args.locationUrl,
            address: composeAddress([args.city, args.district, args.street, args.buildingNumber]),
          })
          .returning({ id: schema.clientBranches.id });
      } catch (e) {
        if (e instanceof Error && e.message.includes("duplicate key")) {
          throw new Error("يوجد فرع بهذا الاسم لهذا العميل");
        }
        throw e;
      }
      const row = inserted[0];
      if (!row) throw new Error("تعذّر إنشاء الفرع");
      await audit(db, caller.id, caller.username, "create_branch", `فرع جديد «${args.name}» للعميل ${clientRows[0].name}`);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  updateBranch: defineAction({
    description: "Edits a client's branch (name + address only).",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(160),
      city: z.string().max(80).default(""),
      district: z.string().max(80).default(""),
      street: z.string().max(120).default(""),
      buildingNumber: z.string().max(20).default(""),
      subNumber: z.string().max(20).default(""),
      postalCode: z.string().max(20).default(""),
      phone: z.string().max(30).optional(),
      locationUrl: z.string().max(500).optional(),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients"]);
      await ensureBranchesSchema(db);
      const rows = await db
        .select()
        .from(schema.clientBranches)
        .where(eq(schema.clientBranches.id, args.id));
      if (!rows[0]) throw new Error("الفرع غير موجود");
      // E-07: قيد UNIQUE(client_id, name) عند إعادة التسمية أيضاً.
      const clash = await db
        .select()
        .from(schema.clientBranches)
        .where(
          and(
            eq(schema.clientBranches.clientId, rows[0].clientId),
            eq(schema.clientBranches.name, args.name),
          ),
        );
      if (clash.some((b) => b.id !== args.id)) {
        throw new Error("يوجد فرع بهذا الاسم لهذا العميل");
      }
      await db
        .update(schema.clientBranches)
        .set({
          name: args.name,
          city: args.city,
          district: args.district,
          street: args.street,
          buildingNumber: args.buildingNumber,
          subNumber: args.subNumber,
          postalCode: args.postalCode,
          ...(args.phone !== undefined ? { phone: args.phone } : {}),
          ...(args.locationUrl !== undefined ? { locationUrl: args.locationUrl } : {}),
          address: composeAddress([args.city, args.district, args.street, args.buildingNumber]),
        })
        .where(eq(schema.clientBranches.id, args.id));
      await audit(db, caller.id, caller.username, "update_branch", `تعديل فرع: ${args.name}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  deleteBranch: defineAction({
    description: "Deletes a branch only when no quotation or contract references it (delete protection).",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients"]);
      await ensureBranchesSchema(db);
      await ensureQuotationKindSchema(db);
      const rows = await db
        .select()
        .from(schema.clientBranches)
        .where(eq(schema.clientBranches.id, args.id));
      const branch = rows[0];
      if (!branch) throw new Error("الفرع غير موجود");
      const [linkedQuotes, linkedContracts, linkedInvoices] = await Promise.all([
        db.select().from(schema.quotations).where(eq(schema.quotations.branchId, args.id)),
        db.select().from(schema.contracts).where(eq(schema.contracts.branchId, args.id)),
        db.select().from(schema.invoices).where(eq(schema.invoices.branchId, args.id)),
      ]);
      if (linkedQuotes.length > 0 || linkedContracts.length > 0 || linkedInvoices.length > 0) {
        await audit(
          db,
          caller.id,
          caller.username,
          "delete_branch_denied",
          `محاولة حذف فرع مرتبط بعروض أسعار أو عقود أو فواتير «${branch.name}» رقم ${args.id}`,
        );
        throw new Error("لا يمكن حذف فرع مرتبط بعروض أسعار أو عقود أو فواتير");
      }
      await db.delete(schema.clientBranches).where(eq(schema.clientBranches.id, args.id));
      await audit(db, caller.id, caller.username, "delete_branch", `حذف فرع «${branch.name}» رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- reps (المناديب)
  listReps: defineAction({
    description: "Lists reps with their contract count and next contract serial.",
    request: z.object({ token: tokenField }),
    response: z.object({
      reps: z.array(
        z.object({
          id: z.number(),
          letter: z.string(),
          name: z.string(),
          mobile: z.string(),
          nationalId: z.string(),
          city: z.string(),
          district: z.string(),
          street: z.string(),
          contractCount: z.number(),
          nextSerial: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["reps", "contracts"]);
      await ensureRepsSchema(db);
      const rows = await db
        .select()
        .from(schema.reps)
        .orderBy(asc(schema.reps.name));
      const contractRows = await db.select().from(schema.contracts);
      const yy = hijriYearYY();
      return {
        reps: rows.map((r) => {
          const contractCount = contractRows.filter(
            (c) => c.repId === r.id,
          ).length;
          return {
            id: r.id,
            letter: r.letter,
            name: r.name,
            mobile: r.mobile,
            nationalId: r.nationalId,
            city: r.city,
            district: r.district,
            street: r.street,
            contractCount,
            nextSerial: formatContractSerial(r.letter, yy, contractCount + 1),
          };
        }),
      };
    },
  }),

  createRep: defineAction({
    description: "Registers a new rep (مندوب) with a unique single Arabic letter.",
    request: z.object({
      token: tokenField,
      letter: z
        .string()
        .trim()
        .regex(/^[\u0621-\u064A]$/, "حرف المندوب حرف عربي واحد"),
      name: z.string().trim().min(1).max(160),
      mobile: z.string().max(30).default(""),
      nationalId: z.string().max(30).default(""),
      city: z.string().max(80).default(""),
      district: z.string().max(80).default(""),
      street: z.string().max(120).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["reps"]);
      await ensureRepsSchema(db);
      const existing = await db
        .select()
        .from(schema.reps)
        .where(eq(schema.reps.letter, args.letter));
      if (existing[0]) throw new Error("هذا الحرف مستخدم لمندوب آخر");
      let inserted;
      try {
        inserted = await db
          .insert(schema.reps)
          .values({
            letter: args.letter,
            name: args.name,
            mobile: args.mobile,
            nationalId: args.nationalId,
            city: args.city,
            district: args.district,
            street: args.street,
          })
          .returning({ id: schema.reps.id });
      } catch (e) {
        if (e instanceof Error && e.message.includes("duplicate key")) {
          throw new Error("هذا الحرف مستخدم لمندوب آخر");
        }
        throw e;
      }
      const row = inserted[0];
      if (!row) throw new Error("تعذّر إنشاء المندوب");
      await audit(db, caller.id, caller.username, "create_rep", `مندوب جديد: ${args.name} (${args.letter})`);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  updateRep: defineAction({
    description: "Edits a rep's data; the letter stays a unique single Arabic letter.",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive(),
      letter: z
        .string()
        .trim()
        .regex(/^[\u0621-\u064A]$/, "حرف المندوب حرف عربي واحد"),
      name: z.string().trim().min(1).max(160),
      mobile: z.string().max(30).default(""),
      nationalId: z.string().max(30).default(""),
      city: z.string().max(80).default(""),
      district: z.string().max(80).default(""),
      street: z.string().max(120).default(""),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["reps"]);
      await ensureRepsSchema(db);
      const clash = await db
        .select()
        .from(schema.reps)
        .where(eq(schema.reps.letter, args.letter));
      if (clash.some((r) => r.id !== args.id)) {
        throw new Error("هذا الحرف مستخدم لمندوب آخر");
      }
      try {
        await db
          .update(schema.reps)
          .set({
            letter: args.letter,
            name: args.name,
            mobile: args.mobile,
            nationalId: args.nationalId,
            city: args.city,
            district: args.district,
            street: args.street,
          })
          .where(eq(schema.reps.id, args.id));
      } catch (e) {
        if (e instanceof Error && e.message.includes("duplicate key")) {
          throw new Error("هذا الحرف مستخدم لمندوب آخر");
        }
        throw e;
      }
      await audit(db, caller.id, caller.username, "update_rep", `تعديل مندوب: ${args.name} (${args.letter})`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  deleteRep: defineAction({
    description: "Deletes a rep that has no contracts yet (delete protection).",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["reps"]);
      await ensureRepsSchema(db);
      const linked = await db
        .select()
        .from(schema.contracts)
        .where(eq(schema.contracts.repId, args.id));
      if (linked.length > 0) {
        await audit(db, caller.id, caller.username, "delete_rep_denied", `محاولة حذف مندوب لديه عقود رقم ${args.id}`);
        throw new Error("لا يمكن حذف مندوب لديه عقود مسجلة");
      }
      await db.delete(schema.reps).where(eq(schema.reps.id, args.id));
      await audit(db, caller.id, caller.username, "delete_rep", `حذف مندوب رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- contract templates (قوالب العقود)
  listTemplates: defineAction({
    description: "Lists contract Word templates (without file data).",
    request: z.object({ token: tokenField }),
    response: z.object({
      templates: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          contractType: z.string(),
          fileName: z.string(),
          isDefault: z.boolean(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["contracts"]);
      await ensureTemplatesSchema(db);
      const rows = await db
        .select()
        .from(schema.contractTemplates)
        .orderBy(asc(schema.contractTemplates.name));
      return {
        templates: rows.map((t) => ({
          id: t.id,
          name: t.name,
          contractType: t.contractType,
          fileName: t.fileName,
          isDefault: t.isDefault,
          createdAt: t.createdAt.toISOString(),
        })),
      };
    },
  }),

  getTemplate: defineAction({
    description: "Returns one contract template with its full file data URL.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: z.object({
      id: z.number(),
      name: z.string(),
      fileName: z.string(),
      fileData: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["contracts"]);
      await ensureTemplatesSchema(db);
      const rows = await db
        .select()
        .from(schema.contractTemplates)
        .where(eq(schema.contractTemplates.id, args.id));
      const row = rows[0];
      if (!row) throw new Error("القالب غير موجود");
      return {
        id: row.id,
        name: row.name,
        fileName: row.fileName,
        fileData: row.fileData,
      };
    },
  }),

  uploadTemplate: defineAction({
    description: "Uploads a ready-made contract Word (.docx) template.",
    request: z.object({
      token: tokenField,
      name: z.string().trim().min(1).max(160),
      contractType: z.union([
        z.literal(""),
        z.enum(["عقود صيانة", "عقود كاميرات", "عقود نظافة (مشهد)", "عقود مكافحة حشرات"]),
      ]),
      fileName: z.string().trim().min(1).max(200),
      fileData: z.string().min(1),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contract_template_edit");
      await ensureTemplatesSchema(db);
      const error = validateTemplateUpload({
        fileName: args.fileName,
        fileData: args.fileData,
      });
      if (error) throw new Error(error);
      const inserted = await db
        .insert(schema.contractTemplates)
        .values({
          name: args.name,
          contractType: args.contractType,
          fileName: args.fileName,
          fileData: args.fileData,
          isDefault: false,
        })
        .returning({ id: schema.contractTemplates.id });
      const row = inserted[0];
      if (!row) throw new Error("تعذّر رفع القالب");
      await audit(db, caller.id, caller.username, "upload_template", `رفع قالب عقد: ${args.name}`);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteTemplate: defineAction({
    description: "Deletes a contract template (the default template is protected).",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contract_template_edit");
      await ensureTemplatesSchema(db);
      const rows = await db
        .select()
        .from(schema.contractTemplates)
        .where(eq(schema.contractTemplates.id, args.id));
      const row = rows[0];
      if (!row) throw new Error("القالب غير موجود");
      if (row.isDefault) {
        throw new Error("لا يمكن حذف القالب الافتراضي — عيّن قالبًا افتراضيًا آخر أولًا");
      }
      await db
        .delete(schema.contractTemplates)
        .where(eq(schema.contractTemplates.id, args.id));
      await audit(db, caller.id, caller.username, "delete_template", `حذف قالب عقد رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  setDefaultTemplate: defineAction({
    description: "Makes one contract template the default for generating contracts.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contract_template_edit");
      await ensureTemplatesSchema(db);
      const rows = await db
        .select()
        .from(schema.contractTemplates)
        .where(eq(schema.contractTemplates.id, args.id));
      const row = rows[0];
      if (!row) throw new Error("القالب غير موجود");
      await db
        .update(schema.contractTemplates)
        .set({ isDefault: false })
        .where(ne(schema.contractTemplates.id, args.id));
      await db
        .update(schema.contractTemplates)
        .set({ isDefault: true })
        .where(eq(schema.contractTemplates.id, args.id));
      await audit(db, caller.id, caller.username, "set_default_template", `تعيين قالب افتراضي: ${row.name}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- projects
  listProjects: defineAction({
    description:
      "Lists projects with their client, assigned technicians and acceptance state.",
    request: z.object({ token: tokenField }),
    response: z.object({
      projects: z.array(
        z.object({
          id: z.number(),
          serial: z.string(),
          clientId: z.number(),
          clientName: z.string(),
          clientPhone: z.string(),
          type: z.string(),
          address: z.string(),
          description: z.string(),
          status: z.string(),
          siteReport: z.string(),
          inspectionReason: z.string(),
          decidedByName: z.string(),
          decidedAt: z.string().nullable(),
          noAssignment: z.boolean(),
          // v001.005 (ق-011): مقفل بعد إنشاء أي عرض سعر له.
          locked: z.boolean(),
          // ق-م06: hasQuotation مرادف locked لواجهة C؛ hasLiveQuotation
          // (عرض حي غير مستبدَل) لواجهة A في قائمة إنشاء العرض.
          hasQuotation: z.boolean(),
          hasLiveQuotation: z.boolean(),
          createdAt: z.string(),
          assignments: z.array(
            z.object({
              id: z.number(),
              technicianId: z.number(),
              technicianName: z.string(),
              technicianPhone: z.string(),
              acceptedAt: z.string().nullable(),
              acceptedName: z.string(),
            }),
          ),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "quotations", "dashboard"]);
      await ensureProjectsSchema(db);
      const projectRows = await db
        .select()
        .from(schema.projects)
        .orderBy(desc(schema.projects.id));
      const clientRows = await db.select().from(schema.clients);
      const userRows = await db.select().from(schema.users);
      const assignmentRows = await db.select().from(schema.assignments);
      const quoteRows = await db.select().from(schema.quotations);
      const lockedProjectIds = new Set(quoteRows.map((q) => q.projectId));
      const liveQuotationProjectIds = new Set(
        quoteRows.filter((q) => !q.supersededBy).map((q) => q.projectId),
      );
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const userById = new Map(userRows.map((u) => [u.id, u]));
      return {
        projects: projectRows.map((p) => {
          const client = clientById.get(p.clientId);
          return {
            id: p.id,
            serial: p.serial,
            clientId: p.clientId,
            clientName: client?.name ?? "—",
            clientPhone: client?.phone ?? "",
            type: p.type,
            address: p.address,
            description: p.description,
            status: p.status,
            siteReport: p.siteReport,
            inspectionReason: p.inspectionReason,
            decidedByName: p.decidedByName,
            decidedAt: p.decidedAt ? p.decidedAt.toISOString() : null,
            noAssignment: p.noAssignment,
            locked: lockedProjectIds.has(p.id),
            hasQuotation: lockedProjectIds.has(p.id),
            hasLiveQuotation: liveQuotationProjectIds.has(p.id),
            createdAt: p.createdAt.toISOString(),
            assignments: assignmentRows
              .filter((a) => a.projectId === p.id)
              .map((a) => {
                const tech = userById.get(a.technicianId);
                return {
                  id: a.id,
                  technicianId: a.technicianId,
                  technicianName: tech?.fullName ?? "—",
                  technicianPhone: tech?.phone ?? "",
                  acceptedAt: a.acceptedAt ? a.acceptedAt.toISOString() : null,
                  acceptedName: a.acceptedName,
                };
              }),
          };
        }),
      };
    },
  }),

  createProject: defineAction({
    description: "Creates a project for a client with an automatic non-repeating serial (P-0001).",
    request: z.object({
      token: tokenField,
      clientId: z.number().int().positive(),
      // v001.004 (ق-002): نوع العمل اختياري الآن — أُخفي من نافذة المشروع،
      // والخادم يقبل type فارغًا؛ عمودا type وaddress والبيانات القديمة باقية.
      type: z.string().trim().max(120).default(""),
      address: z.string().max(300).default(""),
      description: z.string().max(1000).default(""),
      serial: z.string().trim().max(30).optional(),
    }),
    response: z.object({ id: z.number(), serial: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      const clientRows = await db
        .select()
        .from(schema.clients)
        .where(eq(schema.clients.id, args.clientId));
      if (!clientRows[0]) throw new Error("العميل غير موجود");
      let serial = args.serial?.trim() ?? "";
      if (serial) {
        const used = await db
          .select()
          .from(schema.projects)
          .where(eq(schema.projects.serial, serial));
        if (used[0]) throw new Error("رقم المشروع مستخدم مسبقًا — الأرقام لا تتكرر");
      } else {
        serial = await nextSerial(db, "P", "P", async (s) => {
          const used = await db
            .select()
            .from(schema.projects)
            .where(eq(schema.projects.serial, s));
          return !!used[0];
        });
      }
      const inserted = await db
        .insert(schema.projects)
        .values({
          serial,
          clientId: args.clientId,
          type: args.type,
          address: args.address,
          description: args.description,
          status: "new",
          createdBy: caller.id,
        })
        .returning({ id: schema.projects.id });
      const row = inserted[0];
      if (!row) throw new Error("تعذّر إنشاء المشروع");
      await audit(db, caller.id, caller.username, "create_project", `مشروع جديد ${serial} للعميل ${clientRows[0].name}`);
      ctx.invalidateQueries();
      return { id: row.id, serial };
    },
  }),

  updateProject: defineAction({
    description: "Edits a project's type, address, description or serial (serial must stay unique).",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive(),
      // v001.004 (ق-002): نوع العمل اختياري — يقبل فارغًا.
      // D-2 (إصلاح 001.004): الحقلان optional بلا .default("") — حذفُهما من
      // الطلب يُبقي القيمتين القديمتين بدل مسحهما بـ"".
      type: z.string().trim().max(120).optional(),
      address: z.string().max(300).optional(),
      description: z.string().max(1000).default(""),
      serial: z.string().trim().min(1).max(30),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      const rows = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, args.id));
      const project = rows[0];
      if (!project) throw new Error("المشروع غير موجود");
      // v001.005 (ق-011): المشروع المقفل (أُنشئ له عرض سعر) لا يُعدَّل
      // في شاشة إدارة المشاريع — لا بأثر رجعي على مستندات صادرة.
      await assertProjectEditable(db, args.id, { caller, action: "update_project_denied", detail: `محاولة تعديل مشروع مقيّد له عرض سعر ${project.serial}` });
      if (args.serial !== project.serial) {
        const used = await db
          .select()
          .from(schema.projects)
          .where(eq(schema.projects.serial, args.serial));
        if (used[0]) throw new Error("رقم المشروع مستخدم مسبقًا — الأرقام لا تتكرر");
      }
      // D-2: لا تُضبط type/address إلا عند وجودهما صراحةً في الطلب —
      // حذفهما يحفظ القيمتين القديمتين (لا "" فوقهما).
      const patch: { type?: string; address?: string; description: string; serial: string } = {
        description: args.description,
        serial: args.serial,
      };
      if (args.type !== undefined) patch.type = args.type;
      if (args.address !== undefined) patch.address = args.address;
      await db
        .update(schema.projects)
        .set(patch)
        .where(eq(schema.projects.id, args.id));
      await audit(db, caller.id, caller.username, "update_project", `تعديل مشروع ${args.serial}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  deleteProject: defineAction({
    description:
      "Deletes a project only when no work has been done on it (no assignments, media or quotations).",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      const [asg, media, quotes] = await Promise.all([
        db.select().from(schema.assignments).where(eq(schema.assignments.projectId, args.id)),
        db.select().from(schema.siteMedia).where(eq(schema.siteMedia.projectId, args.id)),
        db.select().from(schema.quotations).where(eq(schema.quotations.projectId, args.id)),
      ]);
      if (asg.length > 0 || media.length > 0 || quotes.length > 0) {
        throw new Error("لا يمكن حذف مشروع تم العمل عليه (إسناد/معاينة/عروض أسعار)");
      }
      await db.delete(schema.projects).where(eq(schema.projects.id, args.id));
      await audit(db, caller.id, caller.username, "delete_project", `حذف مشروع رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  setNoAssignment: defineAction({
    description:
      "Marks a project as «عدم الإسناد» (no technicians assigned) so a quotation can be created without a site inspection — ملاحظة 3 (v001.003).",
    request: z.object({
      token: tokenField,
      projectId: z.number().int().positive(),
      noAssignment: z.boolean(),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      await ensureProjectsSchema(db);
      const rows = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, args.projectId));
      const project = rows[0];
      if (!project) throw new Error("المشروع غير موجود");
      // v001.005 (ق-011): لا تبديل «عدم الإسناد» بعد قفل المشروع بعرض سعر —
      // تبديله كان سيغيّر بوابة إنشاء العروض بأثر رجعي.
      await assertProjectEditable(db, args.projectId, { caller, action: "set_no_assignment_denied", detail: `محاولة تبديل «عدم الإسناد» لمشروع مقيّد له عرض سعر ${project.serial}` });
      await db
        .update(schema.projects)
        .set({ noAssignment: args.noAssignment })
        .where(eq(schema.projects.id, args.projectId));
      await audit(
        db,
        caller.id,
        caller.username,
        "set_no_assignment",
        `${args.noAssignment ? "تفعيل" : "إلغاء"} «عدم الإسناد» للمشروع ${project.serial}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  assignTechnicians: defineAction({
    description:
      "Assigns technicians to a project and notifies each of them in-system with the address, client name, phone and required work.",
    request: z.object({
      token: tokenField,
      projectId: z.number().int().positive(),
      technicianIds: z.array(z.number().int().positive()).min(1).max(20),
    }),
    response: z.object({ assigned: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      const projectRows = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, args.projectId));
      const project = projectRows[0];
      if (!project) throw new Error("المشروع غير موجود");
      // v001.005 (ق-011): لا إسناد فنيين جدد بعد قفل المشروع بعرض سعر —
      // الفنيون المسندون أصلاً يبقون ويكملون مهامهم (قبول/معاينة/استبيان).
      await assertProjectEditable(db, args.projectId, { caller, action: "assign_technicians_denied", detail: `محاولة إسناد فنيين جدد لمشروع مقيّد له عرض سعر ${project.serial}` });
      const clientRows = await db
        .select()
        .from(schema.clients)
        .where(eq(schema.clients.id, project.clientId));
      const client = clientRows[0];
      const existing = await db
        .select()
        .from(schema.assignments)
        .where(eq(schema.assignments.projectId, args.projectId));
      const already = new Set(existing.map((a) => a.technicianId));
      let assigned = 0;
      for (const techId of args.technicianIds) {
        if (already.has(techId)) continue;
        const techRows = await db
          .select()
          .from(schema.users)
          .where(eq(schema.users.id, techId));
        const tech = techRows[0];
        if (!tech || !tech.active) continue;
        await db.insert(schema.assignments).values({
          projectId: args.projectId,
          technicianId: techId,
        });
        await notifyUsers(
          db,
          [techId],
          "مهمة جديدة",
          // E-06: العنوان يرجع لعنوان العميل عند فراغ عنوان المشروع،
          // و«العمل المطلوب» يُحذف من النص عند فراغ النوع (بلا شرطة يتيمة).
          `مشروع ${project.serial} — العميل: ${client?.name ?? ""} (${client?.phone ?? ""}) — العنوان: ${project.address || client?.address || ""}${project.type ? ` — العمل المطلوب: ${project.type}` : ""}${project.description ? ` — ${project.description}` : ""}`,
        );
        assigned += 1;
      }
      if (assigned === 0) {
        throw new Error("الفنيون المحددون مسندون لهذا المشروع مسبقًا");
      }
      if (project.status === "new" || project.status === "inspection_rejected") {
        await db
          .update(schema.projects)
          .set({ status: "assigned" })
          .where(eq(schema.projects.id, args.projectId));
      }
      await audit(db, caller.id, caller.username, "assign_technicians", `إسناد ${assigned} فني للمشروع ${project.serial}`);
      ctx.invalidateQueries();
      return { assigned };
    },
  }),

  removeAssignment: defineAction({
    description: "Removes a technician assignment that has not been accepted yet.",
    request: z.object({ token: tokenField, assignmentId: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      const rows = await db
        .select()
        .from(schema.assignments)
        .where(eq(schema.assignments.id, args.assignmentId));
      const assignment = rows[0];
      if (!assignment) throw new Error("الإسناد غير موجود");
      if (assignment.acceptedAt) {
        throw new Error("لا يمكن إزالة إسناد اعتمده الفني");
      }
      await db
        .delete(schema.assignments)
        .where(eq(schema.assignments.id, args.assignmentId));
      await audit(db, caller.id, caller.username, "remove_assignment", `إزالة إسناد رقم ${args.assignmentId}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  listTechnicians: defineAction({
    description: "Lists active users who can be assigned to projects (technicians).",
    request: z.object({ token: tokenField }),
    response: z.object({
      technicians: z.array(
        z.object({
          id: z.number(),
          fullName: z.string(),
          phone: z.string(),
          role: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "my_tasks"]);
      const rows = await db.select().from(schema.users);
      return {
        technicians: rows
          .filter((u) => u.active && permsOf(u).includes("my_tasks"))
          .map((u) => ({
            id: u.id,
            fullName: u.fullName,
            phone: u.phone,
            role: u.role,
          })),
      };
    },
  }),

  // -------------------------------------------------------------- my tasks
  listMyTasks: defineAction({
    description:
      "Lists the signed-in technician's assignments (or all assignments for projects managers) with project and client details.",
    request: z.object({ token: tokenField }),
    response: z.object({
      tasks: z.array(
        z.object({
          assignmentId: z.number(),
          projectId: z.number(),
          serial: z.string(),
          type: z.string(),
          address: z.string(),
          description: z.string(),
          status: z.string(),
          clientName: z.string(),
          clientPhone: z.string(),
          clientAddress: z.string(),
          // v001.005 (بند 1): رابط موقع العميل أو فرع عرضه (QR يمسحه
          // الفني عند إسناد عرض السعر إليه) + اسم الفرع.
          locationUrl: z.string(),
          branchName: z.string(),
          technicianId: z.number(),
          technicianName: z.string(),
          acceptedAt: z.string().nullable(),
          acceptedName: z.string(),
          mediaCount: z.number(),
          siteReport: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "my_tasks");
      const seeAll =
        caller.role === "admin" || permsOf(caller).includes("projects");
      const assignmentRows = await db
        .select()
        .from(schema.assignments)
        .orderBy(desc(schema.assignments.id));
      const projectRows = await db.select().from(schema.projects);
      const clientRows = await db.select().from(schema.clients);
      const userRows = await db.select().from(schema.users);
      const mediaRows = await db.select().from(schema.siteMedia);
      const quoteRows = await db.select().from(schema.quotations);
      const branchRows = await db.select().from(schema.clientBranches);
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const userById = new Map(userRows.map((u) => [u.id, u]));
      const branchById = new Map(branchRows.map((b) => [b.id, b]));
      // أحدث عرض حي للمشروع يحدد موقع الفني — فرعه إن كان له فرع
      // برابط موقع، وإلا رابط موقع العميل.
      const latestQuoteByProject = new Map<number, (typeof quoteRows)[number]>();
      for (const q of [...quoteRows].sort((a, b) => a.id - b.id)) {
        if (!q.supersededBy) latestQuoteByProject.set(q.projectId, q);
      }
      const tasks = assignmentRows
        .filter((a) => seeAll || a.technicianId === caller.id)
        .flatMap((a) => {
          const project = projectById.get(a.projectId);
          if (!project) return [];
          const client = clientById.get(project.clientId);
          const quote = latestQuoteByProject.get(project.id);
          const branch = quote?.branchId ? branchById.get(quote.branchId) : undefined;
          const locationUrl = branch?.locationUrl || client?.locationUrl || "";
          return [
            {
              assignmentId: a.id,
              projectId: project.id,
              serial: project.serial,
              type: project.type,
              address: project.address,
              description: project.description,
              status: project.status,
              clientName: client?.name ?? "—",
              clientPhone: client?.phone ?? "",
              clientAddress: client?.address ?? "",
              locationUrl,
              branchName: branch?.name ?? "",
              technicianId: a.technicianId,
              technicianName: userById.get(a.technicianId)?.fullName ?? "—",
              acceptedAt: a.acceptedAt ? a.acceptedAt.toISOString() : null,
              acceptedName: a.acceptedName,
              mediaCount: mediaRows.filter((m) => m.projectId === project.id).length,
              siteReport: project.siteReport,
              createdAt: a.createdAt.toISOString(),
            },
          ];
        });
      return { tasks };
    },
  }),

  acceptTask: defineAction({
    description:
      "The assigned technician accepts a task with their own login; acceptance is recorded with name and time.",
    request: z.object({ token: tokenField, assignmentId: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "my_tasks");
      const rows = await db
        .select()
        .from(schema.assignments)
        .where(eq(schema.assignments.id, args.assignmentId));
      const assignment = rows[0];
      if (!assignment) throw new Error("المهمة غير موجودة");
      if (assignment.technicianId !== caller.id) {
        throw new Error("اعتماد المهمة يكون من الفني المسندة إليه فقط");
      }
      if (assignment.acceptedAt) {
        throw new Error("هذه المهمة معتمدة مسبقًا");
      }
      await db
        .update(schema.assignments)
        .set({ acceptedAt: new Date(), acceptedName: caller.fullName })
        .where(eq(schema.assignments.id, args.assignmentId));
      const projectRows = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, assignment.projectId));
      await notifyByPermission(
        db,
        "projects",
        "اعتمد الفني المهمة",
        `اعتمد ${caller.fullName} مهمة المشروع ${projectRows[0]?.serial ?? ""}`,
        caller.id,
      );
      await audit(db, caller.id, caller.username, "accept_task", `اعتماد مهمة المشروع ${projectRows[0]?.serial ?? args.assignmentId}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  uploadSiteMedia: defineAction({
    privileged: [],
    description:
      "Uploads a site photo or video from the technician's phone into server blob storage.",
    request: z.object({
      token: tokenField,
      projectId: z.number().int().positive(),
      kind: z.enum(["photo", "video"]),
      fileName: z.string().max(200).default(""),
      mimeType: z.string().max(100).default(""),
      dataBase64: z.string().min(1).max(30_000_000),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["my_tasks", "projects"]);
      if (!permsOf(caller).includes("projects") && caller.role !== "admin") {
        const mine = await db
          .select()
          .from(schema.assignments)
          .where(
            and(
              eq(schema.assignments.projectId, args.projectId),
              eq(schema.assignments.technicianId, caller.id),
            ),
          );
        if (!mine[0]) throw new Error("يمكنك رفع وسائط لمشاريع مسندة إليك فقط");
      }
      const bytes = Buffer.from(args.dataBase64, "base64");
      if (bytes.length === 0) throw new Error("الملف فارغ");
      if (bytes.length > 20 * 1024 * 1024) {
        throw new Error("حجم الملف يتجاوز 20 ميجابايت");
      }
      const rand = randomBytes(6).toString("hex");
      // لا مخزن blobs على Vercel: يُحفظ الملف نفسه كـ data URL في blob_key،
      // وlistSiteMedia يعيد هذا الرابط مباشرة للعرض.
      const key = `data:${args.mimeType || (args.kind === "photo" ? "image/jpeg" : "video/mp4")};base64,${args.dataBase64}`;
      const inserted = await db
        .insert(schema.siteMedia)
        .values({
          projectId: args.projectId,
          blobKey: key,
          kind: args.kind,
          fileName: args.fileName,
          mimeType: args.mimeType,
          uploadedBy: caller.id,
          uploadedByName: caller.fullName,
        })
        .returning({ id: schema.siteMedia.id });
      const row = inserted[0];
      if (!row) throw new Error("تعذّر حفظ الملف");
      await audit(db, caller.id, caller.username, "upload_media", `رفع ${args.kind === "photo" ? "صورة" : "فيديو"} موقع للمشروع ${args.projectId}`);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  listSiteMedia: defineAction({
    description: "Lists a project's site photos and videos with viewable URLs.",
    request: z.object({ token: tokenField, projectId: z.number().int().positive() }),
    response: z.object({
      media: z.array(
        z.object({
          id: z.number(),
          kind: z.string(),
          fileName: z.string(),
          mimeType: z.string(),
          url: z.string(),
          uploadedByName: z.string(),
          uploadedBy: z.number(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["my_tasks", "projects", "quotations"]);
      const rows = await db
        .select()
        .from(schema.siteMedia)
        .where(eq(schema.siteMedia.projectId, args.projectId))
        .orderBy(asc(schema.siteMedia.id));
      const media = [];
      for (const m of rows) {
        media.push({
          id: m.id,
          kind: m.kind,
          fileName: m.fileName,
          mimeType: m.mimeType,
          url: m.blobKey,
          uploadedByName: m.uploadedByName,
          uploadedBy: m.uploadedBy,
          createdAt: m.createdAt.toISOString(),
        });
      }
      return { media };
    },
  }),

  deleteSiteMedia: defineAction({
    description: "Deletes one site photo or video (uploader or projects manager).",
    request: z.object({ token: tokenField, mediaId: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      const rows = await db
        .select()
        .from(schema.siteMedia)
        .where(eq(schema.siteMedia.id, args.mediaId));
      const media = rows[0];
      if (!media) throw new Error("الملف غير موجود");
      if (
        media.uploadedBy !== caller.id &&
        !permsOf(caller).includes("projects") &&
        caller.role !== "admin"
      ) {
        throw new Error("لا يمكنك حذف ملف رفعه غيرك");
      }
      await db.delete(schema.siteMedia).where(eq(schema.siteMedia.id, args.mediaId));
      await audit(db, caller.id, caller.username, "delete_media", `حذف ملف موقع رقم ${args.mediaId}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  submitSiteReport: defineAction({
    description:
      "Submits the site inspection report to the projects manager; requires at least one uploaded photo or video.",
    request: z.object({
      token: tokenField,
      projectId: z.number().int().positive(),
      report: z.string().trim().min(1).max(2000),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "my_tasks");
      const projectRows = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, args.projectId));
      const project = projectRows[0];
      if (!project) throw new Error("المشروع غير موجود");
      if (!permsOf(caller).includes("projects") && caller.role !== "admin") {
        const mine = await db
          .select()
          .from(schema.assignments)
          .where(
            and(
              eq(schema.assignments.projectId, args.projectId),
              eq(schema.assignments.technicianId, caller.id),
            ),
          );
        if (!mine[0]) throw new Error("يمكنك إرسال تقارير لمشاريع مسندة إليك فقط");
      }
      const media = await db
        .select()
        .from(schema.siteMedia)
        .where(eq(schema.siteMedia.projectId, args.projectId));
      if (media.length === 0) {
        throw new Error("ارفع صورة واحدة على الأقل من الموقع قبل إرسال المعاينة");
      }
      await db
        .update(schema.projects)
        .set({ siteReport: args.report, status: "inspection_sent" })
        .where(eq(schema.projects.id, args.projectId));
      await notifyByPermission(
        db,
        "projects",
        "وصل تقرير معاينة",
        `أرسل ${caller.fullName} تقرير معاينة المشروع ${project.serial} — بانتظار قرار القبول أو الرفض`,
        caller.id,
      );
      await audit(db, caller.id, caller.username, "submit_inspection", `إرسال معاينة المشروع ${project.serial}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  decideInspection: defineAction({
    description:
      "Projects manager accepts or rejects a site inspection (rejection needs a documented reason).",
    request: z.object({
      token: tokenField,
      projectId: z.number().int().positive(),
      decision: z.enum(["accepted", "rejected"]),
      reason: z.string().max(1000).default(""),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      const projectRows = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, args.projectId));
      const project = projectRows[0];
      if (!project) throw new Error("المشروع غير موجود");
      if (project.status !== "inspection_sent") {
        throw new Error("لا توجد معاينة مرسلة بانتظار القرار لهذا المشروع");
      }
      if (args.decision === "rejected" && !args.reason.trim()) {
        throw new Error("اكتب سبب الرفض — الرفض يكون بسبب موثق");
      }
      await db
        .update(schema.projects)
        .set({
          status: args.decision === "accepted" ? "inspection_accepted" : "inspection_rejected",
          inspectionReason: args.decision === "rejected" ? args.reason : "",
          decidedByName: caller.fullName,
          decidedAt: new Date(),
        })
        .where(eq(schema.projects.id, args.projectId));
      const assignmentRows = await db
        .select()
        .from(schema.assignments)
        .where(eq(schema.assignments.projectId, args.projectId));
      await notifyUsers(
        db,
        assignmentRows.map((a) => a.technicianId),
        args.decision === "accepted" ? "قُبلت المعاينة" : "رُفضت المعاينة",
        args.decision === "accepted"
          ? `قبل مدير المشاريع معاينة المشروع ${project.serial} — يبدأ إعداد عرض السعر`
          : `رفض مدير المشاريع معاينة المشروع ${project.serial} — السبب: ${args.reason}`,
      );
      await audit(
        db,
        caller.id,
        caller.username,
        args.decision === "accepted" ? "inspection_accepted" : "inspection_rejected",
        `${args.decision === "accepted" ? "قبول" : "رفض"} معاينة المشروع ${project.serial}${args.reason ? ` — ${args.reason}` : ""}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- items
  listItems: defineAction({
    description: "Lists the materials/items catalog with stock quantities.",
    request: z.object({ token: tokenField }),
    response: z.object({
      items: z.array(
        z.object({
          id: z.number(),
          code: z.string(),
          name: z.string(),
          unit: z.string(),
          salePrice: z.number(),
          costPrice: z.number(),
          stock: z.number(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["items", "quotations", "disbursement"]);
      const rows = await db
        .select()
        .from(schema.items)
        .orderBy(asc(schema.items.code));
      return {
        items: rows.map((i) => ({
          id: i.id,
          code: i.code,
          name: i.name,
          unit: i.unit,
          salePrice: i.salePrice,
          costPrice: i.costPrice,
          stock: i.stock,
        })),
      };
    },
  }),

  createItem: defineAction({
    description: "Adds a catalog item with an automatic non-repeating code (ITM-0001) unless a unique code is given.",
    request: z.object({
      token: tokenField,
      code: z.string().trim().max(30).optional(),
      name: z.string().trim().min(1).max(200),
      unit: z.string().trim().min(1).max(30).default("حبة"),
      salePrice: z.number().min(0).default(0),
      costPrice: z.number().min(0).default(0),
      stock: z.number().min(0).default(0),
    }),
    response: z.object({ id: z.number(), code: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "items");
      let code = args.code?.trim() ?? "";
      if (code) {
        const used = await db
          .select()
          .from(schema.items)
          .where(eq(schema.items.code, code));
        if (used[0]) throw new Error("كود الصنف مستخدم مسبقًا — الأكواد لا تتكرر");
      } else {
        code = await nextSerial(db, "ITM", "ITM", async (s) => {
          const used = await db
            .select()
            .from(schema.items)
            .where(eq(schema.items.code, s));
          return !!used[0];
        });
      }
      const inserted = await db
        .insert(schema.items)
        .values({
          code,
          name: args.name,
          unit: args.unit,
          salePrice: args.salePrice,
          costPrice: args.costPrice,
          stock: args.stock,
        })
        .returning({ id: schema.items.id });
      const row = inserted[0];
      if (!row) throw new Error("تعذّر إنشاء الصنف");
      await audit(db, caller.id, caller.username, "create_item", `صنف جديد ${code}: ${args.name}`);
      ctx.invalidateQueries();
      return { id: row.id, code };
    },
  }),

  updateItem: defineAction({
    description: "Edits a catalog item (name, unit, prices, stock, code — code must stay unique).",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive(),
      code: z.string().trim().min(1).max(30),
      name: z.string().trim().min(1).max(200),
      unit: z.string().trim().min(1).max(30),
      salePrice: z.number().min(0),
      costPrice: z.number().min(0),
      stock: z.number().min(0),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "items");
      const rows = await db
        .select()
        .from(schema.items)
        .where(eq(schema.items.id, args.id));
      const item = rows[0];
      if (!item) throw new Error("الصنف غير موجود");
      if (args.code !== item.code) {
        const used = await db
          .select()
          .from(schema.items)
          .where(eq(schema.items.code, args.code));
        if (used[0]) throw new Error("كود الصنف مستخدم مسبقًا — الأكواد لا تتكرر");
      }
      await db
        .update(schema.items)
        .set({
          code: args.code,
          name: args.name,
          unit: args.unit,
          salePrice: args.salePrice,
          costPrice: args.costPrice,
          stock: args.stock,
        })
        .where(eq(schema.items.id, args.id));
      await audit(db, caller.id, caller.username, "update_item", `تعديل صنف ${args.code}: ${args.name}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  deleteItem: defineAction({
    description: "Deletes a catalog item only when it has no movements in quotations, disbursements or returns.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "items");
      const used = await db
        .select()
        .from(schema.quotationItems)
        .where(eq(schema.quotationItems.itemId, args.id));
      if (used.length > 0) {
        throw new Error("لا يمكن حذف صنف له حركات في عروض الأسعار");
      }
      await db.delete(schema.items).where(eq(schema.items.id, args.id));
      await audit(db, caller.id, caller.username, "delete_item", `حذف صنف رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  importItems: defineAction({
    description: "Imports catalog items in bulk (CSV rows), reporting imported, duplicate and rejected counts.",
    request: z.object({
      token: tokenField,
      rows: z
        .array(
          z.object({
            code: z.string().max(30).default(""),
            name: z.string().max(200).default(""),
            unit: z.string().max(30).default("حبة"),
            salePrice: z.number().min(0).default(0),
            costPrice: z.number().min(0).default(0),
            stock: z.number().min(0).default(0),
          }),
        )
        .max(1000),
    }),
    response: z.object({
      imported: z.number(),
      duplicates: z.number(),
      rejected: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "items");
      let imported = 0;
      let duplicates = 0;
      let rejected = 0;
      for (const row of args.rows) {
        const name = row.name.trim();
        if (!name) {
          rejected += 1;
          continue;
        }
        let code = row.code.trim();
        if (code) {
          const used = await db
            .select()
            .from(schema.items)
            .where(eq(schema.items.code, code));
          if (used[0]) {
            duplicates += 1;
            continue;
          }
        } else {
          code = await nextSerial(db, "ITM", "ITM", async (s) => {
            const used = await db
              .select()
              .from(schema.items)
              .where(eq(schema.items.code, s));
            return !!used[0];
          });
        }
        await db.insert(schema.items).values({
          code,
          name,
          unit: row.unit.trim() || "حبة",
          salePrice: row.salePrice,
          costPrice: row.costPrice,
          stock: row.stock,
        });
        imported += 1;
      }
      await audit(db, caller.id, caller.username, "import_items", `استيراد أصناف: ${imported} مستورد، ${duplicates} مكرر، ${rejected} مرفوض`);
      ctx.invalidateQueries();
      return { imported, duplicates, rejected };
    },
  }),

  // -------------------------------------------------------------- quotations
  listQuotations: defineAction({
    description:
      "Lists quotations with project, client, line items and disbursement progress.",
    request: z.object({ token: tokenField }),
    response: z.object({
      quotations: z.array(
        z.object({
          id: z.number(),
          serial: z.string(),
          revision: z.string(),
          supersededBy: z.number().nullable(),
          projectId: z.number(),
          projectSerial: z.string(),
          projectType: z.string(),
          clientId: z.number(),
          clientName: z.string(),
          clientPhone: z.string(),
          // E-07: الرقم الضريبي والسجل للعميل الأب (للطباعة دائماً).
          clientTaxNumber: z.string(),
          clientCrNumber: z.string(),
          // v001.004 (ق-001/ق-003): نوع العرض والفرع.
          kind: z.string(),
          // v001.005 (ق-010): مصدر العرض ('project' | 'visit').
          origin: z.string(),
          branchId: z.number().nullable(),
          branchName: z.string(),
          branchAddress: z.string(),
          // ق-م07: جوال الفرع ورابطا الموقع (الفرع/العميل) لباركود QR في بطاقة العرض.
          branchPhone: z.string(),
          branchLocationUrl: z.string(),
          clientLocationUrl: z.string(),
          status: z.string(),
          taxRate: z.number(),
          subtotal: z.number(),
          maintenanceIncluded: z.boolean(),
          maintenanceType: z.string(),
          maintenanceAmount: z.number(),
          maintenanceMonths: z.number(),
          taxAmount: z.number(),
          total: z.number(),
          returnsValue: z.number(),
          netTotal: z.number(),
          clientNote: z.string(),
          gmReason: z.string(),
          createdAt: z.string(),
          updatedAt: z.string(),
          items: z.array(
            z.object({
              id: z.number(),
              itemId: z.number().nullable(),
              name: z.string(),
              unit: z.string(),
              qty: z.number(),
              unitPrice: z.number(),
              disbursed: z.number(),
              returned: z.number(),
            }),
          ),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, [
        "quotations",
        "approval",
        "disbursement",
        "returns",
        "contracts",
        "finance_approval",
        "reports",
        "accounts",
      ]);
      await ensureQuotationKindSchema(db);
      await ensureQuotationOriginSchema(db);
      await ensureBranchesSchema(db);
      const quoteRows = await db
        .select()
        .from(schema.quotations)
        .orderBy(desc(schema.quotations.id));
      const projectRows = await db.select().from(schema.projects);
      const clientRows = await db.select().from(schema.clients);
      const branchRows = await db.select().from(schema.clientBranches);
      const itemRows = await db.select().from(schema.quotationItems);
      const disbRows = await db.select().from(schema.disbursements);
      const returnRows = await db.select().from(schema.materialReturns);
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const branchById = new Map(branchRows.map((b) => [b.id, b]));
      return {
        quotations: quoteRows.map((q) => {
          const project = projectById.get(q.projectId);
          const client = project ? clientById.get(project.clientId) : undefined;
          const items = itemRows
            .filter((i) => i.quotationId === q.id)
            .map((i) => ({
              id: i.id,
              itemId: i.itemId,
              name: i.name,
              unit: i.unit,
              qty: i.qty,
              unitPrice: i.unitPrice,
              disbursed: disbRows
                .filter((d) => d.quotationItemId === i.id)
                .reduce((s, d) => s + d.qty, 0),
              returned: returnRows
                .filter((r) => r.quotationItemId === i.id)
                .reduce((s, r) => s + r.qty, 0),
            }));
          // v001.005-R02 (م-ر02/ق-ر09 — عيب D-R02-1): مرتجع العرض المبدئي
          // كمية فقط بلا قيد قيمة (لا فاتورة ولا مديونية للمبدئي)، فقيمة
          // مرتجعه المالية صفر دائماً — وإلا ظهر «مرتجع/صافٍ» في الواجهة
          // يوهم بتخفيض مديونية غير موجودة. كميات المرتجع نفسها تظهر
          // في i.returned كما هي.
          const returnsValue =
            (q.kind ?? "assigned") === "preliminary"
              ? 0
              : round2(
                  items.reduce(
                    (s, i) => s + i.returned * i.unitPrice * (1 + q.taxRate / 100),
                    0,
                  ),
                );
          return {
            id: q.id,
            serial: q.serial,
            revision: q.revision,
            supersededBy: q.supersededBy,
            projectId: q.projectId,
            projectSerial: project?.serial ?? "—",
            projectType: project?.type ?? "",
            clientId: project?.clientId ?? 0,
            clientName: client?.name ?? "—",
            clientPhone: client?.phone ?? "",
            clientTaxNumber: client?.taxNumber ?? "",
            clientCrNumber: client?.crNumber ?? "",
            kind: q.kind ?? "assigned",
            origin: q.origin ?? "project",
            branchId: q.branchId ?? null,
            branchName: q.branchId ? (branchById.get(q.branchId)?.name ?? "") : "",
            branchAddress: q.branchId ? (branchById.get(q.branchId)?.address ?? "") : "",
            branchPhone: q.branchId ? (branchById.get(q.branchId)?.phone ?? "") : "",
            branchLocationUrl: q.branchId ? (branchById.get(q.branchId)?.locationUrl ?? "") : "",
            clientLocationUrl: client?.locationUrl ?? "",
            status: q.status,
            taxRate: q.taxRate,
            subtotal: q.subtotal,
            maintenanceIncluded: q.maintenanceIncluded,
            maintenanceType: q.maintenanceType,
            maintenanceAmount: q.maintenanceAmount,
            maintenanceMonths: q.maintenanceMonths,
            taxAmount: q.taxAmount,
            total: q.total,
            returnsValue,
            netTotal: round2(q.total - returnsValue),
            clientNote: q.clientNote,
            gmReason: q.gmReason,
            createdAt: q.createdAt.toISOString(),
            updatedAt: q.updatedAt.toISOString(),
            items,
          };
        }),
      };
    },
  }),

  createQuotation: defineAction({
    description:
      "Creates a quotation (draft) for a project whose site inspection was accepted, with material lines and an optional maintenance contract.",
    request: z.object({
      token: tokenField,
      projectId: z.number().int().positive(),
      // v001.004 (ق-001): نوع العرض — 'assigned' (يُسند للفنيين، الافتراضي)
      // أو 'preliminary' (مبدئي: لا يتحول لفاتورة ولا ينشئ قيودًا يومية).
      kind: z.enum(["assigned", "preliminary"]).default("assigned"),
      // v001.004 (ق-003): الفرع (اختياري؛ بدونه يُستخدم عنوان العميل).
      branchId: z.number().int().positive().nullable().default(null),
      items: z
        .array(
          z.object({
            itemId: z.number().int().positive().nullable().default(null),
            name: z.string().trim().min(1).max(200),
            unit: z.string().max(30).default(""),
            qty: z.number().positive(),
            unitPrice: z.number().min(0),
          }),
        )
        .min(1)
        .max(200),
      maintenanceIncluded: z.boolean().default(false),
      maintenanceType: z.string().max(120).default(""),
      maintenanceAmount: z.number().min(0).default(0),
      maintenanceMonths: z.number().int().min(0).max(120).default(0),
    }),
    response: z.object({ id: z.number(), serial: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "quotations");
      await ensureProjectsSchema(db);
      await ensureQuotationKindSchema(db);
      await ensureQuotationOriginSchema(db);
      await ensureBranchesSchema(db);
      const projectRows = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, args.projectId));
      const project = projectRows[0];
      if (!project) throw new Error("المشروع غير موجود");
      if (project.status !== "inspection_accepted" && !project.noAssignment) {
        throw new Error("يُنشأ عرض السعر بعد قبول معاينة الموقع من مدير المشاريع");
      }
      // v001.005 (ق-012): عرض مشروع واحد من كل نوع لكل مشروع.
      await assertSingleRootQuotation(db, args.projectId, args.kind);
      // الفرع — إن اختير — يجب أن يتبع عميل هذا المشروع.
      await getBranchForClient(db, args.branchId, project.clientId);
      const settingsRows = await db
        .select()
        .from(schema.settings)
        .where(eq(schema.settings.id, 1));
      const taxRate = settingsRows[0]?.taxRate ?? 15;
      const subtotal = round2(
        args.items.reduce((s, i) => s + i.qty * i.unitPrice, 0),
      );
      const maintenanceAmount = args.maintenanceIncluded ? args.maintenanceAmount : 0;
      const taxAmount = round2((subtotal + maintenanceAmount) * (taxRate / 100));
      const total = round2(subtotal + maintenanceAmount + taxAmount);
      const serial = await nextSerial(db, "Q", "Q", async (s) => {
        const used = await db
          .select()
          .from(schema.quotations)
          .where(eq(schema.quotations.serial, s));
        return !!used[0];
      });
      const inserted = await db
        .insert(schema.quotations)
        .values({
          serial,
          revision: "R1",
          projectId: args.projectId,
          kind: args.kind,
          origin: "project",
          branchId: args.branchId,
          status: "draft",
          taxRate,
          subtotal,
          maintenanceIncluded: args.maintenanceIncluded,
          maintenanceType: args.maintenanceIncluded ? args.maintenanceType : "",
          maintenanceAmount,
          maintenanceMonths: args.maintenanceIncluded ? args.maintenanceMonths : 0,
          taxAmount,
          total,
          createdBy: caller.id,
        })
        .returning({ id: schema.quotations.id });
      const row = inserted[0];
      if (!row) throw new Error("تعذّر إنشاء عرض السعر");
      for (const item of args.items) {
        await db.insert(schema.quotationItems).values({
          quotationId: row.id,
          itemId: item.itemId,
          name: item.name,
          unit: item.unit,
          qty: item.qty,
          unitPrice: item.unitPrice,
        });
      }
      await audit(db, caller.id, caller.username, "create_quotation", args.kind === "preliminary" ? `عرض سعر مبدئي جديد ${serial} للمشروع ${project.serial} — الإجمالي ${total}` : `عرض سعر جديد ${serial} للمشروع ${project.serial} — الإجمالي ${total}`);
      ctx.invalidateQueries();
      return { id: row.id, serial };
    },
  }),

  updateQuotation: defineAction({
    description: "Edits a draft quotation's lines and maintenance contract, recalculating totals.",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive(),
      // v001.004 (ق-003): تغيير الفرع في المسودة (النوع لا يُغيَّر هنا أبداً —
      // التحويل أُلغي في v001.005؛ النوع ثابت منذ الإنشاء).
      branchId: z.number().int().positive().nullable().optional(),
      items: z
        .array(
          z.object({
            itemId: z.number().int().positive().nullable().default(null),
            name: z.string().trim().min(1).max(200),
            unit: z.string().max(30).default(""),
            qty: z.number().positive(),
            unitPrice: z.number().min(0),
          }),
        )
        .min(1)
        .max(200),
      maintenanceIncluded: z.boolean().default(false),
      maintenanceType: z.string().max(120).default(""),
      maintenanceAmount: z.number().min(0).default(0),
      maintenanceMonths: z.number().int().min(0).max(120).default(0),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "quotations");
      const rows = await db
        .select()
        .from(schema.quotations)
        .where(eq(schema.quotations.id, args.id));
      const quotation = rows[0];
      if (!quotation) throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "draft") {
        throw new Error("لا يمكن تعديل عرض سعر بعد إرساله");
      }
      if (args.branchId !== undefined) {
        const projectRows = await db
          .select()
          .from(schema.projects)
          .where(eq(schema.projects.id, quotation.projectId));
        await getBranchForClient(db, args.branchId, projectRows[0]?.clientId ?? 0);
      }
      const subtotal = round2(
        args.items.reduce((s, i) => s + i.qty * i.unitPrice, 0),
      );
      const maintenanceAmount = args.maintenanceIncluded ? args.maintenanceAmount : 0;
      const taxAmount = round2(
        (subtotal + maintenanceAmount) * (quotation.taxRate / 100),
      );
      const total = round2(subtotal + maintenanceAmount + taxAmount);
      await db
        .delete(schema.quotationItems)
        .where(eq(schema.quotationItems.quotationId, args.id));
      for (const item of args.items) {
        await db.insert(schema.quotationItems).values({
          quotationId: args.id,
          itemId: item.itemId,
          name: item.name,
          unit: item.unit,
          qty: item.qty,
          unitPrice: item.unitPrice,
        });
      }
      await db
        .update(schema.quotations)
        .set({
          ...(args.branchId !== undefined ? { branchId: args.branchId } : {}),
          subtotal,
          maintenanceIncluded: args.maintenanceIncluded,
          maintenanceType: args.maintenanceIncluded ? args.maintenanceType : "",
          maintenanceAmount,
          maintenanceMonths: args.maintenanceIncluded ? args.maintenanceMonths : 0,
          taxAmount,
          total,
          updatedAt: new Date(),
        })
        .where(eq(schema.quotations.id, args.id));
      await audit(db, caller.id, caller.username, "update_quotation", `تعديل عرض السعر ${quotation.serial}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  createQuotationRevision: defineAction({
    description:
      "Issues a new EMPTY revision (R2, R3…) of a quotation: a fresh draft with a new serial and the next revision label, NO copied lines, amounts or tax — the user enters the data manually; the original is marked superseded and stays unchanged. (v001.005, بند 6)",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: z.object({ id: z.number(), serial: z.string(), revision: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "quotations");
      await ensureQuotationOriginSchema(db);
      const rows = await db
        .select()
        .from(schema.quotations)
        .where(eq(schema.quotations.id, args.id));
      const source = rows[0];
      if (!source) throw new Error("عرض السعر غير موجود");
      if (source.supersededBy) {
        throw new Error("صدرت مراجعة أحدث لهذا العرض — أنشئ المراجعة من أحدث نسخة");
      }
      if (source.status === "gm_approved" || source.status === "financially_approved") {
        throw new Error("لا تُنشأ مراجعات لعرض معمّد أو معتمد ماليًا");
      }
      const n = Number(source.revision.replace(/^R/, "")) || 1;
      const revision = `R${n + 1}`;
      const settingsRows = await db
        .select()
        .from(schema.settings)
        .where(eq(schema.settings.id, 1));
      const taxRate = settingsRows[0]?.taxRate ?? 15;
      const serial = await nextSerial(db, "Q", "Q", async (s) => {
        const used = await db
          .select()
          .from(schema.quotations)
          .where(eq(schema.quotations.serial, s));
        return !!used[0];
      });
      const inserted = await db
        .insert(schema.quotations)
        .values({
          serial,
          revision,
          projectId: source.projectId,
          // v001.005 (ق-008/E-02): المراجعة ترث نوع العرض وفرعه ومصدره
          // من مصدرها صراحةً — مراجعة المبدئي تبقى مبدئية، ومراجعة
          // الكامل تبقى كاملة — لكنها فارغة تماماً: بلا بنود وبلا مبالغ
          // وبلا ضريبة وبلا عقد صيانة منسوخ؛ يُدخل المستخدم البيانات
          // يدوياً عبر تعديل المسودة (updateQuotation).
          kind: source.kind,
          origin: source.origin ?? "project",
          branchId: source.branchId ?? null,
          status: "draft",
          taxRate,
          subtotal: 0,
          maintenanceIncluded: false,
          maintenanceType: "",
          maintenanceAmount: 0,
          maintenanceMonths: 0,
          taxAmount: 0,
          total: 0,
          createdBy: caller.id,
        })
        .returning({ id: schema.quotations.id });
      const row = inserted[0];
      if (!row) throw new Error("تعذّر إنشاء المراجعة");
      // v001.005 (بند 6): لا نسخ بنود إطلاقاً — المراجعة الجديدة فارغة.
      // الأصل يبقى كما هو (بنوده ومبالغه وضريبته) ويُشار إليه مستبدَلاً فقط.
      await db
        .update(schema.quotations)
        .set({ supersededBy: row.id })
        .where(eq(schema.quotations.id, args.id));
      await audit(
        db,
        caller.id,
        caller.username,
        "quotation_revision",
        `إصدار مراجعة ${revision} فارغة من عرض السعر ${source.serial} ${source.revision} — العرض الجديد ${serial} بلا بنود وبلا مبالغ؛ الأصل بقي كما هو`,
      );
      ctx.invalidateQueries();
      return { id: row.id, serial, revision };
    },
  }),

  deleteQuotation: defineAction({
    description: "Deletes a draft quotation that was never sent.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "quotations");
      const rows = await db
        .select()
        .from(schema.quotations)
        .where(eq(schema.quotations.id, args.id));
      const quotation = rows[0];
      if (!quotation) throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "draft") {
        throw new Error("لا يمكن حذف عرض سعر بعد إرساله");
      }
      await db
        .delete(schema.quotationItems)
        .where(eq(schema.quotationItems.quotationId, args.id));
      await db.delete(schema.quotations).where(eq(schema.quotations.id, args.id));
      await audit(db, caller.id, caller.username, "delete_quotation", `حذف عرض السعر ${quotation.serial}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  sendQuotation: defineAction({
    description: "Sends a draft quotation to the client (draft → sent).",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "quotations");
      const rows = await db
        .select()
        .from(schema.quotations)
        .where(eq(schema.quotations.id, args.id));
      const quotation = rows[0];
      if (!quotation) throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "draft") {
        throw new Error("الإرسال يكون من حالة المسودة فقط");
      }
      // v001.005 (ق-009/F-01): لا يُرسل عرض فارغ (مراجعة فارغة أو عرض
      // زيارة قبل ملء بنوده) — الإرسال يحرّك العرض في خط السير.
      await assertQuotationNotEmpty(db, args.id);
      await db
        .update(schema.quotations)
        .set({ status: "sent", updatedAt: new Date() })
        .where(eq(schema.quotations.id, args.id));
      await audit(db, caller.id, caller.username, "send_quotation", `إرسال عرض السعر ${quotation.serial} للعميل`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  clientDecision: defineAction({
    description:
      "Records the client's acceptance or rejection of a sent quotation; acceptance notifies the GM, Accounts and Secretariat.",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive(),
      decision: z.enum(["accepted", "rejected"]),
      note: z.string().max(1000).default(""),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "quotations");
      const rows = await db
        .select()
        .from(schema.quotations)
        .where(eq(schema.quotations.id, args.id));
      const quotation = rows[0];
      if (!quotation) throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "sent") {
        throw new Error("رد العميل يُسجَّل على عرض مُرسل فقط");
      }
      await db
        .update(schema.quotations)
        .set({
          status: args.decision === "accepted" ? "client_accepted" : "client_rejected",
          clientNote: args.note,
          updatedAt: new Date(),
        })
        .where(eq(schema.quotations.id, args.id));
      if (args.decision === "accepted") {
        const title = "قبل العميل عرض السعر";
        // ق-013 المراجَع (2026-12-07 — من C): المبدئي المقبول يُعمَّد
        // ليبدأ صرف المواد — بلا عقد؛ فلا تُذكر العقود في إشعاره.
        const isPrelim = (quotation.kind ?? "assigned") === "preliminary";
        const body = isPrelim
          ? `قبل العميل عرض السعر ${quotation.serial} بإجمالي ${quotation.total} — بانتظار تعميد المدير العام وبدء صرف المواد`
          : `قبل العميل عرض السعر ${quotation.serial} بإجمالي ${quotation.total} — بانتظار تعميد المدير العام وبدء تجهيز المواد والعقود`;
        await notifyByPermission(db, "approval", title, body, caller.id);
        await notifyByPermission(db, "accounts", title, body, caller.id);
        if (!isPrelim) {
          await notifyByPermission(db, "contracts", title, body, caller.id);
        }
      }
      await audit(
        db,
        caller.id,
        caller.username,
        args.decision === "accepted" ? "client_accepted" : "client_rejected",
        `${args.decision === "accepted" ? "قبول" : "رفض"} العميل لعرض السعر ${quotation.serial}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  gmDecision: defineAction({
    description:
      "GM electronic approval (تعميد) or rejection with reason of a client-accepted quotation (assigned or preliminary); approval of an assigned quotation auto-creates the maintenance contract and notifies Accounts, storekeeper and Contracts; approval of a preliminary quotation notifies Disbursement and Accounts only — material disbursement only, no contract, no invoice, no journal entry (ق-ر02/ق-دمج-ر02).",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive(),
      decision: z.enum(["approved", "rejected"]),
      reason: z.string().max(1000).default(""),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "approval");
      await ensureQuotationKindSchema(db);
      // Role guard (server-side, independent of stored permissions): only the
      // GM or the system admin may approve/reject — a projects manager whose
      // stored permissions still contain "approval" is rejected here, so the
      // quotation status can never be saved while the follow-up writes
      // (materials, contracts, notifications) silently fail.
      if (caller.role !== "gm" && caller.role !== "admin") {
        throw new Error(
          args.decision === "approved"
            ? "التعميد الإلكتروني من صلاحيات المدير العام ومدير النظام فقط — سجّل الدخول بحساب المدير العام."
            : "رفض التعميد من صلاحيات المدير العام ومدير النظام فقط — سجّل الدخول بحساب المدير العام.",
        );
      }
      const rows = await db
        .select()
        .from(schema.quotations)
        .where(eq(schema.quotations.id, args.id));
      const quotation = rows[0];
      if (!quotation) throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "client_accepted") {
        throw new Error("التعميد يكون على عرض قبله العميل فقط");
      }
      // v001.005 (ق-009/F-01): لا تعميد لعرض فارغ — التعميد يفتح الصرف
      // والاعتماد المالي والفاتورة، فلا يصح على عرض بلا بنود.
      await assertQuotationNotEmpty(db, args.id);
      // v001.005-REV (ق-013 الجديد — قرار صاحب النظام 2026-12-07):
      // العرض المبدئي المقبول يُعمَّد الآن ويُحوَّل إلى شاشة التعميد
      // ليبدأ المحاسب صرف المواد — ويلغي هذا البديلَ السابق بإنشاء
      // عرض مسند جديد من الصفر؛ زر التحويل يبقى ملغياً (بند 9).
      // المعالجة المحاسبية (ق-ر02): التعميد هنا حالة سير عمل فقط —
      // بلا عقد صيانة تلقائي (يُتخطى إنشاء العقد للمبدئي حتى لو
      // maintenanceIncluded)، وبلا فاتورة وبلا قيد يومية وبلا إيراد؛
      // والإشعار لحاملي صلاحية الصرف فقط (لا حسابات ولا عقود، إذ لا
      // فاتورة ولا عقد للمبدئي). الرفض يبقى متاحاً مع سبب كالمسند.
      const isPreliminary = (quotation.kind ?? "assigned") === "preliminary";
      if (args.decision === "rejected" && !args.reason.trim()) {
        throw new Error("اكتب سبب رفض التعميد");
      }
      await db
        .update(schema.quotations)
        .set({
          status: args.decision === "approved" ? "gm_approved" : "gm_rejected",
          gmReason: args.decision === "rejected" ? args.reason : "",
          updatedAt: new Date(),
        })
        .where(eq(schema.quotations.id, args.id));
      if (args.decision === "approved") {
        // ق-ر02: لا عقد صيانة تلقائي للمبدئي — العقد من المسند فقط.
        if (!isPreliminary && quotation.maintenanceIncluded) {
          const existing = await db
            .select()
            .from(schema.contracts)
            .where(eq(schema.contracts.quotationId, args.id));
          if (!existing[0]) {
            const projectRows = await db
              .select()
              .from(schema.projects)
              .where(eq(schema.projects.id, quotation.projectId));
            const clientRows = projectRows[0]
              ? await db
                  .select()
                  .from(schema.clients)
                  .where(eq(schema.clients.id, projectRows[0].clientId))
              : [];
            const serial = await nextSerial(db, "C", "C", async (s) => {
              const used = await db
                .select()
                .from(schema.contracts)
                .where(eq(schema.contracts.serial, s));
              return !!used[0];
            });
            // الزيارة الأولى = تاريخ التعميد؛ والنهاية بعد مدة الصيانة.
            const dates = defaultContractDates(quotation.maintenanceMonths);
            const insertedContract = await db
              .insert(schema.contracts)
              .values({
                serial,
                quotationId: args.id,
                projectId: quotation.projectId,
                type: "عقود صيانة",
                title: `عقد صيانة ${quotation.maintenanceType || ""} — ${clientRows[0]?.name ?? ""} (${quotation.maintenanceMonths} شهر)`,
                status: "لم يبدأ",
                autoCreated: true,
                startDateHijri: dates.startDateHijri,
                endDateHijri: dates.endDateHijri,
              })
              .returning({ id: schema.contracts.id });
            const contractRow = insertedContract[0];
            if (contractRow) {
              await generateVisitsForContract(db, contractRow.id);
            }
          }
        }
        // ق-دمج-ر02 (اتحاد A+C — قرار الدمج): إشعار تعميد المبدئي
        // يذهب للصرف والحسابات فقط (بلا عقود)، بالنص «بلا عقد وبلا
        // فاتورة»؛ والمسند يُشعَر معه العقود أيضاً.
        // ق-دمج-ر03 (قرار الدمج): العنوان موحد «تم تعميد عرض السعر»
        // للمبدئي والمسند معاً (A+C ضد عنوان B المميز للمبدئي).
        const title = "تم تعميد عرض السعر";
        const body = isPreliminary
          ? `عمّد المدير العام عرض السعر المبدئي ${quotation.serial} — ابدأوا صرف المواد (بلا عقد وبلا فاتورة)`
          : `عمّد المدير العام عرض السعر ${quotation.serial} — ابدأوا صرف المواد وتجهيز العقود`;
        await notifyByPermission(db, "disbursement", title, body, caller.id);
        await notifyByPermission(db, "accounts", title, body, caller.id);
        if (!isPreliminary) {
          await notifyByPermission(db, "contracts", title, body, caller.id);
        }
      }
      await audit(
        db,
        caller.id,
        caller.username,
        args.decision === "approved" ? "gm_approved" : "gm_rejected",
        `${args.decision === "approved" ? "تعميد" : "رفض تعميد"} عرض السعر ${quotation.serial}${isPreliminary ? " (مبدئي — صرف مواد فقط، بلا عقد وبلا فاتورة)" : ""}${args.reason ? ` — ${args.reason}` : ""}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- disbursement & returns
  getQuotationDetail: defineAction({
    description:
      "Returns one quotation with per-line disbursed/returned quantities and the disbursement and return records.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: z.object({
      disbursements: z.array(
        z.object({
          id: z.number(),
          quotationItemId: z.number(),
          itemName: z.string(),
          qty: z.number(),
          createdByName: z.string(),
          createdAt: z.string(),
        }),
      ),
      returns: z.array(
        z.object({
          id: z.number(),
          quotationItemId: z.number(),
          itemName: z.string(),
          qty: z.number(),
          note: z.string(),
          createdByName: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, [
        "quotations",
        "approval",
        "disbursement",
        "returns",
        "finance_approval",
        "reports",
      ]);
      const itemRows = await db
        .select()
        .from(schema.quotationItems)
        .where(eq(schema.quotationItems.quotationId, args.id));
      const itemName = new Map(itemRows.map((i) => [i.id, i.name]));
      const disbRows = await db
        .select()
        .from(schema.disbursements)
        .where(eq(schema.disbursements.quotationId, args.id))
        .orderBy(asc(schema.disbursements.id));
      const returnRows = await db
        .select()
        .from(schema.materialReturns)
        .where(eq(schema.materialReturns.quotationId, args.id))
        .orderBy(asc(schema.materialReturns.id));
      return {
        disbursements: disbRows.map((d) => ({
          id: d.id,
          quotationItemId: d.quotationItemId,
          itemName: itemName.get(d.quotationItemId) ?? "—",
          qty: d.qty,
          createdByName: d.createdByName,
          createdAt: d.createdAt.toISOString(),
        })),
        returns: returnRows.map((r) => ({
          id: r.id,
          quotationItemId: r.quotationItemId,
          itemName: itemName.get(r.quotationItemId) ?? "—",
          qty: r.qty,
          note: r.note,
          createdByName: r.createdByName,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  disburse: defineAction({
    description:
      "Disburses materials for a GM-approved quotation line, guarding the remaining quantity and the catalog stock.",
    request: z.object({
      token: tokenField,
      quotationId: z.number().int().positive(),
      quotationItemId: z.number().int().positive(),
      qty: z.number().positive(),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "disbursement");
      await ensureQuotationKindSchema(db);
      const quoteRows = await db
        .select()
        .from(schema.quotations)
        .where(eq(schema.quotations.id, args.quotationId));
      const quotation = quoteRows[0];
      if (!quotation) throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "gm_approved") {
        throw new Error("صرف المواد يكون بعد تعميد المدير العام وقبل الاعتماد المالي");
      }
      // v001.005-REV (ق-013 الجديد — ق-ر03): المبدئي المعمَّد يُصرف
      // له — حركة كمية مخزون فقط بلا قيد قيمة (ق-014/P-01)؛ والصرف
      // مقيد ببنود هذا العرض فقط (quotationItemId ينتمي للعرض).
      const isPreliminary = (quotation.kind ?? "assigned") === "preliminary";
      const itemRows = await db
        .select()
        .from(schema.quotationItems)
        .where(eq(schema.quotationItems.id, args.quotationItemId));
      const line = itemRows[0];
      if (!line || line.quotationId !== args.quotationId) {
        throw new Error("بند المادة غير موجود في هذا العرض");
      }
      const disbRows = await db
        .select()
        .from(schema.disbursements)
        .where(eq(schema.disbursements.quotationItemId, args.quotationItemId));
      const already = disbRows.reduce((s, d) => s + d.qty, 0);
      if (already + args.qty > line.qty) {
        throw new Error(`لا يمكن صرف أكثر من المتبقي للبند (${line.qty - already})`);
      }
      if (line.itemId) {
        const catalogRows = await db
          .select()
          .from(schema.items)
          .where(eq(schema.items.id, line.itemId));
        const catalog = catalogRows[0];
        if (catalog) {
          if (args.qty > catalog.stock) {
            throw new Error(`رصيد الصنف في المخزون لا يكفي (المتاح ${catalog.stock})`);
          }
          await db
            .update(schema.items)
            .set({ stock: round2(catalog.stock - args.qty) })
            .where(eq(schema.items.id, catalog.id));
        }
      }
      await db.insert(schema.disbursements).values({
        quotationId: args.quotationId,
        quotationItemId: args.quotationItemId,
        qty: args.qty,
        createdBy: caller.id,
        createdByName: caller.fullName,
      });
      // Fully disbursed? Notify financial approval holders.
      const allLines = await db
        .select()
        .from(schema.quotationItems)
        .where(eq(schema.quotationItems.quotationId, args.quotationId));
      const allDisb = await db
        .select()
        .from(schema.disbursements)
        .where(eq(schema.disbursements.quotationId, args.quotationId));
      const complete = allLines.every((l) => {
        const sum =
          allDisb
            .filter((d) => d.quotationItemId === l.id)
            .reduce((s, d) => s + d.qty, 0) +
          (l.id === args.quotationItemId ? 0 : 0);
        return sum >= l.qty;
      });
      // ق-ر03: إشعار «جاهز للاعتماد المالي» للمسند فقط — المبدئي
      // بلا اعتماد مالي، فإشعاره إشارة فوترة كاذبة.
      if (complete && !isPreliminary) {
        await notifyByPermission(
          db,
          "finance_approval",
          "اكتمل صرف المواد",
          `اكتمل صرف مواد عرض السعر ${quotation.serial} — جاهز للاعتماد المالي وتسجيل المديونية`,
          caller.id,
        );
      }
      await audit(db, caller.id, caller.username, "disburse", `صرف ${args.qty} من «${line.name}» لعرض السعر ${quotation.serial}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  createReturn: defineAction({
    description:
      "Returns disbursed materials for a financially approved quotation; the value reduces the client's debt and restores stock.",
    request: z.object({
      token: tokenField,
      quotationId: z.number().int().positive(),
      quotationItemId: z.number().int().positive(),
      qty: z.number().positive(),
      note: z.string().max(500).default(""),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "returns");
      const quoteRows = await db
        .select()
        .from(schema.quotations)
        .where(eq(schema.quotations.id, args.quotationId));
      const quotation = quoteRows[0];
      if (!quotation) throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "financially_approved") {
        throw new Error("مرتجع المواد يكون لعرض معتمد ماليًا فقط");
      }
      const itemRows = await db
        .select()
        .from(schema.quotationItems)
        .where(eq(schema.quotationItems.id, args.quotationItemId));
      const line = itemRows[0];
      if (!line || line.quotationId !== args.quotationId) {
        throw new Error("بند المادة غير موجود في هذا العرض");
      }
      const disbRows = await db
        .select()
        .from(schema.disbursements)
        .where(eq(schema.disbursements.quotationItemId, args.quotationItemId));
      const disbursed = disbRows.reduce((s, d) => s + d.qty, 0);
      const returnRows = await db
        .select()
        .from(schema.materialReturns)
        .where(eq(schema.materialReturns.quotationItemId, args.quotationItemId));
      const returned = returnRows.reduce((s, r) => s + r.qty, 0);
      if (args.qty > disbursed - returned) {
        throw new Error(`الكمية تتجاوز المنصرف غير المرتجع (${disbursed - returned})`);
      }
      const insertedReturn = await db
        .insert(schema.materialReturns)
        .values({
          quotationId: args.quotationId,
          quotationItemId: args.quotationItemId,
          qty: args.qty,
          note: args.note,
          createdBy: caller.id,
          createdByName: caller.fullName,
        })
        .returning({ id: schema.materialReturns.id });
      const returnRow = insertedReturn[0];
      // Post the reversal to the ledger: the return reduces revenue and VAT
      // and credits the client's account (Dr revenue + Dr VAT / Cr العملاء).
      {
        const revenue = round2(args.qty * line.unitPrice);
        const total = round2(revenue * (1 + quotation.taxRate / 100));
        const vat = round2(total - revenue);
        await postJournal(db, {
          dateStr: todayStrServer(),
          description: `مرتجع مواد — ${line.name} — عرض السعر ${quotation.serial}`,
          refType: "return",
          refId: returnRow?.id ?? null,
          createdBy: caller.id,
          lines: [
            { accountCode: "41101001", debit: revenue, credit: 0 },
            { accountCode: "22106001", debit: vat, credit: 0 },
            { accountCode: "12301", debit: 0, credit: total },
          ],
        });
      }
      if (line.itemId) {
        const catalogRows = await db
          .select()
          .from(schema.items)
          .where(eq(schema.items.id, line.itemId));
        const catalog = catalogRows[0];
        if (catalog) {
          await db
            .update(schema.items)
            .set({ stock: round2(catalog.stock + args.qty) })
            .where(eq(schema.items.id, catalog.id));
        }
      }
      await audit(db, caller.id, caller.username, "material_return", `مرتجع ${args.qty} من «${line.name}» لعرض السعر ${quotation.serial} — تُخفَّض مديونية العميل`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // v001.005-R02 (م-ر02/ق-ر09): مرتجع كمية فقط لمواد العرض المبدئي المعمَّد.
  // العرض المبدئي بلا فاتورة وبلا قيد إيراد أصلاً، فلا يجوز أن يمرّ بمسار
  // القيمة createReturn (قيد عكس إيراد غير موجود = تسرب محاسبي) — هذا
  // المسار يعيد المخزون فقط: إدراج في mrg_material_returns نفسه (حتى تبقى
  // كميات المرتجع في getQuotationDetail متسقة) + إعادة مخزون الكتالوج +
  // تدقيق بفعل مميز. ممنوع إطلاقاً هنا: postJournal، فاتورة، اعتماد مالي.
  createPreliminaryReturn: defineAction({
    description:
      "Returns disbursed materials for a GM-approved preliminary quotation, quantity only: restores catalog stock with no journal entry, no invoice and no financial approval (the preliminary quotation has no revenue entry to reverse).",
    request: z.object({
      token: tokenField,
      quotationId: z.number().int().positive(),
      quotationItemId: z.number().int().positive(),
      qty: z.number().positive(),
      note: z.string().max(500).default(""),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "returns");
      await ensureQuotationKindSchema(db);
      const quoteRows = await db
        .select()
        .from(schema.quotations)
        .where(eq(schema.quotations.id, args.quotationId));
      const quotation = quoteRows[0];
      if (!quotation) throw new Error("عرض السعر غير موجود");
      if ((quotation.kind ?? "assigned") !== "preliminary") {
        throw new Error("هذا المسار لعرض السعر المبدئي فقط — مرتجع العرض المسند عبر مرتجع المواد (مسار القيمة)");
      }
      if (quotation.status === "financially_approved") {
        throw new Error("العرض المعتمد ماليًا مرتجعه عبر مسار القيمة (مرتجع المواد) لا عبر مرتجع الكمية");
      }
      if (quotation.status !== "gm_approved") {
        throw new Error("مرتجع كمية المبدئي يكون بعد تعميد المدير العام فقط");
      }
      const itemRows = await db
        .select()
        .from(schema.quotationItems)
        .where(eq(schema.quotationItems.id, args.quotationItemId));
      const line = itemRows[0];
      if (!line || line.quotationId !== args.quotationId) {
        throw new Error("بند المادة غير موجود في هذا العرض");
      }
      const disbRows = await db
        .select()
        .from(schema.disbursements)
        .where(eq(schema.disbursements.quotationItemId, args.quotationItemId));
      const disbursed = disbRows.reduce((s, d) => s + d.qty, 0);
      const returnRows = await db
        .select()
        .from(schema.materialReturns)
        .where(eq(schema.materialReturns.quotationItemId, args.quotationItemId));
      const returned = returnRows.reduce((s, r) => s + r.qty, 0);
      if (args.qty > disbursed - returned) {
        throw new Error(`الكمية تتجاوز المنصرف غير المرتجع (${disbursed - returned})`);
      }
      await db.insert(schema.materialReturns).values({
        quotationId: args.quotationId,
        quotationItemId: args.quotationItemId,
        qty: args.qty,
        note: args.note,
        createdBy: caller.id,
        createdByName: caller.fullName,
      });
      if (line.itemId) {
        const catalogRows = await db
          .select()
          .from(schema.items)
          .where(eq(schema.items.id, line.itemId));
        const catalog = catalogRows[0];
        if (catalog) {
          await db
            .update(schema.items)
            .set({ stock: round2(catalog.stock + args.qty) })
            .where(eq(schema.items.id, catalog.id));
        }
      }
      await audit(db, caller.id, caller.username, "preliminary_material_return", `مرتجع كمية فقط — بلا قيد قيمة: ${args.qty} من «${line.name}» لعرض السعر المبدئي ${quotation.serial}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- contracts
  listContracts: defineAction({
    description: "Lists contracts with their quotation, project and client.",
    request: z.object({ token: tokenField }),
    response: z.object({
      contracts: z.array(
        z.object({
          id: z.number(),
          serial: z.string(),
          quotationId: z.number().nullable(),
          quotationSerial: z.string(),
          projectSerial: z.string(),
          clientName: z.string(),
          type: z.string(),
          title: z.string(),
          city: z.string(),
          district: z.string(),
          street: z.string(),
          crNumber: z.string(),
          // v001.004 (ق-003): الفرع الذي صدر له العقد.
          branchId: z.number().nullable(),
          branchName: z.string(),
          status: z.string(),
          startDateHijri: z.string(),
          endDateHijri: z.string(),
          repId: z.number().nullable(),
          repName: z.string(),
          repLetter: z.string(),
          autoCreated: z.boolean(),
          visitsTotal: z.number(),
          visitsDone: z.number(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contracts");
      await ensureRepsSchema(db);
      await ensureVisitsSchema(db);
      await ensureContractsSchema(db);
      await ensureBranchesSchema(db);
      const contractRows = await db
        .select()
        .from(schema.contracts)
        .orderBy(desc(schema.contracts.id));
      const quoteRows = await db.select().from(schema.quotations);
      const projectRows = await db.select().from(schema.projects);
      const clientRows = await db.select().from(schema.clients);
      const branchRows = await db.select().from(schema.clientBranches);
      const repRows = await db.select().from(schema.reps);
      const visitRows = await db.select().from(schema.visits);
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const branchById = new Map(branchRows.map((b) => [b.id, b]));
      const repById = new Map(repRows.map((r) => [r.id, r]));
      return {
        contracts: contractRows.map((c) => {
          const quote = c.quotationId ? quoteById.get(c.quotationId) : undefined;
          const project =
            (c.projectId ? projectById.get(c.projectId) : undefined) ??
            (quote ? projectById.get(quote.projectId) : undefined);
          const client = project ? clientById.get(project.clientId) : undefined;
          const rep = c.repId ? repById.get(c.repId) : undefined;
          const contractVisits = visitRows.filter((v) => v.contractId === c.id);
          return {
            id: c.id,
            serial: c.serial,
            quotationId: c.quotationId,
            quotationSerial: quote?.serial ?? "",
            projectSerial: project?.serial ?? "",
            clientName: client?.name ?? "—",
            type: c.type,
            title: c.title,
            city: c.city,
            district: c.district,
            street: c.street,
            crNumber: c.crNumber,
            branchId: c.branchId ?? null,
            branchName: c.branchId ? (branchById.get(c.branchId)?.name ?? "") : "",
            status: mapContractStatus(c.status),
            startDateHijri: c.startDateHijri,
            endDateHijri: c.endDateHijri,
            repId: c.repId ?? null,
            repName: rep?.name ?? "",
            repLetter: rep?.letter ?? "",
            autoCreated: c.autoCreated,
            visitsTotal: contractVisits.length,
            visitsDone: contractVisits.filter((v) => v.status === "done").length,
            createdAt: c.createdAt.toISOString(),
          };
        }),
      };
    },
  }),

  createContract: defineAction({
    description: "Prepares a contract for a GM-approved quotation.",
    request: z.object({
      token: tokenField,
      quotationId: z.number().int().positive(),
      repId: z.number().int().positive(),
      type: z.enum(["عقود صيانة", "عقود كاميرات", "عقود نظافة (مشهد)", "عقود مكافحة حشرات", "عقود أخرى"]),
      title: z.string().trim().max(300).default(""),
      city: z.string().max(80).default(""),
      district: z.string().max(80).default(""),
      street: z.string().max(120).default(""),
      crNumber: z.string().max(40).default(""),
      // v001.004 (ق-003): الفرع (اختياري؛ عند اختياره بلا عنوان مدخل
      // يُستخدم عنوان الفرع، وبدونه يُستخدم عنوان العميل/المدخل).
      branchId: z.number().int().positive().nullable().default(null),
      startDateHijri: z.string().max(20).optional(),
      endDateHijri: z.string().max(20).optional(),
    }),
    response: z.object({ id: z.number(), serial: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contracts");
      await ensureRepsSchema(db);
      await ensureVisitsSchema(db);
      await ensureContractsSchema(db);
      await ensureBranchesSchema(db);
      await ensureQuotationKindSchema(db);
      const quoteRows = await db
        .select()
        .from(schema.quotations)
        .where(eq(schema.quotations.id, args.quotationId));
      const quotation = quoteRows[0];
      if (!quotation) throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "gm_approved" && quotation.status !== "financially_approved") {
        throw new Error("تجهيز العقود يكون للعروض المعمّدة فقط");
      }
      // E-01 (دفاعي): لا عقد من عرض مبدئي.
      if ((quotation.kind ?? "assigned") === "preliminary") {
        throw new Error("لا يُجهَّز عقد من عرض سعر مبدئي — العقد من العرض المسند الوحيد للمشروع");
      }
      // الفرع — إن اختير — يجب أن يتبع عميل مشروع العرض، وعنوانه يملأ
      // حقول العنوان الفارغة.
      let branchCity = args.city;
      let branchDistrict = args.district;
      let branchStreet = args.street;
      if (args.branchId) {
        const projectRows = await db
          .select()
          .from(schema.projects)
          .where(eq(schema.projects.id, quotation.projectId));
        const branch = await getBranchForClient(db, args.branchId, projectRows[0]?.clientId ?? 0);
        if (branch) {
          if (!branchCity.trim()) branchCity = branch.city;
          if (!branchDistrict.trim()) branchDistrict = branch.district;
          if (!branchStreet.trim()) branchStreet = branch.street;
        }
      }
      const dates = validateContractDates(
        args.startDateHijri,
        args.endDateHijri,
        quotation.maintenanceMonths,
      );
      const repRows = await db
        .select()
        .from(schema.reps)
        .where(eq(schema.reps.id, args.repId));
      const rep = repRows[0];
      if (!rep) throw new Error("المندوب غير موجود");
      // رقم العقد الجديد س-{حرف المندوب}/{سنة هجرية}/{تسلسل}، مع إعادة
      // المحاولة حتى 3 مرات عند تعارض الرقم الفريد.
      // عنوان العقد (ملاحظة 2): إن لم يُدخل عنوان يُركَّب من المدينة والحي والشارع.
      // v001.004: حقول العنوان هنا هي حقول الفرع بعد ملء الفارغ منها.
      const title =
        args.title.trim().length > 0
          ? args.title
          : composeAddress([branchCity, branchDistrict, branchStreet]);
      let inserted: { id: number }[] | undefined;
      let serial = "";
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        serial = await nextRepSerial(db, rep.id, rep.letter);
        try {
          inserted = await db
            .insert(schema.contracts)
            .values({
              serial,
              quotationId: args.quotationId,
              projectId: quotation.projectId,
              repId: rep.id,
              type: args.type,
              title,
              city: branchCity,
              district: branchDistrict,
              street: branchStreet,
              crNumber: args.crNumber,
              branchId: args.branchId,
              status: "لم يبدأ",
              autoCreated: false,
              startDateHijri: dates.startDateHijri,
              endDateHijri: dates.endDateHijri,
            })
            .returning({ id: schema.contracts.id });
          lastError = null;
          break;
        } catch (e) {
          lastError = e;
          if (
            e instanceof Error &&
            (e.message.includes("duplicate key") || e.message.includes("unique"))
          ) {
            continue;
          }
          throw e;
        }
      }
      if (lastError) throw lastError;
      const row = inserted?.[0];
      if (!row) throw new Error("تعذّر إنشاء العقد");
      await generateVisitsForContract(db, row.id);
      await audit(db, caller.id, caller.username, "create_contract", `عقد جديد ${serial} لعرض السعر ${quotation.serial}`);
      ctx.invalidateQueries();
      return { id: row.id, serial };
    },
  }),

  updateContractStatus: defineAction({
    description: "Updates a contract's status (ساري / قارب على الانتهاء / لم يبدأ / منتهي / ملغي).",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive(),
      status: z.enum([
        "ساري",
        "قارب على الانتهاء",
        "لم يبدأ",
        "منتهي",
        "ملغي",
        "prepared",
        "signed",
        "cancelled",
      ]),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contracts");
      // القيم القديمة (prepared/signed/cancelled) تُقبل وتُحوَّل إلى العربية.
      const status = mapContractStatus(args.status);
      await db
        .update(schema.contracts)
        .set({ status })
        .where(eq(schema.contracts.id, args.id));
      await audit(db, caller.id, caller.username, "update_contract", `تحديث حالة عقد رقم ${args.id} إلى ${status}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  deleteContract: defineAction({
    description:
      "Deletes a contract only when no work has been done on it (no started visits, no invoice for its quotation, and not an active/expiring contract).",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contracts");
      await ensureVisitsSchema(db);
      const rows = await db
        .select()
        .from(schema.contracts)
        .where(eq(schema.contracts.id, args.id));
      const contract = rows[0];
      if (!contract) throw new Error("العقد غير موجود");
      const status = mapContractStatus(contract.status);
      const visitRows = await db
        .select()
        .from(schema.visits)
        .where(eq(schema.visits.contractId, args.id));
      const workedVisits = visitRows.filter((v) => v.status !== "scheduled");
      let hasInvoice = false;
      if (contract.quotationId) {
        const invoiceRows = await db
          .select()
          .from(schema.invoices)
          .where(eq(schema.invoices.quotationId, contract.quotationId));
        hasInvoice = invoiceRows.length > 0;
      }
      if (
        workedVisits.length > 0 ||
        hasInvoice ||
        status === "ساري" ||
        status === "قارب على الانتهاء"
      ) {
        await audit(
          db,
          caller.id,
          caller.username,
          "delete_contract_denied",
          `محاولة حذف عقد تم العمل عليه ${contract.serial}`,
        );
        throw new Error("لا يمكن حذف عقد تم العمل عليه");
      }
      await db.delete(schema.visits).where(eq(schema.visits.contractId, args.id));
      await db.delete(schema.contracts).where(eq(schema.contracts.id, args.id));
      await audit(db, caller.id, caller.username, "delete_contract", `حذف عقد ${contract.serial}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  updateContractDates: defineAction({
    description:
      "Updates a contract's Hijri start/end dates and regenerates its scheduled (not yet started) visits.",
    request: z.object({
      token: tokenField,
      contractId: z.number().int().positive(),
      startDateHijri: z.string().max(20),
      endDateHijri: z.string().max(20),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contracts");
      await ensureVisitsSchema(db);
      const rows = await db
        .select()
        .from(schema.contracts)
        .where(eq(schema.contracts.id, args.contractId));
      const contract = rows[0];
      if (!contract) throw new Error("العقد غير موجود");
      const dates = validateContractDates(
        args.startDateHijri,
        args.endDateHijri,
        0,
      );
      await db
        .update(schema.contracts)
        .set({
          startDateHijri: dates.startDateHijri,
          endDateHijri: dates.endDateHijri,
        })
        .where(eq(schema.contracts.id, args.contractId));
      await generateVisitsForContract(db, args.contractId);
      await audit(
        db,
        caller.id,
        caller.username,
        "update_contract_dates",
        `تحديث تواريخ العقد ${contract.serial} إلى ${dates.startDateHijri} – ${dates.endDateHijri}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- monthly visits
  listVisits: defineAction({
    description:
      "Lists monthly visits with contract, project, client and technician details; technicians see only their own visits.",
    request: z.object({ token: tokenField }),
    response: z.object({
      visits: z.array(
        z.object({
          id: z.number(),
          contractId: z.number(),
          contractSerial: z.string(),
          contractType: z.string(),
          clientName: z.string(),
          projectSerial: z.string(),
          visitNo: z.number(),
          scheduledDateHijri: z.string(),
          scheduledDateGregorian: z.string(),
          status: z.string(),
          isDue: z.boolean(),
          technicianId: z.number().nullable(),
          technicianName: z.string(),
          assignmentId: z.number().nullable(),
          acceptedAt: z.string().nullable(),
          acceptedName: z.string(),
          notes: z.string(),
          quotationId: z.number().nullable(),
          quotationSerial: z.string(),
          hasSurvey: z.boolean(),
          surveyStatus: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits"]);
      await ensureVisitsSchema(db);
      await ensureVisitSurveySchema(db);
      const visitRows = await db.select().from(schema.visits);
      const surveyRows = await db.select().from(schema.visitSurveys);
      const surveyByVisitId = new Map(surveyRows.map((s) => [s.visitId, s]));
      const contractRows = await db.select().from(schema.contracts);
      const quoteRows = await db.select().from(schema.quotations);
      const projectRows = await db.select().from(schema.projects);
      const clientRows = await db.select().from(schema.clients);
      const userRows = await db.select().from(schema.users);
      const assignmentRows = await db.select().from(schema.assignments);
      const contractById = new Map(contractRows.map((c) => [c.id, c]));
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const userById = new Map(userRows.map((u) => [u.id, u]));
      const assignmentById = new Map(assignmentRows.map((a) => [a.id, a]));
      const isTechnician = caller.role === "technician";
      const today = new Date();
      const mapped = visitRows
        .filter((v) => !isTechnician || v.technicianId === caller.id)
        .map((v) => {
          const contract = contractById.get(v.contractId);
          const quote = contract?.quotationId
            ? quoteById.get(contract.quotationId)
            : undefined;
          const project =
            (contract?.projectId ? projectById.get(contract.projectId) : undefined) ??
            (quote ? projectById.get(quote.projectId) : undefined);
          const client = project ? clientById.get(project.clientId) : undefined;
          const visitQuote = v.quotationId ? quoteById.get(v.quotationId) : undefined;
          const assignment = v.assignmentId
            ? assignmentById.get(v.assignmentId)
            : undefined;
          const due =
            v.status === "scheduled" && isVisitDue(v.scheduledDateGregorian, today);
          const survey = surveyByVisitId.get(v.id);
          return {
            id: v.id,
            contractId: v.contractId,
            contractSerial: contract?.serial ?? "—",
            contractType: contract?.type ?? "",
            clientName: client?.name ?? "—",
            projectSerial: project?.serial ?? "",
            visitNo: v.visitNo,
            scheduledDateHijri: v.scheduledDateHijri,
            scheduledDateGregorian: v.scheduledDateGregorian,
            status: v.status,
            isDue: due,
            technicianId: v.technicianId ?? null,
            technicianName: v.technicianId
              ? (userById.get(v.technicianId)?.fullName ?? "—")
              : "",
            assignmentId: v.assignmentId ?? null,
            acceptedAt: assignment?.acceptedAt
              ? assignment.acceptedAt.toISOString()
              : null,
            acceptedName: assignment?.acceptedName ?? "",
            notes: v.notes,
            quotationId: v.quotationId ?? null,
            quotationSerial: visitQuote?.serial ?? "",
            hasSurvey: !!survey,
            surveyStatus: survey?.status ?? "",
            createdAt: v.createdAt.toISOString(),
            _dueSort: due ? 0 : 1,
          };
        })
        .sort(
          (a, b) =>
            a._dueSort - b._dueSort ||
            (a.scheduledDateGregorian < b.scheduledDateGregorian
              ? -1
              : a.scheduledDateGregorian > b.scheduledDateGregorian
                ? 1
                : a.id - b.id),
        );
      return {
        visits: mapped.map(({ _dueSort: _d, ...v }) => v),
      };
    },
  }),

  notifySecretariat: defineAction({
    description:
      "Notifies the secretariat that a monthly visit is due so they can alert projects management.",
    request: z.object({ token: tokenField, visitId: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits"]);
      const visit = await getVisitOrThrow(db, args.visitId);
      if (visit.status !== "scheduled") {
        throw new Error("هذه الزيارة أُشعر بها مسبقًا");
      }
      if (!isVisitDue(visit.scheduledDateGregorian)) {
        throw new Error("الزيارة لم يحن موعدها بعد");
      }
      await db
        .update(schema.visits)
        .set({ status: "notified_secretariat", notifiedSecretariatAt: new Date() })
        .where(eq(schema.visits.id, args.visitId));
      const { contract, client } = await getVisitContext(db, visit);
      await notifyRoleUsers(
        db,
        "secretariat",
        "زيارة مستحقة تحتاج إشعارًا",
        `الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""} — العميل: ${client?.name ?? "—"} — التاريخ الهجري: ${visit.scheduledDateHijri} — أخبروا إدارة المشاريع لتعيين فني`,
        caller.id,
      );
      await audit(
        db,
        caller.id,
        caller.username,
        "notify_secretariat",
        `إشعار السكرتارية بزيارة مستحقة للعقد ${contract?.serial ?? ""} — زيارة رقم ${visit.visitNo}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  notifyProjectsManagement: defineAction({
    description:
      "The secretariat notifies projects management that a visit needs a technician assigned.",
    request: z.object({ token: tokenField, visitId: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits"]);
      if (caller.role !== "secretariat" && caller.role !== "admin") {
        throw new Error("إشعار إدارة المشاريع يكون من السكرتارية");
      }
      const visit = await getVisitOrThrow(db, args.visitId);
      if (visit.status !== "notified_secretariat") {
        throw new Error("يجب إشعار السكرتارية بالزيارة أولًا");
      }
      await db
        .update(schema.visits)
        .set({ status: "notified_pm", notifiedPmAt: new Date() })
        .where(eq(schema.visits.id, args.visitId));
      const { contract, client } = await getVisitContext(db, visit);
      await notifyRoleUsers(
        db,
        "projects_manager",
        "زيارة تحتاج إسناد فني",
        `الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""} — العميل: ${client?.name ?? "—"} — التاريخ الهجري: ${visit.scheduledDateHijri} — عيّنوا فنيًا للزيارة`,
        caller.id,
      );
      await audit(
        db,
        caller.id,
        caller.username,
        "notify_pm",
        `إشعار إدارة المشاريع بزيارة تحتاج إسنادًا للعقد ${contract?.serial ?? ""} — زيارة رقم ${visit.visitNo}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  assignVisitTechnician: defineAction({
    description:
      "Projects management assigns a technician to a notified visit; the technician is notified in-system.",
    request: z.object({
      token: tokenField,
      visitId: z.number().int().positive(),
      technicianId: z.number().int().positive(),
    }),
    response: z.object({ assignmentId: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      const visit = await getVisitOrThrow(db, args.visitId);
      if (visit.status !== "notified_pm" && visit.status !== "rejected") {
        throw new Error("إسناد الزيارة يكون بعد إشعار إدارة المشاريع بها");
      }
      const techRows = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, args.technicianId));
      const tech = techRows[0];
      if (!tech || !tech.active || !permsOf(tech).includes("my_tasks")) {
        throw new Error("الفني المحدد غير موجود أو غير مفعّل");
      }
      const { contract, project, client } = await getVisitContext(db, visit);
      if (!project) throw new Error("العقد بلا مشروع مسند");
      const inserted = await db
        .insert(schema.assignments)
        .values({ projectId: project.id, technicianId: args.technicianId })
        .returning({ id: schema.assignments.id });
      const assignment = inserted[0];
      if (!assignment) throw new Error("تعذّر إسناد الزيارة");
      await db
        .update(schema.visits)
        .set({
          technicianId: args.technicianId,
          assignmentId: assignment.id,
          status: "assigned",
        })
        .where(eq(schema.visits.id, args.visitId));
      await notifyUsers(
        db,
        [args.technicianId],
        "مهمة زيارة جديدة",
        `زيارة شهرية — العقد ${contract?.serial ?? ""} (${contract?.type ?? ""}) — العميل: ${client?.name ?? "—"} (${client?.phone ?? ""}) — العنوان: ${project.address || client?.address || ""} — التاريخ الهجري: ${visit.scheduledDateHijri}`,
      );
      await audit(
        db,
        caller.id,
        caller.username,
        "assign_visit",
        `إسناد الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""} إلى الفني ${tech.fullName}`,
      );
      ctx.invalidateQueries();
      return { assignmentId: assignment.id };
    },
  }),

  acceptVisitTask: defineAction({
    description:
      "The assigned technician accepts a visit task with their own login; the linked assignment is marked accepted too.",
    request: z.object({ token: tokenField, visitId: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits", "my_tasks"]);
      const visit = await getVisitOrThrow(db, args.visitId);
      if (visit.status !== "assigned" || visit.technicianId !== caller.id) {
        throw new Error("اعتماد مهمة الزيارة يكون من الفني المسندة إليه فقط");
      }
      await db
        .update(schema.visits)
        .set({ status: "accepted" })
        .where(eq(schema.visits.id, args.visitId));
      if (visit.assignmentId) {
        await db
          .update(schema.assignments)
          .set({ acceptedAt: new Date(), acceptedName: caller.fullName })
          .where(eq(schema.assignments.id, visit.assignmentId));
      }
      const { contract } = await getVisitContext(db, visit);
      await notifyRoleUsers(
        db,
        "projects_manager",
        "اعتمد الفني مهمة الزيارة",
        `اعتمد ${caller.fullName} مهمة الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""}`,
        caller.id,
      );
      await audit(
        db,
        caller.id,
        caller.username,
        "accept_visit",
        `اعتماد مهمة الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  rejectVisitTask: defineAction({
    description:
      "The assigned technician rejects a visit task with a reason; projects management is notified so they can reassign it.",
    request: z.object({
      token: tokenField,
      visitId: z.number().int().positive(),
      reason: z.string().max(500).default(""),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits", "my_tasks"]);
      const visit = await getVisitOrThrow(db, args.visitId);
      if (visit.status !== "assigned" || visit.technicianId !== caller.id) {
        throw new Error("اعتماد مهمة الزيارة يكون من الفني المسندة إليه فقط");
      }
      const reason = args.reason.trim().slice(0, 500);
      await db
        .update(schema.visits)
        .set({
          status: "rejected",
          notes: reason ? `رفض الفني: ${reason}` : visit.notes,
        })
        .where(eq(schema.visits.id, args.visitId));
      const { contract } = await getVisitContext(db, visit);
      await notifyRoleUsers(
        db,
        "projects_manager",
        "رفض الفني مهمة الزيارة",
        `رفض ${caller.fullName} مهمة الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""}${reason ? ` — السبب: ${reason}` : ""} — أعيدوا إسنادها لفني آخر`,
        caller.id,
      );
      await audit(
        db,
        caller.id,
        caller.username,
        "reject_visit",
        `رفض مهمة الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""}${reason ? ` — ${reason}` : ""}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  recordVisitNotes: defineAction({
    description:
      "Records the technician's notes after an accepted visit and notifies projects management so they can start a quotation.",
    request: z.object({
      token: tokenField,
      visitId: z.number().int().positive(),
      notes: z.string().trim().min(1).max(2000),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits", "my_tasks"]);
      const visit = await getVisitOrThrow(db, args.visitId);
      const isAssignedTech = visit.technicianId === caller.id;
      const canManage =
        caller.role === "admin" || permsOf(caller).includes("projects");
      if (!isAssignedTech && !canManage) {
        throw new Error("تسجيل ملاحظات الزيارة يكون من الفني المسندة إليه أو مدير المشاريع");
      }
      if (visit.status !== "accepted") {
        throw new Error("تسجيل الملاحظات يكون بعد اعتماد الفني مهمة الزيارة");
      }
      await db
        .update(schema.visits)
        .set({ status: "done", notes: args.notes })
        .where(eq(schema.visits.id, args.visitId));
      const { contract, client } = await getVisitContext(db, visit);
      await notifyRoleUsers(
        db,
        "projects_manager",
        "ملاحظات زيارة — جاهزة لعرض سعر",
        `الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""} — العميل: ${client?.name ?? "—"} — الملاحظات: ${args.notes}`,
        caller.id,
      );
      await audit(
        db,
        caller.id,
        caller.username,
        "record_visit_notes",
        `تسجيل ملاحظات الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  submitVisitSurvey: defineAction({
    description:
      "The assigned technician submits the 19-item site-visit survey (with optional photos/videos) after accepting the visit; the visit is marked done and projects management is notified to review it.",
    request: z.object({
      token: tokenField,
      visitId: z.number().int().positive(),
      items: z.array(
        z.object({
          itemKey: z.string(),
          choice: visitSurveyChoiceEnum,
          note: z.string().max(500).default(""),
        }),
      ),
      media: z
        .array(
          z.object({
            kind: z.enum(["photo", "video"]),
            fileName: z.string().max(200).default(""),
            mimeType: z.string().max(100).default(""),
            dataBase64: z.string().min(1).max(30_000_000),
          }),
        )
        .default([]),
    }),
    response: z.object({ surveyId: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits", "my_tasks"]);
      await ensureVisitSurveySchema(db);
      const visit = await getVisitOrThrow(db, args.visitId);
      const isAssignedTech = visit.technicianId === caller.id;
      const canManage =
        caller.role === "admin" || permsOf(caller).includes("projects");
      if (!isAssignedTech && !canManage) {
        throw new Error("تعبئة الاستبيان تكون من الفني المسندة إليه أو مدير المشاريع");
      }
      if (visit.status !== "accepted") {
        throw new Error("تعبئة الاستبيان تكون بعد اعتماد الفني مهمة الزيارة");
      }
      const existing = await db
        .select()
        .from(schema.visitSurveys)
        .where(eq(schema.visitSurveys.visitId, args.visitId));
      if (existing[0]) {
        throw new Error("أُرسل استبيان لهذه الزيارة مسبقًا");
      }
      const expectedKeys = VISIT_SURVEY_ITEMS.map((i) => i.key);
      const givenKeys = args.items.map((i) => i.itemKey);
      if (
        givenKeys.length !== expectedKeys.length ||
        new Set(givenKeys).size !== expectedKeys.length ||
        !expectedKeys.every((k) => givenKeys.includes(k))
      ) {
        throw new Error("الاستبيان غير مكتمل — أجب عن كل البنود");
      }
      const itemByKey = new Map(VISIT_SURVEY_ITEMS.map((i) => [i.key, i]));
      for (const item of args.items) {
        if (item.choice === "note" && !item.note.trim()) {
          throw new Error("اكتب الملاحظة للبند");
        }
      }
      if (args.media.length > 10) {
        throw new Error("عدد الملفات المرفقة يتجاوز 10");
      }
      for (const m of args.media) {
        const bytes = Buffer.from(m.dataBase64, "base64");
        if (bytes.length === 0) throw new Error("الملف فارغ");
        if (bytes.length > 20 * 1024 * 1024) {
          throw new Error("حجم الملف يتجاوز 20 ميجابايت");
        }
      }
      const noteItems = args.items.filter((i) => i.choice === "note");
      const noteCount = noteItems.length;
      const inserted = await db
        .insert(schema.visitSurveys)
        .values({
          visitId: args.visitId,
          contractId: visit.contractId,
          technicianId: caller.id,
          status: "submitted",
        })
        .returning({ id: schema.visitSurveys.id });
      const survey = inserted[0];
      if (!survey) throw new Error("تعذّر حفظ الاستبيان");
      for (const item of args.items) {
        const def = itemByKey.get(item.itemKey)!;
        await db.insert(schema.visitSurveyItems).values({
          surveyId: survey.id,
          itemKey: def.key,
          itemLabel: def.label,
          itemGroup: def.group,
          sortOrder: def.order,
          choice: item.choice,
          note: item.note,
        });
      }
      for (const m of args.media) {
        const blobKey = `data:${m.mimeType || (m.kind === "photo" ? "image/jpeg" : "video/mp4")};base64,${m.dataBase64}`;
        await db.insert(schema.visitSurveyMedia).values({
          surveyId: survey.id,
          blobKey,
          kind: m.kind,
          fileName: m.fileName,
          mimeType: m.mimeType,
          uploadedBy: caller.id,
          uploadedByName: caller.fullName,
        });
      }
      const summary =
        noteCount > 0
          ? (
              `استبيان الزيارة — ${noteCount} ملاحظة: ` +
              noteItems
                .map((i) => `${itemByKey.get(i.itemKey)!.label}: ${i.note}`)
                .join("; ")
            ).slice(0, 2000)
          : "استبيان الزيارة — لا توجد ملاحظات";
      await db
        .update(schema.visits)
        .set({ status: "done", notes: summary })
        .where(eq(schema.visits.id, args.visitId));
      const { contract, client } = await getVisitContext(db, visit);
      await notifyRoleUsers(
        db,
        "projects_manager",
        "استبيان زيارة — جاهز للمراجعة",
        `الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""} — العميل: ${client?.name ?? "—"} — الفني: ${caller.fullName} — ${noteCount} ملاحظة`,
        caller.id,
      );
      await audit(
        db,
        caller.id,
        caller.username,
        "submit_visit_survey",
        `إرسال استبيان الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""} — ${noteCount} ملاحظة`,
      );
      ctx.invalidateQueries();
      return { surveyId: survey.id };
    },
  }),

  getVisitSurvey: defineAction({
    description:
      "Returns one visit's submitted survey with its 19 items and attached media.",
    request: z.object({ token: tokenField, visitId: z.number().int().positive() }),
    response: z.object({
      survey: z.object({
        id: z.number(),
        visitId: z.number(),
        contractId: z.number(),
        contractSerial: z.string(),
        clientName: z.string(),
        visitNo: z.number(),
        technicianId: z.number(),
        technicianName: z.string(),
        status: z.string(),
        submittedAt: z.string(),
        reviewedAt: z.string().nullable(),
        reviewedByName: z.string(),
        reviewNote: z.string(),
      }),
      items: z.array(
        z.object({
          itemKey: z.string(),
          itemLabel: z.string(),
          itemGroup: z.string(),
          sortOrder: z.number(),
          choice: z.string(),
          note: z.string(),
        }),
      ),
      media: z.array(
        z.object({
          id: z.number(),
          kind: z.string(),
          fileName: z.string(),
          mimeType: z.string(),
          url: z.string(),
          uploadedByName: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "visit_survey");
      await ensureVisitSurveySchema(db);
      const visit = await getVisitOrThrow(db, args.visitId);
      if (caller.role === "technician" && visit.technicianId !== caller.id) {
        throw new Error("يمكنك عرض استبيان زياراتك فقط");
      }
      const surveyRows = await db
        .select()
        .from(schema.visitSurveys)
        .where(eq(schema.visitSurveys.visitId, args.visitId));
      const survey = surveyRows[0];
      if (!survey) throw new Error("لا يوجد استبيان لهذه الزيارة");
      const { contract, client } = await getVisitContext(db, visit);
      const userRows = await db.select().from(schema.users);
      const userById = new Map(userRows.map((u) => [u.id, u]));
      const itemRows = await db
        .select()
        .from(schema.visitSurveyItems)
        .where(eq(schema.visitSurveyItems.surveyId, survey.id))
        .orderBy(asc(schema.visitSurveyItems.sortOrder));
      const mediaRows = await db
        .select()
        .from(schema.visitSurveyMedia)
        .where(eq(schema.visitSurveyMedia.surveyId, survey.id))
        .orderBy(asc(schema.visitSurveyMedia.id));
      return {
        survey: {
          id: survey.id,
          visitId: survey.visitId,
          contractId: survey.contractId,
          contractSerial: contract?.serial ?? "—",
          clientName: client?.name ?? "—",
          visitNo: visit.visitNo,
          technicianId: survey.technicianId,
          technicianName: userById.get(survey.technicianId)?.fullName ?? "—",
          status: survey.status,
          submittedAt: survey.submittedAt.toISOString(),
          reviewedAt: survey.reviewedAt ? survey.reviewedAt.toISOString() : null,
          reviewedByName: survey.reviewedBy
            ? (userById.get(survey.reviewedBy)?.fullName ?? "")
            : "",
          reviewNote: survey.reviewNote,
        },
        items: itemRows.map((i) => ({
          itemKey: i.itemKey,
          itemLabel: i.itemLabel,
          itemGroup: i.itemGroup,
          sortOrder: i.sortOrder,
          choice: i.choice,
          note: i.note,
        })),
        media: mediaRows.map((m) => ({
          id: m.id,
          kind: m.kind,
          fileName: m.fileName,
          mimeType: m.mimeType,
          url: m.blobKey,
          uploadedByName: m.uploadedByName,
        })),
      };
    },
  }),

  listVisitSurveys: defineAction({
    description:
      "Lists submitted visit surveys for review; technicians see only their own surveys.",
    request: z.object({
      token: tokenField,
      status: z.enum(["all", "submitted", "reviewed"]).default("all"),
    }),
    response: z.object({
      surveys: z.array(
        z.object({
          id: z.number(),
          visitId: z.number(),
          contractId: z.number(),
          contractSerial: z.string(),
          contractType: z.string(),
          clientName: z.string(),
          visitNo: z.number(),
          technicianId: z.number(),
          technicianName: z.string(),
          status: z.string(),
          noteCount: z.number(),
          mediaCount: z.number(),
          submittedAt: z.string(),
          reviewedAt: z.string().nullable(),
          reviewedByName: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "visit_survey");
      await ensureVisitSurveySchema(db);
      const surveyRows = await db
        .select()
        .from(schema.visitSurveys)
        .orderBy(desc(schema.visitSurveys.id));
      const itemRows = await db.select().from(schema.visitSurveyItems);
      const mediaRows = await db.select().from(schema.visitSurveyMedia);
      const visitRows = await db.select().from(schema.visits);
      const contractRows = await db.select().from(schema.contracts);
      const quoteRows = await db.select().from(schema.quotations);
      const projectRows = await db.select().from(schema.projects);
      const clientRows = await db.select().from(schema.clients);
      const userRows = await db.select().from(schema.users);
      const visitById = new Map(visitRows.map((v) => [v.id, v]));
      const contractById = new Map(contractRows.map((c) => [c.id, c]));
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const userById = new Map(userRows.map((u) => [u.id, u]));
      const noteCountBySurvey = new Map<number, number>();
      for (const i of itemRows) {
        if (i.choice === "note") {
          noteCountBySurvey.set(i.surveyId, (noteCountBySurvey.get(i.surveyId) ?? 0) + 1);
        }
      }
      const mediaCountBySurvey = new Map<number, number>();
      for (const m of mediaRows) {
        mediaCountBySurvey.set(m.surveyId, (mediaCountBySurvey.get(m.surveyId) ?? 0) + 1);
      }
      const isTechnician = caller.role === "technician";
      const surveys = surveyRows
        .filter((s) => !isTechnician || s.technicianId === caller.id)
        .filter((s) => args.status === "all" || s.status === args.status)
        .map((s) => {
          const visit = visitById.get(s.visitId);
          const contract = contractById.get(s.contractId);
          const quote = contract?.quotationId
            ? quoteById.get(contract.quotationId)
            : undefined;
          const project =
            (contract?.projectId ? projectById.get(contract.projectId) : undefined) ??
            (quote ? projectById.get(quote.projectId) : undefined);
          const client = project ? clientById.get(project.clientId) : undefined;
          return {
            id: s.id,
            visitId: s.visitId,
            contractId: s.contractId,
            contractSerial: contract?.serial ?? "—",
            contractType: contract?.type ?? "",
            clientName: client?.name ?? "—",
            visitNo: visit?.visitNo ?? 0,
            technicianId: s.technicianId,
            technicianName: userById.get(s.technicianId)?.fullName ?? "—",
            status: s.status,
            noteCount: noteCountBySurvey.get(s.id) ?? 0,
            mediaCount: mediaCountBySurvey.get(s.id) ?? 0,
            submittedAt: s.submittedAt.toISOString(),
            reviewedAt: s.reviewedAt ? s.reviewedAt.toISOString() : null,
            reviewedByName: s.reviewedBy
              ? (userById.get(s.reviewedBy)?.fullName ?? "")
              : "",
          };
        });
      return { surveys };
    },
  }),

  reviewVisitSurvey: defineAction({
    description:
      "Projects management reviews a submitted visit survey, marking it reviewed with an optional note.",
    request: z.object({
      token: tokenField,
      surveyId: z.number().int().positive(),
      reviewNote: z.string().max(500).default(""),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "visit_survey");
      await ensureVisitSurveySchema(db);
      if (caller.role === "technician") {
        throw new Error("مراجعة الاستبيان من صلاحيات إدارة المشاريع");
      }
      const rows = await db
        .select()
        .from(schema.visitSurveys)
        .where(eq(schema.visitSurveys.id, args.surveyId));
      const survey = rows[0];
      if (!survey) throw new Error("الاستبيان غير موجود");
      if (survey.status !== "submitted") {
        throw new Error("هذا الاستبيان رُوجع مسبقًا");
      }
      await db
        .update(schema.visitSurveys)
        .set({
          status: "reviewed",
          reviewedAt: new Date(),
          reviewedBy: caller.id,
          reviewNote: args.reviewNote,
        })
        .where(eq(schema.visitSurveys.id, args.surveyId));
      await audit(
        db,
        caller.id,
        caller.username,
        "review_visit_survey",
        `مراجعة استبيان الزيارة رقم ${args.surveyId}${args.reviewNote ? ` — ${args.reviewNote}` : ""}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  createQuotationFromVisit: defineAction({
    description:
      "Creates a draft quotation from a completed visit's notes, linked to the visit.",
    request: z.object({ token: tokenField, visitId: z.number().int().positive() }),
    response: z.object({ quotationId: z.number(), serial: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["quotations"]);
      const visit = await getVisitOrThrow(db, args.visitId);
      if (visit.status !== "done") {
        throw new Error("إنشاء عرض السعر يكون بعد إتمام الزيارة وتسجيل ملاحظاتها");
      }
      if (visit.quotationId) {
        throw new Error("أُنشئ عرض سعر لهذه الزيارة مسبقًا");
      }
      const { contract, project, client } = await getVisitContext(db, visit);
      if (!project) throw new Error("العقد بلا مشروع مسند");
      await ensureQuotationKindSchema(db);
      await ensureQuotationOriginSchema(db);
      const serial = await nextSerial(db, "Q", "Q", async (s) => {
        const used = await db
          .select()
          .from(schema.quotations)
          .where(eq(schema.quotations.serial, s));
        return !!used[0];
      });
      const inserted = await db
        .insert(schema.quotations)
        .values({
          serial,
          revision: "R1",
          projectId: project.id,
          // E-02: عرض الزيارة عرض تشغيلي كامل صراحةً (لا ضمنياً)،
          // ويرث فرع عقد الزيارة إن وُجد.
          kind: "assigned",
          // v001.005 (ق-010): عرض زيارة — مستثنى من حارس العرض
          // الواحد ومن قفل المشروع المشتق (المشروع مقفل أصلاً بعرضه).
          origin: "visit",
          branchId: contract?.branchId ?? null,
          status: "draft",
          taxRate: 15,
          subtotal: 0,
          maintenanceIncluded: false,
          maintenanceType: "",
          maintenanceAmount: 0,
          maintenanceMonths: 0,
          taxAmount: 0,
          total: 0,
          clientNote: visit.notes,
          createdBy: caller.id,
        })
        .returning({ id: schema.quotations.id });
      const row = inserted[0];
      if (!row) throw new Error("تعذّر إنشاء عرض السعر");
      await db
        .update(schema.visits)
        .set({ quotationId: row.id })
        .where(eq(schema.visits.id, args.visitId));
      await audit(
        db,
        caller.id,
        caller.username,
        "create_quotation_from_visit",
        `عرض سعر ${serial} من الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""} — العميل: ${client?.name ?? "—"}`,
      );
      ctx.invalidateQueries();
      return { quotationId: row.id, serial };
    },
  }),

  deleteVisit: defineAction({
    description:
      "Deletes a monthly visit that no work has started on; visits already in progress cannot be deleted.",
    request: z.object({ token: tokenField, visitId: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits"]);
      const visit = await getVisitOrThrow(db, args.visitId);
      if (visit.status !== "scheduled") {
        await audit(
          db,
          caller.id,
          caller.username,
          "delete_visit_denied",
          `محاولة حذف زيارة بدأ العمل عليها — زيارة رقم ${visit.visitNo} (حالة ${visit.status})`,
        );
        throw new Error("لا يمكن حذف زيارة بدأ العمل عليها");
      }
      await db.delete(schema.visits).where(eq(schema.visits.id, args.visitId));
      await audit(
        db,
        caller.id,
        caller.username,
        "delete_visit",
        `حذف الزيارة رقم ${visit.visitNo} للعقد ${visit.contractId}`,
      );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- finance approval & payments
  approveFinancial: defineAction({
    description:
      "Financially approves a quotation once all its materials are fully disbursed; the net total becomes a debt on the client.",
    request: z.object({ token: tokenField, quotationId: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "finance_approval");
      await ensureQuotationKindSchema(db);
      await ensureBranchesSchema(db);
      const quoteRows = await db
        .select()
        .from(schema.quotations)
        .where(eq(schema.quotations.id, args.quotationId));
      const quotation = quoteRows[0];
      if (!quotation) throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "gm_approved") {
        throw new Error("الاعتماد المالي يكون بعد تعميد المدير العام");
      }
      // ق-ر02 (محظور بلا مساس — اتحاد A+C): العرض المبدئي يُعمَّد
      // الآن لصرف المواد فقط، لكنه لا يُعتمد مالياً ولا تُصدر له
      // فاتورة ولا قيود يومية — الفاتورة من العرض المسند الوحيد
      // للمشروع. (التعليق القديم «التعميد محظور عليه» صار باطلاً
      // بالقرار الجديد.)
      if ((quotation.kind ?? "assigned") === "preliminary") {
        throw new Error("العرض المبدئي لا يُعتمد ماليًا ولا تُصدر له فاتورة — الفاتورة من العرض المسند الوحيد للمشروع");
      }
      // v001.005 (ق-009/F-01): لا اعتماد مالي لعرض بلا بنود — كان
      // فحص اكتمال الصرف يمرّ فراغياً فيُصدر فاتورة بقيمة صفر.
      await assertQuotationNotEmpty(db, args.quotationId);
      const lines = await db
        .select()
        .from(schema.quotationItems)
        .where(eq(schema.quotationItems.quotationId, args.quotationId));
      const disbRows = await db
        .select()
        .from(schema.disbursements)
        .where(eq(schema.disbursements.quotationId, args.quotationId));
      const incomplete = lines.some((l) => {
        const sum = disbRows
          .filter((d) => d.quotationItemId === l.id)
          .reduce((s, d) => s + d.qty, 0);
        return sum < l.qty;
      });
      if (incomplete) {
        throw new Error("لا اعتماد مالي قبل اكتمال صرف جميع المواد");
      }
      await db
        .update(schema.quotations)
        .set({ status: "financially_approved", updatedAt: new Date() })
        .where(eq(schema.quotations.id, args.quotationId));
      // Issue the official invoice INV-0001… and post the double-entry journal:
      // Dr العملاء (total) / Cr إيرادات المشاريع (net) + Cr ضريبة مستحقة (VAT).
      // A maintenance portion is credited to إيرادات عقود الصيانة instead.
      const projectRows = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, quotation.projectId));
      const project = projectRows[0];
      let invoiceSerial = "";
      const existingInvoice = await db
        .select()
        .from(schema.invoices)
        .where(eq(schema.invoices.quotationId, args.quotationId));
      if (!existingInvoice[0] && project) {
        // E-07: لقطة الفرع على الفاتورة (الاسم والعنوان وقت الإصدار) —
        // تعديل الفرع لاحقاً لا يغيّر فاتورة صادرة.
        let branchName = "";
        let branchAddress = "";
        if (quotation.branchId) {
          const bRows = await db
            .select()
            .from(schema.clientBranches)
            .where(eq(schema.clientBranches.id, quotation.branchId));
          if (bRows[0]) {
            branchName = bRows[0].name;
            branchAddress = bRows[0].address;
          }
        }
        invoiceSerial = await nextSerial(db, "INV", "INV", async (s) => {
          const used = await db
            .select()
            .from(schema.invoices)
            .where(eq(schema.invoices.serial, s));
          return !!used[0];
        });
        const insertedInvoice = await db
          .insert(schema.invoices)
          .values({
            serial: invoiceSerial,
            quotationId: args.quotationId,
            projectId: quotation.projectId,
            clientId: project.clientId,
            branchId: quotation.branchId ?? null,
            branchName,
            branchAddress,
            subtotal: quotation.subtotal,
            maintenanceAmount: quotation.maintenanceAmount,
            taxRate: quotation.taxRate,
            taxAmount: quotation.taxAmount,
            total: quotation.total,
            createdBy: caller.id,
          })
          .returning({ id: schema.invoices.id });
        const invoiceRow = insertedInvoice[0];
        if (invoiceRow) {
          const netRevenue = round2(quotation.subtotal);
          const maintenanceRevenue = round2(quotation.maintenanceAmount);
          await postJournal(db, {
            dateStr: todayStrServer(),
            description: `فاتورة ${invoiceSerial} — عرض السعر ${quotation.serial} ${quotation.revision}`,
            refType: "invoice",
            refId: invoiceRow.id,
            createdBy: caller.id,
            lines: [
              { accountCode: "12301", debit: quotation.total, credit: 0 },
              { accountCode: "41101001", debit: 0, credit: netRevenue },
              { accountCode: "41201", debit: 0, credit: maintenanceRevenue },
              { accountCode: "22106001", debit: 0, credit: quotation.taxAmount },
            ],
          });
        }
      }
      await audit(db, caller.id, caller.username, "financial_approval", `اعتماد مالي لعرض السعر ${quotation.serial} — سُجّلت مديونية ${quotation.total} على العميل${invoiceSerial ? ` — صدرت الفاتورة ${invoiceSerial} ورُحّلت محاسبيًا` : ""}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  recordPayment: defineAction({
    description:
      "Records a client payment (advance or settlement) reducing the client's debt; a settlement may be linked to an invoice and is posted to the ledger (Dr bank/cash, Cr customers).",
    request: z.object({
      token: tokenField,
      clientId: z.number().int().positive(),
      quotationId: z.number().int().positive().nullable().default(null),
      invoiceId: z.number().int().positive().nullable().default(null),
      amount: z.number().positive(),
      kind: z.enum(["advance", "settlement"]).default("settlement"),
      account: z.enum(["bank", "cash"]).default("bank"),
      note: z.string().max(500).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["finance_approval", "accounts"]);
      await ensureQuotationKindSchema(db);
      const clientRows = await db
        .select()
        .from(schema.clients)
        .where(eq(schema.clients.id, args.clientId));
      if (!clientRows[0]) throw new Error("العميل غير موجود");
      // E-03: أي ربط بعرض مبدئي مرفوض (سداداً كان أو مقدمة) — المبدئي
      // لا مديونية له ولا فاتورة.
      if (args.quotationId) {
        const qRows = await db
          .select()
          .from(schema.quotations)
          .where(eq(schema.quotations.id, args.quotationId));
        const linkedQuote = qRows[0];
        if (!linkedQuote) throw new Error("عرض السعر غير موجود");
        if ((linkedQuote.kind ?? "assigned") === "preliminary") {
          throw new Error("لا تُسجَّل دفعات على عرض سعر مبدئي — الدفعات على فاتورة العرض المسند الوحيد للمشروع");
        }
      }
      // Resolve the linked invoice (explicit, or via the quotation).
      let invoice: typeof schema.invoices.$inferSelect | undefined;
      if (args.invoiceId) {
        const invRows = await db
          .select()
          .from(schema.invoices)
          .where(eq(schema.invoices.id, args.invoiceId));
        invoice = invRows[0];
        if (!invoice) throw new Error("الفاتورة غير موجودة");
        if (invoice.clientId !== args.clientId) {
          throw new Error("الفاتورة لا تخص هذا العميل");
        }
      } else if (args.quotationId) {
        const invRows = await db
          .select()
          .from(schema.invoices)
          .where(eq(schema.invoices.quotationId, args.quotationId));
        invoice = invRows[0];
      }
      // E-03: السداد بلا فاتورة محلولة مرفوض — سقف المتبقي كان يُتجاوز
      // كلياً عند غياب الفاتورة، والقيد كان يرحّل بلا مديونية مقابلة.
      // (الدفعة المقدَّمة advance بلا فاتورة مسموحة كما في التصميم — P-04.)
      if (args.kind === "settlement" && !invoice) {
        throw new Error("لا سداد بلا فاتورة — الدفعة المقدَّمة (advance) هي المسموحة قبل الفوترة");
      }
      if (args.kind === "settlement" && invoice) {
        const linked = await db
          .select()
          .from(schema.payments)
          .where(eq(schema.payments.invoiceId, invoice.id));
        const paidSoFar = linked.reduce((s, p) => s + p.amount, 0);
        if (round2(paidSoFar + args.amount) > round2(invoice.total)) {
          throw new Error(
            `المبلغ يتجاوز المتبقي على الفاتورة ${invoice.serial} (${round2(invoice.total - paidSoFar)})`,
          );
        }
      }
      const inserted = await db
        .insert(schema.payments)
        .values({
          clientId: args.clientId,
          quotationId: args.quotationId,
          invoiceId: invoice?.id ?? null,
          amount: args.amount,
          kind: args.kind,
          note: args.note,
          createdBy: caller.id,
          createdByName: caller.fullName,
        })
        .returning({ id: schema.payments.id });
      const row = inserted[0];
      if (!row) throw new Error("تعذّر تسجيل الدفعة");
      if (args.kind === "settlement") {
        await postJournal(db, {
          dateStr: todayStrServer(),
          description: invoice
            ? `سند قبض — سداد فاتورة ${invoice.serial} — ${clientRows[0].name}`
            : `سند قبض — سداد — ${clientRows[0].name}`,
          refType: "payment",
          refId: row.id,
          createdBy: caller.id,
          lines: [
            {
              accountCode: args.account === "cash" ? "12101001" : "12201001",
              debit: args.amount,
              credit: 0,
            },
            { accountCode: "12301", debit: 0, credit: args.amount },
          ],
        });
      }
      await audit(db, caller.id, caller.username, "record_payment", `دفعة ${args.kind === "advance" ? "مقدمة" : "سداد"} ${args.amount} من العميل ${clientRows[0].name}${invoice ? ` — فاتورة ${invoice.serial}` : ""}`);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  listPayments: defineAction({
    description: "Lists recorded client payments, optionally for one client.",
    request: z.object({
      token: tokenField,
      clientId: z.number().int().positive().optional(),
    }),
    response: z.object({
      payments: z.array(
        z.object({
          id: z.number(),
          clientId: z.number(),
          clientName: z.string(),
          quotationId: z.number().nullable(),
          quotationSerial: z.string(),
          invoiceId: z.number().nullable(),
          invoiceSerial: z.string(),
          amount: z.number(),
          kind: z.string(),
          note: z.string(),
          createdByName: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["finance_approval", "accounts", "reports"]);
      const rows = await db
        .select()
        .from(schema.payments)
        .orderBy(desc(schema.payments.id));
      const clientRows = await db.select().from(schema.clients);
      const quoteRows = await db.select().from(schema.quotations);
      const invoiceRows = await db.select().from(schema.invoices);
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const invoiceById = new Map(invoiceRows.map((i) => [i.id, i]));
      return {
        payments: rows
          .filter((p) => !args.clientId || p.clientId === args.clientId)
          .map((p) => ({
            id: p.id,
            clientId: p.clientId,
            clientName: clientById.get(p.clientId)?.name ?? "—",
            quotationId: p.quotationId,
            quotationSerial: p.quotationId
              ? (quoteById.get(p.quotationId)?.serial ?? "")
              : "",
            invoiceId: p.invoiceId,
            invoiceSerial: p.invoiceId
              ? (invoiceById.get(p.invoiceId)?.serial ?? "")
              : "",
            amount: p.amount,
            kind: p.kind,
            note: p.note,
            createdByName: p.createdByName,
            createdAt: p.createdAt.toISOString(),
          })),
      };
    },
  }),

  deletePayment: defineAction({
    description:
      "Deletes a payment recorded in error; its ledger journal is reversed so the trial balance stays balanced.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["finance_approval", "accounts"]);
      const rows = await db
        .select()
        .from(schema.payments)
        .where(eq(schema.payments.id, args.id));
      const payment = rows[0];
      if (payment && payment.kind === "settlement") {
        // Reverse the original posting: swap debit/credit on its journal lines.
        const original = await db
          .select()
          .from(schema.journalEntries)
          .where(
            and(
              eq(schema.journalEntries.refType, "payment"),
              eq(schema.journalEntries.refId, payment.id),
            ),
          );
        for (const line of original) {
          await db.insert(schema.journalEntries).values({
            entryDate: todayStrServer(),
            description: `عكس قيد — حذف دفعة رقم ${payment.id}`,
            accountCode: line.accountCode,
            accountName: line.accountName,
            debit: line.credit,
            credit: line.debit,
            refType: "payment_reversal",
            refId: payment.id,
            createdBy: caller.id,
          });
        }
      }
      await db.delete(schema.payments).where(eq(schema.payments.id, args.id));
      await audit(db, caller.id, caller.username, "delete_payment", `حذف دفعة رقم ${args.id}${payment?.kind === "settlement" ? " — عُكس قيدها المحاسبي" : ""}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- accounts dashboard
  getAccountsSummary: defineAction({
    description:
      "Financial dashboard: bank/cash balances, income, expenses, net, monthly performance, expense distribution, recent entries and total client debts.",
    request: z.object({ token: tokenField }),
    response: z.object({
      bankBalance: z.number(),
      cashBalance: z.number(),
      totalIncome: z.number(),
      totalExpense: z.number(),
      netProfit: z.number(),
      collections: z.number(),
      totalDebts: z.number(),
      monthly: z.array(
        z.object({ month: z.string(), income: z.number(), expense: z.number() }),
      ),
      expenseBreakdown: z.array(
        z.object({ name: z.string(), value: z.number() }),
      ),
      recent: z.array(
        z.object({
          id: z.number(),
          kind: z.string(),
          account: z.string(),
          amount: z.number(),
          description: z.string(),
          entryDate: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "accounts");
      const settingsRows = await db
        .select()
        .from(schema.settings)
        .where(eq(schema.settings.id, 1));
      const s = settingsRows[0];
      const entries = await db.select().from(schema.financeEntries);
      const paymentRows = await db.select().from(schema.payments);
      const sum = (
        list: typeof entries,
        kind: string,
        account?: string,
      ) =>
        round2(
          list
            .filter((e) => e.kind === kind && (!account || e.account === account))
            .reduce((t, e) => t + e.amount, 0),
        );
      const collections = round2(paymentRows.reduce((t, p) => t + p.amount, 0));
      const bankBalance = round2(
        (s?.openingBank ?? 0) + sum(entries, "income", "bank") - sum(entries, "expense", "bank"),
      );
      const cashBalance = round2(
        (s?.openingCash ?? 0) +
          sum(entries, "income", "cash") -
          sum(entries, "expense", "cash") +
          collections,
      );
      const totalIncome = round2(sum(entries, "income") + collections);
      const totalExpense = sum(entries, "expense");
      // Monthly performance for the last 6 months (entries + collections as income).
      const monthlyMap = new Map<string, { income: number; expense: number }>();
      const now = new Date();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        monthlyMap.set(key, { income: 0, expense: 0 });
      }
      for (const e of entries) {
        const key = e.entryDate.slice(0, 7);
        const bucket = monthlyMap.get(key);
        if (!bucket) continue;
        if (e.kind === "income") bucket.income += e.amount;
        else bucket.expense += e.amount;
      }
      for (const p of paymentRows) {
        const key = p.createdAt.toISOString().slice(0, 7);
        const bucket = monthlyMap.get(key);
        if (bucket) bucket.income += p.amount;
      }
      const byDesc = new Map<string, number>();
      for (const e of entries.filter((x) => x.kind === "expense")) {
        const key = e.description.trim() || "مصروفات أخرى";
        byDesc.set(key, (byDesc.get(key) ?? 0) + e.amount);
      }
      // Total client debts (same computation as the trial balance).
      const clientRows = await db.select().from(schema.clients);
      const projectRows = await db.select().from(schema.projects);
      const quoteRows = await db
        .select()
        .from(schema.quotations)
        .where(eq(schema.quotations.status, "financially_approved"));
      const returnRows = await db.select().from(schema.materialReturns);
      const quoteItemRows = await db.select().from(schema.quotationItems);
      const projectClient = new Map(projectRows.map((p) => [p.id, p.clientId]));
      const itemById = new Map(quoteItemRows.map((i) => [i.id, i]));
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      let totalDebts = 0;
      for (const c of clientRows) totalDebts += c.openingBalance;
      for (const q of quoteRows) totalDebts += q.total;
      for (const r of returnRows) {
        const item = itemById.get(r.quotationItemId);
        const quote = quoteById.get(r.quotationId);
        if (item && quote) {
          totalDebts -= r.qty * item.unitPrice * (1 + quote.taxRate / 100);
        }
      }
      totalDebts = round2(totalDebts - collections);
      void projectClient;
      const recent = [...entries]
        .sort((a, b) => b.id - a.id)
        .slice(0, 8)
        .map((e) => ({
          id: e.id,
          kind: e.kind,
          account: e.account,
          amount: e.amount,
          description: e.description,
          entryDate: e.entryDate,
        }));
      return {
        bankBalance,
        cashBalance,
        totalIncome,
        totalExpense,
        netProfit: round2(totalIncome - totalExpense),
        collections,
        totalDebts,
        monthly: [...monthlyMap.entries()].map(([month, v]) => ({
          month,
          income: round2(v.income),
          expense: round2(v.expense),
        })),
        expenseBreakdown: [...byDesc.entries()]
          .map(([name, value]) => ({ name, value: round2(value) }))
          .sort((a, b) => b.value - a.value)
          .slice(0, 6),
        recent,
      };
    },
  }),

  // -------------------------------------------------------------- invoices & ledger
  listInvoices: defineAction({
    description:
      "Lists official invoices (INV-0001…) issued at financial approval, with paid/remaining amounts and payment status.",
    request: z.object({ token: tokenField }),
    response: z.object({
      invoices: z.array(
        z.object({
          id: z.number(),
          serial: z.string(),
          quotationId: z.number(),
          quotationSerial: z.string(),
          revision: z.string(),
          projectSerial: z.string(),
          projectType: z.string(),
          clientId: z.number(),
          clientName: z.string(),
          clientPhone: z.string(),
          // E-07: الرقم الضريبي والسجل للعميل الأب + الفرع ولقطة عنوانه.
          clientTaxNumber: z.string(),
          clientCrNumber: z.string(),
          branchId: z.number().nullable(),
          branchName: z.string(),
          branchAddress: z.string(),
          subtotal: z.number(),
          maintenanceAmount: z.number(),
          taxRate: z.number(),
          taxAmount: z.number(),
          total: z.number(),
          paid: z.number(),
          remaining: z.number(),
          status: z.string(),
          createdAt: z.string(),
          items: z.array(
            z.object({
              id: z.number(),
              name: z.string(),
              unit: z.string(),
              qty: z.number(),
              unitPrice: z.number(),
            }),
          ),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["finance_approval", "accounts", "reports"]);
      await ensureBranchesSchema(db);
      const invoiceRows = await db
        .select()
        .from(schema.invoices)
        .orderBy(desc(schema.invoices.id));
      const quoteRows = await db.select().from(schema.quotations);
      const projectRows = await db.select().from(schema.projects);
      const clientRows = await db.select().from(schema.clients);
      const itemRows = await db.select().from(schema.quotationItems);
      const paymentRows = await db.select().from(schema.payments);
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      return {
        invoices: invoiceRows.map((inv) => {
          const quote = quoteById.get(inv.quotationId);
          const project = projectById.get(inv.projectId);
          const client = clientById.get(inv.clientId);
          const paid = round2(
            paymentRows
              .filter((p) => p.invoiceId === inv.id)
              .reduce((s, p) => s + p.amount, 0),
          );
          const remaining = round2(inv.total - paid);
          return {
            id: inv.id,
            serial: inv.serial,
            quotationId: inv.quotationId,
            quotationSerial: quote?.serial ?? "",
            revision: quote?.revision ?? "R1",
            projectSerial: project?.serial ?? "",
            projectType: project?.type ?? "",
            clientId: inv.clientId,
            clientName: client?.name ?? "—",
            clientPhone: client?.phone ?? "",
            clientTaxNumber: client?.taxNumber ?? "",
            clientCrNumber: client?.crNumber ?? "",
            branchId: inv.branchId ?? null,
            branchName: inv.branchName || "",
            branchAddress: inv.branchAddress || "",
            subtotal: inv.subtotal,
            maintenanceAmount: inv.maintenanceAmount,
            taxRate: inv.taxRate,
            taxAmount: inv.taxAmount,
            total: inv.total,
            paid,
            remaining,
            status: remaining <= 0 ? "paid" : paid > 0 ? "partial" : "unpaid",
            createdAt: inv.createdAt.toISOString(),
            items: itemRows
              .filter((i) => i.quotationId === inv.quotationId)
              .map((i) => ({
                id: i.id,
                name: i.name,
                unit: i.unit,
                qty: i.qty,
                unitPrice: i.unitPrice,
              })),
          };
        }),
      };
    },
  }),

  getLedger: defineAction({
    description:
      "Chart of accounts with per-account debit/credit totals (ledger trial balance, balanced when total debit = total credit) plus the latest journal entries.",
    request: z.object({ token: tokenField }),
    response: z.object({
      accounts: z.array(
        z.object({
          code: z.string(),
          name: z.string(),
          type: z.string(),
          debit: z.number(),
          credit: z.number(),
          balance: z.number(),
        }),
      ),
      totalDebit: z.number(),
      totalCredit: z.number(),
      balanced: z.boolean(),
      journal: z.array(
        z.object({
          id: z.number(),
          entryDate: z.string(),
          description: z.string(),
          accountCode: z.string(),
          accountName: z.string(),
          debit: z.number(),
          credit: z.number(),
          refType: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "accounts");
      await ensureAccounts(db);
      const accountRows = await db
        .select()
        .from(schema.accounts)
        .orderBy(asc(schema.accounts.code));
      const journalRows = await db
        .select()
        .from(schema.journalEntries)
        .orderBy(desc(schema.journalEntries.id));
      const accounts = accountRows.map((a) => {
        const lines = journalRows.filter((j) => j.accountCode === a.code);
        const debit = round2(lines.reduce((s, j) => s + j.debit, 0));
        const credit = round2(lines.reduce((s, j) => s + j.credit, 0));
        return {
          code: a.code,
          name: a.name,
          type: a.type,
          debit,
          credit,
          balance: round2(debit - credit),
        };
      });
      const totalDebit = round2(journalRows.reduce((s, j) => s + j.debit, 0));
      const totalCredit = round2(journalRows.reduce((s, j) => s + j.credit, 0));
      return {
        accounts,
        totalDebit,
        totalCredit,
        balanced: totalDebit === totalCredit,
        journal: journalRows.slice(0, 200).map((j) => ({
          id: j.id,
          entryDate: j.entryDate,
          description: j.description,
          accountCode: j.accountCode,
          accountName: j.accountName,
          debit: j.debit,
          credit: j.credit,
          refType: j.refType,
        })),
      };
    },
  }),

  createJournalEntry: defineAction({
    description:
      "Posts a manual balanced journal entry (one debit account, one credit account, equal amount).",
    request: z.object({
      token: tokenField,
      debitCode: z.string().trim().min(1).max(20),
      creditCode: z.string().trim().min(1).max(20),
      amount: z.number().positive(),
      description: z.string().trim().min(1).max(300),
      entryDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "accounts");
      if (args.debitCode === args.creditCode) {
        throw new Error("حساب المدين والدائن لا يمكن أن يكونا الحساب نفسه");
      }
      await ensureAccounts(db);
      const accountRows = await db.select().from(schema.accounts);
      const codes = new Set(accountRows.map((a) => a.code));
      if (!codes.has(args.debitCode) || !codes.has(args.creditCode)) {
        throw new Error("أحد الحسابين غير موجود في دليل الحسابات");
      }
      await postJournal(db, {
        dateStr: args.entryDate ?? todayStrServer(),
        description: args.description,
        refType: "manual",
        refId: null,
        createdBy: caller.id,
        lines: [
          { accountCode: args.debitCode, debit: args.amount, credit: 0 },
          { accountCode: args.creditCode, debit: 0, credit: args.amount },
        ],
      });
      await audit(db, caller.id, caller.username, "create_journal", `قيد يومية يدوي: مدين ${args.debitCode} / دائن ${args.creditCode} بمبلغ ${args.amount} — ${args.description}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  listFinanceEntries: defineAction({
    description: "Lists manual income/expense entries.",
    request: z.object({ token: tokenField }),
    response: z.object({
      entries: z.array(
        z.object({
          id: z.number(),
          kind: z.string(),
          account: z.string(),
          amount: z.number(),
          description: z.string(),
          entryDate: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "accounts");
      const rows = await db
        .select()
        .from(schema.financeEntries)
        .orderBy(desc(schema.financeEntries.id));
      return {
        entries: rows.map((e) => ({
          id: e.id,
          kind: e.kind,
          account: e.account,
          amount: e.amount,
          description: e.description,
          entryDate: e.entryDate,
          createdAt: e.createdAt.toISOString(),
        })),
      };
    },
  }),

  createFinanceEntry: defineAction({
    description: "Records a manual income or expense entry on the bank or cash account.",
    request: z.object({
      token: tokenField,
      kind: z.enum(["income", "expense"]),
      account: z.enum(["bank", "cash"]),
      amount: z.number().positive(),
      description: z.string().trim().min(1).max(300),
      entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "accounts");
      const inserted = await db
        .insert(schema.financeEntries)
        .values({
          kind: args.kind,
          account: args.account,
          amount: args.amount,
          description: args.description,
          entryDate: args.entryDate,
          createdBy: caller.id,
        })
        .returning({ id: schema.financeEntries.id });
      const row = inserted[0];
      if (!row) throw new Error("تعذّر تسجيل الحركة");
      await audit(db, caller.id, caller.username, args.kind === "income" ? "create_income" : "create_expense", `${args.kind === "income" ? "إيراد" : "مصروف"} ${args.amount} — ${args.description}`);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteFinanceEntry: defineAction({
    description: "Deletes a manual finance entry recorded in error.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "accounts");
      await db
        .delete(schema.financeEntries)
        .where(eq(schema.financeEntries.id, args.id));
      await audit(db, caller.id, caller.username, "delete_finance_entry", `حذف حركة مالية رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- reports
  getTrialBalance: defineAction({
    description:
      "Customer trial balance: per-client opening balance, approved debts, material returns, payments and closing balance, with totals.",
    request: z.object({ token: tokenField }),
    response: z.object({
      rows: z.array(
        z.object({
          clientId: z.number(),
          clientName: z.string(),
          opening: z.number(),
          debts: z.number(),
          returns: z.number(),
          payments: z.number(),
          balance: z.number(),
        }),
      ),
      totals: z.object({
        opening: z.number(),
        debts: z.number(),
        returns: z.number(),
        payments: z.number(),
        balance: z.number(),
      }),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "reports");
      const clientRows = await db
        .select()
        .from(schema.clients)
        .orderBy(asc(schema.clients.name));
      const projectRows = await db.select().from(schema.projects);
      const quoteRows = (
        await db
          .select()
          .from(schema.quotations)
          .where(eq(schema.quotations.status, "financially_approved"))
      ).filter((q) => (q.kind ?? "assigned") === "assigned"); // E-04 دفاع في العمق: المبدئي لا يصل هنا أصلاً
      const itemRows = await db.select().from(schema.quotationItems);
      const returnRows = await db.select().from(schema.materialReturns);
      const paymentRows = await db.select().from(schema.payments);
      const projectClient = new Map(projectRows.map((p) => [p.id, p.clientId]));
      const itemById = new Map(itemRows.map((i) => [i.id, i]));
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const rows = clientRows.map((c) => {
        const debts = round2(
          quoteRows
            .filter((q) => projectClient.get(q.projectId) === c.id)
            .reduce((s, q) => s + q.total, 0),
        );
        const returns = round2(
          returnRows
            .filter((r) => {
              const q = quoteById.get(r.quotationId);
              return q && projectClient.get(q.projectId) === c.id;
            })
            .reduce((s, r) => {
              const item = itemById.get(r.quotationItemId);
              const q = quoteById.get(r.quotationId);
              if (!item || !q) return s;
              return s + r.qty * item.unitPrice * (1 + q.taxRate / 100);
            }, 0),
        );
        const payments = round2(
          paymentRows
            .filter((p) => p.clientId === c.id)
            .reduce((s, p) => s + p.amount, 0),
        );
        const opening = round2(c.openingBalance);
        return {
          clientId: c.id,
          clientName: c.name,
          opening,
          debts,
          returns,
          payments,
          balance: round2(opening + debts - returns - payments),
        };
      });
      const totals = rows.reduce(
        (t, r) => ({
          opening: round2(t.opening + r.opening),
          debts: round2(t.debts + r.debts),
          returns: round2(t.returns + r.returns),
          payments: round2(t.payments + r.payments),
          balance: round2(t.balance + r.balance),
        }),
        { opening: 0, debts: 0, returns: 0, payments: 0, balance: 0 },
      );
      return { rows, totals };
    },
  }),

  getClientStatement: defineAction({
    description:
      "Analytical statement for one client: opening balance, approved quotations, returns and payments with a running balance.",
    request: z.object({ token: tokenField, clientId: z.number().int().positive() }),
    response: z.object({
      client: z.object({
        id: z.number(),
        name: z.string(),
        phone: z.string(),
        openingBalance: z.number(),
      }),
      lines: z.array(
        z.object({
          date: z.string(),
          description: z.string(),
          debit: z.number(),
          credit: z.number(),
          balance: z.number(),
        }),
      ),
      totalDebit: z.number(),
      totalCredit: z.number(),
      closingBalance: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "reports");
      const clientRows = await db
        .select()
        .from(schema.clients)
        .where(eq(schema.clients.id, args.clientId));
      const client = clientRows[0];
      if (!client) throw new Error("العميل غير موجود");
      const projectRows = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.clientId, args.clientId));
      const projectIds = new Set(projectRows.map((p) => p.id));
      const quoteRows = (
        await db
          .select()
          .from(schema.quotations)
          .where(eq(schema.quotations.status, "financially_approved"))
      )
        .filter((q) => projectIds.has(q.projectId))
        .filter((q) => (q.kind ?? "assigned") === "assigned"); // E-04 دفاع في العمق
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      // E-07/ج-7: اسم الفرع في وصف سطر الفاتورة (تقرير إداري — لا حسابات فرعية).
      const branchRows = await db.select().from(schema.clientBranches);
      const branchById = new Map(branchRows.map((b) => [b.id, b]));
      const itemRows = await db.select().from(schema.quotationItems);
      const itemById = new Map(itemRows.map((i) => [i.id, i]));
      const returnRows = (
        await db.select().from(schema.materialReturns)
      ).filter((r) => quoteById.has(r.quotationId));
      const paymentRows = await db
        .select()
        .from(schema.payments)
        .where(eq(schema.payments.clientId, args.clientId));
      type Line = {
        date: string;
        description: string;
        debit: number;
        credit: number;
        balance: number;
        sortKey: number;
      };
      const raw: Line[] = [];
      raw.push({
        date: client.createdAt.toISOString(),
        description: "رصيد افتتاحي",
        debit: Math.max(client.openingBalance, 0),
        credit: Math.max(-client.openingBalance, 0),
        balance: 0,
        sortKey: client.createdAt.getTime(),
      });
      for (const q of quoteRows) {
        const bName = q.branchId ? (branchById.get(q.branchId)?.name ?? "") : "";
        raw.push({
          date: q.updatedAt.toISOString(),
          description: `عرض سعر معتمد ماليًا ${q.serial}${bName ? ` — فرع: ${bName}` : ""}`,
          debit: q.total,
          credit: 0,
          balance: 0,
          sortKey: q.updatedAt.getTime(),
        });
      }
      for (const r of returnRows) {
        const item = itemById.get(r.quotationItemId);
        const q = quoteById.get(r.quotationId);
        if (!item || !q) continue;
        raw.push({
          date: r.createdAt.toISOString(),
          description: `مرتجع مواد — ${item.name} (${q.serial})`,
          debit: 0,
          credit: round2(r.qty * item.unitPrice * (1 + q.taxRate / 100)),
          balance: 0,
          sortKey: r.createdAt.getTime(),
        });
      }
      for (const p of paymentRows) {
        raw.push({
          date: p.createdAt.toISOString(),
          description: p.kind === "advance" ? "دفعة مقدمة" : "سداد",
          debit: 0,
          credit: p.amount,
          balance: 0,
          sortKey: p.createdAt.getTime(),
        });
      }
      raw.sort((a, b) => a.sortKey - b.sortKey);
      let running = 0;
      let totalDebit = 0;
      let totalCredit = 0;
      const lines = raw.map((l) => {
        running = round2(running + l.debit - l.credit);
        totalDebit = round2(totalDebit + l.debit);
        totalCredit = round2(totalCredit + l.credit);
        return {
          date: l.date,
          description: l.description,
          debit: l.debit,
          credit: l.credit,
          balance: running,
        };
      });
      return {
        client: {
          id: client.id,
          name: client.name,
          phone: client.phone,
          openingBalance: client.openingBalance,
        },
        lines,
        totalDebit,
        totalCredit,
        closingBalance: running,
      };
    },
  }),

  // -------------------------------------------------------------- HR
  listEmployees: defineAction({
    description: "Lists employees and their leaves.",
    request: z.object({ token: tokenField }),
    response: z.object({
      employees: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          job: z.string(),
          phone: z.string(),
          leaves: z.array(
            z.object({
              id: z.number(),
              fromDate: z.string(),
              toDate: z.string(),
              type: z.string(),
              note: z.string(),
            }),
          ),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "hr");
      const employeeRows = await db
        .select()
        .from(schema.employees)
        .orderBy(asc(schema.employees.name));
      const leaveRows = await db.select().from(schema.leaves);
      return {
        employees: employeeRows.map((e) => ({
          id: e.id,
          name: e.name,
          job: e.job,
          phone: e.phone,
          leaves: leaveRows
            .filter((l) => l.employeeId === e.id)
            .map((l) => ({
              id: l.id,
              fromDate: l.fromDate,
              toDate: l.toDate,
              type: l.type,
              note: l.note,
            })),
        })),
      };
    },
  }),

  createEmployee: defineAction({
    description: "Adds an employee record.",
    request: z.object({
      token: tokenField,
      name: z.string().trim().min(1).max(160),
      job: z.string().max(120).default(""),
      phone: z.string().max(30).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "hr");
      const inserted = await db
        .insert(schema.employees)
        .values({ name: args.name, job: args.job, phone: args.phone })
        .returning({ id: schema.employees.id });
      const row = inserted[0];
      if (!row) throw new Error("تعذّر إنشاء الموظف");
      await audit(db, caller.id, caller.username, "create_employee", `موظف جديد: ${args.name}`);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  updateEmployee: defineAction({
    description: "Edits an employee record.",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(160),
      job: z.string().max(120).default(""),
      phone: z.string().max(30).default(""),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "hr");
      await db
        .update(schema.employees)
        .set({ name: args.name, job: args.job, phone: args.phone })
        .where(eq(schema.employees.id, args.id));
      await audit(db, caller.id, caller.username, "update_employee", `تعديل موظف: ${args.name}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  deleteEmployee: defineAction({
    description: "Deletes an employee and their leave records.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "hr");
      await db.delete(schema.leaves).where(eq(schema.leaves.employeeId, args.id));
      await db.delete(schema.employees).where(eq(schema.employees.id, args.id));
      await audit(db, caller.id, caller.username, "delete_employee", `حذف موظف رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  createLeave: defineAction({
    description: "Records an employee leave.",
    request: z.object({
      token: tokenField,
      employeeId: z.number().int().positive(),
      fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      type: z.string().max(60).default("سنوية"),
      note: z.string().max(300).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "hr");
      const inserted = await db
        .insert(schema.leaves)
        .values({
          employeeId: args.employeeId,
          fromDate: args.fromDate,
          toDate: args.toDate,
          type: args.type,
          note: args.note,
        })
        .returning({ id: schema.leaves.id });
      const row = inserted[0];
      if (!row) throw new Error("تعذّر تسجيل الإجازة");
      await audit(db, caller.id, caller.username, "create_leave", `إجازة ${args.type} من ${args.fromDate} إلى ${args.toDate}`);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteLeave: defineAction({
    description: "Deletes a leave record.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "hr");
      await db.delete(schema.leaves).where(eq(schema.leaves.id, args.id));
      await audit(db, caller.id, caller.username, "delete_leave", `حذف إجازة رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- notifications
  listNotifications: defineAction({
    description: "Lists the signed-in user's notifications, newest first.",
    request: z.object({ token: tokenField }),
    response: z.object({
      notifications: z.array(
        z.object({
          id: z.number(),
          title: z.string(),
          body: z.string(),
          read: z.boolean(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "notifications");
      const rows = await db
        .select()
        .from(schema.notifications)
        .where(eq(schema.notifications.userId, caller.id))
        .orderBy(desc(schema.notifications.id))
        .limit(200);
      return {
        notifications: rows.map((n) => ({
          id: n.id,
          title: n.title,
          body: n.body,
          read: n.read,
          createdAt: n.createdAt.toISOString(),
        })),
      };
    },
  }),

  markNotificationRead: defineAction({
    description: "Marks one notification as read.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      await db
        .update(schema.notifications)
        .set({ read: true })
        .where(
          and(
            eq(schema.notifications.id, args.id),
            eq(schema.notifications.userId, caller.id),
          ),
        );
      return { ok: true as const };
    },
  }),

  markAllNotificationsRead: defineAction({
    description: "Marks all of the signed-in user's notifications as read.",
    request: z.object({ token: tokenField }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      await db
        .update(schema.notifications)
        .set({ read: true })
        .where(eq(schema.notifications.userId, caller.id));
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  // -------------------------------------------------------------- audit
  listAudit: defineAction({
    description:
      "Control reports: every operation by every user with date and time, filterable by user, action, period and search text. The audit log cannot be deleted.",
    request: z.object({
      token: tokenField,
      userId: z.number().int().positive().optional(),
      action: z.string().max(60).optional(),
      from: z.string().max(10).optional(),
      to: z.string().max(10).optional(),
      search: z.string().max(120).optional(),
      limit: z.number().int().positive().max(1000).default(300),
    }),
    response: z.object({
      entries: z.array(
        z.object({
          id: z.number(),
          userId: z.number().nullable(),
          userName: z.string(),
          username: z.string(),
          action: z.string(),
          details: z.string(),
          createdAt: z.string(),
        }),
      ),
      users: z.array(z.object({ id: z.number(), fullName: z.string(), username: z.string() })),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "audit");
      const userRows = await db.select().from(schema.users);
      const userById = new Map(userRows.map((u) => [u.id, u]));
      const rows = await db
        .select()
        .from(schema.auditLog)
        .orderBy(desc(schema.auditLog.id))
        .limit(5000);
      const fromMs = args.from ? new Date(`${args.from}T00:00:00`).getTime() : null;
      const toMs = args.to ? new Date(`${args.to}T23:59:59`).getTime() : null;
      const search = args.search?.trim().toLowerCase() ?? "";
      const filtered = rows.filter((r) => {
        if (args.userId && r.userId !== args.userId) return false;
        if (args.action && r.action !== args.action) return false;
        const t = r.createdAt.getTime();
        if (fromMs !== null && t < fromMs) return false;
        if (toMs !== null && t > toMs) return false;
        if (
          search &&
          !`${r.details} ${r.username} ${userById.get(r.userId ?? -1)?.fullName ?? ""}`
            .toLowerCase()
            .includes(search)
        ) {
          return false;
        }
        return true;
      });
      return {
        entries: filtered.slice(0, args.limit).map((r) => ({
          id: r.id,
          userId: r.userId,
          userName: r.userId ? (userById.get(r.userId)?.fullName ?? r.username) : r.username,
          username: r.username,
          action: r.action,
          details: r.details,
          createdAt: r.createdAt.toISOString(),
        })),
        users: userRows.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          username: u.username,
        })),
      };
    },
  }),

  // -------------------------------------------------------------- dashboard
  getDashboard: defineAction({
    description:
      "Dashboard: the numbered ten-stage workflow pipeline (١ الاستقبال … ١٠ الفاتورة) with per-stage counts, closed/rejected counts, pending approvals, totals and the caller's pending tasks.",
    request: z.object({ token: tokenField }),
    response: z.object({
      clientsCount: z.number(),
      projectsCount: z.number(),
      stageCounts: z.object({
        s1: z.number(),
        s2: z.number(),
        s3: z.number(),
        s4: z.number(),
        s5: z.number(),
        s6: z.number(),
        s7: z.number(),
        s8: z.number(),
        s9: z.number(),
        s10: z.number(),
        closed: z.number(),
        rejected: z.number(),
      }),
      pendingGm: z.number(),
      pendingFinancial: z.number(),
      quotationsCount: z.number(),
      totalDebts: z.number(),
      myPendingTasks: z.number(),
      unread: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "dashboard");
      const projectRows = await db.select().from(schema.projects);
      const quoteRows = await db.select().from(schema.quotations);
      const clientRows = await db.select().from(schema.clients);
      const assignmentRows = await db.select().from(schema.assignments);
      const noteRows = await db
        .select()
        .from(schema.notifications)
        .where(eq(schema.notifications.userId, caller.id));
      // Ten-stage pipeline: each project/quotation is counted at its furthest
      // reached stage. Stages 1–5 come from the project, 6–10 from its latest
      // current (non-superseded) quotation.
      const latestQuoteByProject = new Map<number, (typeof quoteRows)[number]>();
      for (const q of [...quoteRows].sort((a, b) => a.id - b.id)) {
        if (!q.supersededBy) latestQuoteByProject.set(q.projectId, q);
      }
      const stageOf = (p: (typeof projectRows)[number]): number => {
        const q = latestQuoteByProject.get(p.id);
        // E-04: العرض المبدئي وحده لا يرفع المشروع فوق المرحلة 5 —
        // يُحسب المشروع من حالته هو (المعاينة المقبولة = 5 كحد أقصى).
        if (q && (q.kind ?? "assigned") !== "preliminary") {
          switch (q.status) {
            case "draft":
            case "sent":
              return 6;
            case "client_accepted":
              return 7;
            case "gm_approved":
              return 8;
            case "financially_approved":
              return 10;
            default:
              break;
          }
        }
        // v001.005 (بند 7، ق-003): مشروع «عدم الإسناد» بلا معاينة
        // يُصنَّف في خط سير العروض (المرحلة 6) منذ تفعيل «عدم الإسناد»،
        // حتى قبل إنشاء أي عرض سعر؛ ثم يتنقل مع عرضه حتى الفاتورة.
        if (p.noAssignment) return 6;
        switch (p.status) {
          case "new":
            return 1;
          case "assigned": {
            const mine = assignmentRows.filter((a) => a.projectId === p.id);
            return mine.some((a) => a.acceptedAt) ? 4 : 2;
          }
          case "inspection_sent":
            return 4;
          case "inspection_accepted":
            return 5;
          case "inspection_rejected":
            return 2;
          default:
            return 1;
        }
      };
      const stageCounts = {
        s1: 0, s2: 0, s3: 0, s4: 0, s5: 0,
        s6: 0, s7: 0, s8: 0, s9: 0, s10: 0,
        closed: 0,
        rejected: 0,
      };
      const disbRows = await db.select().from(schema.disbursements);
      const allQuoteItems = await db.select().from(schema.quotationItems);
      for (const p of projectRows) {
        if (p.status === "completed") {
          stageCounts.closed += 1;
          continue;
        }
        if (p.status === "cancelled") {
          stageCounts.rejected += 1;
          continue;
        }
        const q = latestQuoteByProject.get(p.id);
        if (q && (q.status === "client_rejected" || q.status === "gm_rejected")) {
          stageCounts.rejected += 1;
          continue;
        }
        let stage = stageOf(p);
        // Stage 9: GM-approved ASSIGNED quotation whose materials are
        // fully disbursed but not yet financially approved (invoice =
        // stage 10). v001.005-REV (ق-ر06): a preliminary never reaches
        // financial approval, so a fully-disbursed preliminary must not
        // be staged as "ready for financial approval".
        if (q && q.status === "gm_approved" && (q.kind ?? "assigned") === "assigned") {
          const lines = allQuoteItems.filter((i) => i.quotationId === q.id);
          const complete =
            lines.length > 0 &&
            lines.every(
              (l) =>
                disbRows
                  .filter((d) => d.quotationItemId === l.id)
                  .reduce((s, d) => s + d.qty, 0) >= l.qty,
            );
          if (complete) stage = 9;
        }
        // Stage 3: an assignment exists and at least one technician accepted.
        if (stage === 4) {
          const mine = assignmentRows.filter((a) => a.projectId === p.id);
          const anyAccepted = mine.some((a) => a.acceptedAt);
          if (anyAccepted && p.status === "assigned") stage = 3;
        }
        const key = `s${stage}` as keyof typeof stageCounts;
        stageCounts[key] += 1;
      }
      const approvedQuotes = quoteRows.filter(
        (q) => q.status === "financially_approved" && (q.kind ?? "assigned") === "assigned",
      );
      const itemRows = await db.select().from(schema.quotationItems);
      const returnRows = await db.select().from(schema.materialReturns);
      const paymentRows = await db.select().from(schema.payments);
      const itemById = new Map(itemRows.map((i) => [i.id, i]));
      const quoteById = new Map(approvedQuotes.map((q) => [q.id, q]));
      let debts = clientRows.reduce((s, c) => s + c.openingBalance, 0);
      debts += approvedQuotes.reduce((s, q) => s + q.total, 0);
      for (const r of returnRows) {
        const item = itemById.get(r.quotationItemId);
        const q = quoteById.get(r.quotationId);
        if (item && q) debts -= r.qty * item.unitPrice * (1 + q.taxRate / 100);
      }
      debts -= paymentRows.reduce((s, p) => s + p.amount, 0);
      return {
        clientsCount: clientRows.length,
        projectsCount: projectRows.length,
        stageCounts,
        // v001.005-REV (ق-ر06): بانتظار التعميد = كل عرض قبله العميل
        // (مسند أو مبدئي) — المبدئي المقبول يُعمَّد الآن على شاشة
        // التعميد (ق-013 الجديد)؛ أما بانتظار الاعتماد المالي فيبقى
        // مسنداً فقط (المبدئي لا يُعتمد مالياً أبداً).
        pendingGm: quoteRows.filter(
          (q) => q.status === "client_accepted",
        ).length,
        pendingFinancial: quoteRows.filter(
          (q) => q.status === "gm_approved" && (q.kind ?? "assigned") === "assigned",
        ).length,
        quotationsCount: quoteRows.length,
        totalDebts: round2(debts),
        myPendingTasks: assignmentRows.filter(
          (a) => a.technicianId === caller.id && !a.acceptedAt,
        ).length,
        unread: noteRows.filter((n) => !n.read).length,
      };
    },
  }),

  // -------------------------------------------------------------- decision reports (لوحة المتابعة)
  getDecisionReports: defineAction({
    description:
      "Decision-support reports for the dashboard (ملاحظة 7, v001.003): status breakdowns, expiring contracts, revenue, top clients, visits summary, monthly trend and technician workload, with optional filters.",
    request: z.object({
      token: tokenField,
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      clientId: z.number().int().positive().optional(),
      contractType: z.string().max(120).optional(),
      repId: z.number().int().positive().optional(),
    }),
    response: z.object({
      projectsByStatus: z.array(z.object({ status: z.string(), count: z.number() })),
      quotationsByStatus: z.array(
        z.object({ status: z.string(), count: z.number(), total: z.number() }),
      ),
      contractsByStatus: z.array(z.object({ status: z.string(), count: z.number() })),
      contractsExpiringSoon: z.array(
        z.object({
          id: z.number(),
          serial: z.string(),
          clientName: z.string(),
          endDateHijri: z.string(),
          status: z.string(),
        }),
      ),
      revenue: z.object({
        invoicedTotal: z.number(),
        paidTotal: z.number(),
        remainingTotal: z.number(),
        quotationsTotal: z.number(),
        // E-04: المبدئي مفصول — quotationsTotal للعروض الكاملة فقط.
        preliminaryTotal: z.number(),
        preliminaryCount: z.number(),
      }),
      topClients: z.array(
        z.object({
          clientId: z.number(),
          clientName: z.string(),
          total: z.number(),
          paid: z.number(),
          remaining: z.number(),
        }),
      ),
      visitsSummary: z.object({
        scheduled: z.number(),
        done: z.number(),
        overdue: z.number(),
        total: z.number(),
      }),
      monthlyTrend: z.array(
        z.object({
          month: z.string(),
          projects: z.number(),
          quotations: z.number(),
          invoices: z.number(),
          revenue: z.number(),
        }),
      ),
      technicianWorkload: z.array(
        z.object({
          technicianId: z.number(),
          name: z.string(),
          assigned: z.number(),
          accepted: z.number(),
          visitsDone: z.number(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "dashboard");
      await ensureVisitsSchema(db);
      await ensureContractsSchema(db);
      await ensureProjectsSchema(db);

      const dateOf = (d: Date | string): string => {
        // أعمدة date في Postgres تعيدها pg نصًا «YYYY-MM-DD» لا كائن Date.
        if (typeof d === "string") return d.slice(0, 10);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      };
      const inRange = (d: Date): boolean => {
        const s = dateOf(d);
        if (args.from && s < args.from) return false;
        if (args.to && s > args.to) return false;
        return true;
      };
      const groupCount = <T,>(rows: T[], key: (r: T) => string) => {
        const map = new Map<string, number>();
        for (const r of rows) map.set(key(r), (map.get(key(r)) ?? 0) + 1);
        return [...map.entries()]
          .map(([status, count]) => ({ status, count }))
          .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status));
      };

      const projectRows = await db.select().from(schema.projects);
      const quoteRows = await db.select().from(schema.quotations);
      const contractRows = await db.select().from(schema.contracts);
      const invoiceRows = await db.select().from(schema.invoices);
      const paymentRows = await db.select().from(schema.payments);
      const visitRows = await db.select().from(schema.visits);
      const clientRows = await db.select().from(schema.clients);
      const userRows = await db.select().from(schema.users);
      const assignmentRows = await db.select().from(schema.assignments);

      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      // مشروع العقد: مباشرة أو عبر عرض سعره (كما في listContracts).
      const contractProject = (c: (typeof contractRows)[number]) =>
        (c.projectId ? projectById.get(c.projectId) : undefined) ??
        (c.quotationId ? projectById.get(quoteById.get(c.quotationId)?.projectId ?? -1) : undefined);

      const projects = projectRows.filter(
        (p) =>
          (!args.clientId || p.clientId === args.clientId) && inRange(p.createdAt),
      );
      const quotations = quoteRows.filter((q) => {
        const p = projectById.get(q.projectId);
        if (args.clientId && p?.clientId !== args.clientId) return false;
        return inRange(q.createdAt);
      });
      const contracts = contractRows.filter((c) => {
        if (args.contractType && c.type !== args.contractType) return false;
        if (args.repId && c.repId !== args.repId) return false;
        const p = contractProject(c);
        if (args.clientId && p?.clientId !== args.clientId) return false;
        return inRange(c.createdAt);
      });
      const invoices = invoiceRows.filter(
        (i) =>
          (!args.clientId || i.clientId === args.clientId) && inRange(i.createdAt),
      );
      const invoiceIds = new Set(invoices.map((i) => i.id));
      const invoicePayments = paymentRows.filter((p) => invoiceIds.has(p.invoiceId ?? -1));

      const quotationsByStatusMap = new Map<string, { count: number; total: number }>();
      for (const q of quotations) {
        const cur = quotationsByStatusMap.get(q.status) ?? { count: 0, total: 0 };
        cur.count += 1;
        cur.total = round2(cur.total + q.total);
        quotationsByStatusMap.set(q.status, cur);
      }

      const invoicedTotal = round2(invoices.reduce((s, i) => s + i.total, 0));
      const paidTotal = round2(invoicePayments.reduce((s, p) => s + p.amount, 0));

      // أكبر العملاء: من الفواتير (عروض معتمدة ماليًا) + التحصيلات عليها.
      const topByClient = new Map<number, { total: number; paid: number }>();
      for (const inv of invoices) {
        const cur = topByClient.get(inv.clientId) ?? { total: 0, paid: 0 };
        cur.total = round2(cur.total + inv.total);
        topByClient.set(inv.clientId, cur);
      }
      for (const p of invoicePayments) {
        const inv = invoiceRows.find((i) => i.id === p.invoiceId);
        if (!inv) continue;
        const cur = topByClient.get(inv.clientId);
        if (cur) cur.paid = round2(cur.paid + p.amount);
      }
      const topClients = [...topByClient.entries()]
        .map(([clientId, v]) => ({
          clientId,
          clientName: clientById.get(clientId)?.name ?? "—",
          total: v.total,
          paid: v.paid,
          remaining: round2(v.total - v.paid),
        }))
        .sort((a, b) => b.total - a.total)
        .slice(0, 10);

      // ملخص الزيارات: المتأخرة = تاريخها الميلادي قبل اليوم ولم تُنجز.
      const visits = visitRows.filter((v) => {
        if (args.clientId) {
          const c = contractRows.find((x) => x.id === v.contractId);
          const p = c ? contractProject(c) : undefined;
          if (p?.clientId !== args.clientId) return false;
        }
        return inRange(v.createdAt);
      });
      const today = todayStrServer();
      const visitsSummary = {
        scheduled: visits.filter((v) => v.status === "scheduled").length,
        done: visits.filter((v) => v.status === "done").length,
        overdue: visits.filter(
          (v) => v.status !== "done" && dateOf(v.scheduledDateGregorian) < today,
        ).length,
        total: visits.length,
      };

      // الاتجاه الشهري: آخر 6 أشهر، أو الأشهر بين from وto إن حُدّدا.
      const months: string[] = [];
      if (args.from && args.to) {
        const [fy, fm] = args.from.split("-").map(Number);
        const [ty, tm] = args.to.split("-").map(Number);
        let y = fy;
        let m = fm;
        while (y < ty || (y === ty && m <= tm)) {
          months.push(`${y}-${String(m).padStart(2, "0")}`);
          m += 1;
          if (m > 12) {
            m = 1;
            y += 1;
          }
          if (months.length > 36) break;
        }
      } else {
        const now = new Date();
        for (let i = 5; i >= 0; i--) {
          const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
          months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
        }
      }
      const monthOf = (d: Date | string): string => {
        if (typeof d === "string") return d.slice(0, 7);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      };
      const monthlyTrend = months.map((month) => ({
        month,
        projects: projectRows.filter(
          (p) => monthOf(p.createdAt) === month && (!args.clientId || p.clientId === args.clientId),
        ).length,
        quotations: quoteRows.filter((q) => {
          if (monthOf(q.createdAt) !== month) return false;
          const p = projectById.get(q.projectId);
          return !args.clientId || p?.clientId === args.clientId;
        }).length,
        invoices: invoices.filter((i) => monthOf(i.createdAt) === month).length,
        revenue: round2(
          invoices
            .filter((i) => monthOf(i.createdAt) === month)
            .reduce((s, i) => s + i.total, 0),
        ),
      }));

      const technicianWorkload = userRows
        .filter((u) => u.role === "technician")
        .map((u) => {
          const assignedRows = assignmentRows.filter(
            (a) => a.technicianId === u.id && inRange(a.createdAt),
          );
          return {
            technicianId: u.id,
            name: u.fullName,
            assigned: assignedRows.length,
            accepted: assignedRows.filter((a) => a.acceptedAt).length,
            visitsDone: visitRows.filter(
              (v) => v.technicianId === u.id && v.status === "done" && inRange(v.createdAt),
            ).length,
          };
        })
        .sort((a, b) => b.assigned - a.assigned || a.name.localeCompare(b.name));

      return {
        projectsByStatus: groupCount(projects, (p) => p.status),
        quotationsByStatus: [...quotationsByStatusMap.entries()]
          .map(([status, v]) => ({ status, count: v.count, total: v.total }))
          .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status)),
        contractsByStatus: groupCount(contracts, (c) => mapContractStatus(c.status)),
        contractsExpiringSoon: contracts
          .filter((c) => mapContractStatus(c.status) === "قارب على الانتهاء")
          .map((c) => {
            const proj = contractProject(c);
            return {
              id: c.id,
              serial: c.serial,
              clientName: proj ? (clientById.get(proj.clientId)?.name ?? "—") : "—",
              endDateHijri: c.endDateHijri,
              status: "قارب على الانتهاء",
            };
          }),
        revenue: {
          invoicedTotal,
          paidTotal,
          remainingTotal: round2(invoicedTotal - paidTotal),
          // E-04: quotationsTotal = العروض الكاملة (assigned) فقط؛
          // والمبدئي في حقلين مستقلين.
          quotationsTotal: round2(
            quotations
              .filter((q) => (q.kind ?? "assigned") === "assigned")
              .reduce((s, q) => s + q.total, 0),
          ),
          preliminaryTotal: round2(
            quotations
              .filter((q) => (q.kind ?? "assigned") === "preliminary")
              .reduce((s, q) => s + q.total, 0),
          ),
          preliminaryCount: quotations.filter(
            (q) => (q.kind ?? "assigned") === "preliminary",
          ).length,
        },
        topClients,
        visitsSummary,
        monthlyTrend,
        technicianWorkload,
      };
    },
  }),

  // -------------------------------------------------------------- backup / restore / reset
  backupData: defineAction({
    description:
      "Exports a full JSON backup of all business data (the audit log is intentionally excluded and is preserved on restore).",
    request: z.object({ token: tokenField }),
    response: z.object({ json: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "settings");
      const data = {
        version: 1,
        exportedAt: new Date().toISOString(),
        users: await db.select().from(schema.users),
        clients: await db.select().from(schema.clients),
        projects: await db.select().from(schema.projects),
        assignments: await db.select().from(schema.assignments),
        siteMedia: await db.select().from(schema.siteMedia),
        items: await db.select().from(schema.items),
        quotations: await db.select().from(schema.quotations),
        quotationItems: await db.select().from(schema.quotationItems),
        disbursements: await db.select().from(schema.disbursements),
        materialReturns: await db.select().from(schema.materialReturns),
        contracts: await db.select().from(schema.contracts),
        visits: await db.select().from(schema.visits),
        reps: await db.select().from(schema.reps),
        contractTemplates: await db.select().from(schema.contractTemplates),
        payments: await db.select().from(schema.payments),
        financeEntries: await db.select().from(schema.financeEntries),
        employees: await db.select().from(schema.employees),
        leaves: await db.select().from(schema.leaves),
        notifications: await db.select().from(schema.notifications),
        counters: await db.select().from(schema.counters),
        accounts: await db.select().from(schema.accounts),
        journalEntries: await db.select().from(schema.journalEntries),
        invoices: await db.select().from(schema.invoices),
        settings: await db.select().from(schema.settings),
      };
      await audit(db, caller.id, caller.username, "backup", "تنزيل نسخة احتياطية");
      return { json: JSON.stringify(data) };
    },
  }),

  restoreData: defineAction({
    privileged: PRIV_HASH_VERIFY,
    description:
      "Restores a JSON backup, replacing all business data; the audit log is preserved. Requires the system-setup code.",
    request: z.object({
      token: tokenField,
      code: z.string().min(1).max(40),
      json: z.string().min(2).max(60_000_000),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "settings");
      const settingsRows = await db
        .select()
        .from(schema.settings)
        .where(eq(schema.settings.id, 1));
      const s = settingsRows[0];
      if (!s || !(await verifySecret(args.code, s.setupCodeHash))) {
        throw new Error("رمز تهيئة النظام غير صحيح");
      }
      let data: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(args.json);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("bad");
        }
        data = parsed as Record<string, unknown>;
      } catch {
        throw new Error("ملف النسخة الاحتياطية غير صالح");
      }
      const rowsOf = (key: string): Record<string, unknown>[] => {
        const v = data[key];
        return Array.isArray(v) ? (v as Record<string, unknown>[]) : [];
      };
      const revive = (row: Record<string, unknown>) => {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(row)) {
          if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) {
            out[k] = new Date(v);
          } else {
            out[k] = v;
          }
        }
        return out;
      };
      // Wipe business data (audit log preserved), then re-insert.
      await db.delete(schema.notifications);
      await db.delete(schema.leaves);
      await db.delete(schema.employees);
      await db.delete(schema.financeEntries);
      await db.delete(schema.journalEntries);
      await db.delete(schema.invoices);
      await db.delete(schema.accounts);
      await db.delete(schema.payments);
      await db.delete(schema.visits);
      await db.delete(schema.contracts);
      await db.delete(schema.reps);
      await db.delete(schema.contractTemplates);
      await db.delete(schema.materialReturns);
      await db.delete(schema.disbursements);
      await db.delete(schema.quotationItems);
      await db.delete(schema.quotations);
      await db.delete(schema.items);
      await db.delete(schema.siteMedia);
      await db.delete(schema.assignments);
      await db.delete(schema.projects);
      await db.delete(schema.clients);
      await db.delete(schema.users);
      await db.delete(schema.counters);
      const insertAll = async (
        table: typeof schema.clients,
        key: string,
      ) => {
        for (const row of rowsOf(key)) {
          await db
            .insert(table as never)
            .values(revive(row) as never);
        }
      };
      await insertAll(schema.users as never, "users");
      await insertAll(schema.clients as never, "clients");
      await insertAll(schema.projects as never, "projects");
      await insertAll(schema.assignments as never, "assignments");
      await insertAll(schema.siteMedia as never, "siteMedia");
      await insertAll(schema.items as never, "items");
      await insertAll(schema.quotations as never, "quotations");
      await insertAll(schema.quotationItems as never, "quotationItems");
      await insertAll(schema.disbursements as never, "disbursements");
      await insertAll(schema.materialReturns as never, "materialReturns");
      await insertAll(schema.reps as never, "reps");
      await insertAll(schema.contractTemplates as never, "contractTemplates");
      await insertAll(schema.contracts as never, "contracts");
      await insertAll(schema.visits as never, "visits");
      await insertAll(schema.payments as never, "payments");
      await insertAll(schema.financeEntries as never, "financeEntries");
      await insertAll(schema.employees as never, "employees");
      await insertAll(schema.leaves as never, "leaves");
      await insertAll(schema.notifications as never, "notifications");
      await insertAll(schema.counters as never, "counters");
      await insertAll(schema.accounts as never, "accounts");
      await insertAll(schema.journalEntries as never, "journalEntries");
      await insertAll(schema.invoices as never, "invoices");
      const settingsBackup = rowsOf("settings")[0];
      if (settingsBackup) {
        const revived = revive(settingsBackup);
        delete revived["id"];
        await db
          .update(schema.settings)
          .set(revived as Partial<typeof schema.settings.$inferInsert>)
          .where(eq(schema.settings.id, 1));
      }
      await ensureSeed(ctx, db);
      await enforceAdminIntegrity(db);
      await audit(db, caller.id, caller.username, "restore", "استعادة نسخة احتياطية");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  resetSystem: defineAction({
    privileged: PRIV_HASH_VERIFY,
    description:
      "System reset (تصفير النظام): permanently wipes all business data and user accounts, keeping company settings; the admin account returns to 1/1. Requires the system-setup code.",
    request: z.object({
      token: tokenField,
      code: z.string().min(1).max(40),
    }),
    response: okSchema,
    handler: async (ctx, args): Promise<z.infer<typeof okSchema>> => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "settings");
      const settingsRows = await db
        .select()
        .from(schema.settings)
        .where(eq(schema.settings.id, 1));
      const s = settingsRows[0];
      if (!s || !(await verifySecret(args.code, s.setupCodeHash))) {
        await audit(db, caller.id, caller.username, "reset_failed", "محاولة تصفير برمز خاطئ");
        throw new Error("رمز تهيئة النظام غير صحيح");
      }
      await db.delete(schema.notifications);
      await db.delete(schema.leaves);
      await db.delete(schema.employees);
      await db.delete(schema.financeEntries);
      await db.delete(schema.journalEntries);
      await db.delete(schema.invoices);
      await db.delete(schema.accounts);
      await db.delete(schema.payments);
      await db.delete(schema.visits);
      await db.delete(schema.contracts);
      await db.delete(schema.reps);
      await db.delete(schema.contractTemplates);
      await db.delete(schema.materialReturns);
      await db.delete(schema.disbursements);
      await db.delete(schema.quotationItems);
      await db.delete(schema.quotations);
      await db.delete(schema.items);
      await db.delete(schema.siteMedia);
      await db.delete(schema.assignments);
      await db.delete(schema.projects);
      await db.delete(schema.clients);
      await db.delete(schema.users);
      await db.delete(schema.counters);
      await db.delete(schema.auditLog);
      await ensureSeed(ctx, db);
      await audit(db, null, caller.username, "system_reset", `تصفير النظام بواسطة ${caller.fullName} — عادت الحسابات إلى مدير النظام 1/1 فقط`);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),
};
