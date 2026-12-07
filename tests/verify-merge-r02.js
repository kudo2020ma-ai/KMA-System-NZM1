// تحقق مستقل مدمج — جولة R02 (م-ر02 / ق-ر09) — §4 من مهمة الدمج.
// يثبت صراحةً بأرقام مقاسة على قاعدة محلية معزولة جديدة:
//   1) D-R02-1 حياً: مبدئي مرتجع → returnsValue=0 وnetTotal=total.
//   2) createReturn ما زال يرفض المبدئي.
//   3) approveFinancial ما زال يرفض المبدئي.
//   4) القفل يشمل الإسناد الفني (د-20 بلا تغيير).
//   5) المبدئي لا يرفع المشروع فوق المرحلة 5 (م-ر01 بلا تغيير).
//   6) الميزان متوازن بعد دورة مبدئي كاملة (بلا أي قيد).
// قاعدة mrg_test_001005_r02_merge_verify على 127.0.0.1:5432 — لا Neon حية.
// لا دخول 1/1 بكلمة مرور إطلاقاً؛ الحساب 1 قراءة فقط 22/22.
// الاستخدام:
//   MRG_LOCAL_PG=1 POSTGRES_URL=postgresql://mrg_test_r02:<pw>@127.0.0.1:5432/mrg_test_001005_r02_merge_verify \
//     PGPASSWORD=<pw> JWT_SECRET=<عشوائي> node tests/verify-merge-r02.js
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
const PORT = 8950;
const BASE = `http://127.0.0.1:${PORT}`;
const DB_NAME = "mrg_test_001005_r02_merge_verify";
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
    body: JSON.stringify({ action, args: body, actionCallId: "verify-merge-r02" }),
  });
  const parsed = await res.json().catch(() => ({}));
  return { status: res.status, ...parsed };
}
const errOf = (r) => (r.error && r.error.message) || JSON.stringify(r.data || r).slice(0, 200);
const eq2 = (a, b) => Math.abs(a - b) < 0.005;

