// اختبار v001.005 — الفريق المحاسبي (Team B).
// يغطي بنود 1، 3، 6، 7، 8، 9 من NOTES-001005 + الحفاظ على E-01..E-09.
// ضد PostgreSQL محلية معزولة فقط (قاعدة mrg_test_001005_rev_merge_old_b على 127.0.0.1:5432)
// — لا تمس Neon الحية أبداً.
// الاستخدام:
//   MRG_LOCAL_PG=1 POSTGRES_URL=postgres://mrgtest:<pw>@127.0.0.1:5432/mrg_test_001005_rev_merge_old_b \
//     JWT_SECRET=<test-only-secret> node tests/test-001005-team-b.js
// المصادقة: لا يُستدعى أكشن login إطلاقاً في هذه المجموعة (لا اختبار دخول
// 1/1 بكلمة مرور)؛ يُزرع صف مدير النظام في قاعدة الاختبار المعزولة عبر SQL
// (قيمة البذرة الاختبارية فقط) ويُصدر له JWT مباشرةً عبر lib.createToken
// بنفس سر الاختبار — ثم يستدعي getSettings فيشغّل ensureSeed لباقي البذرة.
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

if (!process.env.POSTGRES_URL && process.env.DATABASE_URL) {
  process.env.POSTGRES_URL = process.env.DATABASE_URL;
}
if (!process.env.POSTGRES_URL) {
  console.error("POSTGRES_URL is required (local test DB only)");
  process.exit(2);
}
if (!process.env.JWT_SECRET) {
  console.error("JWT_SECRET is required (test-only secret)");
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
    body: JSON.stringify({ action, args: body, actionCallId: "test-001005-team-b" }),
  });
  const parsed = await res.json().catch(() => ({}));
  return { status: res.status, ...parsed };
}
const errOf = (r) => (r.error && r.error.message) || JSON.stringify(r.data || r).slice(0, 300);
const eq2 = (a, b) => Math.abs(a - b) < 0.005;

