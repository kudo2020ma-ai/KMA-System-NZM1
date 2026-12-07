// اختبار v001.005-R02 — الفريق البرمجي أ — مسار مرتجع كمية فقط للمبدئي (م-ر02 / ق-ر09).
// القرار الخبير المعتمد بأمر صاحب النظام 2026-12-07 ~04:55 (أنجز كل الأعمال المعلقة دون الرجوع إليه):
//   مرتجع مواد العرض المبدئي المعمَّد = كمية فقط عبر أكشن جديد createPreliminaryReturn
//   (إدراج في mrg_material_returns نفسه + إعادة مخزون الكتالوج + تدقيق
//   preliminary_material_return) — بلا قيد قيمة إطلاقاً (لا postJournal، لا فاتورة،
//   لا اعتماد مالي). createReturn يبقى مسار القيمة للمسند المعتمد مالياً بلا مساس.
// ضد PostgreSQL محلية معزولة فقط — قاعدة mrg_test_001005_r02_merge_a على 127.0.0.1:5432.
// لا تمس Neon الحية أبداً، ولا تستدعي resetSystem.
// لا تختبر الدخول 1/1 بكلمة مرور إطلاقاً: مدير الاختبار مستخدم بذري
// (admintest) يُزرع مباشرة في قاعدة الاختبار ويدخل به الاختبار؛ والحساب 1
// يُفحص قراءةً فقط (22/22، وحماية الحذف).
// لا هجرة جديدة: إعادة استخدام جدول mrg_material_returns نفسه (موثّق في التقرير).
// الاستخدام:
//   MRG_LOCAL_PG=1 POSTGRES_URL=<redacted>
//     PGPASSWORD=<redacted> JWT_SECRET=<redacted> node tests/test-001005-r02-team-a.js
const fs = require("fs");
const path = require("path");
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
const PORT = 8936;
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
    body: JSON.stringify({ action, args: body, actionCallId: "test-001005-r02-a" }),
  });
  const parsed = await res.json().catch(() => ({}));
  return { status: res.status, ...parsed };
}
const errOf = (r) => (r.error && r.error.message) || JSON.stringify(r.data || r).slice(0, 200);
const eq2 = (a, b) => Math.abs(a - b) < 0.005;

