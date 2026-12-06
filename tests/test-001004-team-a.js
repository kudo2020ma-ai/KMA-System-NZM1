// اختبار v001.004 — الفريق أ — سيناريوهات الفريق المحاسبي (أ)(ب)(ج)(د)(هـ)
// + السلبية N-1…N-10 + ملحق التقريب — ضد PostgreSQL محلية معزولة فقط.
// قاعدة mrg_test_001004 على 127.0.0.1:5432 — لا تمس Neon الحية أبداً.
// الاستخدام:
//   MRG_LOCAL_PG=1 POSTGRES_URL=postgres://mrgtest:mrgtest-local-only@127.0.0.1:5432/mrg_test_001004 \
//     JWT_SECRET=<مؤقت محلي> node tests/test-001004-team-a.js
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
const PORT = 8933;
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
    body: JSON.stringify({ action, args: body, actionCallId: "test-001004" }),
  });
  const parsed = await res.json().catch(() => ({}));
  return { status: res.status, ...parsed };
}
const errOf = (r) => (r.error && r.error.message) || JSON.stringify(r.data || r).slice(0, 200);
const eq2 = (a, b) => Math.abs(a - b) < 0.005;

async function runSchema() {
  // إعادة إنشاء قاعدة الاختبار من الصفر عبر psql (يعالج كتل DO $$ كما هي).
  const url = process.env.POSTGRES_URL;
  const adminUrl = url.replace(/\/[^/]*$/, "/postgres");
  let r = spawnSync("psql", [adminUrl, "-v", "ON_ERROR_STOP=1", "-q", "-c", "DROP DATABASE IF EXISTS mrg_test_001004", "-c", "CREATE DATABASE mrg_test_001004"], { encoding: "utf8" });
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
  const acctBal = async (code) => {
    const r = await db.query(`SELECT coalesce(sum(debit-credit),0)::float AS b FROM mrg_journal_entries WHERE account_code=$1`, [code]);
    return r.rows[0].b;
  };
  const jlines = async (refType, refId) => {
    const r = await db.query(`SELECT account_code, debit, credit FROM mrg_journal_entries WHERE ref_type=$1 AND ref_id=$2 ORDER BY id`, [refType, refId]);
    return r.rows;
  };
  const quotes = async (token) => (await call("listQuotations", {}, token)).data.quotations;
  const quoteBySerial = async (token, serial) => (await quotes(token)).find((q) => q.serial === serial);
  const disburseAll = async (token, qid) => {
    const q = (await quotes(token)).find((x) => x.id === qid);
    for (const it of q.items) {
      const d = await call("disburse", { quotationId: qid, quotationItemId: it.id, qty: it.qty }, token);
      if (d.status !== 200) throw new Error("disburse failed: " + errOf(d));
    }
  };
  const fullCycle = async (token, qid) => {
    let r = await call("sendQuotation", { id: qid }, token);
    if (r.status !== 200) throw new Error("send failed: " + errOf(r));
    r = await call("clientDecision", { id: qid, decision: "accepted", note: "" }, token);
    if (r.status !== 200) throw new Error("clientDecision failed: " + errOf(r));
    r = await call("gmDecision", { id: qid, decision: "approved", reason: "" }, token);
    if (r.status !== 200) throw new Error("gmDecision failed: " + errOf(r));
    await disburseAll(token, qid);
    r = await call("approveFinancial", { quotationId: qid }, token);
    if (r.status !== 200) throw new Error("approveFinancial failed: " + errOf(r));
  };
  try {
    // ---------- الصحة والإصدار والمخطط ----------
    const health = await (await fetch(`${BASE}/api/health`)).json();
    check("health ok + postgres", health.ok === true && health.db === "postgres", JSON.stringify(health));
    check("health يعدّ 29 جدول mrg_* (28 + mrg_client_branches)", health.mrg_tables === 29, "mrg_tables=" + health.mrg_tables);
    const jsFile = fs.readdirSync(path.join(ROOT, "assets")).find((f) => f.endsWith(".js"));
    const bundle = fs.readFileSync(path.join(ROOT, "assets", jsFile), "utf8");
    check("الحزمة المبنية تحمل الإصدار 001.004", bundle.includes("001.004"), "no 001.004 in bundle");
    check("الحزمة تحمل «عرض سعر مبدئي — تقديري غير ملزم ولا يُعدّ فاتورة ضريبية»", bundle.includes("تقديري غير ملزم"), "header missing");
    check("الحزمة تحمل زر «اضافه فرع جديد»", bundle.includes("اضافه فرع جديد"), "branch button missing");
    const cols = await db.query(
      `SELECT table_name, column_name, column_default FROM information_schema.columns
       WHERE table_name IN ('mrg_quotations','mrg_contracts','mrg_invoices','mrg_client_branches') AND table_schema='public'`,
    );
    const has = (t, c) => cols.rows.some((r) => r.table_name === t && r.column_name === c);
    check("عمود mrg_quotations.kind موجود", has("mrg_quotations", "kind"));
    check("عمودا branch_id على العروض والعقود والفواتير", has("mrg_quotations", "branch_id") && has("mrg_contracts", "branch_id") && has("mrg_invoices", "branch_id"));
    check("لقطة الفاتورة branch_name/branch_address موجودة", has("mrg_invoices", "branch_name") && has("mrg_invoices", "branch_address"));
    check("الفرع لا يخزّن ضريبي/سجل", !has("mrg_client_branches", "tax_number") && !has("mrg_client_branches", "cr_number"));
    const chk = await db.query(`SELECT count(*)::int AS n FROM pg_constraint WHERE conname='mrg_quotations_kind_check'`);
    check("قيد CHECK على kind (assigned/preliminary) موجود", chk.rows[0].n === 1, "n=" + chk.rows[0].n);
    const uidx = await db.query(`SELECT count(*)::int AS n FROM pg_indexes WHERE indexname='idx_mrg_client_branches_client_name'`);
    check("قيد UNIQUE(client_id, name) على الفروع موجود", uidx.rows[0].n === 1, "n=" + uidx.rows[0].n);
    const fk = await db.query(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid='mrg_client_branches'::regclass AND contype='f'`);
    check("FK الفروع: REFERENCES mrg_clients ON DELETE CASCADE", fk.rows.some((r) => /REFERENCES mrg_clients\(id\) ON DELETE CASCADE/i.test(r.def)), JSON.stringify(fk.rows));

    // ---------- دخول ومستخدمون ----------
    const login = await call("login", { username: "1", password: "1" });
    const token = login.data && login.data.token;
    check("دخول 1/1 ناجح + JWT", login.status === 200 && login.data.user.role === "admin" && typeof token === "string", errOf(login));
    if (!token) throw new Error("no token");
    check("مدير النظام 22/22 صلاحية", login.data.user.permissions.length === 22, JSON.stringify(login.data.user.permissions));
    const tech = await call("createUser", { username: "tech1", password: "t1", fullName: "فني الاختبار", role: "technician", phone: "", permissions: ["my_tasks", "notifications", "visits"] }, token);
    check("إنشاء فني tech1", tech.status === 200, errOf(tech));
    const techLogin = await call("login", { username: "tech1", password: "t1" });
    const techToken = techLogin.data && techLogin.data.token;
    check("دخول الفني tech1", techLogin.status === 200 && typeof techToken === "string", errOf(techLogin));
    const techId = tech.data.id;

    // ---------- بيانات التأسيس (سيناريوهات الفريق المحاسبي §0) ----------
    const c1 = await call("createClient", { name: "شركة المثال التجارية", clientType: "شركة", phone: "0500000000", crNumber: "4030000099", taxNumber: "300123456700003", city: "مكة المكرمة", district: "العزيزية", street: "شارع عبدالله خياط", buildingNumber: "12" }, token);
    check("إنشاء عميل «شركة المثال التجارية»", c1.status === 200, errOf(c1));
    const client1 = c1.data.id;
    const b1 = await call("createBranch", { clientId: client1, name: "كافيه ديفني", city: "جدة", district: "حي الروضة", street: "شارع الأمير سلطان", buildingNumber: "5" }, token);
    check("إنشاء فرع «كافيه ديفني» (جدة)", b1.status === 200, errOf(b1));
    const branch1 = b1.data.id;
    const b2 = await call("createBranch", { clientId: client1, name: "مطعم", city: "مكة المكرمة", district: "حي العزيزية", street: "شارع عبدالله خياط", buildingNumber: "20" }, token);
    const branch2 = b2.data.id;
    const dupB = await call("createBranch", { clientId: client1, name: "كافيه ديفني", city: "جدة" }, token);
    check("اسم فرع مكرر لنفس العميل مرفوض (UNIQUE)", dupB.status !== 200 && /بهذا الاسم/.test(errOf(dupB)), `status=${dupB.status} ${errOf(dupB)}`);
    const branches = await call("listBranches", { clientId: client1 }, token);
    const br1 = branches.data.branches.find((b) => b.id === branch1);
    check("الفرع يرث ضريبي 300123456700003 وسجل 4030000099 من الأب", br1 && br1.taxNumber === "300123456700003" && br1.crNumber === "4030000099", JSON.stringify(br1));
    // ---------- D-1 (إصلاح 001.004): مسار الفرع المنطقي للواجهة ----------
    // نفس الحمولة التي يرسلها نموذج BranchForm (اسم + عنوان فقط، بلا ضريبي/سجل).
    const bUI = await call("createBranch", { clientId: client1, name: "فرع الواجهة", city: "جدة", district: "حي الروضة", street: "شارع الأمير سلطان", buildingNumber: "5", subNumber: "1", postalCode: "12345" }, token);
    check("D-1: إنشاء فرع بحمولة نموذج الواجهة (اسم+عنوان فقط) ينجح", bUI.status === 200, errOf(bUI));
    const branchUI = bUI.data && bUI.data.id;
    const brUI = (await call("listBranches", { clientId: client1 }, token)).data.branches.find((b) => b.id === branchUI);
    check("D-1: الفرع الجديد يظهر في قائمة الفروع مع وراثة الضريبي/السجل", !!brUI && brUI.taxNumber === "300123456700003" && brUI.crNumber === "4030000099", JSON.stringify(brUI));
    const brUIDB = (await db.query(`SELECT name, city, street FROM mrg_client_branches WHERE id=$1`, [branchUI])).rows[0];
    check("D-1: الفرع موجود في قاعدة البيانات بعنوانه", !!brUIDB && brUIDB.name === "فرع الواجهة" && brUIDB.city === "جدة", JSON.stringify(brUIDB));
    const updUI = await call("updateBranch", { id: branchUI, name: "فرع الواجهة", city: "جدة", district: "حي الروضة", street: "شارع الأمير سلطان — المعدّل", buildingNumber: "5" }, token);
    const brUIDB2 = (await db.query(`SELECT street FROM mrg_client_branches WHERE id=$1`, [branchUI])).rows[0];
    check("D-1: تعديل فرع موجود يحدّث شارعه في قاعدة البيانات", updUI.status === 200 && brUIDB2.street === "شارع الأمير سلطان — المعدّل", `${errOf(updUI)} ${JSON.stringify(brUIDB2)}`);
    const delUI = await call("deleteBranch", { id: branchUI }, token);
    check("D-1: حذف فرع الاختبار (بلا مستندات) ينجح — تنظيف الحالة", delUI.status === 200, errOf(delUI));
    const cam = await call("createItem", { code: "ITM-0001", name: "كاميرا مراقبة", unit: "حبة", salePrice: 500, costPrice: 300, stock: 20 }, token);
    const alarm = await call("createItem", { code: "ITM-0002", name: "جهاز إنذار", unit: "حبة", salePrice: 750, costPrice: 450, stock: 20 }, token);
    const smoke = await call("createItem", { code: "ITM-0003", name: "كاشف دخان", unit: "حبة", salePrice: 100, costPrice: 60, stock: 50 }, token);
    check("إنشاء الأصناف الثلاثة بمخزون 20/20/50", cam.status === 200 && alarm.status === 200 && smoke.status === 200, `${errOf(cam)} ${errOf(alarm)} ${errOf(smoke)}`);
    const camId = cam.data.id, alarmId = alarm.data.id, smokeId = smoke.data.id;
    const reps = await call("listReps", {}, token);
    const rep = reps.data.reps.find((r) => r.letter === "س");
    check("المندوب البذري حرف س موجود", !!rep, JSON.stringify(reps.data.reps));

    // ================= (أ) عرض مبدئي → صفر قيود =================
    const p1 = await call("createProject", { clientId: client1, type: "", address: "", description: "مشروع أ" }, token);
    check("أ-1: إنشاء مشروع P-0001 بلا نوع/عنوان ينجح (200 لا 400)", p1.status === 200 && p1.data.serial === "P-0001", errOf(p1));
    const proj1 = p1.data.id;
    const p1db = await db.query(`SELECT type, address FROM mrg_projects WHERE id=$1`, [proj1]);
    check("أ-1: type=\"\" وaddress=\"\" في قاعدة البيانات (لا «سلامة»)", p1db.rows[0].type === "" && p1db.rows[0].address === "", JSON.stringify(p1db.rows[0]));
    await call("setNoAssignment", { projectId: proj1, noAssignment: true }, token);
    const qA = await call("createQuotation", { projectId: proj1, kind: "preliminary", items: [{ itemId: camId, name: "كاميرا مراقبة", unit: "حبة", qty: 3, unitPrice: 500 }, { itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 2, unitPrice: 250 }] }, token);
    check("أ-2: إنشاء عرض مبدئي Q-0001", qA.status === 200 && qA.data.serial === "Q-0001", errOf(qA));
    const qAId = qA.data.id;
    let qa = await quoteBySerial(token, "Q-0001");
    check("أ-3: فرعي 2000، ضريبة 300، إجمالي 2300، حالة draft", qa && qa.subtotal === 2000 && qa.taxAmount === 300 && qa.total === 2300 && qa.status === "draft", JSON.stringify(qa));
    let js = await jsum();
    check("أ-4: سطور القيود 0 وميزان 0=0", js.n === 0 && js.d === 0 && js.c === 0, JSON.stringify(js));
    let dash = await call("getDashboard", {}, token);
    check("أ-4: pendingGm=0 وpendingFinancial=0 وديون العميل 0", dash.data.pendingGm === 0 && dash.data.pendingFinancial === 0 && dash.data.totalDebts === 0, JSON.stringify(dash.data));
    check("أ-4: المبدئي لا يرفع المشروع للمرحلة 6 (s6=0)", dash.data.stageCounts.s6 === 0, JSON.stringify(dash.data.stageCounts));
    await call("sendQuotation", { id: qAId }, token);
    const accA = await call("clientDecision", { id: qAId, decision: "accepted", note: "" }, token);
    check("أ-5: قبول العميل للمبدئي (sent → client_accepted)", accA.status === 200, errOf(accA));
    js = await jsum();
    check("أ-5: القيود ما زالت 0 بعد الإرسال والقبول", js.n === 0, JSON.stringify(js));
    dash = await call("getDashboard", {}, token);
    check("أ-5: pendingGm ما زال 0 والمبدئي المقبول لا يُحسب بانتظار تعميد", dash.data.pendingGm === 0, JSON.stringify(dash.data));
    const reps2 = await call("getDecisionReports", {}, token);
    check("أ-7: quotationsTotal (الكامل) = 0 وpreliminaryTotal = 2300 وcount = 1", reps2.data.revenue.quotationsTotal === 0 && reps2.data.revenue.preliminaryTotal === 2300 && reps2.data.revenue.preliminaryCount === 1, JSON.stringify(reps2.data.revenue));
    const revA = await call("createQuotationRevision", { id: qAId }, token);
    check("أ-8: مراجعة R2 من المبدئي برقم جديد Q-0002", revA.status === 200 && revA.data.serial === "Q-0002" && revA.data.revision === "R2", errOf(revA));
    const qA2 = await quoteBySerial(token, "Q-0002");
    check("أ-8: المراجعة تبقى مبدئية (نسخ النوع E-02)", qA2 && qA2.kind === "preliminary", JSON.stringify(qA2));
    js = await jsum();
    check("أ-8: بعد المراجعة: قيود 0 ولا فاتورة ولا عقد", js.n === 0, JSON.stringify(js));

    // ---------- السلبية N-1…N-5 على Q-0001 المبدئي المقبول ----------
    const gmA = await call("gmDecision", { id: qAId, decision: "approved", reason: "" }, token);
    check("N-1: تعميد عرض مبدئي مرفوض", gmA.status !== 200 && /مبدئي/.test(errOf(gmA)), `status=${gmA.status} ${errOf(gmA)}`);
    qa = await quoteBySerial(token, "Q-0001");
    check("N-1: الحالة تبقى client_accepted", qa && qa.status === "client_accepted", JSON.stringify(qa));
    const finA = await call("approveFinancial", { quotationId: qAId }, token);
    check("N-2: اعتماد مالي مباشر لمبدئي مرفوض", finA.status !== 200, `status=${finA.status} ${errOf(finA)}`);
    const inv0 = await db.query(`SELECT count(*)::int AS n FROM mrg_invoices WHERE quotation_id=$1`, [qAId]);
    check("N-2: لا فاتورة للمبدئي", inv0.rows[0].n === 0, "n=" + inv0.rows[0].n);
    const qAitems = qa.items;
    const disbA = await call("disburse", { quotationId: qAId, quotationItemId: qAitems[0].id, qty: 1 }, token);
    check("N-3: صرف مواد لمبدئي مرفوض", disbA.status !== 200, `status=${disbA.status} ${errOf(disbA)}`);
    const itemsAfterN3 = await call("listItems", {}, token);
    check("N-3: المخزون بلا تغيير (كاميرا 20)", itemsAfterN3.data.items.find((i) => i.id === camId).stock === 20, JSON.stringify(itemsAfterN3.data.items));
    const ctA = await call("createContract", { quotationId: qAId, repId: rep.id, type: "عقود صيانة", city: "مكة المكرمة", district: "العزيزية", street: "شارع عبدالله خياط", crNumber: "4030000099" }, token);
    check("N-4: تجهيز عقد يدوي من مبدئي مرفوض", ctA.status !== 200, `status=${ctA.status} ${errOf(ctA)}`);
    const payA = await call("recordPayment", { clientId: client1, quotationId: qAId, amount: 1000, kind: "settlement", account: "bank" }, token);
    check("N-5: سداد مربوط بمبدئي مرفوض (E-03)", payA.status !== 200 && /مبدئي/.test(errOf(payA)), `status=${payA.status} ${errOf(payA)}`);
    const payNoLink = await call("recordPayment", { clientId: client1, amount: 1000, kind: "settlement", account: "bank" }, token);
    check("N-5: سداد بلا فاتورة مرفوض (E-03)", payNoLink.status !== 200 && /بلا فاتورة/.test(errOf(payNoLink)), `status=${payNoLink.status} ${errOf(payNoLink)}`);
    const payAdvPre = await call("recordPayment", { clientId: client1, quotationId: qAId, amount: 100, kind: "advance", account: "bank" }, token);
    check("N-5: مقدمة مربوطة بمبدئي مرفوضة أيضاً (أي ربط)", payAdvPre.status !== 200 && /مبدئي/.test(errOf(payAdvPre)), `status=${payAdvPre.status} ${errOf(payAdvPre)}`);
    js = await jsum();
    check("N-5: لا قيد ولا نقص رصيد بعد محاولات الدفع", js.n === 0, JSON.stringify(js));

    // ================= (ب) تحويل → دورة كاملة =================
    const qB = await call("createQuotation", { projectId: proj1, kind: "preliminary", items: [{ itemId: camId, name: "كاميرا مراقبة", unit: "حبة", qty: 3, unitPrice: 500 }, { itemId: alarmId, name: "جهاز إنذار", unit: "حبة", qty: 2, unitPrice: 250 }], maintenanceIncluded: true, maintenanceType: "شاملة", maintenanceAmount: 1200, maintenanceMonths: 12 }, token);
    check("ب: إنشاء عرض مبدئي Q-0003 (مواد 2000 + صيانة 1200)", qB.status === 200 && qB.data.serial === "Q-0003", errOf(qB));
    const qBId = qB.data.id;
    let qb = await quoteBySerial(token, "Q-0003");
    check("ب: وعاء 3200، ضريبة 480، إجمالي 3680", qb && qb.subtotal === 2000 && qb.taxAmount === 480 && qb.total === 3680, JSON.stringify(qb));
    const conv = await call("convertQuotationToFull", { id: qBId }, token);
    check("ب-1: تحويل مبدئي → كامل ينجح", conv.status === 200, errOf(conv));
    qb = await quoteBySerial(token, "Q-0003");
    check("ب-1: الرقم Q-0003 كما هو، النوع assigned، R1، المبالغ كما هي", qb && qb.serial === "Q-0003" && qb.kind === "assigned" && qb.revision === "R1" && qb.total === 3680 && qb.status === "draft", JSON.stringify(qb));
    js = await jsum();
    check("ب-1: القيود 0 بعد التحويل (بلا أثر مالي)", js.n === 0, JSON.stringify(js));
    const auditConv = await db.query(`SELECT count(*)::int AS n FROM mrg_audit_log WHERE action='quotation_convert_preliminary_to_assigned' AND details LIKE '%Q-0003%'`);
    check("ب-1: سجل تدقيق quotation_convert_preliminary_to_assigned", auditConv.rows[0].n === 1, "n=" + auditConv.rows[0].n);
    const conv2 = await call("convertQuotationToFull", { id: qBId }, token);
    check("ب-2: تحويل ثانٍ مرفوض (العرض كامل أصلاً)", conv2.status !== 200 && /ليس مبدئي/.test(errOf(conv2)), `status=${conv2.status} ${errOf(conv2)}`);
    await call("sendQuotation", { id: qBId }, token);
    await call("clientDecision", { id: qBId, decision: "accepted", note: "" }, token);
    const gmB = await call("gmDecision", { id: qBId, decision: "approved", reason: "" }, token);
    check("ب-3: تعميد العرض المحوّل ينجح", gmB.status === 200, errOf(gmB));
    js = await jsum();
    check("ب-3: القيود ما زالت 0 بعد التعميد ولا فاتورة بعد", js.n === 0, JSON.stringify(js));
    const contractsB = await call("listContracts", {}, token);
    const autoCt = contractsB.data.contracts.find((c) => c.quotationId === qBId);
    check("ب-3: عقد صيانة تلقائي أُنشئ عند التعميد", !!autoCt && autoCt.autoCreated === true, JSON.stringify(autoCt));
    check("ب-3: نوع العقد التلقائي «عقود صيانة» (مفردات موحّدة — إصلاح ب-3)", !!autoCt && autoCt.type === "عقود صيانة", JSON.stringify(autoCt && autoCt.type));
    const visitsB = await call("listVisits", {}, token);
    const autoVisits = visitsB.data.visits.filter((v) => v.contractId === (autoCt && autoCt.id));
    check("ب-3: زيارات شهرية مولّدة للعقد (13 زيارة لعقد 12 شهراً)", autoVisits.length === 13, "n=" + autoVisits.length);
    await disburseAll(token, qBId);
    const itemsB = await call("listItems", {}, token);
    check("ب-4: مخزون الكاميرا 20→17 والإنذار 20→18 بعد الصرف", itemsB.data.items.find((i) => i.id === camId).stock === 17 && itemsB.data.items.find((i) => i.id === alarmId).stock === 18, JSON.stringify(itemsB.data.items));
    js = await jsum();
    check("ب-4: القيود ما زالت 0 بعد الصرف (كمية فقط — P-01)", js.n === 0, JSON.stringify(js));
    check("ب-4: حسابا المخزون 12401001 والتكلفة 31101001 ما زالا 0", (await acctBal("12401001")) === 0 && (await acctBal("31101001")) === 0, `124=${await acctBal("12401001")} 311=${await acctBal("31101001")}`);
    const finB = await call("approveFinancial", { quotationId: qBId }, token);
    check("ب-5: الاعتماد المالي ينجح", finB.status === 200, errOf(finB));
    const invsB = await call("listInvoices", {}, token);
    const invB = invsB.data.invoices.find((i) => i.quotationId === qBId);
    check("ب-5: فاتورة INV-0001 بإجمالي 3680", !!invB && invB.serial === "INV-0001" && invB.total === 3680, JSON.stringify(invB));
    const jlB = await jlines("invoice", invB.id);
    const jmB = Object.fromEntries(jlB.map((r) => [r.account_code, [r.debit, r.credit]]));
    check("ب-5: قيد الفاتورة 4 سطور — مدين 12301 بـ3680", jlB.length === 4 && jmB["12301"] && jmB["12301"][0] === 3680, JSON.stringify(jlB));
    check("ب-5: دائن 41101001 بـ2000", jmB["41101001"] && jmB["41101001"][1] === 2000, JSON.stringify(jlB));
    check("ب-5: دائن 41201 بـ1200 كاملة عند الفاتورة (P-02)", jmB["41201"] && jmB["41201"][1] === 1200, JSON.stringify(jlB));
    check("ب-5: دائن 22106001 بـ480", jmB["22106001"] && jmB["22106001"][1] === 480, JSON.stringify(jlB));
    const ledB = await call("getLedger", {}, token);
    check("ب-5: ميزان الأستاذ 3680=3680 متوازن", ledB.data.totalDebit === 3680 && ledB.data.totalCredit === 3680, JSON.stringify({ d: ledB.data.totalDebit, c: ledB.data.totalCredit }));
    check("ب-5: رصيد 12301 = 3680", eq2(await acctBal("12301"), 3680), "bal=" + (await acctBal("12301")));
    const tbB = await call("getTrialBalance", {}, token);
    const tbBRow = tbB.data.rows.find((r) => r.clientId === client1);
    check("ب-5: ميزان العملاء: ديون 3680 ورصيد 3680", tbBRow && tbBRow.debts === 3680 && tbBRow.balance === 3680, JSON.stringify(tbBRow));
    const payB = await call("recordPayment", { clientId: client1, quotationId: qBId, invoiceId: invB.id, amount: 2000, kind: "settlement", account: "bank" }, token);
    check("ب-6: سداد 2000 (بنك) على INV-0001", payB.status === 200, errOf(payB));
    const jlPay = await jlines("payment", payB.data.id);
    const jmPay = Object.fromEntries(jlPay.map((r) => [r.account_code, [r.debit, r.credit]]));
    check("ب-6: قيد السداد مدين بنك 2000 / دائن عملاء 2000", jmPay["12201001"] && jmPay["12201001"][0] === 2000 && jmPay["12301"] && jmPay["12301"][1] === 2000, JSON.stringify(jlPay));
    js = await jsum();
    check("ب-6: الميزان 5680=5680", js.d === 5680 && js.c === 5680, JSON.stringify(js));
    check("ب-6: رصيد العميل 1680", eq2(await acctBal("12301"), 1680), "bal=" + (await acctBal("12301")));
    const invsB2 = await call("listInvoices", {}, token);
    const invB2 = invsB2.data.invoices.find((i) => i.id === invB.id);
    check("ب-6: الفاتورة partial (مدفوع 2000، متبقٍ 1680)", invB2 && invB2.status === "partial" && invB2.paid === 2000 && invB2.remaining === 1680, JSON.stringify(invB2));
    qb = await quoteBySerial(token, "Q-0003");
    const camLineB = qb.items.find((i) => i.name === "كاميرا مراقبة");
    const retB = await call("createReturn", { quotationId: qBId, quotationItemId: camLineB.id, qty: 1, note: "مرتجع اختبار" }, token);
    check("ب-7: مرتجع كاميرا واحدة", retB.status === 200, errOf(retB));
    const retRow = await db.query(`SELECT id FROM mrg_material_returns WHERE quotation_id=$1 ORDER BY id DESC LIMIT 1`, [qBId]);
    const jlRet = await jlines("return", retRow.rows[0].id);
    const jmRet = Object.fromEntries(jlRet.map((r) => [r.account_code, [r.debit, r.credit]]));
    check("ب-7: قيد المرتجع مدين 41101001 بـ500", jmRet["41101001"] && jmRet["41101001"][0] === 500, JSON.stringify(jlRet));
    check("ب-7: قيد المرتجع مدين 22106001 بـ75", jmRet["22106001"] && jmRet["22106001"][0] === 75, JSON.stringify(jlRet));
    check("ب-7: قيد المرتجع دائن 12301 بـ575", jmRet["12301"] && jmRet["12301"][1] === 575, JSON.stringify(jlRet));
    const itemsB2 = await call("listItems", {}, token);
    check("ب-7: مخزون الكاميرا 17→18 بعد المرتجع", itemsB2.data.items.find((i) => i.id === camId).stock === 18, JSON.stringify(itemsB2.data.items));
    js = await jsum();
    check("ب-7: ميزان الأستاذ 6255=6255", js.d === 6255 && js.c === 6255, JSON.stringify(js));
    check("ب-7: رصيد العميل 1105 = رصيد 12301", eq2(await acctBal("12301"), 1105), "bal=" + (await acctBal("12301")));
    const invsB3 = await call("listInvoices", {}, token);
    const invB3 = invsB3.data.invoices.find((i) => i.id === invB.id);
    check("ب-7: متبقي الفاتورة لا يتغير بالمرتجع (1680)", invB3 && invB3.remaining === 1680, JSON.stringify(invB3));

    // ================= (ج) دورة كاملة مع فرع =================
    const p2 = await call("createProject", { clientId: client1, type: "", address: "", description: "مشروع ج" }, token);
    const proj2 = p2.data.id;
    check("ج: إنشاء مشروع P-0002 بلا نوع/عنوان", p2.status === 200 && p2.data.serial === "P-0002", errOf(p2));
    await call("setNoAssignment", { projectId: proj2, noAssignment: true }, token);
    const qC = await call("createQuotation", { projectId: proj2, kind: "assigned", branchId: branch1, items: [{ itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 10, unitPrice: 100 }] }, token);
    check("ج-1: إنشاء عرض كامل Q-0004 على فرع كافيه ديفني", qC.status === 200 && qC.data.serial === "Q-0004", errOf(qC));
    const qCId = qC.data.id;
    let qc = await quoteBySerial(token, "Q-0004");
    check("ج-1: فرعي 1000، ضريبة 150، إجمالي 1150، branch_id محفوظ", qc && qc.subtotal === 1000 && qc.taxAmount === 150 && qc.total === 1150 && qc.branchId === branch1, JSON.stringify(qc));
    await fullCycle(token, qCId);
    const invsC = await call("listInvoices", {}, token);
    const invC = invsC.data.invoices.find((i) => i.quotationId === qCId);
    check("ج-2: فاتورة INV-0002 بإجمالي 1150", !!invC && invC.serial === "INV-0002" && invC.total === 1150, JSON.stringify(invC));
    const jlC = await jlines("invoice", invC.id);
    const jmC = Object.fromEntries(jlC.map((r) => [r.account_code, [r.debit, r.credit]]));
    check("ج-2: قيد الفاتورة مدين 12301 بـ1150 / دائن 41101001 بـ1000 / دائن 22106001 بـ150", jmC["12301"] && jmC["12301"][0] === 1150 && jmC["41101001"] && jmC["41101001"][1] === 1000 && jmC["22106001"] && jmC["22106001"][1] === 150, JSON.stringify(jlC));
    check("ج-2: الفاتورة تحمل branchName=كافيه ديفني ولقطة عنوان جدة", invC && invC.branchName === "كافيه ديفني" && invC.branchAddress.includes("جدة") && invC.branchAddress.includes("حي الروضة"), JSON.stringify(invC));
    check("ج-2: الفاتورة تحمل ضريبي الأب 300123456700003 وسجله 4030000099", invC && invC.clientTaxNumber === "300123456700003" && invC.clientCrNumber === "4030000099", JSON.stringify(invC));
    // لقطة العنوان: تعديل الفرع لاحقاً لا يغيّر الفاتورة الصادرة
    await call("updateBranch", { id: branch1, name: "كافيه ديفني", city: "جدة", district: "حي الروضة", street: "شارع الأمير سلطان — المعدّل", buildingNumber: "5" }, token);
    const invsC2 = await call("listInvoices", {}, token);
    const invC2 = invsC2.data.invoices.find((i) => i.id === invC.id);
    check("ج-2: لقطة الفاتورة ثابتة بعد تعديل الفرع", invC2 && invC2.branchAddress === invC.branchAddress && !invC2.branchAddress.includes("المعدّل"), JSON.stringify(invC2));
    const ctC = await call("createContract", { quotationId: qCId, repId: rep.id, type: "عقود صيانة", branchId: branch1, city: "", district: "", street: "", crNumber: "4030000099" }, token);
    check("ج-4: تجهيز عقد من العرض مع اختيار الفرع نفسه", ctC.status === 200 && /^س-س\//.test(ctC.data.serial), errOf(ctC));
    const contractsC = await call("listContracts", {}, token);
    const ctCRow = contractsC.data.contracts.find((c) => c.id === ctC.data.id);
    check("ج-4: العقد يحمل عنوان الفرع (لقطة — مدينة جدة)", ctCRow && ctCRow.branchName === "كافيه ديفني" && ctCRow.city === "جدة", JSON.stringify(ctCRow));
    check("ج-4: الرقم الضريبي في العقد من العميل الأب لا من الفرع", ctCRow && ctCRow.crNumber === "4030000099", JSON.stringify(ctCRow));
    const tbC = await call("getTrialBalance", {}, token);
    const tbCRow = tbC.data.rows.find((r) => r.clientId === client1);
    check("ج-5: رصيد العميل على مستوى العميل = 2255 (1105+1150)", tbCRow && tbCRow.balance === 2255, JSON.stringify(tbCRow));
    const payC = await call("recordPayment", { clientId: client1, quotationId: qCId, invoiceId: invC.id, amount: 1150, kind: "settlement", account: "bank" }, token);
    check("ج-6: سداد كامل 1150 (بنك)", payC.status === 200, errOf(payC));
    const invsC3 = await call("listInvoices", {}, token);
    const invC3 = invsC3.data.invoices.find((i) => i.id === invC.id);
    check("ج-6: الفاتورة paid بعد السداد الكامل", invC3 && invC3.status === "paid" && invC3.remaining === 0, JSON.stringify(invC3));
    const tbC2 = await call("getTrialBalance", {}, token);
    check("ج-6: رصيد العميل عاد 1105", tbC2.data.rows.find((r) => r.clientId === client1).balance === 1105, JSON.stringify(tbC2.data.rows));
    const qC2 = await call("createQuotation", { projectId: proj2, kind: "assigned", branchId: branch2, items: [{ itemId: camId, name: "كاميرا مراقبة", unit: "حبة", qty: 1, unitPrice: 500 }] }, token);
    check("ج-7: عرض ثانٍ Q-0005 للفرع «مطعم» (500/75/575)", qC2.status === 200 && qC2.data.serial === "Q-0005", errOf(qC2));
    await fullCycle(token, qC2.data.id);
    const invsC4 = await call("listInvoices", {}, token);
    const invC4 = invsC4.data.invoices.find((i) => i.quotationId === qC2.data.id);
    check("ج-7: فاتورة INV-0003 بإجمالي 575", !!invC4 && invC4.serial === "INV-0003" && invC4.total === 575, JSON.stringify(invC4));
    const tbC3 = await call("getTrialBalance", {}, token);
    check("ج-7: رصيد العميل = 1680 (1105+575 — مجموع الفرعين على مستوى العميل)", tbC3.data.rows.find((r) => r.clientId === client1).balance === 1680, JSON.stringify(tbC3.data.rows));
    const stmt = await call("getClientStatement", { clientId: client1 }, token);
    check("ج-7: كشف الحساب الواحد يسرد الفواتير مع اسم الفرع في الوصف", stmt.data.lines.some((l) => l.description.includes("فرع: كافيه ديفني")) && stmt.data.lines.some((l) => l.description.includes("فرع: مطعم")), JSON.stringify(stmt.data.lines.map((l) => l.description)));
    check("ج-7: لا تقسيم فرعي في كشف الحساب (رصيد واحد 1680)", stmt.data.closingBalance === 1680, JSON.stringify(stmt.data));

    // ================= (د) مشروع بلا نوع وعنوان — دورة كاملة =================
    const p3 = await call("createProject", { clientId: client1, type: "", address: "", description: "مشروع د" }, token);
    const proj3 = p3.data.id;
    check("د-1: إنشاء مشروع P-0003 بلا نوع/عنوان", p3.status === 200 && p3.data.serial === "P-0003", errOf(p3));
    const updP3 = await call("updateProject", { id: proj3, type: "", address: "", description: "مشروع د — معدّل", serial: "P-0003" }, token);
    check("د-2: تعديل المشروع (حفظ بلا تغيير) ينجح والحقلان يبقيان فارغين", updP3.status === 200, errOf(updP3));
    const p3db = await db.query(`SELECT type, address FROM mrg_projects WHERE id=$1`, [proj3]);
    check("د-2: type=\"\" وaddress=\"\" بعد التعديل", p3db.rows[0].type === "" && p3db.rows[0].address === "", JSON.stringify(p3db.rows[0]));
    // مشروع قديم بنوع: تعديله يحفظ نوعه القديم (E-06 — لا "" فوق القديم)
    const pOld = await call("createProject", { clientId: client1, type: "سلامة", address: "مكة — العزيزية", description: "مشروع قديم" }, token);
    const projOld = pOld.data.id;
    const updOld = await call("updateProject", { id: projOld, type: "سلامة", address: "مكة — العزيزية", description: "مشروع قديم — معدّل", serial: pOld.data.serial }, token);
    const oldRow = (await call("listProjects", {}, token)).data.projects.find((p) => p.id === projOld);
    check("د-2: تعديل مشروع قديم يبقي type=سلامة وعنوانه", updOld.status === 200 && oldRow && oldRow.type === "سلامة" && oldRow.address === "مكة — العزيزية", JSON.stringify(oldRow));
    // D-2 (إصلاح 001.004): حذف type/address من الطلب يُبقي القيمتين القديمتين
    const updOmit = await call("updateProject", { id: projOld, description: "مشروع قديم — تعديل بلا نوع/عنوان", serial: pOld.data.serial }, token);
    const omitRow = (await db.query(`SELECT type, address FROM mrg_projects WHERE id=$1`, [projOld])).rows[0];
    check("D-2: updateProject بلا type/address ينجح ويُبقي type=سلامة وعنوانه", updOmit.status === 200 && omitRow.type === "سلامة" && omitRow.address === "مكة — العزيزية", `${errOf(updOmit)} ${JSON.stringify(omitRow)}`);
    const updNew = await call("updateProject", { id: projOld, type: "صيانة", address: "جدة — الروضة", description: "مشروع قديم — نوع جديد", serial: pOld.data.serial }, token);
    const newRow = (await db.query(`SELECT type, address FROM mrg_projects WHERE id=$1`, [projOld])).rows[0];
    check("D-2: updateProject بقيم جديدة يحدّث type/address", updNew.status === 200 && newRow.type === "صيانة" && newRow.address === "جدة — الروضة", `${errOf(updNew)} ${JSON.stringify(newRow)}`);
    await call("setNoAssignment", { projectId: proj3, noAssignment: true }, token);
    const qD = await call("createQuotation", { projectId: proj3, kind: "assigned", items: [{ itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 2, unitPrice: 100 }] }, token);
    check("د-4: عرض كامل Q-0006 (200/30/230)", qD.status === 200 && qD.data.serial === "Q-0006", errOf(qD));
    const qDId = qD.data.id;
    let qd = await quoteBySerial(token, "Q-0006");
    check("د-4: فرعي 200، ضريبة 30، إجمالي 230", qd && qd.subtotal === 200 && qd.taxAmount === 30 && qd.total === 230, JSON.stringify(qd));
    await fullCycle(token, qDId);
    const invsD = await call("listInvoices", {}, token);
    const invD = invsD.data.invoices.find((i) => i.quotationId === qDId);
    check("د-4: فاتورة INV-0004 بإجمالي 230", !!invD && invD.serial === "INV-0004" && invD.total === 230, JSON.stringify(invD));
    const jlD = await jlines("invoice", invD.id);
    const jmD = Object.fromEntries(jlD.map((r) => [r.account_code, [r.debit, r.credit]]));
    check("د-4: قيد الفاتورة مدين 12301 بـ230 / دائن 41101001 بـ200 / دائن 22106001 بـ30", jmD["12301"] && jmD["12301"][0] === 230 && jmD["41101001"] && jmD["41101001"][1] === 200 && jmD["22106001"] && jmD["22106001"][1] === 30, JSON.stringify(jlD));
    const ctD = await call("createContract", { quotationId: qDId, repId: rep.id, type: "عقود صيانة", city: "مكة المكرمة", district: "العزيزية", street: "شارع عبدالله خياط", crNumber: "4030000099" }, token);
    check("د-5: تجهيز عقد بعنوانه المستقل (بلا اعتماد على project.address)", ctD.status === 200, errOf(ctD));
    const tbD = await call("getTrialBalance", {}, token);
    check("د-6: رصيد العميل = 1910 (1680+230)", tbD.data.rows.find((r) => r.clientId === client1).balance === 1910, JSON.stringify(tbD.data.rows));
    js = await jsum();
    check("تراكمي بعد (د): ميزان الأستاذ 9360=9360", js.d === 9360 && js.c === 9360, JSON.stringify(js));
    check("تراكمي بعد (د): رصيد 12301 = 1910", eq2(await acctBal("12301"), 1910), "bal=" + (await acctBal("12301")));
    const ledD = await call("getLedger", {}, token);
    check("تراكمي بعد (د): getLedger متوازن 9360=9360", ledD.data.totalDebit === 9360 && ledD.data.totalCredit === 9360, JSON.stringify({ d: ledD.data.totalDebit, c: ledD.data.totalCredit }));

    // ================= (هـ) حماية حذف الفروع والعميل =================
    const delH1 = await call("deleteBranch", { id: branch1 }, token);
    check("هـ-1: حذف فرع «كافيه ديفني» المرتبط (عرض+عقد+فاتورة) مرفوض", delH1.status !== 200 && /مرتبط/.test(errOf(delH1)), `status=${delH1.status} ${errOf(delH1)}`);
    const delH2 = await call("deleteBranch", { id: branch2 }, token);
    check("هـ-2: حذف فرع «مطعم» المرتبط (عرض+فاتورة) مرفوض", delH2.status !== 200 && /مرتبط/.test(errOf(delH2)), `status=${delH2.status} ${errOf(delH2)}`);
    const bFree = await call("createBranch", { clientId: client1, name: "فرع تجريبي", city: "مكة المكرمة" }, token);
    const delFree = await call("deleteBranch", { id: bFree.data.id }, token);
    check("هـ-3: حذف فرع بلا مستندات ينجح", delFree.status === 200, errOf(delFree));
    const delClient = await call("deleteClient", { id: client1 }, token);
    check("هـ-4: حذف العميل (له فروع ومشاريع) مرفوض", delClient.status !== 200, `status=${delClient.status} ${errOf(delClient)}`);
    const auditDen = await db.query(`SELECT action, count(*)::int AS n FROM mrg_audit_log WHERE action IN ('delete_branch_denied','delete_client_denied') GROUP BY action`);
    const denMap = Object.fromEntries(auditDen.rows.map((r) => [r.action, r.n]));
    check("هـ-5: محاولتا حذف الفروع المرفوضتان مسجلتان (delete_branch_denied)", (denMap.delete_branch_denied || 0) >= 2, JSON.stringify(denMap));
    check("هـ-5: محاولة حذف العميل المرفوضة مسجلة (delete_client_denied)", (denMap.delete_client_denied || 0) >= 1, JSON.stringify(denMap));
    const brAfter = await call("listBranches", { clientId: client1 }, token);
    check("هـ: الفرعان ما زالا موجودين والبيانات سليمة", brAfter.data.branches.length === 2, JSON.stringify(brAfter.data.branches.map((b) => b.name)));
    js = await jsum();
    check("هـ: الميزان بلا تغيير بعد محاولات الحذف (9360=9360)", js.d === 9360 && js.c === 9360, JSON.stringify(js));

    // ---------- عرض الزيارة: kind صريح + وراثة الفرع (E-02) ----------
    const visitsC = await call("listVisits", {}, token);
    const v1 = visitsC.data.visits.find((v) => v.contractId === ctC.data.id && v.visitNo === 1);
    check("زيارة عقد الفرع موجودة (زيارة 1)", !!v1, JSON.stringify(visitsC.data.visits.slice(0, 2)));
    await call("notifySecretariat", { visitId: v1.id }, token);
    await call("notifyProjectsManagement", { visitId: v1.id }, token);
    const asgV = await call("assignVisitTechnician", { visitId: v1.id, technicianId: techId }, token);
    check("إسناد زيارة العقد للفني", asgV.status === 200, errOf(asgV));
    const accV = await call("acceptVisitTask", { visitId: v1.id }, techToken);
    check("اعتماد الفني لمهمة الزيارة", accV.status === 200, errOf(accV));
    const notesV = await call("recordVisitNotes", { visitId: v1.id, notes: "تمت المعاينة — يلزم عرض سعر" }, techToken);
    check("تسجيل ملاحظات الزيارة (done)", notesV.status === 200, errOf(notesV));
    const qVisit = await call("createQuotationFromVisit", { visitId: v1.id }, token);
    check("إنشاء عرض سعر من الزيارة (إجمالي صفر)", qVisit.status === 200, errOf(qVisit));
    const qv = await quoteBySerial(token, qVisit.data.serial);
    check("عرض الزيارة: kind=assigned صراحةً ويرث فرع العقد (كافيه ديفني)", qv && qv.kind === "assigned" && qv.branchId === branch1 && qv.total === 0, JSON.stringify(qv));

    // ---------- السلبية N-6…N-10 ----------
    const n6 = await call("convertQuotationToPreliminary", { id: qBId }, token);
    check("N-6: لا أكشن عكسي assigned→preliminary (غير موجود)", n6.status !== 200, `status=${n6.status}`);
    const qN7 = await call("createQuotation", { projectId: proj1, kind: "preliminary", items: [{ itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 1, unitPrice: 100 }] }, token);
    await call("sendQuotation", { id: qN7.data.id }, token);
    await call("clientDecision", { id: qN7.data.id, decision: "rejected", note: "مرفوض" }, token);
    const convN7 = await call("convertQuotationToFull", { id: qN7.data.id }, token);
    check("N-7: تحويل مبدئي client_rejected مرفوض (خارج النافذة)", convN7.status !== 200, `status=${convN7.status} ${errOf(convN7)}`);
    const qN9 = await call("createQuotation", { projectId: proj1, kind: "preliminary", items: [{ itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 1, unitPrice: 100 }] }, token);
    await call("sendQuotation", { id: qN9.data.id }, token);
    const delN9 = await call("deleteQuotation", { id: qN9.data.id }, token);
    check("N-9: حذف عرض مبدئي بعد إرساله مرفوض", delN9.status !== 200, `status=${delN9.status} ${errOf(delN9)}`);
    const over = await call("recordPayment", { clientId: client1, quotationId: qBId, invoiceId: invB.id, amount: 2000, kind: "settlement", account: "bank" }, token);
    check("N-10: سداد 2000 على متبقٍ 1680 مرفوض (السقف)", over.status !== 200 && /المتبقي/.test(errOf(over)), `status=${over.status} ${errOf(over)}`);
    // N-8: سباق ترقيم — إنشاءان متزامنان
    const [r1, r2] = await Promise.all([
      call("createQuotation", { projectId: proj3, kind: "assigned", items: [{ itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 1, unitPrice: 100 }] }, token),
      call("createQuotation", { projectId: proj3, kind: "assigned", items: [{ itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 1, unitPrice: 100 }] }, token),
    ]);
    const serials = [r1, r2].filter((r) => r.status === 200).map((r) => r.data.serial);
    const dupCheck = await db.query(`SELECT serial, count(*)::int AS n FROM mrg_quotations GROUP BY serial HAVING count(*) > 1`);
    check("N-8: سباق الترقيم — لا رقمان مكرران أبداً", dupCheck.rows.length === 0 && new Set(serials).size === serials.length, `serials=${JSON.stringify(serials)} dups=${JSON.stringify(dupCheck.rows)}`);
    check("N-8: نجح إنشاء واحد على الأقل من المتزامنين", serials.length >= 1, `ok=${serials.length} r1=${r1.status} r2=${r2.status}`);

    // ================= ملحق التقريب (عميل مستقل) =================
    const cR = await call("createClient", { name: "عميل التقريب", clientType: "شركة", crNumber: "4030000100", taxNumber: "300123456700004", city: "مكة المكرمة" }, token);
    const clientR = cR.data.id;
    const pR = await call("createProject", { clientId: clientR, type: "", address: "", description: "مشروع تقريب" }, token);
    await call("setNoAssignment", { projectId: pR.data.id, noAssignment: true }, token);
    const qR = await call("createQuotation", { projectId: pR.data.id, kind: "assigned", items: [{ itemId: null, name: "بند تقريب", unit: "حبة", qty: 3, unitPrice: 333.33 }] }, token);
    const qRRow = await quoteBySerial(token, qR.data.serial);
    check("تقريب: 3×333.33 → فرعي 999.99، ضريبة 150.00، إجمالي 1149.99", qRRow && qRRow.subtotal === 999.99 && qRRow.taxAmount === 150 && qRRow.total === 1149.99, JSON.stringify(qRRow));
    await fullCycle(token, qR.data.id);
    const invsR = await call("listInvoices", {}, token);
    const invR = invsR.data.invoices.find((i) => i.quotationId === qR.data.id);
    check("تقريب: فاتورة بإجمالي 1149.99", !!invR && invR.total === 1149.99, JSON.stringify(invR));
    const qRR = await quoteBySerial(token, qR.data.serial);
    const retR = await call("createReturn", { quotationId: qR.data.id, quotationItemId: qRR.items[0].id, qty: 1, note: "مرتجع تقريب" }, token);
    check("تقريب: مرتجع وحدة ينجح", retR.status === 200, errOf(retR));
    const retRRow = await db.query(`SELECT id FROM mrg_material_returns WHERE quotation_id=$1 ORDER BY id DESC LIMIT 1`, [qR.data.id]);
    const jlRetR = await jlines("return", retRRow.rows[0].id);
    const jmRetR = Object.fromEntries(jlRetR.map((r) => [r.account_code, [r.debit, r.credit]]));
    check("تقريب: قيد المرتجع مدين 41101001 بـ333.33", jmRetR["41101001"] && jmRetR["41101001"][0] === 333.33, JSON.stringify(jlRetR));
    check("تقريب: قيد المرتجع مدين 22106001 بـ50.00", jmRetR["22106001"] && jmRetR["22106001"][0] === 50, JSON.stringify(jlRetR));
    check("تقريب: قيد المرتجع دائن 12301 بـ383.33", jmRetR["12301"] && jmRetR["12301"][1] === 383.33, JSON.stringify(jlRetR));
    const tbR = await call("getTrialBalance", {}, token);
    check("تقريب: رصيد عميل التقريب 766.66 (1149.99−383.33)", tbR.data.rows.find((r) => r.clientId === clientR).balance === 766.66, JSON.stringify(tbR.data.rows));
    js = await jsum();
    check("نهائي شامل: ميزان الأستاذ 10893.32=10893.32", eq2(js.d, 10893.32) && eq2(js.c, 10893.32), JSON.stringify(js));
    const ledF = await call("getLedger", {}, token);
    check("نهائي شامل: getLedger متوازن", ledF.data.totalDebit === ledF.data.totalCredit, JSON.stringify({ d: ledF.data.totalDebit, c: ledF.data.totalCredit }));

    // ---------- حماية الحساب 1 ----------
    const users = await call("listUsers", {}, token);
    const admin = users.data.users.find((u) => u.username === "1");
    check("الحساب 1 ما زال مدير النظام 22/22 بعد كل العمليات", admin && admin.role === "admin" && admin.permissions.length === 22, JSON.stringify(admin));
  } finally {
    server.close();
    if (global.__pgPool) await global.__pgPool.end();
  }
  console.log(`\n==== النتيجة: ${pass} ناجح / ${fail} فاشل (من ${pass + fail}) ====`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error("FATAL", e); process.exit(2); });