async function runSchema() {
  const url = process.env.POSTGRES_URL;
  const adminUrl = url.replace(/\/[^/]*$/, "/postgres");
  let r = spawnSync("psql", [adminUrl, "-v", "ON_ERROR_STOP=1", "-q", "-c", "DROP DATABASE IF EXISTS mrg_test_001005_rev_merge_old_b", "-c", "CREATE DATABASE mrg_test_001005_rev_merge_old_b"], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("recreate DB failed: " + (r.stderr || r.stdout));
  r = spawnSync("psql", [url, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(ROOT, "schema.sql")], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("schema.sql failed: " + (r.stderr || r.stdout));
  check("schema.sql نفّذ عبر psql على قاعدة محلية فارغة (v001.005)", true);
}

async function main() {
  await runSchema();
  const { createServer } = require("../local-server");
  const server = createServer();
  await new Promise((resolve, reject) => { server.listen(PORT, "127.0.0.1", resolve); server.on("error", reject); });
  const { db } = require("@vercel/postgres");
  const lib = require("../api/_lib");
  const { hashPassword } = require("../api/mrg-crypto");

  const jsum = async () => {
    const r = await db.query(`SELECT count(*)::int AS n, coalesce(sum(debit),0)::float AS d, coalesce(sum(credit),0)::float AS c FROM mrg_journal_entries`);
    return r.rows[0];
  };
  const acctBal = async (code) => {
    const r = await db.query(`SELECT coalesce(sum(debit-credit),0)::float AS b FROM mrg_journal_entries WHERE account_code=$1`, [code]);
    return r.rows[0].b;
  };
  const jlines = async (refType, refId) => {
    const r = await db.query(`SELECT account_code, debit, credit FROM mrg_journal_entries WHERE ref_type=$1 AND ref_id=$2 ORDER BY id`, [refType, refId]);
    return r.rows;
  };
  const quotes = async (token) => (await call("listQuotations", {}, token)).data.quotations;
  const quoteById = async (token, id) => (await quotes(token)).find((q) => q.id === id);
  const projects = async (token) => (await call("listProjects", {}, token)).data.projects;

  try {
    // ---- بذرة مدير النظام في قاعدة الاختبار فقط (بلا استدعاء login) ----
    const PERMS22 = ["dashboard","projects","clients","reps","my_tasks","quotations","approval","disbursement","returns","contracts","contract_template_edit","visits","visit_survey","finance_approval","accounts","reports","items","audit","users","hr","notifications","settings"];
    await db.query(`INSERT INTO mrg_settings (id, setup_code_hash) VALUES (1, $1)`, [hashPassword("1805")]);
    const adminIns = await db.query(
      `INSERT INTO mrg_users (username, password_hash, full_name, role, phone, permissions, active, rev) VALUES ('1', $1, 'مدير النظام', 'admin', '', $2, TRUE, 1) RETURNING id`,
      [hashPassword("1"), JSON.stringify(PERMS22)],
    );
    const adminId = adminIns.rows[0].id;
    const token = lib.createToken({ username: "1", fullName: "مدير النظام", role: "admin", permissions: PERMS22, userId: adminId, rev: 1 }, lib.COMPANY_ID);
    check("توكن اختبار مُصدر لمدير النظام (بلا استدعاء login)", typeof token === "string" && token.split(".").length === 3);
    const settings = await call("getSettings", {}, token);
    check("getSettings: ضريبة 15% + ensureSeed أكمل البذرة", settings.status === 200 && settings.data.taxRate === 15, JSON.stringify(settings.data || settings.error));
    const led0 = await call("getLedger", {}, token);
    check("دليل الحسابات مزروع وفيه 12301/41101001/22106001", led0.status === 200 && led0.data.accounts.some((a) => a.code === "12301") && led0.data.accounts.some((a) => a.code === "41101001") && led0.data.accounts.some((a) => a.code === "22106001"), JSON.stringify(led0.data && led0.data.accounts.map((a) => a.code)));
    const tb0 = await jsum();
    check("الميزان قبل الدورة: 0 = 0", tb0.d === 0 && tb0.c === 0, JSON.stringify(tb0));

    // ================= (1) العملاء والفروع: رابط الموقع + جوال الفرع =================
    const cl = await call("createClient", { name: "عميل اختبار 001005", clientType: "شركة", phone: "0551111111", crNumber: "1010000000", taxNumber: "300000000000003", email: "", city: "مكة", district: "العزيزية", street: "شارع عبدالله خياط", buildingNumber: "10", subNumber: "1", postalCode: "21955", locationUrl: "https://maps.google.com/?q=21.4225,39.8262" }, token);
    check("إنشاء عميل برابط موقع", cl.status === 200 && typeof cl.data.id === "number", errOf(cl));
    const clientId = cl.data.id;
    const clList = await call("listClients", {}, token);
    const clRow = clList.data.clients.find((c) => c.id === clientId);
    check("listClients يعيد locationUrl للعميل", !!clRow && clRow.locationUrl === "https://maps.google.com/?q=21.4225,39.8262", JSON.stringify(clRow && clRow.locationUrl));
    const br = await call("createBranch", { clientId, name: "فرع الاختبار", city: "جدة", district: "حي الروضة", street: "شارع التحلية", buildingNumber: "5", subNumber: "", postalCode: "23432", phone: "0552222222", locationUrl: "https://maps.google.com/?q=21.5433,39.1728" }, token);
    check("إنشاء فرع بجوال + رابط موقع", br.status === 200 && typeof br.data.id === "number", errOf(br));
    const branchId = br.data.id;
    const brList = await call("listBranches", { clientId }, token);
    const brRow = brList.data.branches.find((b) => b.id === branchId);
    check("listBranches: جوال الفرع + رابطه + ضريبي/سجل موروثان من الأب", !!brRow && brRow.phone === "0552222222" && brRow.locationUrl === "https://maps.google.com/?q=21.5433,39.1728" && brRow.taxNumber === "300000000000003" && brRow.crNumber === "1010000000", JSON.stringify(brRow));
    const brCols = await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name='mrg_client_branches' AND column_name IN ('tax_number','cr_number')`);
    check("جدول الفروع بلا عمودي tax_number/cr_number (لا تخزين للضريبي/السجل)", brCols.rows.length === 0, JSON.stringify(brCols.rows));
    const dupBr = await call("createBranch", { clientId, name: "فرع الاختبار", city: "جدة" }, token);
    check("فرع مكرر بنفس الاسم لنفس العميل مرفوض (E-07)", dupBr.status !== 200, "status=" + dupBr.status);

    // ================= (3) مسح نص المثال =================
    const coreSrc = fs.readFileSync(path.join(ROOT, "client/src/screens/Core.tsx"), "utf8");
    const quotesSrc = fs.readFileSync(path.join(ROOT, "client/src/screens/Quotes.tsx"), "utf8");
    const actionsSrc = fs.readFileSync(path.join(ROOT, "server/src/actions.ts"), "utf8");
    check("نص «مثال كافيه ديفني» مُسح من كل الكود (بند 3)", !coreSrc.includes("مثال كافيه ديفني") && !quotesSrc.includes("مثال كافيه ديفني") && !actionsSrc.includes("مثال كافيه ديفني"));
    check("لا وجود لـ«كافيه ديفني» في كود العميل/الخادم (ليست بيانات)", !coreSrc.includes("كافيه ديفني") && !actionsSrc.includes("كافيه ديفني"));

    // ================= إعداد: صنف + فني =================
    const it = await call("createItem", { name: "مادة اختبار", unit: "حبة", salePrice: 1000, costPrice: 600, stock: 10 }, token);
    check("إنشاء صنف بمخزون 10", it.status === 200 && typeof it.data.id === "number", errOf(it));
    const itemId = it.data.id;
    const tech = await call("createUser", { username: "900", password: "900", fullName: "فني اختبار", role: "technician", phone: "", permissions: ["my_tasks", "notifications"] }, token);
    check("إنشاء مستخدم فني 900", tech.status === 200 && typeof tech.data.id === "number", errOf(tech));
    const techId = tech.data.id;

    // ================= (7) مشروع P-C: إسناد قبل القفل ثم القفل =================
    const prC = await call("createProject", { clientId, type: "", address: "", description: "مشروع اختبار القفل" }, token);
    check("إنشاء مشروع P-C", prC.status === 200 && prC.data.serial === "P-0001", JSON.stringify(prC.data));
    const asgC = await call("assignTechnicians", { projectId: prC.data.id, technicianIds: [techId] }, token);
    check("إسناد فني لمشروع بلا عروض ينجح (قبل القفل)", asgC.status === 200, errOf(asgC));
    const noAsgC = await call("setNoAssignment", { projectId: prC.data.id, noAssignment: true }, token);
    check("تفعيل «عدم الإسناد» قبل العرض ينجح", noAsgC.status === 200, errOf(noAsgC));
    const qC = await call("createQuotation", { projectId: prC.data.id, items: [{ itemId: null, name: "بند اختبار", unit: "حبة", qty: 1, unitPrice: 50 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("عرض سعر لمشروع «عدم إسناد» ينجح (Q-0001)", qC.status === 200 && qC.data.serial === "Q-0001", JSON.stringify(qC.data || qC.error));
    const prCRow = (await projects(token)).find((p) => p.id === prC.data.id);
    check("listProjects: المشروع مقفل locked=true بعد العرض", !!prCRow && prCRow.locked === true, JSON.stringify(prCRow && prCRow.locked));
    const updLocked = await call("updateProject", { id: prC.data.id, description: "تعديل بعد القفل", serial: prC.data.serial }, token);
    check("تعديل مشروع مقفل مرفوض (ق-011)", updLocked.status !== 200 && /مقيّد/.test(errOf(updLocked)), "status=" + updLocked.status + " " + errOf(updLocked));
    const noAsgLocked = await call("setNoAssignment", { projectId: prC.data.id, noAssignment: false }, token);
    check("تبديل «عدم الإسناد» بعد القفل مرفوض (ق-011)", noAsgLocked.status !== 200 && /مقيّد/.test(errOf(noAsgLocked)), errOf(noAsgLocked));
    const asgLocked = await call("assignTechnicians", { projectId: prC.data.id, technicianIds: [techId] }, token);
    check("إسناد فني جديد لمشروع مقفل مرفوض (ق-011)", asgLocked.status !== 200 && /مقيّد/.test(errOf(asgLocked)), errOf(asgLocked));
    const qC2 = await call("createQuotation", { projectId: prC.data.id, items: [{ itemId: null, name: "بند آخر", unit: "حبة", qty: 1, unitPrice: 50 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("عرض مسند ثانٍ لنفس المشروع مرفوض (ق-012: عرض واحد)", qC2.status !== 200 && /واحد/.test(errOf(qC2)), errOf(qC2));
    const payNoInv = await call("recordPayment", { clientId, quotationId: qC.data.id, amount: 10, kind: "settlement", account: "bank" }, token);
    check("سداد بلا فاتورة مرفوض (E-03 محفوظ)", payNoInv.status !== 200 && /بلا فاتورة/.test(errOf(payNoInv)), errOf(payNoInv));
    const delLockedClient = await call("deleteClient", { id: clientId }, token);
    check("حذف عميل لديه مشاريع مرفوض (حماية الحذف)", delLockedClient.status !== 200, "status=" + delLockedClient.status);

    // ================= (6)+(7)+(8) الدورة الكاملة: مشروع P-A =================
    const prA = await call("createProject", { clientId, type: "", address: "", description: "مشروع الدورة الكاملة" }, token);
    check("إنشاء مشروع P-A (P-0002)", prA.status === 200 && prA.data.serial === "P-0002", JSON.stringify(prA.data));
    await call("setNoAssignment", { projectId: prA.data.id, noAssignment: true }, token);
    const qA = await call("createQuotation", { projectId: prA.data.id, branchId, items: [{ itemId, name: "مادة اختبار", unit: "حبة", qty: 2, unitPrice: 1000 }], maintenanceIncluded: true, maintenanceType: "صيانة سنوية", maintenanceAmount: 1200, maintenanceMonths: 12 }, token);
    check("عرض مسند Q-0002 على الفرع: 2000 مواد + 1200 صيانة = 3680", qA.status === 200 && qA.data.serial === "Q-0002", JSON.stringify(qA.data || qA.error));
    const qARow = await quoteById(token, qA.data.id);
    check("العرض الأصلي: إجمالي 3680 (ضريبة 480) وفرعه محفوظ", !!qARow && eq2(qARow.total, 3680) && eq2(qARow.taxAmount, 480) && qARow.branchId === branchId, JSON.stringify(qARow && { total: qARow.total, tax: qARow.taxAmount, branchId: qARow.branchId }));

    // ---- (6) المراجعة الفارغة ----
    const rev = await call("createQuotationRevision", { id: qA.data.id }, token);
    check("مراجعة R2 برقم جديد Q-0003", rev.status === 200 && rev.data.serial === "Q-0003" && rev.data.revision === "R2", JSON.stringify(rev.data || rev.error));
    const revRow = await quoteById(token, rev.data.id);
    check("المراجعة فارغة: بلا بنود وإجمالي 0 وضريبة 0 وبلا صيانة", !!revRow && revRow.items.length === 0 && revRow.total === 0 && revRow.subtotal === 0 && revRow.taxAmount === 0 && revRow.maintenanceIncluded === false, JSON.stringify(revRow && { items: revRow.items.length, total: revRow.total, tax: revRow.taxAmount }));
    check("المراجعة ترث النوع والفرع (E-02): assigned + نفس الفرع", !!revRow && revRow.kind === "assigned" && revRow.branchId === branchId, JSON.stringify(revRow && { kind: revRow.kind, branchId: revRow.branchId }));
    const oldRow = await quoteById(token, qA.data.id);
    check("الأصل Q-0002 بقي كما هو: 3680 + بنداه + supersededBy=R2", !!oldRow && eq2(oldRow.total, 3680) && oldRow.items.length === 1 && oldRow.supersededBy === rev.data.id, JSON.stringify(oldRow && { total: oldRow.total, items: oldRow.items.length, supersededBy: oldRow.supersededBy }));
    const sendEmpty = await call("sendQuotation", { id: rev.data.id }, token);
    check("إرسال مراجعة فارغة مرفوض (ق-009/F-01)", sendEmpty.status !== 200 && /فارغ/.test(errOf(sendEmpty)), errOf(sendEmpty));
    // حارسا التعميد والاعتماد المالي للعرض الفارغ (تلاعب حالة عبر SQL لمحاكاة تسرب — اختبار فقط):
    await db.query(`UPDATE mrg_quotations SET status='client_accepted' WHERE id=$1`, [rev.data.id]);
    const gmEmpty = await call("gmDecision", { id: rev.data.id, decision: "approved", reason: "" }, token);
    check("تعميد عرض فارغ مرفوض (ق-009/F-01)", gmEmpty.status !== 200 && /فارغ/.test(errOf(gmEmpty)), errOf(gmEmpty));
    await db.query(`UPDATE mrg_quotations SET status='gm_approved' WHERE id=$1`, [rev.data.id]);
    const finEmpty = await call("approveFinancial", { quotationId: rev.data.id }, token);
    check("اعتماد مالي لعرض فارغ مرفوض — بلا فاتورة صفر (F-01)", finEmpty.status !== 200 && /فارغ/.test(errOf(finEmpty)), errOf(finEmpty));
    await db.query(`UPDATE mrg_quotations SET status='draft' WHERE id=$1`, [rev.data.id]);
    const invsEmpty = await call("listInvoices", {}, token);
    check("لا فاتورة صدرت من العرض الفارغ", invsEmpty.status === 200 && invsEmpty.data.invoices.length === 0, JSON.stringify(invsEmpty.data && invsEmpty.data.invoices.length));
    // ---- ملء المراجعة ثم خط السير (8) ----
    const fill = await call("updateQuotation", { id: rev.data.id, items: [{ itemId, name: "مادة اختبار", unit: "حبة", qty: 1, unitPrice: 1000 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("ملء المراجعة الفارغة ببند واحد 1000", fill.status === 200, errOf(fill));
    const filledRow = await quoteById(token, rev.data.id);
    check("المراجعة بعد الملء: إجمالي 1150 (ضريبة 150)", !!filledRow && eq2(filledRow.total, 1150) && eq2(filledRow.taxAmount, 150), JSON.stringify(filledRow && { total: filledRow.total, tax: filledRow.taxAmount }));
    const updLockedA = await call("updateProject", { id: prA.data.id, description: "تعديل بعد العرض", serial: prA.data.serial }, token);
    check("مشروع P-A مقفل بعد العرض (ق-011)", updLockedA.status !== 200, "status=" + updLockedA.status);
    const send2 = await call("sendQuotation", { id: rev.data.id }, token);
    check("إرسال العرض المملوء ينجح (زر «ارسل للعميل» أولاً)", send2.status === 200, errOf(send2));
    const cdec2 = await call("clientDecision", { id: rev.data.id, decision: "accepted", note: "موافق" }, token);
    check("تسجيل رد العميل بالقبول ينجح (زر «تسجيل رد العميل» ثانياً)", cdec2.status === 200, errOf(cdec2));
    const tbAcc = await jsum();
    check("بعد قبول العميل: بلا قيد وبلا فاتورة (القبول لا ينشئ مديونية)", tbAcc.n === 0 && tbAcc.d === 0, JSON.stringify(tbAcc));
    const invsAcc = await call("listInvoices", {}, token);
    check("بعد قبول العميل: لا فواتير بعد", invsAcc.data.invoices.length === 0);
    const gm2 = await call("gmDecision", { id: rev.data.id, decision: "approved", reason: "" }, token);
    check("التعميد (اعتماد المدير العام) ينجح", gm2.status === 200, errOf(gm2));
    const tbGm = await jsum();
    check("بعد التعميد: ما زال بلا قيد وبلا فاتورة (التعميد إشعار تحويل فقط)", tbGm.n === 0 && tbGm.d === 0, JSON.stringify(tbGm));
    const auditGm = await call("listAudit", {}, token);
    check("التعميد مسجّل في التدقيق", auditGm.status === 200 && auditGm.data.entries.some((e) => e.action === "gm_approved"), "audit missing gm_approved");
    // ---- صرف المواد: كمية فقط بلا قيد (ق-014 / P-01) ----
    const filledRow2 = await quoteById(token, rev.data.id);
    const lineId = filledRow2.items[0].id;
    const stockBefore = (await db.query(`SELECT stock FROM mrg_items WHERE id=$1`, [itemId])).rows[0].stock;
    const disb = await call("disburse", { quotationId: rev.data.id, quotationItemId: lineId, qty: 1 }, token);
    check("صرف مادة واحدة بعد التعميد ينجح", disb.status === 200, errOf(disb));
    const stockAfter = (await db.query(`SELECT stock FROM mrg_items WHERE id=$1`, [itemId])).rows[0].stock;
    check("صرف المواد ينقّص المخزون كميةً فقط (10 → 9)", stockBefore === 10 && stockAfter === 9, `before=${stockBefore} after=${stockAfter}`);
    const tbDisb = await jsum();
    check("بعد صرف المواد: ما زال الميزان 0 = 0 — بلا قيد تكلفة/مخزون (P-01)", tbDisb.n === 0 && tbDisb.d === 0 && tbDisb.c === 0, JSON.stringify(tbDisb));
    const disbOver = await call("disburse", { quotationId: rev.data.id, quotationItemId: lineId, qty: 1 }, token);
    check("صرف فوق الكمية المتبقية مرفوض", disbOver.status !== 200, "status=" + disbOver.status);
    // ---- الاعتماد المالي + الفاتورة ----
    const fin = await call("approveFinancial", { quotationId: rev.data.id }, token);
    check("الاعتماد المالي ينجح بعد اكتمال الصرف", fin.status === 200, errOf(fin));
    const invs = await call("listInvoices", {}, token);
    const inv1 = invs.data.invoices.find((i) => i.serial === "INV-0001");
    check("الفاتورة INV-0001 صدرت بإجمالي 1150", !!inv1 && eq2(inv1.total, 1150), JSON.stringify(inv1));
    check("الفاتورة تحمل لقطة الفرع (الاسم + عنوان جدة)", !!inv1 && inv1.branchName === "فرع الاختبار" && inv1.branchAddress.includes("جدة") && inv1.branchAddress.includes("حي الروضة"), JSON.stringify(inv1 && { branchName: inv1.branchName, branchAddress: inv1.branchAddress }));
    const jl1 = await jlines("invoice", inv1.id);
    check("قيد الفاتورة: مدين 12301 بـ1150 / دائن 41101001 بـ1000 + 22106001 بـ150", jl1.length === 3 && jl1.some((l) => l.account_code === "12301" && eq2(l.debit, 1150)) && jl1.some((l) => l.account_code === "41101001" && eq2(l.credit, 1000)) && jl1.some((l) => l.account_code === "22106001" && eq2(l.credit, 150)), JSON.stringify(jl1));
    const tb1 = await jsum();
    check("الميزان بعد الفاتورة: 1150 = 1150", eq2(tb1.d, 1150) && eq2(tb1.c, 1150), JSON.stringify(tb1));
    check("رصيد العميل 12301 بعد الفاتورة = 1150 مدين", eq2(await acctBal("12301"), 1150));
    // ---- لقطة العنوان لا تتغير بتعديل الفرع (بند 1) ----
    const updBr = await call("updateBranch", { id: branchId, name: "فرع الاختبار", city: "الرياض", district: "حي النرجس", street: "شارع جديد", buildingNumber: "99", subNumber: "", postalCode: "11111", phone: "0552222222", locationUrl: "https://maps.google.com/?q=24.7136,46.6753" }, token);
    check("تعديل عنوان الفرع بعد إصدار الفاتورة ينجح", updBr.status === 200, errOf(updBr));
    const invsAfterBr = await call("listInvoices", {}, token);
    const inv1After = invsAfterBr.data.invoices.find((i) => i.serial === "INV-0001");
    check("فاتورة صادرة لا تتغير لقطتها بتعديل الفرع (جدة/الروضة باقية)", !!inv1After && inv1After.branchAddress.includes("جدة") && !inv1After.branchAddress.includes("الرياض"), JSON.stringify(inv1After && inv1After.branchAddress));
    const delBrLinked = await call("deleteBranch", { id: branchId }, token);
    check("حذف فرع مرتبط بعرض/فاتورة مرفوض (حماية الحذف)", delBrLinked.status !== 200, "status=" + delBrLinked.status);
    // ---- السداد ----
    const pay = await call("recordPayment", { clientId, quotationId: rev.data.id, invoiceId: inv1.id, amount: 1150, kind: "settlement", account: "bank" }, token);
    check("سداد الفاتورة 1150 ينجح", pay.status === 200, errOf(pay));
    const jlPay = await jlines("payment", pay.data.id);
    check("قيد السداد: مدين بنك 1150 / دائن 12301 بـ1150", jlPay.some((l) => l.account_code === "12201001" && eq2(l.debit, 1150)) && jlPay.some((l) => l.account_code === "12301" && eq2(l.credit, 1150)), JSON.stringify(jlPay));
    const tb2 = await jsum();
    check("الميزان بعد السداد: 2300 = 2300", eq2(tb2.d, 2300) && eq2(tb2.c, 2300), JSON.stringify(tb2));
    const stmt = await call("getClientStatement", { clientId }, token);
    check("كشف حساب العميل: رصيد ختامي 0 بعد السداد الكامل (حساب واحد بلا تقسيم فرعي)", stmt.status === 200 && eq2(stmt.data.closingBalance, 0), JSON.stringify(stmt.data && stmt.data.closingBalance));
    const revAfterFin = await call("createQuotationRevision", { id: rev.data.id }, token);
    check("مراجعة لعرض معتمد مالياً مرفوضة", revAfterFin.status !== 200, "status=" + revAfterFin.status);
    const delSent = await call("deleteQuotation", { id: rev.data.id }, token);
    check("حذف عرض بعد إرساله مرفوض (حماية الحذف)", delSent.status !== 200, "status=" + delSent.status);

    // ================= (9)+(8) المبدئي: مسار بديل بلا تحويل =================
    const prB = await call("createProject", { clientId, type: "", address: "", description: "مشروع العرض المبدئي" }, token);
    check("إنشاء مشروع P-B (P-0003)", prB.status === 200 && prB.data.serial === "P-0003", JSON.stringify(prB.data));
    await call("setNoAssignment", { projectId: prB.data.id, noAssignment: true }, token);
    const qPre = await call("createQuotation", { projectId: prB.data.id, items: [{ itemId: null, name: "بند تقديري", unit: "حبة", qty: 1, unitPrice: 200 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0, kind: "preliminary" }, token);
    check("عرض مبدئي Q-0004 بإجمالي 230", qPre.status === 200 && qPre.data.serial === "Q-0004", JSON.stringify(qPre.data || qPre.error));
    const qPre2 = await call("createQuotation", { projectId: prB.data.id, items: [{ itemId: null, name: "بند تقديري آخر", unit: "حبة", qty: 1, unitPrice: 100 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0, kind: "preliminary" }, token);
    check("عرض مبدئي ثانٍ لنفس المشروع مرفوض (ق-012)", qPre2.status !== 200, "status=" + qPre2.status);
    const conv = await call("convertQuotationToFull", { id: qPre.data.id }, token);
    check("تحويل المبدئي مرفوض — الأكشن محذوف نهائياً (بند 9، ق-م03: صفر ظهور)", conv.status !== 200, "status=" + conv.status);
    const serverBundleB = fs.readFileSync(path.join(ROOT, "api/mrg-actions.js"), "utf8");
    check("حزمة الخادم بلا أي ظهور لأكشن التحويل (ق-م03)", !serverBundleB.includes("convertQuotationToFull"), "convert identifier in server bundle");
    const sendPre = await call("sendQuotation", { id: qPre.data.id }, token);
    check("إرسال المبدئي ينجح (مساره يبدأ بالإرسال)", sendPre.status === 200, errOf(sendPre));
    const cdecPre = await call("clientDecision", { id: qPre.data.id, decision: "accepted", note: "موافق على التقدير" }, token);
    check("تسجيل قبول العميل للمبدئي ينجح — بلا أثر مالي", cdecPre.status === 200, errOf(cdecPre));
    const dashPreAcc = await call("getDashboard", {}, token);
    check("لوحة المتابعة: المبدئي المقبول يظهر في بانتظار التعميد (pendingGm=1 — ق-دمج-ر01)", dashPreAcc.status === 200 && dashPreAcc.data.pendingGm === 1, JSON.stringify(dashPreAcc.data && dashPreAcc.data.pendingGm));
    const tbPreAcc = await jsum();
    check("بعد قبول المبدئي: الميزان ما زال 2300 = 2300 (بلا قيد)", eq2(tbPreAcc.d, 2300) && eq2(tbPreAcc.c, 2300), JSON.stringify(tbPreAcc));
    const gmPre = await call("gmDecision", { id: qPre.data.id, decision: "approved", reason: "" }, token);
    check("تعميد المبدئي المقبول ينجح (ق-013 المراجَع — ق-دمج-ر04)", gmPre.status === 200, errOf(gmPre));
    const finPre = await call("approveFinancial", { quotationId: qPre.data.id }, token);
    check("اعتماد مالي للمبدئي مرفوض (E-01 محفوظ)", finPre.status !== 200, "status=" + finPre.status);
    const disbPre = await call("disburse", { quotationId: qPre.data.id, quotationItemId: (await quoteById(token, qPre.data.id)).items[0].id, qty: 1 }, token);
    check("صرف مواد للمبدئي المعمَّد ينجح — كمية فقط بلا قيد (ق-013 المراجَع)", disbPre.status === 200, "status=" + disbPre.status);
    const payPre = await call("recordPayment", { clientId, quotationId: qPre.data.id, amount: 10, kind: "settlement", account: "bank" }, token);
    check("دفعة على عرض مبدئي مرفوضة (E-03 محفوظ)", payPre.status !== 200, "status=" + payPre.status);
    const ctrPre = await call("createContract", { quotationId: qPre.data.id, repId: 1, type: "عقود كاميرات", title: "عقد من مبدئي", city: "مكة", district: "", street: "", crNumber: "" }, token);
    check("عقد من عرض مبدئي مرفوض (E-01 دفاعي)", ctrPre.status !== 200, "status=" + ctrPre.status);
    // مراجعة المبدئي المعمَّد مرفوضة (ق-ر07): لا مراجعات لعرض معمَّد —
    // المبدئي الآن معمَّد (لا مقبول فقط)، فمراجعته قبل التعميد لا بعده.
    const revPre = await call("createQuotationRevision", { id: qPre.data.id }, token);
    check("مراجعة المبدئي المعمَّد مرفوضة (ق-ر07)", revPre.status !== 200, "status=" + revPre.status);
    const revPreRow = await quoteById(token, qPre.data.id);
    check("المبدئي بعد رفض مراجعته: ما زال gm_approved وبقي مبدئياً", !!revPreRow && revPreRow.status === "gm_approved" && revPreRow.kind === "preliminary", JSON.stringify(revPreRow && { status: revPreRow.status, kind: revPreRow.kind }));
    // المسار البديل (ق-013): المبدئي المقبول لا يحجب المسند الوحيد.
    const qFull = await call("createQuotation", { projectId: prB.data.id, items: [{ itemId: null, name: "بند تنفيذ", unit: "حبة", qty: 1, unitPrice: 500 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0, kind: "assigned" }, token);
    check("بعد قبول المبدئي: إنشاء العرض المسند الوحيد ينجح (ق-013)", qFull.status === 200 && qFull.data.serial === "Q-0005", JSON.stringify(qFull.data || qFull.error));
    const qFull2 = await call("createQuotation", { projectId: prB.data.id, items: [{ itemId: null, name: "بند آخر", unit: "حبة", qty: 1, unitPrice: 10 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0, kind: "assigned" }, token);
    check("عرض مسند ثانٍ بعد الأول مرفوض (ق-012)", qFull2.status !== 200, "status=" + qFull2.status);
    const qPreAfter = await call("createQuotation", { projectId: prB.data.id, items: [{ itemId: null, name: "بند تقديري", unit: "حبة", qty: 1, unitPrice: 10 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0, kind: "preliminary" }, token);
    check("مبدئي جديد بعد وجود المسند مرفوض (ق-012)", qPreAfter.status !== 200, "status=" + qPreAfter.status);
    await call("sendQuotation", { id: qFull.data.id }, token);
    await call("clientDecision", { id: qFull.data.id, decision: "accepted", note: "" }, token);
    await call("gmDecision", { id: qFull.data.id, decision: "approved", reason: "" }, token);
    const fullRow = await quoteById(token, qFull.data.id);
    await call("disburse", { quotationId: qFull.data.id, quotationItemId: fullRow.items[0].id, qty: 1 }, token);
    const finFull = await call("approveFinancial", { quotationId: qFull.data.id }, token);
    check("العرض المسند البديل يصل للفاتورة INV-0002 بإجمالي 575", finFull.status === 200, errOf(finFull));
    const invs2 = await call("listInvoices", {}, token);
    const inv2 = invs2.data.invoices.find((i) => i.serial === "INV-0002");
    check("INV-0002: إجمالي 575 (500 + ضريبة 75)", !!inv2 && eq2(inv2.total, 575) && eq2(inv2.taxAmount, 75), JSON.stringify(inv2));
    const tb3 = await jsum();
    check("الميزان النهائي: 2875 = 2875", eq2(tb3.d, 2875) && eq2(tb3.c, 2875), JSON.stringify(tb3));
    check("رصيد العميل 12301 النهائي = 575 مدين", eq2(await acctBal("12301"), 575));
    check("ضريبة مستحقة 22106001 = 150 + 75 = 225 دائن", eq2(await acctBal("22106001"), -225), JSON.stringify(await acctBal("22106001")));
    const stmt2 = await call("getClientStatement", { clientId }, token);
    check("كشف حساب العميل النهائي = 575", stmt2.status === 200 && eq2(stmt2.data.closingBalance, 575), JSON.stringify(stmt2.data && stmt2.data.closingBalance));

    // ================= الحساب 1 + الترقيم =================
    const users = await call("listUsers", {}, token);
    const admin = users.data.users.find((u) => u.username === "1");
    check("الحساب 1 محمي: مدير النظام 22/22 صلاحية", !!admin && admin.fullName === "مدير النظام" && Array.isArray(admin.permissions) && admin.permissions.length === 22, JSON.stringify(admin && { fullName: admin.fullName, perms: admin.permissions && admin.permissions.length }));
    const del1 = await call("deleteUser", { id: 1 }, token);
    check("حذف الحساب 1 مرفوض", del1.status !== 200, "status=" + del1.status);
    const serials = await db.query(`SELECT serial, count(*) c FROM mrg_quotations GROUP BY serial HAVING count(*)>1`);
    check("ترقيم عروض الأسعار بلا تكرار", serials.rows.length === 0);
    const invSerials = await db.query(`SELECT serial, count(*) c FROM mrg_invoices GROUP BY serial HAVING count(*)>1`);
    check("ترقيم الفواتير بلا تكرار", invSerials.rows.length === 0);
    const dash = await call("getDashboard", {}, token);
    check("لوحة المتابعة: لا شيء بانتظار التعميد بعد تعميد الكل (pendingGm=0)", dash.status === 200 && dash.data.pendingGm === 0, JSON.stringify(dash.data && dash.data.pendingGm));

    // ---- فحص ثابت: زر التحويل غائب من الحزمة المبنية ----
    const assetsDir = path.join(ROOT, "assets");
    const bundleFile = fs.readdirSync(assetsDir).find((f) => f.endsWith(".js"));
    const bundle = fs.readFileSync(path.join(assetsDir, bundleFile), "utf8");
    check("الحزمة المبنية بلا زر «تحويل إلى عرض سعر»", !bundle.includes("تحويل إلى عرض سعر"));
    check("الحزمة المبنية تحمل تسمية المراجعة الفارغة", bundle.includes("فارغة"));
    check("الحزمة المبنية تحمل الإصدار 001.005", bundle.includes("001.005"));
  } finally {
    if (server.close) server.close();
    if (global.__pgPool) await global.__pgPool.end();
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error("TEST CRASH:", e);
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(1);
});