async function runSchema() {
  const url = process.env.POSTGRES_URL;
  const adminUrl = url.replace(/\/[^/]*$/, "/postgres");
  let r = spawnSync("psql", [adminUrl, "-v", "ON_ERROR_STOP=1", "-q", "-c", "DROP DATABASE IF EXISTS mrg_test_001005_r02_merge_a", "-c", "CREATE DATABASE mrg_test_001005_r02_merge_a"], { encoding: "utf8" });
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
  const clients = async (token) => (await call("listClients", {}, token)).data.clients;
  const stockOf = async (id) => (await db.query(`SELECT stock FROM mrg_items WHERE id=$1`, [id])).rows[0].stock;
  try {
    // ---------- الصحة والإصدار ----------
    const health = await (await fetch(`${BASE}/api/health`)).json();
    check("health ok + postgres", health.ok === true && health.db === "postgres", JSON.stringify(health));
    check("health يعدّ 29 جدول mrg_*", health.mrg_tables === 29, "mrg_tables=" + health.mrg_tables);
    const jsFile = fs.readdirSync(path.join(ROOT, "assets")).find((f) => f.endsWith(".js"));
    const bundle = fs.readFileSync(path.join(ROOT, "assets", jsFile), "utf8");
    check("الحزمة المبنية تحمل الإصدار 001.005 (بلا تغيير رقم)", bundle.includes("001.005"), "no 001.005 in bundle");
    const serverBundle = fs.readFileSync(path.join(ROOT, "api/mrg-actions.js"), "utf8");
    check("م-ر02: الحزمة المبنية تحمل الأكشن الجديد createPreliminaryReturn", serverBundle.includes("createPreliminaryReturn"), "action missing in server bundle");
    check("م-ر02: صفر ظهور لـ 001.006 في المصدر والحزمة", !fs.readFileSync(path.join(ROOT, "server/src/actions.ts"), "utf8").includes("001.006") && !serverBundle.includes("001.006") && !bundle.includes("001.006"), "001.006 leaked");

    // ---------- دخول مدير الاختبار (بلا 1/1) ----------
    const boot = await call("login", { username: "bootstrap", password: "x" });
    check("البذرة تعمل (دخول وهمي مرفوض بعد إنشاء الحساب 1)", boot.status !== 200, "status=" + boot.status);
    const admin1Row = (await db.query(`SELECT id, role, permissions FROM mrg_users WHERE username='1'`)).rows[0];
    check("الحساب 1 أُنشئ بالبذرة بالمعرّف 1 (مدير نظام 22/22)", admin1Row && admin1Row.id === 1 && admin1Row.role === "admin" && JSON.parse(admin1Row.permissions).length === 22, JSON.stringify(admin1Row));
    const ALL_PERMS = ["dashboard","projects","clients","reps","my_tasks","quotations","approval","disbursement","returns","contracts","contract_template_edit","visits","visit_survey","finance_approval","accounts","reports","items","audit","users","hr","notifications","settings"];
    await db.query(
      `INSERT INTO mrg_users (username, password_hash, full_name, role, phone, permissions, active, rev)
       VALUES ($1,$2,$3,'admin','', $4, TRUE, 1)`,
      ["admintest", hashPassword("admintest-local-only"), "مدير اختبار 001005-R02", JSON.stringify(ALL_PERMS)],
    );
    const login = await call("login", { username: "admintest", password: "admintest-local-only" });
    const token = login.data && login.data.token;
    check("دخول مدير الاختبار admintest ناجح + JWT", login.status === 200 && login.data.user.role === "admin" && typeof token === "string", errOf(login));
    if (!token) throw new Error("no token");
    const del1 = await call("deleteUser", { id: admin1Row.id }, token);
    check("حذف حساب مدير النظام (1) مرفوض", del1.status !== 200, "status=" + del1.status);
    // مستخدم بلا صلاحية returns — لفحص حارس الصلاحية.
    const mkUser = async (username, perms) => {
      const u = await call("createUser", { username, password: "pw-" + username, fullName: "مستخدم " + username, role: "secretariat", phone: "", permissions: perms }, token);
      if (u.status !== 200) throw new Error("createUser " + username + " failed: " + errOf(u));
      return u.data.id;
    };
    const noRetUserId = await mkUser("r02-noret", ["disbursement", "notifications"]);
    const noRetLogin = await call("login", { username: "r02-noret", password: "pw-r02-noret" });
    const noRetToken = noRetLogin.data && noRetLogin.data.token;
    check("تأسيس: مستخدم بلا صلاحية returns + دخوله ناجح", noRetUserId > 0 && typeof noRetToken === "string", errOf(noRetLogin));

    // ---------- بيانات التأسيس ----------
    const cam = await call("createItem", { code: "ITM-0001", name: "كاميرا مراقبة", unit: "حبة", salePrice: 500, costPrice: 300, stock: 20 }, token);
    const smoke = await call("createItem", { code: "ITM-0003", name: "كاشف دخان", unit: "حبة", salePrice: 100, costPrice: 60, stock: 50 }, token);
    check("تأسيس: إنشاء صنفي كاميرا وكاشف", cam.status === 200 && smoke.status === 200, `${errOf(cam)} ${errOf(smoke)}`);
    const camId = cam.data.id, smokeId = smoke.data.id;
    const c1 = await call("createClient", { name: "عميل R02", crNumber: "4030000201", taxNumber: "300123456700021" }, token);
    check("تأسيس: إنشاء عميل CL-0001", c1.status === 200, errOf(c1));
    const clientId = c1.data.id;

    // ================= المبدئي Q-0001 (3 كاميرات @500 = 1725) =================
    const p1 = await call("createProject", { clientId, type: "", address: "", description: "مشروع المبدئي R02" }, token);
    const proj1 = p1.data.id;
    await call("setNoAssignment", { projectId: proj1, noAssignment: true }, token);
    const qPre = await call("createQuotation", { projectId: proj1, kind: "preliminary", items: [{ itemId: camId, name: "كاميرا مراقبة", unit: "حبة", qty: 3, unitPrice: 500 }] }, token);
    check("م-ر02-1: عرض مبدئي Q-0001 (1725: 1500 + 225 ضريبة)", qPre.status === 200 && qPre.data.serial === "Q-0001", errOf(qPre));
    const qPreId = qPre.data.id;
    // حراس سلبية قبل التعميد.
    const retDraft = await call("createPreliminaryReturn", { quotationId: qPreId, quotationItemId: 1, qty: 1, note: "" }, token);
    check("م-ر02-2: مرتجع كمية لمبدئي مسودة مرفوض (قبل التعميد)", retDraft.status !== 200, "status=" + retDraft.status);
    const retGhost = await call("createPreliminaryReturn", { quotationId: 999999, quotationItemId: 1, qty: 1, note: "" }, token);
    check("م-ر02-3: مرتجع كمية لعرض غير موجود مرفوض", retGhost.status !== 200 && /غير موجود/.test(errOf(retGhost)), `status=${retGhost.status} ${errOf(retGhost)}`);
    await call("sendQuotation", { id: qPreId }, token);
    await call("clientDecision", { id: qPreId, decision: "accepted", note: "" }, token);
    const gmPre = await call("gmDecision", { id: qPreId, decision: "approved", reason: "" }, token);
    check("م-ر02-4: تعميد المبدئي ينجح → gm_approved", gmPre.status === 200, errOf(gmPre));
    const preRow0 = await quoteBySerial(token, "Q-0001");
    const preLineId = preRow0.items[0].id;

    // ================= المسند Q-0002 (2 كاشف @100 = 230) — للتباين والحراس =================
    const p2 = await call("createProject", { clientId, type: "", address: "", description: "مشروع المسند R02" }, token);
    const proj2 = p2.data.id;
    await call("setNoAssignment", { projectId: proj2, noAssignment: true }, token);
    const qAsg = await call("createQuotation", { projectId: proj2, kind: "assigned", items: [{ itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 2, unitPrice: 100 }] }, token);
    check("م-ر02-5: عرض مسند Q-0002 (230: 200 + 30 ضريبة)", qAsg.status === 200 && qAsg.data.serial === "Q-0002", errOf(qAsg));
    const qAsgId = qAsg.data.id;
    await call("sendQuotation", { id: qAsgId }, token);
    await call("clientDecision", { id: qAsgId, decision: "accepted", note: "" }, token);
    const gmAsg = await call("gmDecision", { id: qAsgId, decision: "approved", reason: "" }, token);
    check("م-ر02-6: تعميد المسند ينجح → gm_approved", gmAsg.status === 200, errOf(gmAsg));
    const asgRow0 = await quoteBySerial(token, "Q-0002");
    const asgLineId = asgRow0.items[0].id;

    // ================= حراس سلبية لمسار الكمية =================
    const retAsg = await call("createPreliminaryReturn", { quotationId: qAsgId, quotationItemId: asgLineId, qty: 1, note: "" }, token);
    check("م-ر02-7: مرتجع كمية لعرض مسند مرفوض (مساره createReturn)", retAsg.status !== 200 && /مبدئي/.test(errOf(retAsg)), `status=${retAsg.status} ${errOf(retAsg)}`);
    const retCross = await call("createPreliminaryReturn", { quotationId: qPreId, quotationItemId: asgLineId, qty: 1, note: "" }, token);
    check("م-ر02-8: مرتجع كمية ببند من عرض آخر مرفوض", retCross.status !== 200 && /غير موجود في هذا العرض/.test(errOf(retCross)), `status=${retCross.status} ${errOf(retCross)}`);
    const retNoPerm = await call("createPreliminaryReturn", { quotationId: qPreId, quotationItemId: preLineId, qty: 1, note: "" }, noRetToken);
    check("م-ر02-9: مرتجع كمية بلا صلاحية returns مرفوض", retNoPerm.status !== 200, "status=" + retNoPerm.status);
    const retZeroDisb = await call("createPreliminaryReturn", { quotationId: qPreId, quotationItemId: preLineId, qty: 1, note: "" }, token);
    check("م-ر02-10: مرتجع كمية قبل أي صرف مرفوض (سقف 0)", retZeroDisb.status !== 200 && /تتجاوز المنصرف/.test(errOf(retZeroDisb)), `status=${retZeroDisb.status} ${errOf(retZeroDisb)}`);
    const retZeroQty = await call("createPreliminaryReturn", { quotationId: qPreId, quotationItemId: preLineId, qty: 0, note: "" }, token);
    check("م-ر02-11: مرتجع كمية بصفر مرفوض (zod: qty موجبة)", retZeroQty.status !== 200, "status=" + retZeroQty.status);
    // createReturn ما زال يرفض المبدئي + الاعتماد المالي ما زال محظوراً عليه.
    const retValuePre = await call("createReturn", { quotationId: qPreId, quotationItemId: preLineId, qty: 1, note: "" }, token);
    check("م-ر02-12: createReturn ما زال يرفض المبدئي المعمَّد (يتطلب financially_approved)", retValuePre.status !== 200 && /ماليًا/.test(errOf(retValuePre)), `status=${retValuePre.status} ${errOf(retValuePre)}`);
    const finPre = await call("approveFinancial", { quotationId: qPreId }, token);
    check("م-ر02-13: الاعتماد المالي للمبدئي ما زال مرفوضاً (حارسه بلا مساس)", finPre.status !== 200, "status=" + finPre.status);

    // ================= المسار الإيجابي: صرف ثم مرتجع كمية =================
    const disbPre = await call("disburse", { quotationId: qPreId, quotationItemId: preLineId, qty: 3 }, token);
    check("م-ر02-14: صرف مواد المبدئي المعمَّد ينجح (3 كاميرات)", disbPre.status === 200, errOf(disbPre));
    check("م-ر02-15: المخزون نقص بالكمية فقط (20 → 17)", (await stockOf(camId)) === 17, "stock=" + (await stockOf(camId)));
    let tb = await jsum();
    check("م-ر02-16: بعد صرف المبدئي: الميزان 0 = 0 (بلا قيد قيمة)", eq2(tb.d, 0) && eq2(tb.c, 0), JSON.stringify(tb));
    const retOver = await call("createPreliminaryReturn", { quotationId: qPreId, quotationItemId: preLineId, qty: 4, note: "" }, token);
    check("م-ر02-17: مرتجع كمية فوق المنصرف مرفوض (سقف 3)", retOver.status !== 200 && /تتجاوز المنصرف/.test(errOf(retOver)), `status=${retOver.status} ${errOf(retOver)}`);
    const ret1 = await call("createPreliminaryReturn", { quotationId: qPreId, quotationItemId: preLineId, qty: 2, note: "مرتجع كمية اختبار" }, token);
    check("م-ر02-18: مرتجع كمية 2 من المبدئي المعمَّد ينجح", ret1.status === 200, errOf(ret1));
    check("م-ر02-19: المخزون عاد بالكمية (17 → 19)", (await stockOf(camId)) === 19, "stock=" + (await stockOf(camId)));
    tb = await jsum();
    check("م-ر02-20: بعد مرتجع الكمية: الميزان ما زال 0 = 0 — بلا أي قيد", eq2(tb.d, 0) && eq2(tb.c, 0) && tb.n === 0, JSON.stringify(tb));
    const invsPre = (await call("listInvoices", {}, token)).data.invoices.filter((i) => i.quotationId === qPreId);
    check("م-ر02-21: لا فاتورة للمبدئي بعد مرتجع الكمية", invsPre.length === 0, JSON.stringify(invsPre));
    const detPre = (await call("getQuotationDetail", { id: qPreId }, token)).data;
    check("م-ر02-22: getQuotationDetail يرى المرتجع كميةً (منصرف 3 / مرتجع 2)", detPre && detPre.returns.length === 1 && detPre.returns[0].qty === 2, JSON.stringify(detPre && detPre.returns));
    const preRow1 = await quoteBySerial(token, "Q-0001");
    check("م-ر02-23: D-R02-1 — قيمة مرتجع المبدئي صفر والصافي = الإجمالي (1725)", preRow1 && preRow1.items[0].returned === 2 && preRow1.returnsValue === 0 && preRow1.netTotal === 1725, JSON.stringify(preRow1 && { returned: preRow1.items[0].returned, returnsValue: preRow1.returnsValue, netTotal: preRow1.netTotal }));
    const auditPre = (await db.query(`SELECT count(*)::int AS n FROM mrg_audit_log WHERE action='preliminary_material_return' AND details LIKE '%Q-0001%' AND details LIKE '%مرتجع كمية فقط — بلا قيد قيمة%'`)).rows[0].n;
    check("م-ر02-24: التدقيق سجّل preliminary_material_return بنص «مرتجع كمية فقط — بلا قيد قيمة»", auditPre === 1, "n=" + auditPre);
    const auditValPre = (await db.query(`SELECT count(*)::int AS n FROM mrg_audit_log WHERE action='material_return' AND details LIKE '%Q-0001%'`)).rows[0].n;
    check("م-ر02-25: لا تدقيق material_return (مسار القيمة) للمبدئي إطلاقاً", auditValPre === 0, "n=" + auditValPre);
    const retRow = (await db.query(`SELECT count(*)::int AS n FROM mrg_material_returns WHERE quotation_id=$1`, [qPreId])).rows[0].n;
    check("م-ر02-26: المرتجع أُدرج في mrg_material_returns نفسه (بلا جدول جديد)", retRow === 1, "n=" + retRow);
    // المرتجع الثاني يكمل السقف، والثالث مرفوض.
    const ret2 = await call("createPreliminaryReturn", { quotationId: qPreId, quotationItemId: preLineId, qty: 1, note: "" }, token);
    check("م-ر02-27: مرتجع كمية ثانٍ (1) ينجح ويكمل السقف", ret2.status === 200 && (await stockOf(camId)) === 20, `${errOf(ret2)} stock=${await stockOf(camId)}`);
    const ret3 = await call("createPreliminaryReturn", { quotationId: qPreId, quotationItemId: preLineId, qty: 1, note: "" }, token);
    check("م-ر02-28: مرتجع كمية بعد استنفاد السقف مرفوض (3/3 مرتجعة)", ret3.status !== 200 && /تتجاوز المنصرف/.test(errOf(ret3)), `status=${ret3.status} ${errOf(ret3)}`);
    const detPre2 = (await call("getQuotationDetail", { id: qPreId }, token)).data;
    check("م-ر02-29: getQuotationDetail يرى مرتجعين بمجموع 3", detPre2 && detPre2.returns.length === 2 && detPre2.returns.reduce((s, r) => s + r.qty, 0) === 3, JSON.stringify(detPre2 && detPre2.returns));

    // ================= التباين: المسند يمرّ بمسار القيمة =================
    const disbAsg = await call("disburse", { quotationId: qAsgId, quotationItemId: asgLineId, qty: 2 }, token);
    check("م-ر02-30: صرف مواد المسند ينجح (2 كاشف)", disbAsg.status === 200 && (await stockOf(smokeId)) === 48, `${errOf(disbAsg)} stock=${await stockOf(smokeId)}`);
    const finAsg = await call("approveFinancial", { quotationId: qAsgId }, token);
    check("م-ر02-31: الاعتماد المالي للمسند ينجح", finAsg.status === 200, errOf(finAsg));
    const invsAsg = (await call("listInvoices", {}, token)).data.invoices.filter((i) => i.quotationId === qAsgId);
    check("م-ر02-32: فاتورة INV-0001 للمسند بعد الاعتماد المالي", invsAsg.length === 1 && invsAsg[0].serial === "INV-0001", JSON.stringify(invsAsg));
    tb = await jsum();
    check("م-ر02-33: بعد اعتماد المسند المالي: الميزان متوازن 230 = 230 (3 سطور قيد)", eq2(tb.d, 230) && eq2(tb.c, 230) && tb.n === 3, JSON.stringify(tb));
    const retPreFin = await call("createPreliminaryReturn", { quotationId: qAsgId, quotationItemId: asgLineId, qty: 1, note: "" }, token);
    check("م-ر02-34: مرتجع كمية لمسند معتمد مالياً مرفوض (مسار القيمة يملك تلك الحالة)", retPreFin.status !== 200 && /مسار القيمة/.test(errOf(retPreFin)), `status=${retPreFin.status} ${errOf(retPreFin)}`);
    const retVal = await call("createReturn", { quotationId: qAsgId, quotationItemId: asgLineId, qty: 1, note: "مرتجع قيمة اختبار" }, token);
    check("م-ر02-35: createReturn للمسند المعتمد مالياً ينجح (مسار القيمة بلا تغيير)", retVal.status === 200 && (await stockOf(smokeId)) === 49, `${errOf(retVal)} stock=${await stockOf(smokeId)}`);
    tb = await jsum();
    check("م-ر02-36: بعد مرتجع القيمة: الميزان متوازن 345 = 345 (6 سطور: اعتماد + عكس إيراد)", eq2(tb.d, 345) && eq2(tb.c, 345) && tb.n === 6, JSON.stringify(tb));
    const asgRow1 = await quoteBySerial(token, "Q-0002");
    check("م-ر02-37: مرتجع المسند خفّض قيمته (مرتجع 115 — الصافي 115)", asgRow1 && asgRow1.returnsValue === 115 && asgRow1.netTotal === 115, JSON.stringify(asgRow1 && { returnsValue: asgRow1.returnsValue, netTotal: asgRow1.netTotal }));
    const retValOver = await call("createReturn", { quotationId: qAsgId, quotationItemId: asgLineId, qty: 2, note: "" }, token);
    check("م-ر02-38: مرتجع قيمة فوق السقف المتبقي (1) مرفوض", retValOver.status !== 200, "status=" + retValOver.status);

    // ================= فحوص المصدر والواجهة =================
    const actionsSrc = fs.readFileSync(path.join(ROOT, "server/src/actions.ts"), "utf8");
    const preBlock = actionsSrc.slice(actionsSrc.indexOf("createPreliminaryReturn: defineAction"), actionsSrc.indexOf("listContracts: defineAction", actionsSrc.indexOf("createPreliminaryReturn: defineAction")));
    check("م-ر02-39: كتلة createPreliminaryReturn بلا أي استدعاء postJournal", !preBlock.includes("postJournal"), "postJournal in preliminary return block");
    check("م-ر02-40: كتلة createPreliminaryReturn بلا إنشاء فاتورة (لا إدراج في invoices ولا استدعاء فاتورة)", !preBlock.includes("schema.invoices") && !preBlock.includes("createInvoice") && !preBlock.includes("listInvoices"), "invoice creation in preliminary return block");
    check("م-ر02-41: كتلة createPreliminaryReturn بلا اعتماد مالي (لا approveFinancial)", !preBlock.includes("approveFinancial"), "approveFinancial in preliminary return block");
    const retBlock = actionsSrc.slice(actionsSrc.indexOf("createReturn: defineAction"), actionsSrc.indexOf("createPreliminaryReturn: defineAction"));
    check("م-ر02-42: حارس createReturn بلا مساس (ما زال يتطلب financially_approved + يرحّل قيداً)", retBlock.includes('quotation.status !== "financially_approved"') && retBlock.includes("postJournal"), "createReturn guard changed");
    const finBlock = actionsSrc.slice(actionsSrc.indexOf("approveFinancial: defineAction"), actionsSrc.indexOf("approveFinancial: defineAction") + 4000);
    check("م-ر02-43: حارس approveFinancial بلا مساس (ما زال يرفض المبدئي)", finBlock.includes('=== "preliminary"'), "approveFinancial preliminary guard changed");
    const dispSrc = fs.readFileSync(path.join(ROOT, "api/actions.js"), "utf8");
    check("م-ر02-44: خريطة الصلاحيات تربط createPreliminaryReturn بـ returns", /createPreliminaryReturn:\s*\["returns"\]/.test(dispSrc), "mapping missing in api/actions.js");
    const schemaSql = fs.readFileSync(path.join(ROOT, "schema.sql"), "utf8");
    check("م-ر02-45: لا هجرة جديدة — لا جدول مرتجع مبدئي في schema.sql", !schemaSql.includes("mrg_preliminary"), "new preliminary table in schema.sql");
    check("م-ر02-46: لا دالة ensure جديدة للمرتجع في المصدر", !actionsSrc.includes("ensurePreliminaryReturn") && !actionsSrc.includes("ensureMaterialReturns"), "new ensure function added");
    const opsSrc = fs.readFileSync(path.join(ROOT, "client/src/screens/Ops.tsx"), "utf8");
    check("م-ر02-47: الواجهة تستدعي createPreliminaryReturn للمبدئي", opsSrc.includes("api.createPreliminaryReturn"), "UI does not call createPreliminaryReturn");
    check("م-ر02-48: الواجهة تعنون المرتجع «مرتجع كمية (بلا قيد قيمة)»", opsSrc.includes("مرتجع كمية (بلا قيد قيمة)"), "UI wording missing");
    check("م-ر02-49: قائمة المرتجع تدرج المبدئي المعمَّد (gm_approved + preliminary)", opsSrc.includes('x.status === "gm_approved" && x.kind === "preliminary"'), "returns list filter missing preliminary");
    check("م-ر02-50: الواجهة توضح بلا قيد قيمة وبلا فاتورة للمبدئي", opsSrc.includes("بلا قيد قيمة وبلا فاتورة"), "UI no-value note missing");
    check("م-ر02-51: الحزمة المبنية تحمل الصياغة «مرتجع كمية (بلا قيد قيمة)»", bundle.includes("مرتجع كمية (بلا قيد قيمة)"), "wording missing in bundle");
    check("م-ر02-52: الحزمة المبنية تحمل استدعاء createPreliminaryReturn", bundle.includes("createPreliminaryReturn"), "action missing in client bundle");

    // ================= نهائي شامل =================
    tb = await jsum();
    check("نهائي: ميزان الأستاذ متوازن (مدين = دائن)", eq2(tb.d, tb.c), JSON.stringify(tb));
    const allQ = await quotes(token);
    const serials = allQ.map((q) => q.serial);
    check("نهائي: أرقام عروض الأسعار بلا تكرار", new Set(serials).size === serials.length, JSON.stringify(serials));
    const users = await call("listUsers", {}, token);
    const admin = users.data.users.find((u) => u.username === "1");
    check("نهائي: الحساب 1 ما زال مدير النظام 22/22 بعد كل العمليات", admin && admin.role === "admin" && admin.permissions.length === 22, JSON.stringify(admin));
    const admintest = users.data.users.find((u) => u.username === "admintest");
    check("نهائي: مدير الاختبار ما زال 22/22", admintest && admintest.permissions.length === 22, JSON.stringify(admintest));
  } finally {
    server.close();
    if (global.__pgPool) await global.__pgPool.end();
  }
  console.log(`\n==== النتيجة: ${pass} ناجح / ${fail} فاشل (من ${pass + fail}) ====`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error("FATAL", e); process.exit(2); });
