// اختبار v001.005-R02 — الفريق المحاسبي (Team B) — مسار مرتجع كمية فقط
// لمواد العرض المبدئي (م-ر02 / ق-ر09)، بقرار خبير معتمد من صاحب النظام
// (أمر 2026-12-07 ~04:55: أنجز كل الأعمال المعلقة دون الرجوع إليه).
// القرار: مرتجع المبدئي المعمَّد حركة مخزون كمية فقط — بلا قيد قيمة وبلا
// عكس إيراد — تماشياً مع ق-014/P-01 (صرف المواد حركة كمية فقط بلا قيد).
// الإجراء الجديد createPreliminaryReturn (تنفيذ مرجعي مصغّر في هذه النسخة
// لغرض الاختبار فقط — يُستبدل بتنفيذ الفريق البرمجي A النهائي عند الدمج):
// نفس جدول mrg_material_returns، يعيد مخزون الكتالوج، وبلا أي postJournal.
// ضد PostgreSQL محلية معزولة فقط (قاعدة mrg_test_001005_r02_merge_b على
// 127.0.0.1:5432) — لا تمس Neon الحية أبداً. لا نشر حي — الحي v001.004.
// الاستخدام:
//   MRG_LOCAL_PG=1 POSTGRES_URL=postgresql://USER:PASS@127.0.0.1:5432/mrg_test_001005_r02_merge_b
//     JWT_SECRET=test-only-secret node tests/test-001005-r02-team-b.js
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
const PORT = 8937;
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
    body: JSON.stringify({ action, args: body, actionCallId: "test-001005-r02-team-b" }),
  });
  const parsed = await res.json().catch(() => ({}));
  return { status: res.status, ...parsed };
}
const errOf = (r) => (r.error && r.error.message) || JSON.stringify(r.data || r).slice(0, 300);
const eq2 = (a, b) => Math.abs(a - b) < 0.005;

