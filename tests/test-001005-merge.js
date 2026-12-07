// اختبار الدمج v001.005 — إثبات حسم التعارضات (ق-م01..ق-م07).
// ضد PostgreSQL محلية معزولة فقط — قاعدة mrg_test_001005_r02_merge_m على 127.0.0.1:5432.
// لا تمس Neon الحية أبداً، ولا تستدعي tests/test-local.js، ولا تستدعي resetSystem.
// لا تختبر الدخول 1/1 بكلمة مرور إطلاقاً: مدير الاختبار مستخدم بذري
// (admintest) يُزرع مباشرة في قاعدة الاختبار ويدخل به الاختبار؛ والحساب 1
// يُفحص قراءةً فقط (22/22، وحماية الحذف).
// الاستخدام:
//   MRG_LOCAL_PG=1 POSTGRES_URL=postgres://mrgtest5a:<redacted>@127.0.0.1:5432/mrg_test_001005_r02_merge_m \
//     PGPASSWORD=mrgtest5a-local-only JWT_SECRET=$(openssl rand -hex 32) \
//     node tests/test-001005-team-a.js
const fs = require("fs");
const path = require("path");
const crypto = require("node:crypto");
const { spawnSync } = require("child_process");
const { hashPassword } = require("../api/mrg-crypto");

if (!process.env.POSTGRES_URL && process.env.DATABASE_URL) {
  process.env.POSTGRES_URL = process.env.DATABASE_URL;
}
if (!process.env.POSTGRES_URL) {
  console.error("POSTGRES_URL is required (local test DB only)");
  process.exit(2);
}

if (process.env.MRG_LOCAL_PG === "1") {
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
  const sqlTag = function (strings, ...values) {
    let text = strings[0];
    for (let i = 0; i < values.length; i++) text += "$" + (i + 1) + strings[i + 1];
    return sqlTag.query(text, values);
  };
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
  global.__pgPool = pool;
}

const ROOT = path.join(__dirname, "..");
const PORT = 8934;
const BASE = `http://127.0.0.1:${PORT}`;
const TINY_PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? " — " + detail : ""}`); }
}

async function call(action, args, token) {
  const body = { ...(args || {}), ...(token ? { token } : {}) };
  const res = await fetch(`${BASE}/api/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ action, args: body, actionCallId: "test-001005" }),
  });
  const parsed = await res.json().catch(() => ({}));
  return { status: res.status, ...parsed };
}
const errOf = (r) => (r.error && r.error.message) || JSON.stringify(r.data || r).slice(0, 200);
const eq2 = (a, b) => Math.abs(a - b) < 0.005;

