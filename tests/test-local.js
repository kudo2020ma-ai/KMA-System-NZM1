// النظام المدمج — اختبار محلي كامل ضد Neon (جداول mrg_* فقط).
// - ينفّذ schema.sql (idempotent) ثم يشغّل local-server.js.
// - يختبر: الصحة (29 جدولًا)، دخول 1/1 (صلاحيات 22/22)، دورة كاملة (عميل → مشروع → إسناد فني → قبول
//   المهمة → معاينة موقع (صورة) → قبول المعاينة → عرض سعر → إرسال → قبول
//   العميل → اعتماد المدير العام → صرف مواد → اعتماد مالي → فاتورة
//   INV-0001 → ميزان مراجعة متوازن → تحصيل → مرتجع → رصيد نهائي)، الترقيم
//   المتسلسل، مراجعة R2 برقم جديد فاضية تماماً (v001.005 — تُملأ قبل
//   الإرسال؛ وإرسالها فاضية مرفوض)، ورفض الصلاحيات (فني يحاول الاعتماد،
//   تعديل الإعدادات، إضافة مستخدمين؛ حذف حساب 1؛ اسم مستخدم مكرر)، ثم
//   الزيارات الشهرية (تواريخ هجرية للعقود، توليد 13 زيارة لعقد صيانة،
//   دورة الإشعار → إسناد → قبول → ملاحظات → عرض سعر، مسار الرفض وإعادة
//   الإسناد، حماية حذف الزيارات، استبيان زيارة الموقع (19 بندًا + وسائط
//   + مراجعة مدير المشاريع)، ثم
//   التصفير بكود خاطئ (مرفوض) وبالكود 1805 (يعود النظام فارغًا).
// - ينظّف بعد نفسه (تصفير النظام) ويعيد النظام إلى حالة أول تشغيل
//   (مدير النظام 1 فقط + دليل الحسابات + الإعدادات).
// - لا يوجد bootstrap في النظام المدمج: لوحة المتابعة getDashboard
//   والإعدادات getSettings تقومان مقامه في الفحوص.
// - دخول خاطئ في النظام المدمج يرمي خطأ من المعالج (500 مع رسالة عربية)،
//   لا يعيد 200 مع ok:false كما في نظام 1 — الفحص يعكس سلوك المعاينة.
// - لا يقرأ ولا يكتب kma_records أو mshry_records أو nzm1_* إطلاقًا.
// - تكيف R02 (2026-12-07): دخول 1/1 بكلمة مرور محظور في هذه الجولة —
//   يُستبدل بمدير اختبار بذري (admintest، يُزرع مباشرة في القاعدة كما في
//   مجموعة المراجعة)؛ والحساب 1 يُفحص قراءةً فقط 22/22. بعد التصفير
//   يُعاد زرع admintest والدخول به من جديد لأن التصفير يمسح كل المستخدمين
//   عدا الحساب 1. باقي الفحوص بلا تغيير (178 فحصاً).
// - لا يطبع أي سر (DATABASE_URL / JWT_SECRET لا يظهران أبدًا).
// الاستخدام: node tests/test-local.js
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { hashPassword } = require("../api/mrg-crypto");

// @vercel/postgres تقرأ POSTGRES_URL؛ في بيئة الاختبار المحلية يوجد DATABASE_URL فقط.
if (!process.env.POSTGRES_URL && process.env.DATABASE_URL) {
  process.env.POSTGRES_URL = process.env.DATABASE_URL;
}

// وضع الاختبار المحلي ضد Postgres محلي (MRG_LOCAL_PG=1):
// الحزمة @vercel/postgres تتحدث بروتوكول Neon serverless فقط (WebSocket)،
// فلا تتصل بـ Postgres عادي عبر TCP. هنا نحقن بديلًا لها يتحدث TCP عبر pg
// (نفس واجهة client.query التي يستخدمها Drizzle والموزّع)، للتحقق المحلي فقط.
// الوضع الافتراضي (بدون المتغير) يستخدم @vercel/postgres الحقيقية ضد Neon.
if (process.env.MRG_LOCAL_PG === "1") {
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
  const sqlTag = function (strings, ...values) {
    let text = strings[0];
    for (let i = 0; i < values.length; i++) text += "$" + (i + 1) + strings[i + 1];
    return sqlTag.query(text, values);
  };
  // يحاكي سلوك عميل Neon: يعيد الصفوف كمصفوفات عندما يطلب Drizzle
  // rowMode: "array" (وإلا يعيد mapResultRow قيم undefined).
  // يُمرَّر rowMode فقط — لا name (كي لا تنشئ pg بيانات معدّة مسمّاة) ولا types.
  sqlTag.query = async (q, params) => {
    if (typeof q === "string") return pool.query(q, params);
    const values = params !== undefined ? params : (q.values !== undefined ? q.values : (q.params || []));
    const config = { text: q.text, values };
    if (q.rowMode) config.rowMode = q.rowMode;
    return pool.query(config);
  };
  const fake = { sql: sqlTag, db: sqlTag, createPool: () => sqlTag, createClient: () => sqlTag };
  const Module = require("module");
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === "@vercel/postgres") return fake;
    return origLoad.apply(this, arguments);
  };
}

const ROOT = path.join(__dirname, "..");
const PORT = 8932;
const BASE = `http://127.0.0.1:${PORT}`;

let pass = 0;
let fail = 0;
const results = [];
function check(name, ok, detail) {
  if (ok) { pass++; results.push(`PASS  ${name}`); }
  else { fail++; results.push(`FAIL  ${name}${detail ? " — " + detail : ""}`); }
}