async function main() {
  const url = process.env.POSTGRES_URL;
  const adminUrl = url.replace(/\/[^/]*$/, "/postgres");
  let r = spawnSync("psql", [adminUrl, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP DATABASE IF EXISTS ${DB_NAME}`, "-c", `CREATE DATABASE ${DB_NAME}`], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("recreate DB failed: " + (r.stderr || r.stdout));
  r = spawnSync("psql", [url, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(ROOT, "schema.sql")], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("schema.sql failed: " + (r.stderr || r.stdout));
  check("schema.sql نفّذ على قاعدة تحقق جديدة فارغة", true);

  const { createServer } = require("../local-server");
  const server = createServer();
  await new Promise((resolve, reject) => { server.listen(PORT, "127.0.0.1", resolve); server.on("error", reject); });
  const { db } = require("@vercel/postgres");
  const jsum = async () => {
    const res = await db.query(`SELECT count(*)::int AS n, coalesce(sum(debit),0)::float AS d, coalesce(sum(credit),0)::float AS c FROM mrg_journal_entries`);
    return res.rows[0];
  };
  const quotes = async (token) => (await call("listQuotations", {}, token)).data.quotations;
  const quoteBySerial = async (token, serial) => (await quotes(token)).find((q) => q.serial === serial);
  const stockOf = async (id) => (await db.query(`SELECT stock FROM mrg_items WHERE id=$1`, [id])).rows[0].stock;

  try {
    const health = await (await fetch(`${BASE}/api/health`)).json();
    check("health ok + postgres", health.ok === true && health.db === "postgres", JSON.stringify(health));

    // دخول بلا 1/1 إطلاقاً.
    const boot = await call("login", { username: "bootstrap", password: "x" });
    check("البذرة أنشأت الحساب 1 (دخول وهمي مرفوض)", boot.status !== 200, "status=" + boot.status);
    const ALL_PERMS = ["dashboard", "projects", "clients", "reps", "my_tasks", "quotations", "approval", "disbursement", "returns", "contracts", "contract_template_edit", "visits", "visit_survey", "finance_approval", "accounts", "reports", "items", "audit", "users", "hr", "notifications", "settings"];
    const mkUser = async (username, fullName, role, perms) => {
      const pw = crypto.randomBytes(12).toString("hex");
      await db.query(
        `INSERT INTO mrg_users (username, password_hash, full_name, role, phone, permissions, active, rev)
         VALUES ($1, $2, $3, $4, '', $5, TRUE, 1)`,
        [username, hashPassword(pw), fullName, role, JSON.stringify(perms)],
      );
      const login = await call("login", { username, password: pw });
      return login.data && login.data.token;
    };
    const token = await mkUser("admintest", "مدير الاختبار", "admin", ALL_PERMS);
    check("دخول admintest ناجح (بلا 1/1)", !!token, "no admin token");
    const techToken = await mkUser("techtest", "فني الاختبار", "technician", ["my_tasks", "notifications", "visits", "visit_survey"]);
    check("دخول techtest ناجح", !!techToken, "no tech token");
    const acc1 = await db.query(`SELECT id, role, permissions FROM mrg_users WHERE username = '1'`);
    const perms1 = acc1.rows[0] ? JSON.parse(acc1.rows[0].permissions) : [];
    check("الحساب 1 قراءة فقط: مدير النظام 22/22", acc1.rows[0]?.id === 1 && acc1.rows[0]?.role === "admin" && perms1.length === 22, `id=${acc1.rows[0]?.id} perms=${perms1.length}`);

    // تأسيس: عميل + صنف كاميرا (مخزون 20 @500).
    const c1 = await call("createClient", { name: "عميل تحقق الدمج", crNumber: "4030000201", taxNumber: "300123456700021" }, token);
    check("إنشاء العميل", c1.status === 200, errOf(c1));
    const clientId = c1.data.id;
    const cam = await call("createItem", { code: "ITM-0001", name: "كاميرا مراقبة", unit: "حبة", salePrice: 500, costPrice: 300, stock: 20 }, token);
    check("إنشاء صنف الكاميرا (مخزون 20)", cam.status === 200, errOf(cam));
    const camId = cam.data.id;

    // ---------- دورة المبدئي الكاملة Q-0001 (3 كاميرات @500 = 1725) ----------
    const p1 = await call("createProject", { clientId, type: "", address: "", description: "مشروع تحقق الدمج — مبدئي" }, token);
    const proj1 = p1.data.id;
    await call("setNoAssignment", { projectId: proj1, noAssignment: true }, token);
    const qPre = await call("createQuotation", { projectId: proj1, kind: "preliminary", items: [{ itemId: camId, name: "كاميرا مراقبة", unit: "حبة", qty: 3, unitPrice: 500 }] }, token);
    check("عرض مبدئي Q-0001 (1725)", qPre.status === 200 && qPre.data.serial === "Q-0001", errOf(qPre));
    const qPreId = qPre.data.id;
    await call("sendQuotation", { id: qPreId }, token);
    await call("clientDecision", { id: qPreId, decision: "accepted", note: "" }, token);
    const gmPre = await call("gmDecision", { id: qPreId, decision: "approved", reason: "" }, token);
    check("تعميد المبدئي → gm_approved", gmPre.status === 200, errOf(gmPre));
    const preRow0 = await quoteBySerial(token, "Q-0001");
    const preLineId = preRow0.items[0].id;
    const disbPre = await call("disburse", { quotationId: qPreId, quotationItemId: preLineId, qty: 3 }, token);
    check("صرف 3 كاميرات (مخزون 20 → 17)", disbPre.status === 200 && (await stockOf(camId)) === 17, `stock=${await stockOf(camId)}`);
    const ret1 = await call("createPreliminaryReturn", { quotationId: qPreId, quotationItemId: preLineId, qty: 2, note: "تحقق دمج" }, token);
    check("مرتجع كمية 2 ينجح (مخزون 17 → 19)", ret1.status === 200 && (await stockOf(camId)) === 19, `stock=${await stockOf(camId)}`);

    // (1) D-R02-1 حياً.
    const preRow1 = await quoteBySerial(token, "Q-0001");
    check("D-R02-1 حياً: مبدئي مرتجع 2 → returnsValue=0 وnetTotal=1725 (الإجمالي كاملاً)", preRow1 && preRow1.items[0].returned === 2 && preRow1.returnsValue === 0 && preRow1.netTotal === 1725, JSON.stringify(preRow1 && { returned: preRow1.items[0].returned, returnsValue: preRow1.returnsValue, netTotal: preRow1.netTotal, total: preRow1.total }));
    const ret2 = await call("createPreliminaryReturn", { quotationId: qPreId, quotationItemId: preLineId, qty: 1, note: "باقي الكمية" }, token);
    check("استكمال المرتجع (مخزون 19 → 20)", ret2.status === 200 && (await stockOf(camId)) === 20, `stock=${await stockOf(camId)}`);

    // (2) createReturn ما زال يرفض المبدئي.
    const retVal = await call("createReturn", { quotationId: qPreId, quotationItemId: preLineId, qty: 1, note: "" }, token);
    check("createReturn ما زال يرفض المبدئي المعمَّد", retVal.status !== 200 && /ماليًا/.test(errOf(retVal)), `status=${retVal.status} ${errOf(retVal)}`);

    // (3) approveFinancial ما زال يرفض المبدئي.
    const finPre = await call("approveFinancial", { quotationId: qPreId }, token);
    check("approveFinancial ما زال يرفض المبدئي", finPre.status !== 200, `status=${finPre.status} ${errOf(finPre)}`);

    // (6) الميزان بعد دورة المبدئي الكاملة.
    const tb = await jsum();
    const invs = (await call("listInvoices", {}, token)).data.invoices;
    check("الميزان بعد دورة مبدئي كاملة: 0 = 0 (سطور قيد 0، فواتير 0)", eq2(tb.d, 0) && eq2(tb.c, 0) && tb.n === 0 && invs.length === 0, JSON.stringify({ tb, invoices: invs.length }));
    const auditPre = (await db.query(`SELECT count(*)::int AS n FROM mrg_audit_log WHERE action='preliminary_material_return'`)).rows[0].n;
    check("التدقيق: preliminary_material_return ×2 للمبدئي", auditPre === 2, "n=" + auditPre);

    // (4) د-20: القفل يشمل الإسناد الفني.
    const techUser = await db.query(`SELECT id FROM mrg_users WHERE username = 'techtest'`);
    const assignLocked = await call("assignTechnicians", { projectId: proj1, technicianIds: [techUser.rows[0].id] }, token);
    check("د-20: إسناد فني جديد لمشروع مقيّد بعرض مرفوض «مقيّد»", assignLocked.status !== 200 && /مقيّد/.test(errOf(assignLocked)), errOf(assignLocked));
    const auditD20 = await call("listAudit", { limit: 200 }, token);
    check("د-20: الرفض مسجّل في التدقيق (assign_technicians_denied)", auditD20.status === 200 && auditD20.data.entries.some((e) => e.action === "assign_technicians_denied"), "audit missing assign_technicians_denied");

    // (5) م-ر01: معاينة مقبولة (مرحلة 5) + مبدئي معمَّد + صرف — لا رفع فوق 5.
    const prI = await call("createProject", { clientId, type: "", address: "", description: "مشروع تحقق الدمج — خط السير" }, token);
    const projectI = prI.data.id;
    const assignI = await call("assignTechnicians", { projectId: projectI, technicianIds: [techUser.rows[0].id] }, token);
    check("م-ر01: إسناد الفني للمشروع الجديد ينجح (قبل القفل)", assignI.status === 200, errOf(assignI));
    const tasksI = await call("listMyTasks", {}, techToken);
    const taskI = tasksI.data.tasks.find((t) => t.projectId === projectI);
    check("م-ر01: المهمة ظهرت للفني في «مهامي»", !!taskI, "no task");
    const accTask = await call("acceptTask", { assignmentId: taskI.assignmentId }, techToken);
    check("م-ر01: الفني يقبل المهمة", accTask.status === 200, errOf(accTask));
    await call("uploadSiteMedia", { projectId: projectI, kind: "photo", fileName: "site.jpg", mimeType: "image/jpeg", dataBase64: TINY_PNG_B64 }, techToken);
    const rep2 = await call("submitSiteReport", { projectId: projectI, report: "معاينة تحقق دمج — مقبولة" }, techToken);
    check("م-ر01: الفني يرسل تقرير المعاينة", rep2.status === 200, errOf(rep2));
    const decI = await call("decideInspection", { projectId: projectI, decision: "accepted", reason: "" }, token);
    check("م-ر01: مدير المشاريع يقبل المعاينة (المرحلة 5)", decI.status === 200, errOf(decI));
    const qPreI = await call("createQuotation", { projectId: projectI, kind: "preliminary", items: [{ itemId: camId, name: "كاميرا مراقبة", unit: "حبة", qty: 1, unitPrice: 500 }] }, token);
    check("م-ر01: إنشاء مبدئي بعد قبول المعاينة ينجح", qPreI.status === 200, errOf(qPreI));
    await call("sendQuotation", { id: qPreI.data.id }, token);
    await call("clientDecision", { id: qPreI.data.id, decision: "accepted", note: "" }, token);
    const gmPreI = await call("gmDecision", { id: qPreI.data.id, decision: "approved", reason: "" }, token);
    check("م-ر01: تعميد مبدئي المعاينة ينجح", gmPreI.status === 200, errOf(gmPreI));
    const qPreIRow = await quoteBySerial(token, qPreI.data.serial);
    await call("disburse", { quotationId: qPreI.data.id, quotationItemId: qPreIRow.items[0].id, qty: 1 }, token);
    await call("createPreliminaryReturn", { quotationId: qPreI.data.id, quotationItemId: qPreIRow.items[0].id, qty: 1, note: "مرتجع خط السير" }, token);
    const dash = await call("getDashboard", {}, token);
    const sc = dash.data && dash.data.stageCounts;
    check("م-ر01: بعد دورة مبدئي كاملة (تعميد + صرف + مرتجع) المشروع ما زال في المرحلة 5 (s5 = 1)", sc && sc.s5 === 1, JSON.stringify(sc));
    check("م-ر01: لا مشروع في المرحلتين 7 و8 من مبدئي وحده (s7 = 0، s8 = 0)", sc && sc.s7 === 0 && sc.s8 === 0, JSON.stringify(sc));

    // ختام: الحساب 1 ما زال 22/22.
    const acc1b = await db.query(`SELECT id, role, permissions FROM mrg_users WHERE username = '1'`);
    check("الحساب 1 ما زال 22/22 في النهاية", JSON.parse(acc1b.rows[0].permissions).length === 22, "perms=" + JSON.parse(acc1b.rows[0].permissions).length);
  } catch (e) {
    console.error("VERIFY ERROR:", e);
    fail++;
  } finally {
    server.close();
    if (global.__pgPool) await global.__pgPool.end().catch(() => {});
  }
  console.log(`\n==== تحقق الدمج R02: ${pass} ناجح / ${fail} فاشل ====`);
  process.exit(fail === 0 ? 0 : 1);
}

main();