async function runSchema() {
  const url = process.env.POSTGRES_URL;
  const adminUrl = url.replace(/\/[^/]*$/, "/postgres");
  let r = spawnSync("psql", [adminUrl, "-v", "ON_ERROR_STOP=1", "-q", "-c", "DROP DATABASE IF EXISTS mrg_test_001005_r02_merge_b", "-c", "CREATE DATABASE mrg_test_001005_r02_merge_b"], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("recreate DB failed: " + (r.stderr || r.stdout));
  r = spawnSync("psql", [url, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(ROOT, "schema.sql")], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("schema.sql failed: " + (r.stderr || r.stdout));
  check("schema.sql نفّذ عبر psql على قاعدة محلية فارغة جديدة (v001.005-R02)", true);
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
  const returnJournalRows = async () => {
    const r = await db.query(`SELECT count(*)::int AS n FROM mrg_journal_entries WHERE ref_type='return'`);
    return r.rows[0].n;
  };
  const returnRowsCount = async () => {
    const r = await db.query(`SELECT count(*)::int AS n FROM mrg_material_returns`);
    return r.rows[0].n;
  };
  const stockOf = async (itemId) => (await db.query(`SELECT stock FROM mrg_items WHERE id=$1`, [itemId])).rows[0].stock;
  const quotes = async (token) => (await call("listQuotations", {}, token)).data.quotations;
  const quoteById = async (token, id) => (await quotes(token)).find((q) => q.id === id);
  const invCount = async (token) => (await call("listInvoices", {}, token)).data.invoices.length;
  const ctrCount = async (token) => (await call("listContracts", {}, token)).data.contracts.length;

  try {
    // ---- ضوابط ثابتة: الإصدار + وجود الإجراء الجديد بلا قيد + بقاء حارس createReturn ----
    const libSrc = fs.readFileSync(path.join(ROOT, "client/src/lib.ts"), "utf8");
    check("الإصدار ثابت v001.005 (APP_VERSION = \"001.005\")", /APP_VERSION\s*=\s*"001\.005"/.test(libSrc));
    const builtSrc = fs.readFileSync(path.join(ROOT, "api/mrg-actions.js"), "utf8");
    const preStart = builtSrc.indexOf("createPreliminaryReturn: defineAction");
    const preEnd = builtSrc.indexOf("listContracts: defineAction", preStart);
    check("الإجراء الجديد createPreliminaryReturn موجود في الحزمة المبنية", preStart > 0 && preEnd > preStart);
    check("ق-ر09 (ثابت): جسم createPreliminaryReturn بلا أي postJournal إطلاقاً", preStart > 0 && !/postJournal/.test(builtSrc.slice(preStart, preEnd)));
    const retStart = builtSrc.indexOf("createReturn: defineAction");
    check("createReturn ما زال يرحّل قيد عكس إيراد (postJournal) للمسند", retStart > 0 && /postJournal/.test(builtSrc.slice(retStart, preStart)));
    const srcTs = fs.readFileSync(path.join(ROOT, "server/src/actions.ts"), "utf8");
    check("createReturn ما زال يتطلب financially_approved في المصدر", /مرتجع المواد يكون لعرض معتمد ماليًا فقط/.test(srcTs));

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
    const tb0 = await jsum();
    check("الميزان قبل كل شيء: 0 = 0 (قيود صفر)", tb0.n === 0 && tb0.d === 0 && tb0.c === 0, JSON.stringify(tb0));

    // ================= الدورة A — المبدئي الكاملة: صرف ثم مرتجع كمية فقط =================
    const c1 = await call("createClient", { name: "عميل مرتجع المبدئي", clientType: "شركة", phone: "0551111111", crNumber: "1010000001", taxNumber: "300000000000003", email: "", city: "مكة", district: "العزيزية", street: "شارع عبدالله خياط", buildingNumber: "10", subNumber: "1", postalCode: "21955", locationUrl: "" }, token);
    check("إنشاء عميل الدورة A", c1.status === 200 && typeof c1.data.id === "number", errOf(c1));
    const clientId = c1.data.id;
    const it = await call("createItem", { name: "مادة المرتجع", unit: "حبة", salePrice: 1000, costPrice: 600, stock: 10 }, token);
    check("إنشاء صنف بمخزون 10", it.status === 200 && typeof it.data.id === "number", errOf(it));
    const itemId = it.data.id;
    const prP = await call("createProject", { clientId, type: "", address: "", description: "مشروع دورة مرتجع المبدئي" }, token);
    check("إنشاء مشروع P-0001 لدورة المبدئي", prP.status === 200 && prP.data.serial === "P-0001", JSON.stringify(prP.data));
    await call("setNoAssignment", { projectId: prP.data.id, noAssignment: true }, token);
    const qPre = await call("createQuotation", { projectId: prP.data.id, items: [{ itemId, name: "مادة المرتجع", unit: "حبة", qty: 2, unitPrice: 1000 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0, kind: "preliminary" }, token);
    check("عرض مبدئي Q-0001 (مواد 2000 + ضريبة 300 = 2300) لمشروع P-0001", qPre.status === 200 && qPre.data.serial === "Q-0001", JSON.stringify(qPre.data || qPre.error));
    const qPreRow0 = await quoteById(token, qPre.data.id);
    check("المبدئي: إجمالي 2300 وضريبة 300", !!qPreRow0 && eq2(qPreRow0.total, 2300) && eq2(qPreRow0.taxAmount, 300), JSON.stringify(qPreRow0 && { total: qPreRow0.total, tax: qPreRow0.taxAmount }));
    await call("sendQuotation", { id: qPre.data.id }, token);
    await call("clientDecision", { id: qPre.data.id, decision: "accepted", note: "موافق على التقدير" }, token);
    const tbAcc = await jsum();
    check("بعد قبول المبدئي: الميزان ما زال 0 = 0 (القبول لا ينشئ مديونية)", tbAcc.n === 0 && tbAcc.d === 0, JSON.stringify(tbAcc));

    // ---- سلبي قبل التعميد: كلا المرتجعين مرفوضان وبلا أي أثر ----
    const retBeforeGm = await call("createReturn", { quotationId: qPre.data.id, quotationItemId: qPreRow0.items[0].id, qty: 1, note: "" }, token);
    check("سلبي: createReturn للمبدئي قبل التعميد مرفوض (يتطلب financially_approved)", retBeforeGm.status !== 200, "status=" + retBeforeGm.status);
    const preRetBeforeGm = await call("createPreliminaryReturn", { quotationId: qPre.data.id, quotationItemId: qPreRow0.items[0].id, qty: 1, note: "" }, token);
    check("سلبي: createPreliminaryReturn للمبدئي قبل التعميد مرفوض (المرتجع بعد التعميد)", preRetBeforeGm.status !== 200, "status=" + preRetBeforeGm.status);
    check("سلبي: الرفضان قبل التعميد لم ينشئا قيداً ولا سطر مرتجع (قيود 0، مرتجعات 0)", (await jsum()).n === 0 && (await returnRowsCount()) === 0);

    // ---- التعميد والصرف ----
    const gmPre = await call("gmDecision", { id: qPre.data.id, decision: "approved", reason: "" }, token);
    check("تعميد المبدئي المقبول ينجح", gmPre.status === 200, errOf(gmPre));
    const qPreRow1 = await quoteById(token, qPre.data.id);
    check("المبدئي بعد التعميد: الحالة gm_approved", !!qPreRow1 && qPreRow1.status === "gm_approved", JSON.stringify(qPreRow1 && qPreRow1.status));
    // د-20 (بلا تغيير): القفل يشمل الإسناد الفني كما هو — إسناد جديد لمشروع مقيّد مرفوض.
    const assignLocked = await call("assignTechnicians", { projectId: prP.data.id, technicianIds: [999999] }, token);
    check("د-20 (بلا تغيير): إسناد فنيين جدد لمشروع مقيّد بعرض سعر مرفوض", assignLocked.status !== 200 && /مقيّد/.test(errOf(assignLocked)), errOf(assignLocked));
    const auditD20 = await call("listAudit", {}, token);
    check("د-20: رفض الإسناد للمشروع المقيد مسجّل في التدقيق (assign_technicians_denied)", auditD20.status === 200 && auditD20.data.entries.some((e) => e.action === "assign_technicians_denied"), "audit missing assign_technicians_denied");
    const preLineId = qPreRow1.items[0].id;
    const disbPre = await call("disburse", { quotationId: qPre.data.id, quotationItemId: preLineId, qty: 2 }, token);
    check("صرف مادتي المبدئي بعد تعميده ينجح", disbPre.status === 200, errOf(disbPre));
    check("صرف المبدئي ينقّص المخزون كميةً فقط (10 → 8)", (await stockOf(itemId)) === 8, `stock=${await stockOf(itemId)}`);
    const tbDisb = await jsum();
    check("بعد صرف مواد المبدئي: الميزان ما زال 0 = 0 — بلا قيد قيمة (ق-014/P-01)", tbDisb.n === 0 && tbDisb.d === 0 && tbDisb.c === 0, JSON.stringify(tbDisb));

    // ---- سلبي: مرتجع فوق المنصرف مرفوض قبل أي مرتجع ناجح ----
    const preRetOver0 = await call("createPreliminaryReturn", { quotationId: qPre.data.id, quotationItemId: preLineId, qty: 3, note: "فوق المنصرف" }, token);
    check("سلبي: مرتجع كمية فقط فوق المنصرف (3 > 2) مرفوض", preRetOver0.status !== 200, "status=" + preRetOver0.status);
    check("سلبي: رفض فوق المنصرف لم يغيّر المخزون (ما زال 8) ولا القيود (0)", (await stockOf(itemId)) === 8 && (await jsum()).n === 0);

    // ---- مرتجع جزئي ثم مرتجع الباقي — صفر قيود جديدة في كل خطوة ----
    const jBefore1 = await jsum();
    const preRet1 = await call("createPreliminaryReturn", { quotationId: qPre.data.id, quotationItemId: preLineId, qty: 1, note: "مرتجع جزئي" }, token);
    check("مرتجع كمية فقط جزئي (1 من 2) ينجح", preRet1.status === 200, errOf(preRet1));
    const jAfter1 = await jsum();
    check("ق-ر09: المرتجع الجزئي لم ينشئ أي قيد (عدد القيود لم يتغير: 0 → 0)", jBefore1.n === 0 && jAfter1.n === 0 && eq2(jAfter1.d, 0) && eq2(jAfter1.c, 0), JSON.stringify({ before: jBefore1, after: jAfter1 }));
    check("ق-ر09: المرتجع الجزئي أعاد وحدة للمخزون (8 → 9)", (await stockOf(itemId)) === 9, `stock=${await stockOf(itemId)}`);
    check("ق-ر09: بلا سطور قيد مرتجع إطلاقاً بعد المرتجع الجزئي (ref_type='return' = 0)", (await returnJournalRows()) === 0);
    const det1 = await call("getQuotationDetail", { id: qPre.data.id }, token);
    check("كميات المرتجع ظاهرة في getQuotationDetail: منصرف 2 + مرتجع 1", det1.status === 200 && det1.data.disbursements.reduce((s, d) => s + d.qty, 0) === 2 && det1.data.returns.reduce((s, r) => s + r.qty, 0) === 1, JSON.stringify(det1.data));
    const stmt1 = await call("getClientStatement", { clientId }, token);
    check("كشف حساب العميل بعد المرتجع الجزئي = 0 (بلا مديونية من المبدئي)", stmt1.status === 200 && eq2(stmt1.data.closingBalance, 0), JSON.stringify(stmt1.data && stmt1.data.closingBalance));

    const jBefore2 = await jsum();
    const preRet2 = await call("createPreliminaryReturn", { quotationId: qPre.data.id, quotationItemId: preLineId, qty: 1, note: "مرتجع الباقي" }, token);
    check("مرتجع كمية فقط للباقي (1 من 1) ينجح", preRet2.status === 200, errOf(preRet2));
    const jAfter2 = await jsum();
    check("ق-ر09: مرتجع الباقي لم ينشئ أي قيد (عدد القيود لم يتغير: 0 → 0)", jBefore2.n === 0 && jAfter2.n === 0 && eq2(jAfter2.d, 0) && eq2(jAfter2.c, 0), JSON.stringify({ before: jBefore2, after: jAfter2 }));
    check("ق-ر09: مخزون الكتالوج عاد كما كان قبل الصرف (9 → 10)", (await stockOf(itemId)) === 10, `stock=${await stockOf(itemId)}`);
    check("ق-ر09: بلا سطور قيد مرتجع إطلاقاً بعد اكتمال المرتجع (ref_type='return' = 0)", (await returnJournalRows()) === 0);
    const det2 = await call("getQuotationDetail", { id: qPre.data.id }, token);
    check("getQuotationDetail بعد اكتمال المرتجع: منصرف 2 + مرتجع 2 (كامل الكمية)", det2.status === 200 && det2.data.returns.reduce((s, r) => s + r.qty, 0) === 2 && det2.data.returns.length === 2, JSON.stringify(det2.data && det2.data.returns));
    const tbRetDone = await jsum();
    check("الميزان بعد دورة المبدئي الكاملة (صرف + مرتجع كامل): 0 = 0", tbRetDone.n === 0 && tbRetDone.d === 0 && tbRetDone.c === 0, JSON.stringify(tbRetDone));
    check("أرصدة الحسابات بعد دورة المبدئي: 12301 = 0 و41101001 = 0 و22106001 = 0", eq2(await acctBal("12301"), 0) && eq2(await acctBal("41101001"), 0) && eq2(await acctBal("22106001"), 0));
    const stmt2 = await call("getClientStatement", { clientId }, token);
    check("كشف حساب العميل بعد دورة المبدئي الكاملة = 0 (بلا مديونية)", stmt2.status === 200 && eq2(stmt2.data.closingBalance, 0), JSON.stringify(stmt2.data && stmt2.data.closingBalance));
    check("بعد دورة المبدئي: لا فواتير ولا عقود", (await invCount(token)) === 0 && (await ctrCount(token)) === 0);

    // ---- سلبي بعد اكتمال المرتجع: فوق المنصرف غير المرتجع (0) + createReturn ما زال مرفوضاً ----
    const preRetOverDone = await call("createPreliminaryReturn", { quotationId: qPre.data.id, quotationItemId: preLineId, qty: 1, note: "بعد اكتمال المرتجع" }, token);
    check("سلبي: مرتجع بعد اكتمال المرتجع مرفوض (السقف 2 − 2 = 0)", preRetOverDone.status !== 200, "status=" + preRetOverDone.status);
    check("سلبي: الرفض لم يغيّر المخزون (10) ولا القيود (0)", (await stockOf(itemId)) === 10 && (await jsum()).n === 0);
    const retAfterDone = await call("createReturn", { quotationId: qPre.data.id, quotationItemId: preLineId, qty: 1, note: "" }, token);
    check("سلبي: createReturn للمبدئي المعمّد ما زال مرفوضاً حتى بعد اكتمال مرتجع الكمية", retAfterDone.status !== 200, "status=" + retAfterDone.status);
    check("سلبي: رفض createReturn نفسه بلا قيد (قيود 0) وبلا تغيير مخزون (10)", (await jsum()).n === 0 && (await stockOf(itemId)) === 10);
    const auditPre = await call("listAudit", {}, token);
    check("التدقيق يسجّل مرتجعي الكمية فقط بإجراء مميز (preliminary_material_return ×2)", auditPre.status === 200 && auditPre.data.entries.filter((e) => e.action === "preliminary_material_return").length === 2, "audit missing preliminary_material_return x2");
    // م-ر01 (بلا تغيير): المبدئي وحده لا يرفع المشروع فوق المرحلة 5/6.
    const dashA = await call("getDashboard", {}, token);
    check("م-ر01 (بلا تغيير): بعد دورة المبدئي الكاملة بانتظار الاعتماد المالي 0 والمرحلة 9 صفر", dashA.status === 200 && dashA.data.pendingFinancial === 0 && dashA.data.stageCounts.s9 === 0, JSON.stringify(dashA.data && { pendingFinancial: dashA.data.pendingFinancial, s9: dashA.data.stageCounts.s9 }));

    // ================= الدورة B — ضبط مقارن: المسند يرفض الإجراء الجديد ويبقي createReturn بقيد =================
    const qFull = await call("createQuotation", { projectId: prP.data.id, items: [{ itemId, name: "مادة المرتجع", unit: "حبة", qty: 2, unitPrice: 1000 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0, kind: "assigned" }, token);
    check("المسند الوحيد لنفس المشروع P-0001 يُنشأ بعد المبدئي (Q-0002)", qFull.status === 200 && qFull.data.serial === "Q-0002", JSON.stringify(qFull.data || qFull.error));
    await call("sendQuotation", { id: qFull.data.id }, token);
    await call("clientDecision", { id: qFull.data.id, decision: "accepted", note: "" }, token);
    await call("gmDecision", { id: qFull.data.id, decision: "approved", reason: "" }, token);
    const fullLineId = (await quoteById(token, qFull.data.id)).items[0].id;
    const preRetAssigned = await call("createPreliminaryReturn", { quotationId: qFull.data.id, quotationItemId: fullLineId, qty: 1, note: "" }, token);
    check("سلبي: createPreliminaryReturn للعرض المسند المعمّد مرفوض (الإجراء للمبدئي فقط)", preRetAssigned.status !== 200, "status=" + preRetAssigned.status);
    check("سلبي: رفض الإجراء الجديد للمسند بلا قيد ولا تغيير مخزون (قيود 0، مخزون 10)", (await jsum()).n === 0 && (await stockOf(itemId)) === 10);
    const disbFull = await call("disburse", { quotationId: qFull.data.id, quotationItemId: fullLineId, qty: 2 }, token);
    check("صرف مادتي المسند ينجح (بنوده مستقلة عن المبدئي)", disbFull.status === 200, errOf(disbFull));
    check("المخزون بعد صرف المسند: 10 − 2 = 8 (صرف المبدئي أُعيد كاملاً قبله)", (await stockOf(itemId)) === 8, `stock=${await stockOf(itemId)}`);
    const preRetAssigned2 = await call("createPreliminaryReturn", { quotationId: qFull.data.id, quotationItemId: fullLineId, qty: 1, note: "" }, token);
    check("سلبي: createPreliminaryReturn للمسند مرفوض أيضاً بعد صرفه", preRetAssigned2.status !== 200, "status=" + preRetAssigned2.status);
    const finFull = await call("approveFinancial", { quotationId: qFull.data.id }, token);
    check("الاعتماد المالي للمسند ينجح بعد اكتمال صرفه", finFull.status === 200, errOf(finFull));
    const invs1 = await call("listInvoices", {}, token);
    const inv1 = invs1.data.invoices.find((i) => i.serial === "INV-0001");
    check("الفاتورة INV-0001 من المسند بإجمالي 2300 (وحدها — بلا فاتورة من المبدئي)", !!inv1 && eq2(inv1.total, 2300) && invs1.data.invoices.length === 1, JSON.stringify(invs1.data.invoices.map((i) => i.serial)));
    const jl1 = await jlines("invoice", inv1.id);
    check("قيد الفاتورة متوازن: مدين 12301 بـ2300 / دائن 41101001 بـ2000 + 22106001 بـ300", jl1.length === 3 && jl1.some((l) => l.account_code === "12301" && eq2(l.debit, 2300)) && jl1.some((l) => l.account_code === "41101001" && eq2(l.credit, 2000)) && jl1.some((l) => l.account_code === "22106001" && eq2(l.credit, 300)), JSON.stringify(jl1));
    const tb1 = await jsum();
    check("الميزان بعد فاتورة المسند: 2300 = 2300 (أثر المبدئي صفر)", eq2(tb1.d, 2300) && eq2(tb1.c, 2300), JSON.stringify(tb1));
    // مرتجع المسند العادي: ينجح ويُرحّل قيد عكس إيراد — إثبات أن المسارين متمايزان.
    const jBeforeRet = await jsum();
    const retFull = await call("createReturn", { quotationId: qFull.data.id, quotationItemId: fullLineId, qty: 1, note: "مرتجع مسند" }, token);
    check("createReturn للمسند المعتمد مالياً ينجح (المسار القديم باقٍ)", retFull.status === 200, errOf(retFull));
    const jAfterRet = await jsum();
    check("مرتجع المسند أنشأ قيد عكس إيراد واحداً (سطور القيد 3 → 6)", jBeforeRet.n === 3 && jAfterRet.n === 6, JSON.stringify({ before: jBeforeRet.n, after: jAfterRet.n }));
    const retRows = await db.query(`SELECT id FROM mrg_material_returns WHERE quotation_id=$1 ORDER BY id DESC LIMIT 1`, [qFull.data.id]);
    const jlRet = await jlines("return", retRows.rows[0].id);
    check("قيد مرتجع المسند: مدين 41101001 بـ1000 + مدين 22106001 بـ150 / دائن 12301 بـ1150", jlRet.length === 3 && jlRet.some((l) => l.account_code === "41101001" && eq2(l.debit, 1000)) && jlRet.some((l) => l.account_code === "22106001" && eq2(l.debit, 150)) && jlRet.some((l) => l.account_code === "12301" && eq2(l.credit, 1150)), JSON.stringify(jlRet));
    check("مرتجع المسند أعاد وحدة للمخزون (8 → 9)", (await stockOf(itemId)) === 9, `stock=${await stockOf(itemId)}`);
    check("سطور قيد المرتجع في الدفتر = 3 (قيد واحد بثلاثة سطور — مرتجع المسند وحده؛ مرتجعا المبدئي بلا قيود)", (await returnJournalRows()) === 3, `rows=${await returnJournalRows()}`);
    const tb2 = await jsum();
    check("الميزان بعد مرتجع المسند: 3450 = 3450 (2300 فاتورة + 1150 عكس إيراد)", eq2(tb2.d, 3450) && eq2(tb2.c, 3450), JSON.stringify(tb2));
    const stmtB = await call("getClientStatement", { clientId }, token);
    check("كشف حساب العميل بعد مرتجع المسند = 1150 (2300 − 1150 — أثر المبدئي صفر)", stmtB.status === 200 && eq2(stmtB.data.closingBalance, 1150), JSON.stringify(stmtB.data && stmtB.data.closingBalance));
    const retFullOver = await call("createReturn", { quotationId: qFull.data.id, quotationItemId: fullLineId, qty: 2, note: "" }, token);
    check("سلبي: مرتجع المسند فوق المتبقي (2 > 1) مرفوض", retFullOver.status !== 200, "status=" + retFullOver.status);
    const detFull = await call("getQuotationDetail", { id: qFull.data.id }, token);
    check("getQuotationDetail للمسند: منصرف 2 + مرتجع 1", detFull.status === 200 && detFull.data.disbursements.reduce((s, d) => s + d.qty, 0) === 2 && detFull.data.returns.reduce((s, r) => s + r.qty, 0) === 1, JSON.stringify(detFull.data));

    // ================= الدورة C — مبدئي مسودة: المرتجع مرفوض قبل أي قبول =================
    const prC = await call("createProject", { clientId, type: "", address: "", description: "مشروع مبدئي مسودة" }, token);
    check("إنشاء مشروع P-0002 لمبدئي مسودة", prC.status === 200 && prC.data.serial === "P-0002", JSON.stringify(prC.data));
    await call("setNoAssignment", { projectId: prC.data.id, noAssignment: true }, token);
    const qDraft = await call("createQuotation", { projectId: prC.data.id, items: [{ itemId, name: "مادة المرتجع", unit: "حبة", qty: 1, unitPrice: 1000 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0, kind: "preliminary" }, token);
    check("عرض مبدئي مسودة Q-0003 لمشروع P-0002", qDraft.status === 200 && qDraft.data.serial === "Q-0003", JSON.stringify(qDraft.data || qDraft.error));
    const draftLineId = (await quoteById(token, qDraft.data.id)).items[0].id;
    const preRetDraft = await call("createPreliminaryReturn", { quotationId: qDraft.data.id, quotationItemId: draftLineId, qty: 1, note: "" }, token);
    check("سلبي: createPreliminaryReturn لمبدئي مسودة (بلا تعميد ولا صرف) مرفوض", preRetDraft.status !== 200, "status=" + preRetDraft.status);
    const retDraft = await call("createReturn", { quotationId: qDraft.data.id, quotationItemId: draftLineId, qty: 1, note: "" }, token);
    check("سلبي: createReturn لمبدئي مسودة مرفوض", retDraft.status !== 200, "status=" + retDraft.status);
    check("سلبي: رفضا المسودة بلا أي أثر (سطور قيد 6، مخزون 9، مرتجعات 3)", (await jsum()).n === 6 && (await stockOf(itemId)) === 9 && (await returnRowsCount()) === 3);

    // ================= ختام: أرقام نهائية =================
    const tbF = await jsum();
    check("الميزان النهائي: 3450 = 3450", eq2(tbF.d, 3450) && eq2(tbF.c, 3450), JSON.stringify(tbF));
    check("الأرصدة النهائية: 12301 = 1150 مدين، 41101001 = 1000 دائن، 22106001 = 150 دائن", eq2(await acctBal("12301"), 1150) && eq2(await acctBal("41101001"), -1000) && eq2(await acctBal("22106001"), -150), JSON.stringify({ c12301: await acctBal("12301"), c411: await acctBal("41101001"), c221: await acctBal("22106001") }));
    check("سطور مرتجعات المواد الإجمالية = 3 (مبدئي 2 + مسند 1)", (await returnRowsCount()) === 3);
    check("الفواتير 1 والعقود 0 في النهاية", (await invCount(token)) === 1 && (await ctrCount(token)) === 0);
    const adminRow = await db.query(`SELECT jsonb_array_length(permissions::jsonb) AS n FROM mrg_users WHERE username='1'`);
    check("الحساب 1 ما زال 22/22 (قراءة فقط — لم يُمس)", adminRow.rows[0].n === 22, JSON.stringify(adminRow.rows[0]));
    console.log(`\nR02 SUMMARY: pass=${pass} fail=${fail} TB=${tbF.d}=${tbF.c} stock=${await stockOf(itemId)} returns=${await returnRowsCount()} returnJournalLines=${await returnJournalRows()}`);
  } catch (e) {
    fail++;
    console.log("FAIL  استثناء غير متوقع — " + (e && e.stack ? e.stack : e));
  } finally {
    server.close();
    if (global.__pgPool) await global.__pgPool.end();
    console.log(`\nTOTAL: ${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
}

main();
