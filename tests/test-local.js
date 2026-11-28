// النظام المدمج — اختبار محلي كامل ضد Neon (جداول mrg_* فقط).
// - ينفّذ schema.sql (idempotent) ثم يشغّل local-server.js.
// - يختبر: الصحة، دخول 1/1، دورة كاملة (عميل → مشروع → إسناد فني → قبول
//   المهمة → معاينة موقع (صورة) → قبول المعاينة → عرض سعر → إرسال → قبول
//   العميل → اعتماد المدير العام → صرف مواد → اعتماد مالي → فاتورة
//   INV-0001 → ميزان مراجعة متوازن → تحصيل → مرتجع → رصيد نهائي)، الترقيم
//   المتسلسل، مراجعة R2 برقم جديد، ورفض الصلاحيات (فني يحاول الاعتماد،
//   تعديل الإعدادات، إضافة مستخدمين؛ حذف حساب 1؛ اسم مستخدم مكرر)، ثم
//   التصفير بكود خاطئ (مرفوض) وبالكود 1805 (يعود النظام فارغًا).
// - ينظّف بعد نفسه (تصفير النظام) ويعيد النظام إلى حالة أول تشغيل
//   (مدير النظام 1 فقط + دليل الحسابات + الإعدادات).
// - لا يوجد bootstrap في النظام المدمج: لوحة المتابعة getDashboard
//   والإعدادات getSettings تقومان مقامه في الفحوص.
// - دخول خاطئ في النظام المدمج يرمي خطأ من المعالج (500 مع رسالة عربية)،
//   لا يعيد 200 مع ok:false كما في نظام 1 — الفحص يعكس سلوك المعاينة.
// - لا يقرأ ولا يكتب kma_records أو mshry_records أو nzm1_* إطلاقًا.
// - لا يوجد أي ترحيل بيانات هنا: الاختبار على قاعدة فارغة فقط.
// - لا يطبع أي سر (DATABASE_URL / JWT_SECRET لا يظهران أبدًا).
// الاستخدام: node tests/test-local.js
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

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
  const stmts = sqlText
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const s of stmts) await db.query(s);
  check("schema.sql نفّذ كل الجداول (22 جدولًا + فهارس)", true);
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
  try {
    const health = await waitHealth();
    check("GET /api/health يعيد ok + postgres", health.ok === true && health.db === "postgres", JSON.stringify(health));
    check("health يعدّ جداول mrg_* فقط (22)", health.mrg_tables === 22, "mrg_tables=" + health.mrg_tables);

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

    // دخول صحيح
    const login = await call("login", { username: "1", password: "1" });
    const token = login.data && login.data.token;
    check("دخول 1/1 ناجح + JWT", login.status === 200 && login.data.user && login.data.user.role === "admin" && typeof token === "string" && token.split(".").length === 3, JSON.stringify(login.data && { user: login.data.user }));
    if (!token) throw new Error("no token — cannot continue");
    check("دخول 1/1: المستخدم مدير النظام بصلاحيات 18/18", login.data.user.fullName === "مدير النظام" && Array.isArray(login.data.user.permissions) && login.data.user.permissions.length === 18, JSON.stringify(login.data.user.permissions));

    // لوحة المتابعة + الإعدادات (بدل bootstrap — لا يوجد bootstrap في المدمج)
    const dash0 = await call("getDashboard", {}, token);
    check("getDashboard: أصفار في أول تشغيل", dash0.status === 200 && dash0.data.projectsCount === 0 && dash0.data.clientsCount === 0 && dash0.data.quotationsCount === 0 && dash0.data.totalDebts === 0, JSON.stringify(dash0.data));
    const settings = await call("getSettings", {}, token);
    check("getSettings: الشركة بصمة المشاعر + س.ت 4031264916 + ضريبة 15", settings.status === 200 && settings.data.companyName === "شركة بصمة المشاعر المتطورة" && settings.data.crNumber === "4031264916" && settings.data.taxRate === 15, JSON.stringify(settings.data));
    check("getSettings: لا يعيد setup_code أصلًا (مخفي بنيويًا)", settings.data.setup_code === undefined && settings.data.setupCodeHash === undefined, JSON.stringify(Object.keys(settings.data)));

    // فني اختبار
    const tech = await call("createUser", { username: "900", password: "900", fullName: "فني اختبار", role: "technician", phone: "", permissions: ["my_tasks", "notifications"] }, token);
    check("إنشاء مستخدم فني (900)", tech.status === 200 && typeof tech.data.id === "number", JSON.stringify(tech.data));
    const techLogin = await call("login", { username: "900", password: "900" });
    const techToken = techLogin.data && techLogin.data.token;
    check("دخول الفني 900/900 ناجح", techLogin.status === 200 && techLogin.data.ok !== false && typeof techToken === "string", JSON.stringify(techLogin.data && { ok: techLogin.data.ok }));

    // عميل + مشروع P-0001
    const cl = await call("createClient", { name: "عميل اختبار", phone: "0500000000", taxNumber: "", address: "العزيزية", openingBalance: 0 }, token);
    check("إنشاء عميل", cl.status === 200 && typeof cl.data.id === "number", JSON.stringify(cl.data));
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

    // ---- التنظيف: تصفير بكود خاطئ ثم صحيح ----
    const resetBad = await call("resetSystem", { code: "0000" }, token);
    check("التصفير بكود خاطئ مرفوض", resetBad.status !== 200, "status=" + resetBad.status);
    const reset = await call("resetSystem", { code: "1805" }, token);
    check("تصفير النظام بكود 1805", reset.status === 200 && reset.data.ok === true, JSON.stringify(reset.data));
    const dash2 = await call("getDashboard", {}, token);
    check("بعد التصفير: أصفار مجددًا", dash2.status === 200 && dash2.data.projectsCount === 0 && dash2.data.clientsCount === 0 && dash2.data.quotationsCount === 0, JSON.stringify(dash2.data));
    const usersAfter = await call("listUsers", {}, token);
    check("بعد التصفير: المستخدمون = مدير النظام (1) فقط", usersAfter.status === 200 && usersAfter.data.users.length === 1 && usersAfter.data.users[0].username === "1", JSON.stringify(usersAfter.data.users));
    const led3 = await call("getLedger", {}, token);
    check("بعد التصفير: ميزان المراجعة صفر ومتوازن + دليل الحسابات 13", led3.status === 200 && led3.data.totalDebit === 0 && led3.data.totalCredit === 0 && led3.data.accounts.length === 13, JSON.stringify(led3.data && { totalDebit: led3.data.totalDebit, totalCredit: led3.data.totalCredit, accounts: led3.data.accounts.length }));
    const settings2 = await call("getSettings", {}, token);
    check("بعد التصفير: الإعدادات باقية (الشركة + ضريبة 15)", settings2.status === 200 && settings2.data.companyName === "شركة بصمة المشاعر المتطورة" && settings2.data.taxRate === 15, JSON.stringify(settings2.data));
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