async function runSchema() {
  const url = process.env.POSTGRES_URL;
  const adminUrl = url.replace(/\/[^/]*$/, "/postgres");
  let r = spawnSync("psql", [adminUrl, "-v", "ON_ERROR_STOP=1", "-q", "-c", "DROP DATABASE IF EXISTS mrg_test_001005_r02_merge_m", "-c", "CREATE DATABASE mrg_test_001005_r02_merge_m"], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("recreate DB failed: " + (r.stderr || r.stdout));
  r = spawnSync("psql", [url, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(ROOT, "schema.sql")], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("schema.sql failed: " + (r.stderr || r.stdout));
  check("schema.sql نفّذ عبر psql على قاعدة محلية فارغة", true);
}

async function main() {
  await runSchema();
  const { createServer } = require("../local-server");
  const server = createServer();
  await new Promise((resolve, reject) => { server.listen(PORT, "127.0.0.1", resolve); server.on("error", reject); });
  const { db } = require("@vercel/postgres");
  const jsum = async () => {
    const r = await db.query(`SELECT count(*)::int AS n, coalesce(sum(debit),0)::float AS d, coalesce(sum(credit),0)::float AS c FROM mrg_journal_entries`);
    return r.rows[0];
  };
  const quotes = async (token) => (await call("listQuotations", {}, token)).data.quotations;
  const quoteBySerial = async (token, serial) => (await quotes(token)).find((q) => q.serial === serial);
  const projects = async (token) => (await call("listProjects", {}, token)).data.projects;
  try {
    const health = await (await fetch(`${BASE}/api/health`)).json();
    check("health ok + postgres", health.ok === true && health.db === "postgres", JSON.stringify(health));
    const jsFile = fs.readdirSync(path.join(ROOT, "assets")).find((f) => f.endsWith(".js"));
    const bundle = fs.readFileSync(path.join(ROOT, "assets", jsFile), "utf8");
    const serverBundle = fs.readFileSync(path.join(ROOT, "api/mrg-actions.js"), "utf8");
    const srcActions = fs.readFileSync(path.join(ROOT, "server/src/actions.ts"), "utf8");
    const srcApi = fs.readFileSync(path.join(ROOT, "api/actions.js"), "utf8");
    const srcCore = fs.readFileSync(path.join(ROOT, "client/src/screens/Core.tsx"), "utf8");
    const srcQuotes = fs.readFileSync(path.join(ROOT, "client/src/screens/Quotes.tsx"), "utf8");
    check("الحزمة تحمل الإصدار 001.005", bundle.includes("001.005"), "no 001.005 in bundle");

    // ---------- (ق-م03) إلغاء التحويل: صفر ظهور ----------
    check("صفر ظهور لأكشن التحويل في خادم المصدر", !srcActions.includes("convertQuotationToFull"), "in server/src/actions.ts");
    check("صفر ظهور لأكشن التحويل في موزّع الصلاحيات", !srcApi.includes("convertQuotationToFull"), "in api/actions.js");
    check("صفر ظهور لأكشن التحويل في حزمة الخادم المبنية", !serverBundle.includes("convertQuotationToFull"), "in api/mrg-actions.js");
    check("صفر ظهور لأكشن التحويل في حزمة العميل المبنية", !bundle.includes("convertQuotationToFull"), "in client bundle");
    check("صفر ظهور لأكشن التحويل في واجهة المصدر", !srcCore.includes("convertQuotationToFull") && !srcQuotes.includes("convertQuotationToFull"), "in client src");

    // ---------- دخول مدير الاختبار (بلا 1/1) ----------
    const boot = await call("login", { username: "bootstrap", password: "x" });
    check("البذرة تعمل (دخول وهمي مرفوض بعد إنشاء الحساب 1)", boot.status !== 200, "status=" + boot.status);
    const admin1Row = (await db.query(`SELECT id, role, permissions FROM mrg_users WHERE username='1'`)).rows[0];
    check("الحساب 1 أُنشئ بالبذرة بالمعرّف 1 (مدير نظام 22/22)", admin1Row && admin1Row.id === 1 && admin1Row.role === "admin" && JSON.parse(admin1Row.permissions).length === 22, JSON.stringify(admin1Row));
    const ALL_PERMS = ["dashboard","projects","clients","reps","my_tasks","quotations","approval","disbursement","returns","contracts","contract_template_edit","visits","visit_survey","finance_approval","accounts","reports","items","audit","users","hr","notifications","settings"];
    await db.query(
      `INSERT INTO mrg_users (username, password_hash, full_name, role, phone, permissions, active, rev)
       VALUES ($1,$2,$3,'admin','', $4, TRUE, 1)`,
      ["admintest", hashPassword("admintest-local-only"), "مدير اختبار 001005", JSON.stringify(ALL_PERMS)],
    );
    const login = await call("login", { username: "admintest", password: "admintest-local-only" });
    const token = login.data && login.data.token;
    check("دخول مدير الاختبار admintest ناجح + JWT", login.status === 200 && typeof token === "string", errOf(login));
    if (!token) throw new Error("no token");

    // ---------- (ق-م05) رقم العميل CL-xxxx تلقائي من v001.004 ----------
    const c1 = await call("createClient", { name: "عميل الدمج", clientType: "شركة", phone: "0551111111", crNumber: "1010000000", taxNumber: "300000000000003", email: "", city: "مكة", district: "العزيزية", street: "شارع عبدالله خياط", buildingNumber: "10", subNumber: "1", postalCode: "21955", locationUrl: "https://maps.google.com/?q=21.4225,39.8262" }, token);
    check("إنشاء العميل", c1.status === 200, errOf(c1));
    const clientId = c1.data.id;
    const clRow = (await call("listClients", {}, token)).data.clients.find((c) => c.id === clientId);
    check("رقم العميل تلقائي CL-0001 مشتق من المعرّف (سلوك v001.004)", clRow && clRow.code === "CL-0001", JSON.stringify(clRow && clRow.code));
    const c2 = await call("createClient", { name: "عميل الدمج الثاني", clientType: "شركة", phone: "", crNumber: "", taxNumber: "", email: "", city: "جدة", district: "", street: "", buildingNumber: "", subNumber: "", postalCode: "", locationUrl: "" }, token);
    const clRow2 = (await call("listClients", {}, token)).data.clients.find((c) => c.id === c2.data.id);
    check("رقم العميل الثاني CL-0002 متسلسل بلا تكرار", clRow2 && clRow2.code === "CL-0002", JSON.stringify(clRow2 && clRow2.code));

    // ---------- (ق-م07) QR: توليد لحظي في المتصفح، لا يُخزَّن صورة ----------
    const cols = await db.query(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_name IN ('mrg_clients','mrg_client_branches') AND table_schema='public'`,
    );
    const has = (t, c) => cols.rows.some((r) => r.table_name === t && r.column_name === c);
    check("QR: لا عمود صورة/QR مخزّن على العميل أو الفرع", !has("mrg_clients", "qr_image") && !has("mrg_clients", "qr_code") && !has("mrg_client_branches", "qr_image") && !has("mrg_client_branches", "qr_code"));
    check("QR: عمودا location_url موجودان (الرابط فقط هو المخزَّن)", has("mrg_clients", "location_url") && has("mrg_client_branches", "location_url"));
    check("QR: عمود phone على الفرع (الاسم القانوني ق-م07)", has("mrg_client_branches", "phone") && !has("mrg_client_branches", "mobile"));
    const qrSrc = fs.readFileSync(path.join(ROOT, "client/src/qr.tsx"), "utf8");
    check("QR: مكوّن A (qr.tsx) يولّد SVG لحظياً من الرابط بلا تخزين", qrSrc.includes("qrcode-generator") && qrSrc.includes("useMemo") && !qrSrc.includes("fetch(") && !qrSrc.includes("upload"));
    check("QR: الحزمة تحمل «طباعة الباركود»", bundle.includes("طباعة الباركود"), "print QR missing in bundle");

    // ---------- إعداد: فرع + صنف + مشروع عدم إسناد ----------
    const br = await call("createBranch", { clientId, name: "فرع الدمج", phone: "0552222222", city: "جدة", district: "حي الروضة", street: "شارع التحلية", buildingNumber: "5", subNumber: "", postalCode: "23432", locationUrl: "https://maps.google.com/?q=21.5433,39.1728" }, token);
    check("إنشاء الفرع (phone + locationUrl)", br.status === 200, errOf(br));
    const branchId = br.data.id;
    const brRow = (await call("listBranches", { clientId }, token)).data.branches.find((b) => b.id === branchId);
    check("الفرع يعيد جواله ورابطه", brRow && brRow.phone === "0552222222" && brRow.locationUrl === "https://maps.google.com/?q=21.5433,39.1728", JSON.stringify(brRow));
    const it = await call("createItem", { name: "مادة الدمج", unit: "حبة", salePrice: 1000, costPrice: 800, stock: 10 }, token);
    check("إنشاء الصنف (مخزون 10)", it.status === 200, errOf(it));
    const itemId = it.data.id;
    const pr = await call("createProject", { clientId, type: "", address: "", description: "مشروع الدمج — عدم إسناد" }, token);
    check("إنشاء المشروع P-0001", pr.status === 200 && pr.data.serial === "P-0001", JSON.stringify(pr.data));
    const projectId = pr.data.id;
    const na = await call("setNoAssignment", { projectId, noAssignment: true }, token);
    check("تفعيل «عدم الإسناد» قبل أي عرض", na.status === 200, errOf(na));
    const dash0 = await call("getDashboard", {}, token);
    check("مشروع عدم الإسناد في المرحلة 6 قبل العرض (ق-003 من A)", dash0.data && dash0.data.stageCounts && dash0.data.stageCounts.s6 === 1, JSON.stringify(dash0.data && dash0.data.stageCounts));

    // ---------- (ق-م01) الحد على المسند فقط: مبدئي مقبول → مسند ينجح؛ مسند ثانٍ يفشل ----------
    const qPre = await call("createQuotation", { projectId, kind: "preliminary", branchId, items: [{ itemId: null, name: "بند تقديري", unit: "حبة", qty: 1, unitPrice: 200 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("إنشاء عرض مبدئي Q-0001 (230)", qPre.status === 200 && qPre.data.serial === "Q-0001", JSON.stringify(qPre.data || qPre.error));
    const qPreRow = await quoteBySerial(token, "Q-0001");
    check("المبدئي origin=project وفرعه موروث", qPreRow && qPreRow.origin === "project" && qPreRow.branchId === branchId, JSON.stringify(qPreRow && { origin: qPreRow.origin, branchId: qPreRow.branchId }));
    const qPre2 = await call("createQuotation", { projectId, kind: "preliminary", branchId, items: [{ itemId: null, name: "بند تقديري آخر", unit: "حبة", qty: 1, unitPrice: 100 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("مبدئي ثانٍ لنفس المشروع مرفوض (واحد من كل نوع — B ق-012)", qPre2.status !== 200, "status=" + qPre2.status);
    const sendPre = await call("sendQuotation", { id: qPre.data.id }, token);
    check("إرسال المبدئي ينجح", sendPre.status === 200, errOf(sendPre));
    const accPre = await call("clientDecision", { id: qPre.data.id, decision: "accepted", note: "موافق" }, token);
    check("قبول العميل للمبدئي ينجح بلا أثر مالي", accPre.status === 200, errOf(accPre));
    const tbPre = await jsum();
    check("بعد قبول المبدئي: الميزان 0 = 0", eq2(tbPre.d, 0) && eq2(tbPre.c, 0), JSON.stringify(tbPre));
    // ---------- (ق-دمج-ر) قرارات الدمج للمراجعة: تعميد المبدئي + صرفه + العدادات + د-25 ----------
    const dashPreAcc = await call("getDashboard", {}, token);
    check("ق-دمج-ر01: المبدئي المقبول يظهر في بانتظار التعميد (pendingGm=1)", dashPreAcc.status === 200 && dashPreAcc.data.pendingGm === 1, JSON.stringify(dashPreAcc.data && dashPreAcc.data.pendingGm));
    check("ق-دمج-ر01: بانتظار الاعتماد المالي ما زال 0 للمبدئي", dashPreAcc.status === 200 && dashPreAcc.data.pendingFinancial === 0, JSON.stringify(dashPreAcc.data && dashPreAcc.data.pendingFinancial));
    const gmPreM = await call("gmDecision", { id: qPre.data.id, decision: "approved", reason: "" }, token);
    check("ق-دمج-ر04: تعميد المبدئي المقبول ينجح (ق-013 المراجَع)", gmPreM.status === 200, errOf(gmPreM));
    const qPreGmRow = await quoteBySerial(token, "Q-0001");
    check("ق-دمج-ر04: المبدئي بعد التعميد gm_approved وبقي مبدئياً", qPreGmRow && qPreGmRow.status === "gm_approved" && qPreGmRow.kind === "preliminary", JSON.stringify(qPreGmRow && { status: qPreGmRow.status, kind: qPreGmRow.kind }));
    const disbPreM = await call("disburse", { quotationId: qPre.data.id, quotationItemId: qPreGmRow.items[0].id, qty: 1 }, token);
    check("ق-دمج-ر04: صرف مواد المبدئي المعمَّد ينجح (كمية فقط)", disbPreM.status === 200, errOf(disbPreM));
    const tbPreDisb = await jsum();
    check("ق-دمج-ر04: بعد صرف المبدئي: الميزان ما زال 0 = 0 (بلا قيد قيمة)", eq2(tbPreDisb.d, 0) && eq2(tbPreDisb.c, 0), JSON.stringify(tbPreDisb));
    const conv = await call("convertQuotationToFull", { id: qPre.data.id }, token);
    check("استدعاء التحويل القديم يفشل كأكشن مجهول (ق-م03)", conv.status !== 200, "status=" + conv.status);
    const qAsg = await call("createQuotation", { projectId, kind: "assigned", branchId, items: [{ itemId, name: "مادة الدمج", unit: "حبة", qty: 2, unitPrice: 1000 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("مبدئي مقبول → إنشاء المسند ينجح (ق-م01: المبدئي لا يُحتسب)", qAsg.status === 200 && qAsg.data.serial === "Q-0002", JSON.stringify(qAsg.data || qAsg.error));
    const qAsgRow = await quoteBySerial(token, "Q-0002");
    check("المسند إجمالي 2300 (2000 + ضريبة 15%)", qAsgRow && eq2(qAsgRow.total, 2300) && eq2(qAsgRow.taxAmount, 300), JSON.stringify(qAsgRow && { total: qAsgRow.total, taxAmount: qAsgRow.taxAmount }));
    const qAsg2 = await call("createQuotation", { projectId, kind: "assigned", branchId, items: [{ itemId, name: "مادة الدمج", unit: "حبة", qty: 1, unitPrice: 1000 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("مسند ثانٍ لنفس المشروع مرفوض (ق-م01 — د-25 حرفياً)", qAsg2.status !== 200 && /المشروع قَبِل عرض السعر/.test(errOf(qAsg2)) && /لا يُعمل له إلا عرض مسند واحد/.test(errOf(qAsg2)), `status=${qAsg2.status} ${errOf(qAsg2)}`);

    // ---------- (ق-م02) ميراث المراجعة: النوع + الفرع + المصدر + المشروع ----------
    const rev = await call("createQuotationRevision", { id: qAsg.data.id }, token);
    check("إصدار مراجعة R2 برقم جديد Q-0003", rev.status === 200 && rev.data.revision === "R2" && rev.data.serial === "Q-0003", JSON.stringify(rev.data || rev.error));
    const revRow = await quoteBySerial(token, "Q-0003");
    check("المراجعة فارغة (بلا بنود، إجمالي 0)", revRow && revRow.items.length === 0 && eq2(revRow.total, 0), JSON.stringify(revRow && { items: revRow.items.length, total: revRow.total }));
    check("المراجعة ترث النوع والفرع والمصدر والمشروع (ق-م02 — تصحيح null في A)", revRow && revRow.kind === "assigned" && revRow.branchId === branchId && revRow.origin === "project" && revRow.projectId === projectId, JSON.stringify(revRow && { kind: revRow.kind, branchId: revRow.branchId, origin: revRow.origin, projectId: revRow.projectId }));
    const origRow = await quoteBySerial(token, "Q-0002");
    check("الأصل بقي 2300 كما هو (بلا تعديل بأثر رجعي)", origRow && eq2(origRow.total, 2300), JSON.stringify(origRow && origRow.total));

    // ---------- (ق-م04) حارس العرض الفارغ في النقاط الثلاث ----------
    const sendEmpty = await call("sendQuotation", { id: rev.data.id }, token);
    check("إرسال المراجعة الفارغة مرفوض (النقطة 1)", sendEmpty.status !== 200, "status=" + sendEmpty.status);
    const gmEmpty = await call("gmDecision", { id: rev.data.id, decision: "approved", reason: "" }, token);
    check("تعميد العرض الفارغ مرفوض (النقطة 2)", gmEmpty.status !== 200, "status=" + gmEmpty.status);
    const finEmpty = await call("approveFinancial", { quotationId: rev.data.id }, token);
    check("اعتماد مالي لعرض فارغ مرفوض (النقطة 3 — F-01)", finEmpty.status !== 200, "status=" + finEmpty.status);
    const inv0 = await call("listInvoices", {}, token);
    check("لا فاتورة صدرت من العرض الفارغ", inv0.data.invoices.length === 0, JSON.stringify(inv0.data.invoices.length));

    // ---------- (ق-م06) القفل: تعديل/تبديل/إسناد بعد العرض + تدقيق ----------
    const updP = await call("updateProject", { id: projectId, serial: "P-0001", description: "تعديل بعد العرض" }, token);
    check("تعديل المشروع بعد العرض مرفوض بنص القفل الموحد", updP.status !== 200 && /مقيّد/.test(errOf(updP)), `status=${updP.status} ${errOf(updP)}`);
    const togP = await call("setNoAssignment", { projectId, noAssignment: false }, token);
    check("تبديل «عدم الإسناد» بعد العرض مرفوض", togP.status !== 200, "status=" + togP.status);
    const tech = await call("createUser", { username: "tech9", password: "t9", fullName: "فني الدمج", role: "technician", phone: "0500000009", permissions: ["my_tasks", "notifications"] }, token);
    const asg = await call("assignTechnicians", { projectId, technicianIds: [tech.data.id] }, token);
    check("إسناد فني جديد بعد العرض مرفوض (ق-م06 — د-20 يبقى مفتوحاً لصاحب النظام)", asg.status !== 200, "status=" + asg.status);
    const audit = await call("listAudit", {}, token);
    const acts = (audit.data.entries || []).map((e) => e.action);
    check("رفض التعديل مسجَّل في التدقيق", acts.includes("update_project_denied"), "no update_project_denied");
    check("رفض تبديل عدم الإسناد مسجَّل في التدقيق", acts.includes("set_no_assignment_denied"), "no set_no_assignment_denied");
    check("رفض الإسناد الجديد مسجَّل في التدقيق", acts.includes("assign_technicians_denied"), "no assign_technicians_denied");
    const pRow = (await projects(token)).find((p) => p.id === projectId);
    check("listProjects: locked + hasQuotation + hasLiveQuotation", pRow && pRow.locked === true && pRow.hasQuotation === true && pRow.hasLiveQuotation === true, JSON.stringify(pRow && { locked: pRow.locked, hasQuotation: pRow.hasQuotation, hasLiveQuotation: pRow.hasLiveQuotation }));

    // ---------- الدورة الكاملة للمراجعة بعد ملئها: ميزان متوازن ----------
    const fill = await call("updateQuotation", { id: rev.data.id, branchId, items: [{ itemId, name: "مادة الدمج", unit: "حبة", qty: 2, unitPrice: 1000 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("ملء المراجعة يدوياً ينجح", fill.status === 200, errOf(fill));
    const s1 = await call("sendQuotation", { id: rev.data.id }, token);
    check("إرسال المراجعة المملوءة", s1.status === 200, errOf(s1));
    const s2 = await call("clientDecision", { id: rev.data.id, decision: "accepted", note: "موافق" }, token);
    check("قبول العميل للمراجعة", s2.status === 200, errOf(s2));
    const s3 = await call("gmDecision", { id: rev.data.id, decision: "approved", reason: "" }, token);
    check("تعميد المدير العام", s3.status === 200, errOf(s3));
    const qFilled = await quoteBySerial(token, "Q-0003");
    for (const it2 of qFilled.items) {
      const d = await call("disburse", { quotationId: rev.data.id, quotationItemId: it2.id, qty: it2.qty }, token);
      if (d.status !== 200) throw new Error("disburse failed: " + errOf(d));
    }
    check("صرف المواد كاملاً", true);
    const fin = await call("approveFinancial", { quotationId: rev.data.id }, token);
    check("الاعتماد المالي → فاتورة INV-0001", fin.status === 200, errOf(fin));
    const inv = (await call("listInvoices", {}, token)).data.invoices[0];
    check("الفاتورة إجمالي 2300 بلقطة الفرع", inv && eq2(inv.total, 2300) && inv.branchName === "فرع الدمج", JSON.stringify(inv && { total: inv.total, branchName: inv.branchName }));
    const pay = await call("recordPayment", { clientId, quotationId: rev.data.id, invoiceId: inv.id, amount: 2300, kind: "settlement", account: "bank" }, token);
    check("سداد 2300 (بنك)", pay.status === 200, errOf(pay));
    const js = await jsum();
    check("الميزان النهائي متوازن 4600 = 4600", eq2(js.d, 4600) && eq2(js.c, 4600), JSON.stringify(js));
    const allQ = await quotes(token);
    const serials = allQ.map((q) => q.serial);
    check("أرقام العروض بلا تكرار (Q-0001..Q-0003)", new Set(serials).size === serials.length && serials.length === 3, JSON.stringify(serials));
    const users = await call("listUsers", {}, token);
    const admin = users.data.users.find((u) => u.username === "1");
    check("الحساب 1 ما زال مدير النظام 22/22", admin && admin.role === "admin" && admin.permissions.length === 22, JSON.stringify(admin));
  } finally {
    server.close();
    if (global.__pgPool) await global.__pgPool.end();
  }
  console.log(`\n==== النتيجة: ${pass} ناجح / ${fail} فاشل (من ${pass + fail}) ====`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error("FATAL", e); process.exit(2); });