async function call(action, args, token) {
  // العميل يرسل التوكن في args أيضًا (كما في المساحة) وفي Authorization.
  const body = { ...(args || {}), ...(token ? { token } : {}) };
  const res = await fetch(`${BASE}/api/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ action, args: body, actionCallId: "test" }),
  });
  const parsed = await res.json().catch(() => ({}));
  return { status: res.status, ...parsed };
}

async function runSchema() {
  const { db } = require("@vercel/postgres");
  const sqlText = fs.readFileSync(path.join(ROOT, "schema.sql"), "utf8");
  // D-3 (إصلاح 001.004): مقسّم SQL يحترم الاقتباس بالدولار $$...$$ (و$tag$)
  // والاقتباس المفرد/المزدوج والتعليقات — لا تقسيم على ";" داخل أي منها.
  // التقسيم الساذج السابق على ";" كان يكسر كتلة DO $$ لقيد CHECK على kind
  // (خطأ unterminated dollar-quoted string) فيتعطل الاختبار قبل أي فحص.
  const stmts = splitSqlStatements(sqlText);
  for (const s of stmts) await db.query(s);
  check("schema.sql نفّذ كل الجداول (29 جدولًا + فهارس)", true);
}

// يقسّم نص SQL إلى عبارات على ";" خارج الاقتباس والتعليقات فقط.
function splitSqlStatements(sqlText) {
  const stmts = [];
  let cur = "";
  let i = 0;
  const n = sqlText.length;
  let dollarTag = null; // داخل $$...$$ أو $tag$...$tag$
  let inSingle = false; // '...'
  let inDouble = false; // "..."
  let inLineComment = false; // -- حتى نهاية السطر
  let inBlockComment = false; // /* ... */
  while (i < n) {
    const ch = sqlText[i];
    const next = sqlText[i + 1];
    if (inLineComment) {
      cur += ch;
      if (ch === "\n") inLineComment = false;
      i++;
      continue;
    }
    if (inBlockComment) {
      cur += ch;
      if (ch === "*" && next === "/") { cur += next; i += 2; inBlockComment = false; continue; }
      i++;
      continue;
    }
    if (dollarTag !== null) {
      if (sqlText.startsWith(dollarTag, i)) { cur += dollarTag; i += dollarTag.length; dollarTag = null; continue; }
      cur += ch;
      i++;
      continue;
    }
    if (inSingle) {
      cur += ch;
      if (ch === "'") {
        if (next === "'") { cur += next; i += 2; continue; } // '' هروب داخل السلسلة
        inSingle = false;
      }
      i++;
      continue;
    }
    if (inDouble) {
      cur += ch;
      if (ch === '"') {
        if (next === '"') { cur += next; i += 2; continue; }
        inDouble = false;
      }
      i++;
      continue;
    }
    if (ch === "-" && next === "-") { inLineComment = true; cur += "--"; i += 2; continue; }
    if (ch === "/" && next === "*") { inBlockComment = true; cur += "/*"; i += 2; continue; }
    if (ch === "'") { inSingle = true; cur += ch; i++; continue; }
    if (ch === '"') { inDouble = true; cur += ch; i++; continue; }
    if (ch === "$") {
      const m = /^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/.exec(sqlText.slice(i));
      if (m) { dollarTag = m[0]; cur += dollarTag; i += dollarTag.length; continue; }
      cur += ch; i++; continue; // $1 ونحوه: ليس بداية اقتباس
    }
    if (ch === ";") {
      if (cur.trim()) stmts.push(cur.trim());
      cur = "";
      i++;
      continue;
    }
    cur += ch;
    i++;
  }
  if (cur.trim()) stmts.push(cur.trim());
  return stmts;
}

function startServer() {
  // في وضع Postgres المحلي: الخادم داخل العملية نفسها (لأن بديل @vercel/postgres
  // محقون هنا فقط، وليس في عملية فرعية).
  if (process.env.MRG_LOCAL_PG === "1") {
    const { createServer } = require("../local-server");
    const server = createServer();
    return new Promise((resolve, reject) => {
      server.listen(PORT, "127.0.0.1", () => resolve(server));
      server.on("error", reject);
    });
  }
  return new Promise((resolve, reject) => {
    const p = spawn("node", [path.join(ROOT, "local-server.js")], {
      cwd: ROOT,
      env: { ...process.env, MRG_TEST_PORT: String(PORT) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    p.stdout.on("data", (d) => { out += d; if (out.includes("local test server")) resolve(p); });
    p.stderr.on("data", (d) => { out += d; });
    setTimeout(() => reject(new Error("server did not start: " + out)), 15000);
  });
}

async function waitHealth() {
  for (let i = 0; i < 20; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return await r.json();
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("health never became ready");
}

// صورة PNG صغيرة (1×1) لاختبار رفع وسائط الموقع.
const TINY_PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function main() {
  await runSchema();
  const server = await startServer();
  const { db } = require("@vercel/postgres");
  try {
    const health = await waitHealth();
    check("GET /api/health يعيد ok + postgres", health.ok === true && health.db === "postgres", JSON.stringify(health));
    check("health يعدّ جداول mrg_* فقط (29)", health.mrg_tables === 29, "mrg_tables=" + health.mrg_tables);

    const staticRes = await fetch(`${BASE}/`);
    const html = await staticRes.text();
    check("الصفحة الرئيسية تُقدَّم (200 + عنوان النظام المدمج)", staticRes.status === 200 && html.includes("نظام ادارة المشاريع"), "status=" + staticRes.status);
    const jsRes = await fetch(`${BASE}/assets/`);
    check("مسار غير موجود يعيد 404", jsRes.status === 404, "status=" + jsRes.status);

    // إصلاح حلقة التحديث موجود في الحزمة المبنية (فحص ثابت على ملف JS).
    const jsFile = fs.readdirSync(path.join(ROOT, "assets")).find((f) => f.endsWith(".js"));
    const bundle = fs.readFileSync(path.join(ROOT, "assets", jsFile), "utf8");
    check("الحزمة المبنية: استعلامات ما بعد الدخول مقيدة (enabled:!!e.token)", bundle.includes("enabled:!!"), "no enabled:!! in bundle");
    check("الحزمة المبنية: إعادة التحميل عند 401 مقيدة بوجود توكن (if(a)location.reload)", /if\([A-Za-z_$][A-Za-z0-9_$]*\)location\.reload\(\)/.test(bundle), "no guarded reload in bundle");
    check("الحزمة المبنية: نقطة الأكشنات /api/actions", bundle.includes("/api/actions"), "no /api/actions in bundle");

    // بلا توكن
    const noAuth = await call("getDashboard", {});
    check("أكشن بلا توكن يُرفض 401", noAuth.status === 401, "status=" + noAuth.status);

    // دخول خاطئ: المعالج يرمي خطأ (500 مع رسالة عربية) — سلوك المعاينة.
    const bad = await call("login", { username: "1", password: "x" });
    check("دخول 1/خطأ مرفوض برسالة (500 بلا توكن)", bad.status === 500 && bad.error && typeof bad.error.message === "string" && !bad.data, "status=" + bad.status + " " + JSON.stringify(bad.error || bad.data));

    // دخول صحيح — تكيف R02: بلا دخول 1/1 بكلمة مرور إطلاقاً. مدير اختبار
    // بذري (admintest) يُزرع مباشرة في القاعدة ويدخل به الاختبار؛ والحساب 1
    // يُفحص قراءةً فقط (22/22) عبر listUsers أدناه.
    const ALL_PERMS = ["dashboard","projects","clients","reps","my_tasks","quotations","approval","disbursement","returns","contracts","contract_template_edit","visits","visit_survey","finance_approval","accounts","reports","items","audit","users","hr","notifications","settings"];
    await db.query(
      `INSERT INTO mrg_users (username, password_hash, full_name, role, phone, permissions, active, rev)
       VALUES ($1,$2,$3,'admin','', $4, TRUE, 1)`,
      ["admintest", hashPassword("admintest-local-only"), "مدير اختبار محلي", JSON.stringify(ALL_PERMS)],
    );
    const login = await call("login", { username: "admintest", password: "admintest-local-only" });
    let token = login.data && login.data.token;
    check("دخول مدير الاختبار admintest ناجح + JWT", login.status === 200 && login.data.user && login.data.user.role === "admin" && typeof token === "string" && token.split(".").length === 3, JSON.stringify(login.data && { user: login.data.user }));
    if (!token) throw new Error("no token — cannot continue");
    check("دخول admintest: مدير نظام بصلاحيات 22/22", Array.isArray(login.data.user.permissions) && login.data.user.permissions.length === 22, JSON.stringify(login.data.user.permissions));
    const users0 = await call("listUsers", {}, token);
    const admin0 = users0.status === 200 && users0.data.users.find((u) => u.username === "1");
    check("الحساب 1 قراءة فقط: مدير النظام بصلاحيات 22/22 (بلا دخول به)", !!admin0 && admin0.role === "admin" && admin0.permissions.length === 22, JSON.stringify(admin0));

    // لوحة المتابعة + الإعدادات (بدل bootstrap — لا يوجد bootstrap في المدمج)
    const dash0 = await call("getDashboard", {}, token);
    check("getDashboard: أصفار في أول تشغيل", dash0.status === 200 && dash0.data.projectsCount === 0 && dash0.data.clientsCount === 0 && dash0.data.quotationsCount === 0 && dash0.data.totalDebts === 0, JSON.stringify(dash0.data));
    const settings = await call("getSettings", {}, token);
    check("getSettings: الشركة بصمة المشاعر + س.ت 4031264916 + ضريبة 15", settings.status === 200 && settings.data.companyName === "شركة بصمة المشاعر المتطورة" && settings.data.crNumber === "4031264916" && settings.data.taxRate === 15, JSON.stringify(settings.data));
    check("getSettings: لا يعيد setup_code أصلًا (مخفي بنيويًا)", settings.data.setup_code === undefined && settings.data.setupCodeHash === undefined, JSON.stringify(Object.keys(settings.data)));

    // فني اختبار
    const tech = await call("createUser", { username: "900", password: "900", fullName: "فني اختبار", role: "technician", phone: "", permissions: ["my_tasks", "notifications", "visit_survey"] }, token);
    check("إنشاء مستخدم فني (900)", tech.status === 200 && typeof tech.data.id === "number", JSON.stringify(tech.data));
    const techLogin = await call("login", { username: "900", password: "900" });
    const techToken = techLogin.data && techLogin.data.token;
    check("دخول الفني 900/900 ناجح", techLogin.status === 200 && techLogin.data.ok !== false && typeof techToken === "string", JSON.stringify(techLogin.data && { ok: techLogin.data.ok }));

    // عميل + مشروع P-0001 — v001.003: خانات العميل الجديدة (ملاحظة 4).
    const cl = await call("createClient", { name: "عميل اختبار", clientType: "شركة", phone: "0500000000", crNumber: "4030000001", taxNumber: "300000000100003", email: "test@example.com", city: "مكة", district: "العزيزية", street: "شارع عبدالله خياط", buildingNumber: "12", subNumber: "34", postalCode: "24231" }, token);
    check("إنشاء عميل بالخانات الجديدة (نوع/سجل/بريد/عنوان)", cl.status === 200 && typeof cl.data.id === "number", JSON.stringify(cl.data));
    const clients0 = await call("listClients", {}, token);
    const clRow = clients0.status === 200 && clients0.data.clients.find((c) => c.id === cl.data.id);
    check("قائمة العملاء: كود CL-0001 + النوع شركة + المدينة مكة + العنوان مركّب + 0 عقود", !!clRow && clRow.code === "CL-0001" && clRow.clientType === "شركة" && clRow.crNumber === "4030000001" && clRow.taxNumber === "300000000100003" && clRow.email === "test@example.com" && clRow.city === "مكة" && clRow.district === "العزيزية" && clRow.street === "شارع عبدالله خياط" && clRow.buildingNumber === "12" && clRow.subNumber === "34" && clRow.postalCode === "24231" && clRow.address === "مكة، العزيزية، شارع عبدالله خياط، 12" && clRow.contractsCount === 0, JSON.stringify(clRow));
    // الرصيد الافتتاحي لم يعد مقبولًا: يُمرَّر في الطلب فيُتجاهل ويبقى صفرًا.
    const clBal = await call("createClient", { name: "عميل رصيد", clientType: "مؤسسة", phone: "", crNumber: "", taxNumber: "", email: "", city: "", district: "", street: "", buildingNumber: "", subNumber: "", postalCode: "", openingBalance: 500 }, token);
    check("إنشاء عميل مع openingBalance ينجح لكن الرصيد يُتجاهل", clBal.status === 200 && typeof clBal.data.id === "number", JSON.stringify(clBal.data || clBal.error));
    const clientsBal = await call("listClients", {}, token);
    const balRow = clientsBal.status === 200 && clientsBal.data.clients.find((c) => c.id === clBal.data.id);
    check("الرصيد الافتتاحي للعميل الجديد = 0 رغم تمرير 500", !!balRow && balRow.openingBalance === 0 && balRow.code === "CL-0002", JSON.stringify(balRow));
    const updBal = await call("updateClient", { id: clBal.data.id, name: "عميل رصيد", clientType: "مؤسسة", phone: "", crNumber: "", taxNumber: "", email: "", city: "", district: "", street: "", buildingNumber: "", subNumber: "", postalCode: "", openingBalance: 999 }, token);
    const clientsBal2 = await call("listClients", {}, token);
    const balRow2 = clientsBal2.status === 200 && clientsBal2.data.clients.find((c) => c.id === clBal.data.id);
    check("تعديل العميل مع openingBalance=999 يبقي الرصيد 0", updBal.status === 200 && !!balRow2 && balRow2.openingBalance === 0, JSON.stringify(balRow2));
    const pr = await call("createProject", { clientId: cl.data.id, type: "تركيب كاميرات — اختبار", address: "العزيزية", description: "" }, token);
    check("إنشاء مشروع P-0001", pr.status === 200 && pr.data.serial === "P-0001", JSON.stringify(pr.data));

    // إسناد الفني + قبوله المهمة بنفسه
    const asg = await call("assignTechnicians", { projectId: pr.data.id, technicianIds: [tech.data.id] }, token);
    check("إسناد الفني للمشروع", asg.status === 200 && asg.data.assigned === 1, JSON.stringify(asg.data));
    const tasks = await call("listMyTasks", {}, techToken);
    const task = tasks.data.tasks.find((t) => t.projectId === pr.data.id);
    check("الفني يرى مهمته في مهامي", tasks.status === 200 && task && task.acceptedAt === null, JSON.stringify(tasks.data && tasks.data.tasks));
    const acc = await call("acceptTask", { assignmentId: task.assignmentId }, techToken);
    check("الفني يعتمد مهمته المسندة إليه", acc.status === 200 && acc.data.ok === true, JSON.stringify(acc.data));

    // معاينة موقع: رفع صورة + إرسال التقرير + قبول المعاينة
    const up = await call("uploadSiteMedia", { projectId: pr.data.id, kind: "photo", fileName: "site.jpg", mimeType: "image/jpeg", dataBase64: TINY_PNG_B64 }, techToken);
    check("رفع صورة موقع من الفني", up.status === 200 && typeof up.data.id === "number", JSON.stringify(up.data));
    const media = await call("listSiteMedia", { projectId: pr.data.id }, token);
    check("قائمة وسائط الموقع تعيد رابط data URL", media.status === 200 && media.data.media.length === 1 && media.data.media[0].url.startsWith("data:image/jpeg;base64,"), JSON.stringify(media.data && media.data.media));
    const rep = await call("submitSiteReport", { projectId: pr.data.id, report: "المعاينة سليمة — اختبار" }, techToken);
    check("إرسال تقرير المعاينة", rep.status === 200 && rep.data.ok === true, JSON.stringify(rep.data));
    const dec = await call("decideInspection", { projectId: pr.data.id, decision: "accepted", reason: "" }, token);
    check("قبول المعاينة من مدير المشاريع", dec.status === 200 && dec.data.ok === true, JSON.stringify(dec.data));

    // عرض سعر: 3×500 → فرعي 1500 + ضريبة 225 = 1725
    const q = await call("createQuotation", { projectId: pr.data.id, items: [{ itemId: null, name: "كاميرات 3 ميجا", unit: "حبة", qty: 3, unitPrice: 500 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("إنشاء عرض سعر Q-0001", q.status === 200 && q.data.serial === "Q-0001", JSON.stringify(q.data));
    const qlist = await call("listQuotations", {}, token);
    const qrow = qlist.data.quotations.find((x) => x.serial === "Q-0001");
    check("عرض السعر Q-0001 بإجمالي 1725 (1500 + 15%)", qrow && qrow.total === 1725 && qrow.subtotal === 1500 && qrow.taxAmount === 225, JSON.stringify(qrow));
    const lineId = qrow.items[0].id;
    check("بند العرض: 3 كاميرات × 500", qrow.items.length === 1 && qrow.items[0].qty === 3 && qrow.items[0].unitPrice === 500, JSON.stringify(qrow.items));

    const sent = await call("sendQuotation", { id: q.data.id }, token);
    check("إرسال عرض السعر للعميل", sent.status === 200 && sent.data.ok === true, JSON.stringify(sent.data));
    const cdec = await call("clientDecision", { id: q.data.id, decision: "accepted", note: "" }, token);
    check("قبول العميل لعرض السعر", cdec.status === 200 && cdec.data.ok === true, JSON.stringify(cdec.data));
    const gm = await call("gmDecision", { id: q.data.id, decision: "approved", reason: "" }, token);
    check("اعتماد المدير العام", gm.status === 200 && gm.data.ok === true, JSON.stringify(gm.data));

    const disb = await call("disburse", { quotationId: q.data.id, quotationItemId: lineId, qty: 3 }, token);
    check("صرف المواد كاملة (3 كاميرات)", disb.status === 200 && disb.data.ok === true, JSON.stringify(disb.data));
    const det = await call("getQuotationDetail", { id: q.data.id }, token);
    check("تفصيل العرض يسجّل الصرف (3)", det.status === 200 && det.data.disbursements.length === 1 && det.data.disbursements[0].qty === 3, JSON.stringify(det.data));

    const fin = await call("approveFinancial", { quotationId: q.data.id }, token);
    check("الاعتماد المالي", fin.status === 200 && fin.data.ok === true, JSON.stringify(fin.data));
    const invs = await call("listInvoices", {}, token);
    const inv = invs.data.invoices.find((i) => i.serial === "INV-0001");
    check("إصدار فاتورة INV-0001 بإجمالي 1725", inv && inv.total === 1725, JSON.stringify(inv));

    const led1 = await call("getLedger", {}, token);
    check("ميزان المراجعة متوازن بعد الفاتورة (مدين = دائن = 1725)", led1.status === 200 && led1.data.totalDebit === 1725 && led1.data.totalCredit === 1725 && led1.data.balanced === true, "debit=" + (led1.data && led1.data.totalDebit) + " credit=" + (led1.data && led1.data.totalCredit));
    const tb1 = await call("getTrialBalance", {}, token);
    const tbRow1 = tb1.data.rows.find((r) => r.clientName === "عميل اختبار");
    check("ميزان العملاء: رصيد العميل بعد الفاتورة = 1725", tbRow1 && tbRow1.balance === 1725 && tbRow1.debts === 1725, JSON.stringify(tbRow1));

    const pay = await call("recordPayment", { clientId: cl.data.id, quotationId: q.data.id, invoiceId: inv.id, amount: 1000, kind: "settlement", account: "bank", note: "" }, token);
    check("تسجيل تحصيل 1000", pay.status === 200 && typeof pay.data.id === "number", JSON.stringify(pay.data));

    const ret = await call("createReturn", { quotationId: q.data.id, quotationItemId: lineId, qty: 1, note: "اختبار" }, token);
    check("مرتجع مادة (1 كاميرا)", ret.status === 200 && ret.data.ok === true, JSON.stringify(ret.data));

    const led2 = await call("getLedger", {}, token);
    check("ميزان المراجعة ما زال متوازنًا بعد التحصيل والمرتجع", led2.status === 200 && led2.data.balanced === true && led2.data.totalDebit === led2.data.totalCredit, "debit=" + (led2.data && led2.data.totalDebit) + " credit=" + (led2.data && led2.data.totalCredit));
    const tb2 = await call("getTrialBalance", {}, token);
    const tbRow2 = tb2.data.rows.find((r) => r.clientName === "عميل اختبار");
    check("رصيد العميل النهائي = 1725 − 1000 − 575 = 150", tbRow2 && tbRow2.balance === 150, JSON.stringify(tbRow2));
    const invs2 = await call("listInvoices", {}, token);
    const inv2 = invs2.data.invoices.find((i) => i.serial === "INV-0001");
    check("الفاتورة مدفوعة جزئيًا (paid=1000, status=partial)", inv2 && inv2.paid === 1000 && inv2.status === "partial", JSON.stringify(inv2));

    // ---- الترقيم المتسلسل بعد أول عنصر ----
    const pr2 = await call("createProject", { clientId: cl.data.id, type: "مشروع ثانٍ — اختبار ترقيم", address: "العزيزية", description: "" }, token);
    check("إنشاء مشروع ثانٍ P-0002 (الترقيم لا يتكرر ولا ينكسر)", pr2.status === 200 && pr2.data.serial === "P-0002", JSON.stringify(pr2.data));
    // مسار المعاينة الكامل للمشروع الثاني (إسناد → قبول → صورة → تقرير → قبول)
    await call("assignTechnicians", { projectId: pr2.data.id, technicianIds: [tech.data.id] }, token);
    const tasks2 = await call("listMyTasks", {}, techToken);
    const task2 = tasks2.data.tasks.find((t) => t.projectId === pr2.data.id);
    await call("acceptTask", { assignmentId: task2.assignmentId }, techToken);
    await call("uploadSiteMedia", { projectId: pr2.data.id, kind: "photo", fileName: "site2.jpg", mimeType: "image/jpeg", dataBase64: TINY_PNG_B64 }, techToken);
    await call("submitSiteReport", { projectId: pr2.data.id, report: "معاينة ثانية — اختبار" }, techToken);
    await call("decideInspection", { projectId: pr2.data.id, decision: "accepted", reason: "" }, token);
    const q2 = await call("createQuotation", { projectId: pr2.data.id, items: [{ itemId: null, name: "بند اختبار", unit: "حبة", qty: 1, unitPrice: 100 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("إنشاء عرض سعر ثانٍ Q-0002 بإجمالي 115", q2.status === 200 && q2.data.serial === "Q-0002", JSON.stringify(q2.data));
    const qlist2 = await call("listQuotations", {}, token);
    const qrow2 = qlist2.data.quotations.find((x) => x.serial === "Q-0002");
    check("عرض السعر الثاني إجماليه 115 (100 + 15%)", qrow2 && qrow2.total === 115, JSON.stringify(qrow2));

    // مراجعة R2 تنشئ رقم عرض جديد (سلوك المعاينة كما بُني)
    const rev = await call("createQuotationRevision", { id: q2.data.id }, token);
    check("مراجعة R2 تنشئ رقم عرض جديد Q-0003 (لا Q-0002-R2)", rev.status === 200 && rev.data.serial === "Q-0003" && rev.data.revision === "R2", JSON.stringify(rev.data));
    const qlist3 = await call("listQuotations", {}, token);
    const oldQ2 = qlist3.data.quotations.find((x) => x.serial === "Q-0002");
    check("العرض الأصلي Q-0002 صار مستبدَلًا (supersededBy)", oldQ2 && typeof oldQ2.supersededBy === "number", JSON.stringify(oldQ2));

    // ---- فحوص الصلاحيات ----
    const techApprove = await call("gmDecision", { id: q2.data.id, decision: "approved", reason: "" }, techToken);
    check("الفني لا يستطيع اعتماد المدير العام (403)", techApprove.status === 403, "status=" + techApprove.status);
    const techSettings = await call("updateSettings", { code: "1805", companyName: "X", taxRate: 15, openingBank: 0, openingCash: 0 }, techToken);
    check("الفني لا يستطيع تعديل الإعدادات (403)", techSettings.status === 403, "status=" + techSettings.status);
    const techUsers = await call("createUser", { username: "901", password: "901", fullName: "x", role: "technician", phone: "", permissions: ["my_tasks"] }, techToken);
    check("الفني لا يستطيع إضافة مستخدمين (403)", techUsers.status === 403, "status=" + techUsers.status);

    const del1 = await call("deleteUser", { id: 1 }, token);
    check("حذف حساب مدير النظام (1) مرفوض", del1.status !== 200, "status=" + del1.status + " " + JSON.stringify(del1.data || del1.error));
    const dup = await call("createUser", { username: "900", password: "900", fullName: "مكرر", role: "technician", phone: "", permissions: ["my_tasks"] }, token);
    check("اسم مستخدم مكرر مرفوض", dup.status !== 200, "status=" + dup.status + " " + JSON.stringify(dup.data || dup.error));

    // ---- المناديب + ترقيم العقود الجديد + قوالب العقود ----
    const reps0 = await call("listReps", {}, token);
    const seedRep = reps0.status === 200 && reps0.data.reps.find((r) => r.letter === "س");
    check("المندوب المزروع موجود (بصمة المشاعر / س) وعهده التالي س-س/٤٨/٠١", !!seedRep && seedRep.name === "بصمة المشاعر" && seedRep.contractCount === 0 && seedRep.nextSerial === "س-س/٤٨/٠١", JSON.stringify(seedRep));
    const rep1 = await call("createRep", { letter: "م", name: "مندوب اختبار", mobile: "0550000000", nationalId: "", city: "مكة", district: "العزيزية", street: "شارع عبدالله خياط" }, token);
    check("إنشاء مندوب جديد (حرف م)", rep1.status === 200 && typeof rep1.data.id === "number", JSON.stringify(rep1.data || rep1.error));
    const repDup = await call("createRep", { letter: "م", name: "مكرر", mobile: "", nationalId: "", city: "", district: "", street: "" }, token);
    check("حرف مندوب مكرر مرفوض", repDup.status !== 200, "status=" + repDup.status);
    const repBad = await call("createRep", { letter: "AB", name: "خطأ", mobile: "", nationalId: "", city: "", district: "", street: "" }, token);
    check("حرف غير عربي مرفوض", repBad.status !== 200, "status=" + repBad.status);
    const ctr = await call("createContract", { quotationId: q.data.id, repId: rep1.data.id, type: "عقود كاميرات", title: "عقد اختبار كاميرات" }, token);
    check("تجهيز عقد برقم س-م/٤٨/٠١", ctr.status === 200 && ctr.data.serial === "س-م/٤٨/٠١", JSON.stringify(ctr.data || ctr.error));
    const ctrBadType = await call("createContract", { quotationId: q.data.id, repId: rep1.data.id, type: "عقد وهمي", title: "خطأ" }, token);
    check("نوع عقد غير مسموح مرفوض", ctrBadType.status !== 200, "status=" + ctrBadType.status);
    const reps1 = await call("listReps", {}, token);
    const repAfter = reps1.status === 200 && reps1.data.reps.find((r) => r.id === rep1.data.id);
    check("المندوب بعد العقد: عدد العقود 1 والعقد التالي س-م/٤٨/٠٢", !!repAfter && repAfter.contractCount === 1 && repAfter.nextSerial === "س-م/٤٨/٠٢", JSON.stringify(repAfter));
    const delBlocked = await call("deleteRep", { id: rep1.data.id }, token);
    check("حذف مندوب لديه عقود مرفوض (حماية الحذف)", delBlocked.status !== 200, "status=" + delBlocked.status);
    const rep2 = await call("createRep", { letter: "ن", name: "مندوب بلا عقود", mobile: "", nationalId: "", city: "", district: "", street: "" }, token);
    const delOk = rep2.status === 200 ? await call("deleteRep", { id: rep2.data.id }, token) : false;
    check("حذف مندوب بلا عقود ينجح", !!delOk && delOk.status === 200 && delOk.data.ok === true, JSON.stringify(delOk && (delOk.data || delOk.error)));
    const tplBad = await call("uploadTemplate", { name: "قالب خطأ", contractType: "", fileName: "x.pdf", fileData: "data:application/pdf;base64,AAAA" }, token);
    check("رفع قالب بغير .docx مرفوض", tplBad.status !== 200, "status=" + tplBad.status);
    const tplData = "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64," + Buffer.from("PK\x03\x04test").toString("base64");
    const tpl = await call("uploadTemplate", { name: "قالب اختبار", contractType: "عقود كاميرات", fileName: "template.docx", fileData: tplData }, token);
    check("رفع قالب .docx ينجح", tpl.status === 200 && typeof tpl.data.id === "number", JSON.stringify(tpl.data || tpl.error));
    const tplList = await call("listTemplates", {}, token);
    check("قائمة القوالب تحوي القالب المرفوع دون ملفه", tplList.status === 200 && tplList.data.templates.some((t) => t.id === tpl.data.id && t.isDefault === false && !("fileData" in t)), JSON.stringify(tplList.data));
    const tplGet = await call("getTemplate", { id: tpl.data.id }, token);
    check("جلب القالب يعيد ملفه كاملًا", tplGet.status === 200 && tplGet.data.fileData === tplData, JSON.stringify(tplGet.data && tplGet.data.fileName));
    const tplDef = await call("setDefaultTemplate", { id: tpl.data.id }, token);
    check("تعيين قالب افتراضي ينجح", tplDef.status === 200 && tplDef.data.ok === true, JSON.stringify(tplDef.data || tplDef.error));
    const tplDelDef = await call("deleteTemplate", { id: tpl.data.id }, token);
    check("حذف القالب الافتراضي مرفوض", tplDelDef.status !== 200, "status=" + tplDelDef.status);
    const tpl2 = await call("uploadTemplate", { name: "قالب ثانٍ", contractType: "", fileName: "t2.docx", fileData: tplData }, token);
    const tplDef2 = tpl2.status === 200 ? await call("setDefaultTemplate", { id: tpl2.data.id }, token) : false;
    check("تعيين قالب افتراضي آخر يلغي الأول", !!tplDef2 && tplDef2.status === 200 && tplDef2.data.ok === true, JSON.stringify(tplDef2 && (tplDef2.data || tplDef2.error)));
    const tplDel = await call("deleteTemplate", { id: tpl.data.id }, token);
    check("حذف قالب غير افتراضي ينجح", tplDel.status === 200 && tplDel.data.ok === true, JSON.stringify(tplDel.data || tplDel.error));

    // ---- الزيارات الشهرية ----
    // التاريخ الهجري لليوم (كما يحسبه الخادم: Intl en-u-ca-islamic).
    const hijriPartsOf = (d) => {
      const parts = new Intl.DateTimeFormat("en-u-ca-islamic", { year: "numeric", month: "numeric", day: "numeric" }).formatToParts(d);
      const p = { year: 0, month: 0, day: 0 };
      for (const x of parts) if (x.type === "year") p.year = +x.value; else if (x.type === "month") p.month = +x.value; else if (x.type === "day") p.day = +x.value;
      return p;
    };
    const pad2 = (n) => String(n).padStart(2, "0");
    const todayH = hijriPartsOf(new Date());
    const todayHijri = `${pad2(todayH.day)}/${pad2(todayH.month)}/${todayH.year}`;
    const parseHijri = (s) => { const [d, m, y] = s.split("/").map(Number); return { day: d, month: m, year: y }; };

    // تواريخ عقد الكاميرات: الافتراضي بداية اليوم هجريًا ونهاية بعد 12 شهرًا.
    const contracts0 = await call("listContracts", {}, token);
    const camCtr = contracts0.status === 200 && contracts0.data.contracts.find((c) => c.serial === "س-م/٤٨/٠١");
    check("قائمة العقود تعيد تواريخ عقد الكاميرات (بداية اليوم هجريًا)", !!camCtr && camCtr.startDateHijri === todayHijri, JSON.stringify(camCtr && { start: camCtr.startDateHijri, end: camCtr.endDateHijri, todayHijri }));
    const camEnd = camCtr ? parseHijri(camCtr.endDateHijri) : null;
    check("نهاية عقد الكاميرات بعد 12 شهرًا هجريًا من البداية", !!camEnd && camEnd.year === todayH.year + 1 && camEnd.month === todayH.month && (camEnd.day === todayH.day || camEnd.day === 29), JSON.stringify(camEnd));
    const visitsCam0 = await call("listVisits", {}, token);
    const camVisits = visitsCam0.status === 200 ? visitsCam0.data.visits.filter((v) => v.contractId === ctr.data.id) : [];
    check("عقد غير الصيانة (كاميرات): زيارة واحدة فقط = تاريخ البداية", camVisits.length === 1 && camVisits[0].visitNo === 1 && camVisits[0].scheduledDateHijri === todayHijri, JSON.stringify(camVisits));

    // عقد صيانة ثانٍ على نفس العرض (معتمَد ماليًا) بتواريخ صريحة.
    const maintCtr = await call("createContract", { quotationId: q.data.id, repId: seedRep.id, type: "عقود صيانة", title: "عقد اختبار صيانة", startDateHijri: "01/05/1448", endDateHijri: "01/05/1449" }, token);
    check("تجهيز عقد صيانة برقم س-س/٤٨/٠١ (المندوب س)", maintCtr.status === 200 && maintCtr.data.serial === "س-س/٤٨/٠١", JSON.stringify(maintCtr.data || maintCtr.error));
    const contracts1 = await call("listContracts", {}, token);
    const maintRow = contracts1.status === 200 && contracts1.data.contracts.find((c) => c.id === maintCtr.data.id);
    check("قائمة العقود تعيد تواريخ عقد الصيانة الصريحة", !!maintRow && maintRow.startDateHijri === "01/05/1448" && maintRow.endDateHijri === "01/05/1449", JSON.stringify(maintRow));
    const visitsMaint = async () => {
      const r = await call("listVisits", {}, token);
      return r.status === 200 ? r.data.visits.filter((v) => v.contractId === maintCtr.data.id).sort((a, b) => a.visitNo - b.visitNo) : [];
    };
    const expectedHijri = ["01/05/1448", "01/06/1448", "01/07/1448", "01/08/1448", "01/09/1448", "01/10/1448", "01/11/1448", "01/12/1448", "01/01/1449", "01/02/1449", "01/03/1449", "01/04/1449", "01/05/1449"];
    let mVisits = await visitsMaint();
    check("عقد الصيانة: 13 زيارة (الأولى = البداية ثم أول كل شهر هجري)", mVisits.length === 13, JSON.stringify(mVisits.map((v) => v.scheduledDateHijri)));
    check("زيارات الصيانة: كلها أوائل أشهر هجرية متتابعة حتى 01/05/1449", mVisits.length === 13 && mVisits.every((v, i) => v.scheduledDateHijri === expectedHijri[i] && v.visitNo === i + 1), JSON.stringify(mVisits.map((v) => v.scheduledDateHijri)));
    check("زيارات الصيانة: التواريخ الميلادية تصاعدية", mVisits.length === 13 && mVisits.every((v, i) => i === 0 || v.scheduledDateGregorian > mVisits[i - 1].scheduledDateGregorian), JSON.stringify(mVisits.map((v) => v.scheduledDateGregorian)));

    // تحديث التواريخ يعيد توليد الزيارات المجدولة فقط، ثم نعيد النهاية الأصلية.
    const updDates = await call("updateContractDates", { contractId: maintCtr.data.id, startDateHijri: "01/05/1448", endDateHijri: "01/08/1448" }, token);
    check("تحديث تواريخ العقد ينجح", updDates.status === 200 && updDates.data.ok === true, JSON.stringify(updDates.data || updDates.error));
    mVisits = await visitsMaint();
    check("بعد تقصير النهاية إلى 01/08/1448: الزيارات 4 فقط", mVisits.length === 4 && mVisits[3].scheduledDateHijri === "01/08/1448", JSON.stringify(mVisits.map((v) => v.scheduledDateHijri)));
    const updRestore = await call("updateContractDates", { contractId: maintCtr.data.id, startDateHijri: "01/05/1448", endDateHijri: "01/05/1449" }, token);
    check("إعادة النهاية إلى 01/05/1449 تنجح", updRestore.status === 200 && updRestore.data.ok === true, JSON.stringify(updRestore.data || updRestore.error));
    mVisits = await visitsMaint();
    check("بعد إعادة النهاية: الزيارات 13 مجددًا", mVisits.length === 13 && mVisits[0].scheduledDateHijri === "01/05/1448" && mVisits[12].scheduledDateHijri === "01/05/1449", JSON.stringify(mVisits.map((v) => v.scheduledDateHijri)));

    // مستخدما السكرتارية ومدير المشاريع لدورة الزيارة.
    const sec = await call("createUser", { username: "902", password: "902", fullName: "سكرتارية اختبار", role: "secretariat", phone: "", permissions: ["contracts", "notifications", "visits"] }, token);
    check("إنشاء مستخدم سكرتارية (902)", sec.status === 200 && typeof sec.data.id === "number", JSON.stringify(sec.data || sec.error));
    const pm = await call("createUser", { username: "903", password: "903", fullName: "مدير مشاريع اختبار", role: "projects_manager", phone: "", permissions: ["dashboard", "projects", "clients", "reps", "my_tasks", "quotations", "notifications", "items", "visits", "visit_survey"] }, token);
    check("إنشاء مستخدم مدير مشاريع (903)", pm.status === 200 && typeof pm.data.id === "number", JSON.stringify(pm.data || pm.error));
    const secLogin = await call("login", { username: "902", password: "902" });
    const secToken = secLogin.data && secLogin.data.token;
    check("دخول السكرتارية 902/902 ناجح", secLogin.status === 200 && typeof secToken === "string", JSON.stringify(secLogin.data && { ok: secLogin.data.ok }));
    const pmLogin = await call("login", { username: "903", password: "903" });
    const pmToken = pmLogin.data && pmLogin.data.token;
    check("دخول مدير المشاريع 903/903 ناجح", pmLogin.status === 200 && typeof pmToken === "string", JSON.stringify(pmLogin.data && { ok: pmLogin.data.ok }));

    // الزيارة الأولى (01/05/1448) مستحقة؛ زيارة مستقبلية (01/07/1448) ليست مستحقة.
    const visit1 = mVisits.find((v) => v.visitNo === 1);
    check("الزيارة الأولى للصيانة مستحقة (isDue)", !!visit1 && visit1.isDue === true && visit1.scheduledDateHijri === "01/05/1448", JSON.stringify(visit1));
    const futureVisit = mVisits.find((v) => v.visitNo === 3);
    check("زيارة 01/07/1448 المستقبلية ليست مستحقة", !!futureVisit && futureVisit.isDue === false, JSON.stringify(futureVisit));
    const notifyFuture = await call("notifySecretariat", { visitId: futureVisit.id }, token);
    check("إشعار السكرتارية بزيارة لم يحن موعدها مرفوض", notifyFuture.status !== 200, "status=" + notifyFuture.status);
    const notifySec = await call("notifySecretariat", { visitId: visit1.id }, token);
    check("إشعار السكرتارية بالزيارة المستحقة ينجح", notifySec.status === 200 && notifySec.data.ok === true, JSON.stringify(notifySec.data || notifySec.error));
    mVisits = await visitsMaint();
    check("الزيارة الأولى صارت notified_secretariat", mVisits.find((v) => v.id === visit1.id).status === "notified_secretariat", JSON.stringify(mVisits.find((v) => v.id === visit1.id)));
    const techNotifyPm = await call("notifyProjectsManagement", { visitId: visit1.id }, techToken);
    check("الفني لا يستطيع إشعار إدارة المشاريع (مرفوض)", techNotifyPm.status !== 200, "status=" + techNotifyPm.status);
    const notifyPm = await call("notifyProjectsManagement", { visitId: visit1.id }, secToken);
    check("السكرتارية تشعر إدارة المشاريع ينجح", notifyPm.status === 200 && notifyPm.data.ok === true, JSON.stringify(notifyPm.data || notifyPm.error));
    mVisits = await visitsMaint();
    check("الزيارة الأولى صارت notified_pm", mVisits.find((v) => v.id === visit1.id).status === "notified_pm", JSON.stringify(mVisits.find((v) => v.id === visit1.id)));

    // إسناد → قبول → ملاحظات → عرض سعر.
    const asgV1 = await call("assignVisitTechnician", { visitId: visit1.id, technicianId: tech.data.id }, pmToken);
    check("مدير المشاريع يسند الزيارة للفني 900", asgV1.status === 200 && typeof asgV1.data.assignmentId === "number", JSON.stringify(asgV1.data || asgV1.error));
    mVisits = await visitsMaint();
    const v1Assigned = mVisits.find((v) => v.id === visit1.id);
    check("الزيارة الأولى صارت assigned للفني 900", v1Assigned.status === "assigned" && v1Assigned.technicianId === tech.data.id && v1Assigned.assignmentId === asgV1.data.assignmentId, JSON.stringify(v1Assigned));
    const tasksV1 = await call("listMyTasks", {}, techToken);
    const taskV1 = tasksV1.status === 200 && tasksV1.data.tasks.find((t) => t.assignmentId === asgV1.data.assignmentId);
    check("الفني يرى مهمة الزيارة في مهامي (acceptedAt null)", !!taskV1 && taskV1.acceptedAt === null && taskV1.projectId === pr.data.id, JSON.stringify(taskV1));
    const accV1 = await call("acceptVisitTask", { visitId: visit1.id }, techToken);
    check("الفني يعتمد مهمة الزيارة", accV1.status === 200 && accV1.data.ok === true, JSON.stringify(accV1.data || accV1.error));
    const tasksV1b = await call("listMyTasks", {}, techToken);
    const taskV1b = tasksV1b.status === 200 && tasksV1b.data.tasks.find((t) => t.assignmentId === asgV1.data.assignmentId);
    check("مهامي بعد الاعتماد: acceptedAt + acceptedName = فني اختبار", !!taskV1b && typeof taskV1b.acceptedAt === "string" && taskV1b.acceptedName === "فني اختبار", JSON.stringify(taskV1b));
    mVisits = await visitsMaint();
    const v1Accepted = mVisits.find((v) => v.id === visit1.id);
    check("الزيارة تظهر معتمدة من الفني (acceptedAt غير null)", v1Accepted.status === "accepted" && typeof v1Accepted.acceptedAt === "string" && v1Accepted.acceptedName === "فني اختبار", JSON.stringify(v1Accepted));
    const visitNotes = "تمت الزيارة — يلزم استبدال حساس دخان";
    const notesV1 = await call("recordVisitNotes", { visitId: visit1.id, notes: visitNotes }, techToken);
    check("الفني يسجّل ملاحظات الزيارة", notesV1.status === 200 && notesV1.data.ok === true, JSON.stringify(notesV1.data || notesV1.error));
    mVisits = await visitsMaint();
    check("الزيارة الأولى صارت done وملاحظاتها محفوظة", mVisits.find((v) => v.id === visit1.id).status === "done" && mVisits.find((v) => v.id === visit1.id).notes === visitNotes, JSON.stringify(mVisits.find((v) => v.id === visit1.id)));
    const qFromVisit = await call("createQuotationFromVisit", { visitId: visit1.id }, pmToken);
    check("إنشاء عرض سعر مسودة من الزيارة المنجزة (Q-0004)", qFromVisit.status === 200 && typeof qFromVisit.data.quotationId === "number" && qFromVisit.data.serial === "Q-0004", JSON.stringify(qFromVisit.data || qFromVisit.error));
    const qlistV = await call("listQuotations", {}, pmToken);
    const qVisit = qlistV.status === 200 && qlistV.data.quotations.find((x) => x.id === qFromVisit.data.quotationId);
    check("عرض سعر الزيارة مسودة وملاحظة العميل = ملاحظات الزيارة", !!qVisit && qVisit.serial === "Q-0004" && qVisit.status === "draft" && qVisit.clientNote === visitNotes, JSON.stringify(qVisit));
    mVisits = await visitsMaint();
    const v1Done = mVisits.find((v) => v.id === visit1.id);
    check("الزيارة تحمل رقم عرض سعرها (Q-0004)", v1Done.quotationId === qFromVisit.data.quotationId && v1Done.quotationSerial === "Q-0004", JSON.stringify(v1Done));

    // مسار الرفض: زيارة مستحقة ثانية (تُختار ديناميكيًا).
    mVisits = await visitsMaint();
    const visit2 = mVisits.find((v) => v.status === "scheduled" && v.isDue === true);
    check("زيارة مستحقة ثانية موجودة لمسار الرفض", !!visit2 && visit2.scheduledDateHijri === "01/06/1448", JSON.stringify(visit2));
    const nSec2 = await call("notifySecretariat", { visitId: visit2.id }, secToken);
    check("مسار الرفض: إشعار السكرتارية ينجح", nSec2.status === 200 && nSec2.data.ok === true, JSON.stringify(nSec2.data || nSec2.error));
    const nPm2 = await call("notifyProjectsManagement", { visitId: visit2.id }, secToken);
    check("مسار الرفض: إشعار إدارة المشاريع ينجح", nPm2.status === 200 && nPm2.data.ok === true, JSON.stringify(nPm2.data || nPm2.error));
    const asgV2 = await call("assignVisitTechnician", { visitId: visit2.id, technicianId: tech.data.id }, pmToken);
    check("مسار الرفض: إسناد الزيارة ينجح", asgV2.status === 200 && typeof asgV2.data.assignmentId === "number", JSON.stringify(asgV2.data || asgV2.error));
    const delAssigned = await call("deleteVisit", { visitId: visit2.id }, token);
    check("حذف زيارة مسندة (assigned) مرفوض", delAssigned.status !== 200, "status=" + delAssigned.status);
    const rejectReason = "مشغول في مهمة أخرى";
    const rejV2 = await call("rejectVisitTask", { visitId: visit2.id, reason: rejectReason }, techToken);
    check("الفني يرفض مهمة الزيارة مع سبب", rejV2.status === 200 && rejV2.data.ok === true, JSON.stringify(rejV2.data || rejV2.error));
    mVisits = await visitsMaint();
    const v2Rejected = mVisits.find((v) => v.id === visit2.id);
    check("الزيارة المرفوضة: rejected وملاحظاتها تحوي السبب", v2Rejected.status === "rejected" && v2Rejected.notes.includes(rejectReason), JSON.stringify(v2Rejected));
    const asgV2b = await call("assignVisitTechnician", { visitId: visit2.id, technicianId: tech.data.id }, pmToken);
    check("إعادة إسناد الزيارة المرفوضة تنجح بإسناد جديد", asgV2b.status === 200 && typeof asgV2b.data.assignmentId === "number" && asgV2b.data.assignmentId !== asgV2.data.assignmentId, JSON.stringify(asgV2b.data || asgV2b.error));
    const accV2 = await call("acceptVisitTask", { visitId: visit2.id }, techToken);
    check("الفني يعتمد الزيارة بعد إعادة إسنادها", accV2.status === 200 && accV2.data.ok === true, JSON.stringify(accV2.data || accV2.error));
    mVisits = await visitsMaint();
    check("الزيارة الثانية صارت accepted بعد إعادة الإسناد", mVisits.find((v) => v.id === visit2.id).status === "accepted", JSON.stringify(mVisits.find((v) => v.id === visit2.id)));

    // حماية الحذف: منجزة/معتمدة مرفوضة، ومجدولة مستقبلية تنجح.
    const delDone = await call("deleteVisit", { visitId: visit1.id }, token);
    check("حذف زيارة منجزة (done) مرفوض", delDone.status !== 200, "status=" + delDone.status);
    const delAccepted = await call("deleteVisit", { visitId: visit2.id }, token);
    check("حذف زيارة معتمدة (accepted) مرفوض", delAccepted.status !== 200, "status=" + delAccepted.status);
    mVisits = await visitsMaint();
    const lastVisit = mVisits[mVisits.length - 1];
    check("آخر زيارة مجدولة مستقبلية (01/05/1449)", !!lastVisit && lastVisit.scheduledDateHijri === "01/05/1449" && lastVisit.status === "scheduled" && lastVisit.isDue === false, JSON.stringify(lastVisit));
    const delFuture = await call("deleteVisit", { visitId: lastVisit.id }, token);
    check("حذف زيارة مجدولة مستقبلية ينجح", delFuture.status === 200 && delFuture.data.ok === true, JSON.stringify(delFuture.data || delFuture.error));
    mVisits = await visitsMaint();
    check("الزيارة المحذوفة اختفت من القائمة (12 زيارة باقية)", mVisits.length === 12 && !mVisits.some((v) => v.id === lastVisit.id), JSON.stringify(mVisits.map((v) => v.visitNo)));

    // ---- تعديلات v001.003: العقود (أنواع/حالات/حذف)، عدم الإسناد، التقارير ----
    // عدد عقود العميل قبل العقد الجديد: عقدا الكاميرات والصيانة.
    const clientsMid = await call("listClients", {}, token);
    const clMid = clientsMid.status === 200 && clientsMid.data.clients.find((c) => c.id === cl.data.id);
    check("قائمة العملاء: عقود عميل الاختبار = 2 قبل العقد الجديد", !!clMid && clMid.contractsCount === 2, JSON.stringify(clMid && clMid.contractsCount));
    // عقد «عقود أخرى» بلا عنوان: يُركَّب من المدينة/الحي/الشارع، وحالته «لم يبدأ».
    const ctrOther = await call("createContract", { quotationId: q.data.id, repId: rep1.data.id, type: "عقود أخرى", city: "جدة", district: "الروضة", street: "شارع الأمير سلطان", crNumber: "4030000000" }, token);
    check("تجهيز عقد «عقود أخرى» برقم س-م/٤٨/٠٢", ctrOther.status === 200 && ctrOther.data.serial === "س-م/٤٨/٠٢", JSON.stringify(ctrOther.data || ctrOther.error));
    const contracts2 = await call("listContracts", {}, token);
    const otherRow = contracts2.status === 200 && contracts2.data.contracts.find((c) => c.id === ctrOther.data.id);
    check("عقد «عقود أخرى»: العنوان مركّب + الحالة لم يبدأ + السجل التجاري + زيارة واحدة", !!otherRow && otherRow.title === "جدة، الروضة، شارع الأمير سلطان" && otherRow.status === "لم يبدأ" && otherRow.city === "جدة" && otherRow.district === "الروضة" && otherRow.street === "شارع الأمير سلطان" && otherRow.crNumber === "4030000000" && otherRow.visitsTotal === 1 && otherRow.visitsDone === 0, JSON.stringify(otherRow));
    // الحالات الخمس بالدور على العقد الجديد.
    const fiveStatuses = ["ساري", "قارب على الانتهاء", "لم يبدأ", "منتهي", "ملغي"];
    let cycleOk = true;
    for (const st of fiveStatuses) {
      const upd = await call("updateContractStatus", { id: ctrOther.data.id, status: st }, token);
      if (upd.status !== 200) { cycleOk = false; break; }
      const lc = await call("listContracts", {}, token);
      const row = lc.status === 200 && lc.data.contracts.find((c) => c.id === ctrOther.data.id);
      if (!row || row.status !== st) { cycleOk = false; break; }
    }
    check("تحديث حالة العقد إلى كل من الحالات الخمس", cycleOk);
    // قيمة قديمة (signed) تُقبل وتُحوَّل إلى «ساري».
    const legacySt = await call("updateContractStatus", { id: ctrOther.data.id, status: "signed" }, token);
    const contractsLegacy = await call("listContracts", {}, token);
    const legacyRow = contractsLegacy.status === 200 && contractsLegacy.data.contracts.find((c) => c.id === ctrOther.data.id);
    check("قيمة الحالة القديمة signed تُقبل وتُقرأ «ساري»", legacySt.status === 200 && !!legacyRow && legacyRow.status === "ساري", JSON.stringify(legacyRow && legacyRow.status));
    // حماية حذف العقد: عقد الصيانة له زيارة منجزة، وعقد «أخرى» له فاتورة.
    const delMaint = await call("deleteContract", { id: maintCtr.data.id }, token);
    check("حذف عقد له زيارة منجزة مرفوض", delMaint.status !== 200, "status=" + delMaint.status);
    await call("updateContractStatus", { id: ctrOther.data.id, status: "منتهي" }, token);
    const delOther = await call("deleteContract", { id: ctrOther.data.id }, token);
    check("حذف عقد له فاتورة (عرضه Q-0001) مرفوض", delOther.status !== 200, "status=" + delOther.status);
    // عقد قابل للحذف: اعتماد Q-0003 (R2) حتى التعميد دون اعتماد مالي.
    // v001.005 (بند 6): المراجعة الجديدة فاضية — تُملأ بنودها أولًا
    // (تحرير المسودة) قبل الإرسال؛ وإرسالها فاضية مرفوض من الخادم.
    const sentEmpty = await call("sendQuotation", { id: rev.data.id }, token);
    check("إرسال المراجعة الفاضية (بلا بنود) مرفوض", sentEmpty.status !== 200, "status=" + sentEmpty.status);
    const fillRev = await call("updateQuotation", { id: rev.data.id, items: [{ itemId: null, name: "بند اختبار", unit: "حبة", qty: 1, unitPrice: 100 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("ملء المراجعة الفاضية ببند واحد ينجح", fillRev.status === 200 && fillRev.data.ok === true, JSON.stringify(fillRev.data || fillRev.error));
    const sent3 = await call("sendQuotation", { id: rev.data.id }, token);
    const cdec3 = await call("clientDecision", { id: rev.data.id, decision: "accepted", note: "" }, token);
    const gm3 = await call("gmDecision", { id: rev.data.id, decision: "approved", reason: "" }, token);
    check("اعتماد Q-0003 (R2) حتى التعميد دون اعتماد مالي", sent3.status === 200 && cdec3.status === 200 && gm3.status === 200, JSON.stringify({ sent3: sent3.status, cdec3: cdec3.status, gm3: gm3.status }));
    const ctrDel = await call("createContract", { quotationId: rev.data.id, repId: seedRep.id, type: "عقود كاميرات", title: "عقد اختبار للحذف", city: "مكة", district: "العزيزية", street: "شارع اختبار", crNumber: "" }, token);
    check("تجهيز عقد للحذف برقم س-س/٤٨/٠٢", ctrDel.status === 200 && ctrDel.data.serial === "س-س/٤٨/٠٢", JSON.stringify(ctrDel.data || ctrDel.error));
    await call("updateContractStatus", { id: ctrDel.data.id, status: "ساري" }, token);
    const delActive = await call("deleteContract", { id: ctrDel.data.id }, token);
    check("حذف عقد سارٍ مرفوض", delActive.status !== 200, "status=" + delActive.status);
    await call("updateContractStatus", { id: ctrDel.data.id, status: "لم يبدأ" }, token);
    const delOk2 = await call("deleteContract", { id: ctrDel.data.id }, token);
    check("حذف عقد بلا عمل منجز ينجح", delOk2.status === 200 && delOk2.data.ok === true, JSON.stringify(delOk2.data || delOk2.error));
    const contracts3 = await call("listContracts", {}, token);
    check("العقد المحذوف اختفى من قائمة العقود", contracts3.status === 200 && !contracts3.data.contracts.some((c) => c.id === ctrDel.data.id), JSON.stringify(contracts3.data && contracts3.data.contracts.map((c) => c.serial)));
    const visitsDel = await call("listVisits", {}, token);
    check("زيارة العقد المحذوف حُذفت معه", visitsDel.status === 200 && !visitsDel.data.visits.some((v) => v.contractId === ctrDel.data.id), "visits=" + (visitsDel.data && visitsDel.data.visits.length));

    // «عدم الإسناد»: مشروع بلا معاينة يُنشأ له عرض سعر.
    const pr3 = await call("createProject", { clientId: cl.data.id, type: "توريد بلا إسناد — اختبار", address: "مكة", description: "" }, token);
    check("إنشاء مشروع ثالث P-0003", pr3.status === 200 && pr3.data.serial === "P-0003", JSON.stringify(pr3.data));
    const qNoInsp = await call("createQuotation", { projectId: pr3.data.id, items: [{ itemId: null, name: "بند اختبار", unit: "حبة", qty: 1, unitPrice: 50 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("عرض سعر بلا معاينة وبلا «عدم إسناد» مرفوض", qNoInsp.status !== 200, "status=" + qNoInsp.status);
    const noAsg = await call("setNoAssignment", { projectId: pr3.data.id, noAssignment: true }, token);
    check("تفعيل «عدم الإسناد» للمشروع ينجح", noAsg.status === 200 && noAsg.data.ok === true, JSON.stringify(noAsg.data || noAsg.error));
    const projects3 = await call("listProjects", {}, token);
    const pr3Row = projects3.status === 200 && projects3.data.projects.find((p) => p.id === pr3.data.id);
    check("قائمة المشاريع تعيد noAssignment=true للمشروع الثالث", !!pr3Row && pr3Row.noAssignment === true, JSON.stringify(pr3Row && pr3Row.noAssignment));
    const q3 = await call("createQuotation", { projectId: pr3.data.id, items: [{ itemId: null, name: "بند اختبار", unit: "حبة", qty: 1, unitPrice: 50 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("عرض سعر مع «عدم الإسناد» ينجح دون معاينة (Q-0005)", q3.status === 200 && q3.data.serial === "Q-0005", JSON.stringify(q3.data || q3.error));

    // تقارير دعم اتخاذ القرار (ملاحظة 7).
    await call("updateContractStatus", { id: ctrOther.data.id, status: "قارب على الانتهاء" }, token);
    const rep001 = await call("getDecisionReports", {}, token);
    check("getDecisionReports يعيد كل الأقسام", rep001.status === 200 && rep001.data && Array.isArray(rep001.data.projectsByStatus) && Array.isArray(rep001.data.quotationsByStatus) && Array.isArray(rep001.data.contractsByStatus) && Array.isArray(rep001.data.contractsExpiringSoon) && rep001.data.revenue && Array.isArray(rep001.data.topClients) && rep001.data.visitsSummary && Array.isArray(rep001.data.monthlyTrend) && Array.isArray(rep001.data.technicianWorkload), JSON.stringify(rep001.data && Object.keys(rep001.data)));
    if (rep001.status !== 200) throw new Error("getDecisionReports failed — cannot continue: " + JSON.stringify(rep001.error || rep001.data));
    check("التقارير: الإيرادات (فاتورة 1725، مدفوع 1000، متبقٍ 725)", rep001.data.revenue.invoicedTotal === 1725 && rep001.data.revenue.paidTotal === 1000 && rep001.data.revenue.remainingTotal === 725, JSON.stringify(rep001.data.revenue));
    const qlistRep = await call("listQuotations", {}, token);
    const expectedQTot = qlistRep.status === 200 ? qlistRep.data.quotations.reduce((s, x) => s + x.total, 0) : -1;
    check("التقارير: إجمالي عروض الأسعار = مجموع قائمة العروض", rep001.data.revenue.quotationsTotal === expectedQTot, "quotationsTotal=" + rep001.data.revenue.quotationsTotal + " expected=" + expectedQTot);
    const top1 = rep001.data.topClients[0];
    check("التقارير: أكبر عميل = عميل اختبار (1725/1000/725)", !!top1 && top1.clientName === "عميل اختبار" && top1.total === 1725 && top1.paid === 1000 && top1.remaining === 725, JSON.stringify(top1));
    check("التقارير: العقود قاربت الانتهاء تحوي عقد «أخرى»", rep001.data.contractsExpiringSoon.some((c) => c.id === ctrOther.data.id && c.serial === "س-م/٤٨/٠٢"), JSON.stringify(rep001.data.contractsExpiringSoon));
    const visitsNow = await call("listVisits", {}, token);
    check("التقارير: ملخص الزيارات (منجزة ≥ 1، متأخرة ≥ 1، الإجمالي = كل الزيارات)", rep001.data.visitsSummary.done >= 1 && rep001.data.visitsSummary.overdue >= 1 && rep001.data.visitsSummary.total === visitsNow.data.visits.length, JSON.stringify(rep001.data.visitsSummary));
    const nowD = new Date();
    const curMonth = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, "0")}`;
    const trendNow = rep001.data.monthlyTrend.find((m) => m.month === curMonth);
    check("التقارير: الاتجاه الشهري 6 أشهر والشهر الحالي (3 مشاريع، 5 عروض، فاتورة 1725)", rep001.data.monthlyTrend.length === 6 && !!trendNow && trendNow.projects === 3 && trendNow.quotations === 5 && trendNow.invoices === 1 && trendNow.revenue === 1725, JSON.stringify(rep001.data.monthlyTrend));
    const techLoad = rep001.data.technicianWorkload.find((t) => t.technicianId === tech.data.id);
    check("التقارير: عبء الفني 900 (مسند ≥ 2، مقبول ≥ 2، زيارات منجزة 1)", !!techLoad && techLoad.assigned >= 2 && techLoad.accepted >= 2 && techLoad.visitsDone === 1, JSON.stringify(techLoad));
    const repFilt = await call("getDecisionReports", { clientId: cl.data.id }, token);
    check("التقارير: فلترة بالعميل (أكبر عميل واحد فقط)", repFilt.status === 200 && repFilt.data.topClients.length === 1 && repFilt.data.topClients[0].clientName === "عميل اختبار", JSON.stringify(repFilt.data.topClients));
    const repType = await call("getDecisionReports", { contractType: "عقود أخرى" }, token);
    check("التقارير: فلترة بنوع العقد (عقد واحد «أخرى»)", repType.status === 200 && repType.data.contractsByStatus.length === 1 && repType.data.contractsByStatus[0].count === 1, JSON.stringify(repType.data.contractsByStatus));
    const repRange = await call("getDecisionReports", { from: "2000-01-01", to: "2000-12-31" }, token);
    check("التقارير: فلترة بتاريخ قديم تعيد أصفارًا (12 شهرًا في الاتجاه)", repRange.status === 200 && repRange.data.projectsByStatus.length === 0 && repRange.data.revenue.invoicedTotal === 0 && repRange.data.monthlyTrend.length === 12, JSON.stringify(repRange.data && { projects: repRange.data.projectsByStatus, revenue: repRange.data.revenue, months: repRange.data.monthlyTrend.length }));

    // صلاحية تعديل قالب العقد (ملاحظة 1): سكرتارية بلا الصلاحية تُرفض، ومعها تنجح.
    const tplUser = await call("createUser", { username: "904", password: "904", fullName: "سكرتارية قوالب", role: "secretariat", phone: "", permissions: ["contracts", "notifications", "visits"] }, token);
    check("إنشاء مستخدم سكرتارية 904 بلا صلاحية تعديل القوالب", tplUser.status === 200 && typeof tplUser.data.id === "number", JSON.stringify(tplUser.data || tplUser.error));
    const tplLogin = await call("login", { username: "904", password: "904" });
    const tplToken = tplLogin.data && tplLogin.data.token;
    const tplNoPerm = await call("uploadTemplate", { name: "قالب بلا صلاحية", contractType: "", fileName: "noperm.docx", fileData: tplData }, tplToken);
    check("رفع قالب بلا صلاحية contract_template_edit مرفوض", tplNoPerm.status !== 200 && tplNoPerm.error && /صلاحية/.test(tplNoPerm.error.message || ""), "status=" + tplNoPerm.status + " " + JSON.stringify(tplNoPerm.error));
    const tplGrant = await call("updateUser", { id: tplUser.data.id, fullName: "سكرتارية قوالب", role: "secretariat", phone: "", permissions: ["contracts", "notifications", "visits", "contract_template_edit"], active: true, password: "" }, token);
    check("منح صلاحية تعديل القوالب للمستخدم 904", tplGrant.status === 200 && tplGrant.data.ok === true, JSON.stringify(tplGrant.data || tplGrant.error));
    const tplLogin2 = await call("login", { username: "904", password: "904" });
    const tplToken2 = tplLogin2.data && tplLogin2.data.token;
    const tplWithPerm = await call("uploadTemplate", { name: "قالب بصلاحية", contractType: "", fileName: "withperm.docx", fileData: tplData }, tplToken2);
    check("رفع قالب مع صلاحية contract_template_edit ينجح", tplWithPerm.status === 200 && typeof tplWithPerm.data.id === "number", JSON.stringify(tplWithPerm.data || tplWithPerm.error));

    // ---- استبيان زيارة الموقع (ملاحظة 8) ----
    // الزيارة الثانية (visit2) ما زالت accepted بعد مسار الرفض وإعادة الإسناد،
    // فهي زيارة الاستبيان؛ الزيارة الأولى أُكملت بملاحظاتها (done) فلا تصلح.
    // مفاتيح البنود الـ 19 بالترتيب: 9 بنود إطفاء ثم 10 بنود سلامة.
    const SURVEY_ITEM_KEYS = ["fire_boxes", "auto_sprinkler", "dry_network", "wet_network", "kitchen_suppression", "electrical_rooms", "jockey_pump", "lightning_rod", "gas_leak", "early_warning", "emergency_lights", "generator", "pressure_points", "suction_points", "emergency_doors", "alarm_exits", "fire_exits", "emergency_stairs", "fire_extinguishers"];
    // مزيج الاختيارات للاستبيان الكامل: installation / maintenance / ok،
    // و note مع ملاحظة لآخر بندين (emergency_stairs و fire_extinguishers).
    const SURVEY_CHOICES = ["installation", "installation", "maintenance", "maintenance", "ok", "ok", "ok", "installation", "maintenance", "ok", "maintenance", "ok", "installation", "ok", "maintenance", "ok", "ok", "note", "note"];
    const buildSurveyItems = () => SURVEY_ITEM_KEYS.map((itemKey, i) => ({ itemKey, choice: SURVEY_CHOICES[i], note: SURVEY_CHOICES[i] === "note" ? "يلزم متابعة — اختبار" : "" }));
    // فني ثانٍ (905) غير مسند للزيارة — لإثبات رفض الإرسال من غير المسند إليه.
    await call("createUser", { username: "905", password: "905", fullName: "فني اختبار ثانٍ", role: "technician", phone: "", permissions: ["my_tasks", "notifications"] }, token);
    const tech2Login = await call("login", { username: "905", password: "905" });
    const tech2Token = tech2Login.data && tech2Login.data.token;
    if (!tech2Token) throw new Error("no tech2 token — cannot continue");

    const subShort = await call("submitVisitSurvey", { visitId: visit2.id, items: buildSurveyItems().slice(0, 18), media: [] }, techToken);
    check("استبيان الزيارة بـ 18 بندًا فقط (ناقص) مرفوض", subShort.status !== 200, "status=" + subShort.status + " " + JSON.stringify(subShort.data || subShort.error));
    const emptyNoteItems = buildSurveyItems();
    emptyNoteItems[0] = { itemKey: "fire_boxes", choice: "note", note: "" };
    const subEmptyNote = await call("submitVisitSurvey", { visitId: visit2.id, items: emptyNoteItems, media: [] }, techToken);
    check("استبيان الزيارة باختيار note دون ملاحظة مرفوض", subEmptyNote.status !== 200, "status=" + subEmptyNote.status + " " + JSON.stringify(subEmptyNote.data || subEmptyNote.error));
    const subOther = await call("submitVisitSurvey", { visitId: visit2.id, items: buildSurveyItems(), media: [] }, tech2Token);
    check("استبيان الزيارة من فني غير مسند للزيارة مرفوض", subOther.status !== 200, "status=" + subOther.status + " " + JSON.stringify(subOther.data || subOther.error));
    const subOk = await call("submitVisitSurvey", { visitId: visit2.id, items: buildSurveyItems(), media: [{ kind: "photo", fileName: "survey.png", mimeType: "image/png", dataBase64: TINY_PNG_B64 }] }, techToken);
    check("إرسال استبيان الزيارة من الفني المسند (19 بندًا + صورة) ينجح ويعيد surveyId", subOk.status === 200 && typeof subOk.data.surveyId === "number", JSON.stringify(subOk.data || subOk.error));
    const surveyId = subOk.data && subOk.data.surveyId;
    if (typeof surveyId !== "number") throw new Error("no surveyId — cannot continue survey checks");
    const gotSurvey = await call("getVisitSurvey", { visitId: visit2.id }, techToken);
    check("جلب الاستبيان كالفني يعيد 19 بندًا وملف وسائط واحدًا", gotSurvey.status === 200 && Array.isArray(gotSurvey.data.items) && gotSurvey.data.items.length === 19 && Array.isArray(gotSurvey.data.media) && gotSurvey.data.media.length === 1, JSON.stringify(gotSurvey.data && { items: gotSurvey.data.items && gotSurvey.data.items.length, media: gotSurvey.data.media && gotSurvey.data.media.length }));
    const surveysPm = await call("listVisitSurveys", { status: "submitted" }, pmToken);
    const surveyRow = surveysPm.status === 200 && Array.isArray(surveysPm.data.surveys) ? surveysPm.data.surveys.find((s) => s.visitId === visit2.id) : null;
    check("قائمة الاستبيانات (مدير المشاريع) تحوي الاستبيان submitted مع ملاحظتين وملف واحد", surveysPm.status === 200 && !!surveyRow && surveyRow.status === "submitted" && surveyRow.noteCount >= 2 && surveyRow.mediaCount === 1, JSON.stringify(surveyRow));
    const visitsSurvey = await call("listVisits", {}, token);
    const v2Survey = visitsSurvey.status === 200 && visitsSurvey.data.visits.find((v) => v.id === visit2.id);
    check("قائمة الزيارات: الزيارة الثانية hasSurvey=true و surveyStatus=submitted", !!v2Survey && v2Survey.hasSurvey === true && v2Survey.surveyStatus === "submitted", JSON.stringify(v2Survey));
    const revTech = await call("reviewVisitSurvey", { surveyId, reviewNote: "مراجعة الفني" }, techToken);
    check("مراجعة الاستبيان من الفني مرفوضة", revTech.status !== 200, "status=" + revTech.status + " " + JSON.stringify(revTech.data || revTech.error));
    const revPm = await call("reviewVisitSurvey", { surveyId, reviewNote: "تمت المراجعة — اختبار" }, pmToken);
    check("مراجعة الاستبيان من مدير المشاريع تنجح", revPm.status === 200 && revPm.data.ok === true, JSON.stringify(revPm.data || revPm.error));
    const gotReviewed = await call("getVisitSurvey", { visitId: visit2.id }, token);
    check("الاستبيان بعد المراجعة حالته reviewed", gotReviewed.status === 200 && gotReviewed.data.survey && gotReviewed.data.survey.status === "reviewed", JSON.stringify(gotReviewed.data && gotReviewed.data.survey));
    const subAgain = await call("submitVisitSurvey", { visitId: visit2.id, items: buildSurveyItems(), media: [] }, techToken);
    check("إعادة إرسال استبيان لنفس الزيارة مرفوضة", subAgain.status !== 200, "status=" + subAgain.status + " " + JSON.stringify(subAgain.data || subAgain.error));
    const visitsDone = await call("listVisits", {}, token);
    const v2Done = visitsDone.status === 200 && visitsDone.data.visits.find((v) => v.id === visit2.id);
    const qFromVisit2 = await call("createQuotationFromVisit", { visitId: visit2.id }, pmToken);
    const qlistV2 = await call("listQuotations", {}, pmToken);
    const qVisit2 = qlistV2.status === 200 && qFromVisit2.status === 200 ? qlistV2.data.quotations.find((x) => x.id === qFromVisit2.data.quotationId) : null;
    check("الزيارة done بعد الاستبيان وإنشاء عرض سعر مسودة منها (Q-0006)", !!v2Done && v2Done.status === "done" && qFromVisit2.status === 200 && typeof qFromVisit2.data.quotationId === "number" && qFromVisit2.data.serial === "Q-0006" && !!qVisit2 && qVisit2.status === "draft", JSON.stringify({ visit: v2Done && v2Done.status, quotation: qFromVisit2.data || qFromVisit2.error, draft: qVisit2 && qVisit2.status }));

    // ---- التنظيف: تصفير بكود خاطئ ثم صحيح ----
    const resetBad = await call("resetSystem", { code: "0000" }, token);
    check("التصفير بكود خاطئ مرفوض", resetBad.status !== 200, "status=" + resetBad.status);
    const reset = await call("resetSystem", { code: "1805" }, token);
    check("تصفير النظام بكود 1805", reset.status === 200 && reset.data.ok === true, JSON.stringify(reset.data));
    // تكيف R02: التصفير مسح مدير الاختبار مع باقي المستخدمين (بقي الحساب 1
    // فقط) فمات توكنه — يُعاد زرعه مباشرة في القاعدة ويدخل به من جديد،
    // بلا دخول 1/1 إطلاقاً، لتكملة فحوص ما بعد التصفير.
    await db.query(
      `INSERT INTO mrg_users (username, password_hash, full_name, role, phone, permissions, active, rev)
       VALUES ($1,$2,$3,'admin','', $4, TRUE, 1)`,
      ["admintest", hashPassword("admintest-local-only"), "مدير اختبار محلي", JSON.stringify(ALL_PERMS)],
    );
    const loginAfter = await call("login", { username: "admintest", password: "admintest-local-only" });
    token = loginAfter.data && loginAfter.data.token;
    check("بعد التصفير: دخول مدير الاختبار المعاد زرعه ناجح", loginAfter.status === 200 && typeof token === "string", "status=" + loginAfter.status);
    const dash2 = await call("getDashboard", {}, token);
    check("بعد التصفير: أصفار مجددًا", dash2.status === 200 && dash2.data.projectsCount === 0 && dash2.data.clientsCount === 0 && dash2.data.quotationsCount === 0, JSON.stringify(dash2.data));
    const usersAfter = await call("listUsers", {}, token);
    check("بعد التصفير: المستخدمون = مدير النظام (1) + مدير الاختبار المعاد زرعه (تكيف R02 بدل دخول 1/1)", usersAfter.status === 200 && usersAfter.data.users.length === 2 && usersAfter.data.users.some((u) => u.username === "1") && usersAfter.data.users.some((u) => u.username === "admintest"), JSON.stringify(usersAfter.data.users));
    const led3 = await call("getLedger", {}, token);
    check("بعد التصفير: ميزان المراجعة صفر ومتوازن + دليل الحسابات 13", led3.status === 200 && led3.data.totalDebit === 0 && led3.data.totalCredit === 0 && led3.data.accounts.length === 13, JSON.stringify(led3.data && { totalDebit: led3.data.totalDebit, totalCredit: led3.data.totalCredit, accounts: led3.data.accounts.length }));
    const settings2 = await call("getSettings", {}, token);
    check("بعد التصفير: الإعدادات باقية (الشركة + ضريبة 15)", settings2.status === 200 && settings2.data.companyName === "شركة بصمة المشاعر المتطورة" && settings2.data.taxRate === 15, JSON.stringify(settings2.data));
    const visitsAfter = await call("listVisits", {}, token);
    check("بعد التصفير: الزيارات فارغة (مُسحت مع التصفير)", visitsAfter.status === 200 && Array.isArray(visitsAfter.data.visits) && visitsAfter.data.visits.length === 0, JSON.stringify(visitsAfter.data));
  } finally {
    if (server.kill) server.kill();
    else server.close();
  }

  console.log("\n" + results.join("\n"));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error("TEST CRASH:", e);
  console.log("\n" + results.join("\n"));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(1);
});
