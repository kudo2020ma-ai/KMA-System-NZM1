// تحقق v001.005 — الفريق الإداري (Team C) — الجولة اللاحقة R02.
// موضوع الجولة: مرتجع كمية للمبدئي المعمَّد (م-ر02 في هذه الجولة =
// مسار المرتجع ق-ر09) + توثيق قرارين بلا تغيير (د-20، م-ر01).
// نطاق هذا الفريق: الصياغة والصلاحيات والمسبار — لا تنفيذ خادم.
// الإجراء الجديد createPreliminaryReturn ينفذه الفريق البرمجي A في
// شجرة الدمج؛ فحوص سلوكه هنا «مبوَّبة»: إن وُجد الإجراء في هذه النسخة
// تُفحص سلوكياته كاملةً، وإن لم يوجد (404 unknown_action) تُسجَّل
// SKIP صريحة وتُعاد عند الدمج — لا تُحسب نجاحاً ولا فشلاً.
// ضد PostgreSQL محلية معزولة فقط (قاعدة mrg_test_001005_r02_merge_c) — لا
// تمس Neon الحية أبداً. الدخول بحسابات اختبار تُنشأ عبر SQL مباشرة —
// لا دخول 1/1 بكلمة مرور إطلاقاً؛ الحساب 1 يُفحص قراءةً فقط (22/22).
// الاستخدام:
//   MRG_LOCAL_PG=1 POSTGRES_URL=<redacted> JWT_SECRET=<random>
//     node tests/test-001005-r02-team-c.js
const crypto = require("node:crypto");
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
  process.env.JWT_SECRET = crypto.randomBytes(16).toString("hex");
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
const PORT = 8947;
const BASE = `http://127.0.0.1:${PORT}`;
const DB_NAME = "mrg_test_001005_r02_merge_c";
const TINY_PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

let pass = 0;
let fail = 0;
let skip = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? " — " + detail : ""}`); }
}
function skipCheck(name, detail) {
  skip++; console.log(`SKIP  ${name}${detail ? " — " + detail : ""}`);
}

async function call(action, args, token) {
  const body = { ...(args || {}), ...(token ? { token } : {}) };
  const res = await fetch(`${BASE}/api/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ action, args: body, actionCallId: "test-001005-r02-c" }),
  });
  const parsed = await res.json().catch(() => ({}));
  return { status: res.status, ...parsed };
}
const errOf = (r) => (r.error && r.error.message) || JSON.stringify(r.data || r).slice(0, 300);
const eq2 = (a, b) => Math.abs(a - b) < 0.005;

async function runSchema() {
  const url = process.env.POSTGRES_URL;
  const adminUrl = url.replace(/\/[^/]*$/, "/postgres");
  let r = spawnSync("psql", [adminUrl, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP DATABASE IF EXISTS ${DB_NAME}`, "-c", `CREATE DATABASE ${DB_NAME}`], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("recreate DB failed: " + (r.stderr || r.stdout));
  r = spawnSync("psql", [url, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(ROOT, "schema.sql")], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("schema.sql failed: " + (r.stderr || r.stdout));
  check("schema.sql نفّذ عبر psql على قاعدة محلية فارغة جديدة", true);
}

const ALL_PERMS = ["dashboard", "projects", "clients", "reps", "my_tasks", "quotations", "approval", "disbursement", "returns", "contracts", "contract_template_edit", "visits", "visit_survey", "finance_approval", "accounts", "reports", "items", "audit", "users", "hr", "notifications", "settings"];

async function main() {
  await runSchema();
  const { createServer } = require("../local-server");
  const server = createServer();
  await new Promise((resolve, reject) => { server.listen(PORT, "127.0.0.1", resolve); server.on("error", reject); });
  const { db } = require("@vercel/postgres");
  const { hashPassword } = require("../api/mrg-crypto");

  const jsum = async () => {
    const r = await db.query(`SELECT count(*)::int AS n, coalesce(sum(debit),0)::float AS d, coalesce(sum(credit),0)::float AS c FROM mrg_journal_entries`);
    return r.rows[0];
  };
  const quoteBySerial = async (token, serial) => {
    const r = await call("listQuotations", {}, token);
    return (r.data?.quotations ?? []).find((x) => x.serial === serial);
  };
  const stockOf = async (token, id) => (await call("listItems", {}, token)).data.items.find((i) => i.id === id)?.stock;

  try {
    // ---------- §0 الصياغة والصلاحيات في المصدر والحزمة ----------
    const opsSrc = fs.readFileSync(path.join(ROOT, "client/src/screens/Ops.tsx"), "utf8");
    check("صياغة R02: عنوان قسم المبدئي «مرتجع كمية (بلا قيد قيمة)»", opsSrc.includes("مرتجع كمية (بلا قيد قيمة)"), "section heading missing");
    check("صياغة R02: عنوان النافذة «مرتجع كمية (بلا قيد قيمة) — عرض»", opsSrc.includes("مرتجع كمية (بلا قيد قيمة) — عرض"), "modal title missing");
    check("صياغة R02: التوضيح القصير «يعيد المخزون فقط — بلا قيد قيمة وبلا فاتورة»", opsSrc.includes("يعيد المخزون فقط — بلا قيد قيمة وبلا فاتورة"), "modal explanation missing");
    check("صياغة R02: زر المبدئي «تسجيل مرتجع الكمية»", opsSrc.includes("تسجيل مرتجع الكمية"), "submit button missing");
    check("صياغة R02: المقدمة تذكر المسارين (مسند قيمة + مبدئي كمية)", opsSrc.includes("للعرض المسند المعتمد ماليًا") && opsSrc.includes("وللعرض المبدئي المعمَّد: مرتجع كمية فقط"), "intro missing two paths");
    check("صياغة R02: العبارة المتناقضة القديمة مزالة («المرتجع للعروض المعتمدة ماليًا فقط»)", !opsSrc.includes("المرتجع للعروض المعتمدة ماليًا فقط"), "old intro still present");
    check("صياغة R02: لا نص «لا مرتجع للمبدئي» في أي شاشة", !opsSrc.includes("لا مرتجع للمبدئي") && !fs.readFileSync(path.join(ROOT, "client/src/screens/Quotes.tsx"), "utf8").includes("لا مرتجع للمبدئي") && !fs.readFileSync(path.join(ROOT, "client/src/screens/Finance.tsx"), "utf8").includes("لا مرتجع للمبدئي"), "contradictory text present");
    check("صياغة المسند باقية بلا تغيير: نافذة «إرجاع مادة — عرض» وزر «تسجيل المرتجع»", opsSrc.includes("إرجاع مادة — عرض") && opsSrc.includes("تسجيل المرتجع"), "assigned wording changed");
    check("صياغة المسند باقية: رسالة الفراغ «لا توجد عروض معتمدة ماليًا»", opsSrc.includes("لا توجد عروض معتمدة ماليًا يمكن إرجاع مواد منها"), "assigned empty state changed");
    check("قائمة المبدئي: gm_approved + kind preliminary فقط (لا اعتماد مالي)", opsSrc.includes('x.status === "gm_approved" && x.kind === "preliminary"'), "prelim list filter missing");
    const dispatcher = fs.readFileSync(path.join(ROOT, "api/actions.js"), "utf8");
    check("الصلاحيات: createPreliminaryReturn مربوط بـ [\"returns\"] في api/actions.js", dispatcher.includes('createPreliminaryReturn: ["returns"]'), "dispatcher entry missing");
    const actionsSrc = fs.readFileSync(path.join(ROOT, "server/src/actions.ts"), "utf8");
    check("الصلاحيات: لا صلاحية جديدة — لا «preliminary_return» في أي موضع", !actionsSrc.includes("preliminary_return") && !dispatcher.includes("preliminary_return"), "new permission invented");
    check("الصلاحيات: افتراضي أمين المخزن يشمل \"returns\"", actionsSrc.includes('storekeeper: ["disbursement", "returns", "notifications", "items"]'), "storekeeper default changed");
    check("الصلاحيات: افتراضي المحاسب يشمل \"returns\"", /accounts: \[[^\]]*"returns"/.test(actionsSrc), "accounts default changed");
    check("الصلاحيات: افتراضي الفني بلا \"returns\" (لا يصل للمرتجع)", /technician: \[[^\]]*\]/.test(actionsSrc) && actionsSrc.match(/technician: \[([^\]]*)\]/)[1].includes("returns") === false, "technician default changed");
    const jsFile = fs.readdirSync(path.join(ROOT, "assets")).find((f) => f.endsWith(".js"));
    const bundle = fs.readFileSync(path.join(ROOT, "assets", jsFile), "utf8");
    check("الحزمة تحمل الإصدار 001.005 (بلا تغيير رقم)", bundle.includes("001.005"), "no 001.005 in bundle");
    check("الحزمة تحمل صياغة المبدئي الجديدة", bundle.includes("مرتجع كمية (بلا قيد قيمة)") && bundle.includes("يعيد المخزون فقط"), "new wording missing in bundle");
    check("الحزمة بلا العبارة القديمة المتناقضة", !bundle.includes("المرتجع للعروض المعتمدة ماليًا فقط"), "old intro in bundle");

    // ---------- دخول بحسابات اختبار (لا 1/1) + سلامة الحساب 1 قراءةً ----------
    await call("login", { username: "nobody", password: "x" }); // يزرع الحساب 1 كسولاً
    const acc1seed = await db.query(`SELECT id, role, permissions FROM mrg_users WHERE username = '1'`);
    check("الحساب 1 مزروع كسولاً بالمعرّف 1 قبل حسابات الاختبار", acc1seed.rows[0]?.id === 1, JSON.stringify(acc1seed.rows[0] && { id: acc1seed.rows[0].id }));
    async function mkUser(username, fullName, role, perms) {
      const pw = crypto.randomBytes(12).toString("hex");
      await db.query(
        `INSERT INTO mrg_users (username, password_hash, full_name, role, phone, permissions, active, rev)
         VALUES ($1, $2, $3, $4, '', $5, TRUE, 1)`,
        [username, hashPassword(pw), fullName, role, JSON.stringify(perms)],
      );
      const login = await call("login", { username, password: pw });
      return login.data && login.data.token;
    }
    const token = await mkUser("admintest", "مدير الاختبار", "admin", ALL_PERMS);
    check("دخول admintest الإداري ينجح (لا 1/1)", !!token, "no admin token");
    const gmPw = crypto.randomBytes(12).toString("hex");
    await db.query(
      `INSERT INTO mrg_users (username, password_hash, full_name, role, phone, permissions, active, rev)
       VALUES ($1, $2, $3, 'gm', '', $4, TRUE, 1)`,
      ["gmtest", hashPassword(gmPw), "المدير العام للاختبار", JSON.stringify(ALL_PERMS)],
    );
    const gmToken = (await call("login", { username: "gmtest", password: gmPw })).data?.token;
    check("دخول gmtest (المدير العام) ينجح", !!gmToken, "no gm token");
    // أمين المخزن والمحاسب بالصلاحيات الافتراضية للدور (كما في ROLE_DEFAULT_PERMISSIONS).
    const storePerms = ["disbursement", "returns", "notifications", "items"];
    const storeToken = await mkUser("storetest", "أمين مخزن الاختبار", "storekeeper", storePerms);
    check("دخول storetest (أمين المخزن) ينجح", !!storeToken, "no storekeeper token");
    const accPerms = ["dashboard", "clients", "reps", "disbursement", "returns", "finance_approval", "accounts", "reports", "notifications", "items", "users"];
    const accToken = await mkUser("acctest", "محاسب الاختبار", "accounts", accPerms);
    check("دخول acctest (المحاسب) ينجح", !!accToken, "no accounts token");
    const techPerms = ["my_tasks", "notifications", "visits", "visit_survey"];
    const techToken = await mkUser("techtest", "فني الاختبار", "technician", techPerms);
    check("دخول techtest (الفني) ينجح", !!techToken, "no technician token");
    const acc1 = await db.query(`SELECT id, role, permissions FROM mrg_users WHERE username = '1'`);
    const perms1 = acc1.rows[0] ? JSON.parse(acc1.rows[0].permissions) : [];
    check("الحساب 1 قراءة فقط: مدير النظام 22/22 بلا تغيير", acc1.rows[0]?.id === 1 && acc1.rows[0]?.role === "admin" && perms1.length === 22, `id=${acc1.rows[0]?.id} role=${acc1.rows[0]?.role} perms=${perms1.length}`);
    const del1 = await call("deleteUser", { id: acc1.rows[0].id }, token);
    check("حذف الحساب 1 مرفوض", del1.status !== 200 && errOf(del1).includes("محمي"), errOf(del1));

    // ---------- تجهيز: عميل + فرع + صنف ----------
    const c1 = await call("createClient", { name: "عميل الجولة R02", clientType: "شركة", phone: "0551111111", city: "مكة المكرمة", district: "", street: "", buildingNumber: "", subNumber: "", postalCode: "", locationUrl: "" }, token);
    check("إنشاء العميل ينجح", c1.status === 200 && !!c1.data?.id, errOf(c1));
    const clientId = c1.data.id;
    const br = await call("createBranch", { clientId, name: "فرع الجولة R02", phone: "0552222222", city: "مكة المكرمة", district: "", street: "", buildingNumber: "", subNumber: "", postalCode: "", locationUrl: "https://maps.google.com/?q=21.42,39.82" }, token);
    check("إنشاء الفرع ينجح", br.status === 200 && !!br.data?.id, errOf(br));
    const branchId = br.data.id;
    const it = await call("createItem", { name: "مادة المبدئي R02", unit: "حبة", salePrice: 1000, costPrice: 800, stock: 10 }, token);
    check("إنشاء الصنف (مخزون 10) ينجح", it.status === 200 && !!it.data?.id, errOf(it));
    const itemId = it.data.id;

    // ---------- §1 المبدئي المعمَّد منصرف (أساس المرتجع) ----------
    const prA = await call("createProject", { clientId, type: "", address: "", description: "مشروع R02 أ — مبدئي" }, token);
    check("إنشاء المشروع أ P-0001", prA.status === 200 && prA.data.serial === "P-0001", JSON.stringify(prA.data));
    const projectA = prA.data.id;
    await call("setNoAssignment", { projectId: projectA, noAssignment: true }, token);
    const qPre = await call("createQuotation", { projectId: projectA, kind: "preliminary", branchId, items: [{ itemId, name: "مادة المبدئي R02", unit: "حبة", qty: 2, unitPrice: 1000 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("إنشاء عرض مبدئي Q-0001 (2300)", qPre.status === 200 && qPre.data.serial === "Q-0001", JSON.stringify(qPre.data || qPre.error));
    await call("sendQuotation", { id: qPre.data.id }, token);
    await call("clientDecision", { id: qPre.data.id, decision: "accepted", note: "موافق" }, token);
    const gmPre = await call("gmDecision", { id: qPre.data.id, decision: "approved", reason: "" }, gmToken);
    check("تعميد المبدئي ينجح (ق-013)", gmPre.status === 200, errOf(gmPre));
    const qPreRow = await quoteBySerial(token, "Q-0001");
    const lineId = qPreRow.items[0].id;
    const disbPre = await call("disburse", { quotationId: qPre.data.id, quotationItemId: lineId, qty: 2 }, token);
    check("صرف مادتي المبدئي المعمَّد ينجح", disbPre.status === 200, errOf(disbPre));
    check("المخزون بعد الصرف 10 → 8", (await stockOf(token, itemId)) === 8, `stock=${await stockOf(token, itemId)}`);
    const tb0 = await jsum();
    check("قبل المرتجع: الميزان 0 = 0 (المبدئي بلا قيود)", eq2(tb0.d, 0) && eq2(tb0.c, 0), JSON.stringify(tb0));

    // ---------- §2 حارس createReturn باقٍ للمبدئي (مرتجع القيمة ممنوع) ----------
    const retOld = await call("createReturn", { quotationId: qPre.data.id, quotationItemId: lineId, qty: 1, note: "اختبار" }, token);
    check("createReturn للمبدئي ما زال مرفوضاً (حارس القيمة باقٍ)", retOld.status !== 200 && errOf(retOld).includes("مرتجع المواد يكون لعرض معتمد ماليًا فقط"), errOf(retOld));

    // ---------- §3 الإجراء الجديد createPreliminaryReturn (مبوَّب على وجوده) ----------
    const probeNew = await call("createPreliminaryReturn", { quotationId: qPre.data.id, quotationItemId: lineId, qty: 1, note: "مرتجع كمية — اختبار" }, token);
    const newActionMissing = probeNew.status === 404 && (probeNew.error?.code === "unknown_action" || errOf(probeNew).includes("Unknown action"));
    if (newActionMissing) {
      skipCheck("createPreliminaryReturn: الإجراء غير موجود بعد في هذه النسخة (الفريق A) — تُعاد الفحوص 3-أ..3-ط في شجرة الدمج", errOf(probeNew));
      for (const n of ["مرتجع الكمية يعيد المخزون 8 → 9 (بلا قيد قيمة)", "المرتجع لا ينشئ قيداً: الميزان ما زال 0 = 0", "المرتجع مسجَّل في تفصيل العرض (كمية 1)", "تجاوز المنصرف غير المرتجع مرفوض", "استكمال المرتجع يعيد المخزون 9 → 10", "مرتجع بعد استنفاد الكمية مرفوض", "المسند المالي مرفوض في المسار الجديد (له createReturn)", "المبدئي غير المعمَّد مرفوض في المسار الجديد", "أمين المخزن يصل للمسار الجديد بصلاحية returns", "المحاسب يصل للمسار الجديد بصلاحية returns", "الفني بلا returns مرفوض في المسار الجديد"]) skipCheck(n, "بانتظار الإجراء — الفريق A");
    } else {
      check("مرتجع الكمية يعيد المخزون 8 → 9 (بلا قيد قيمة)", probeNew.status === 200 && (await stockOf(token, itemId)) === 9, `status=${probeNew.status} stock=${await stockOf(token, itemId)} err=${errOf(probeNew)}`);
      const tb1 = await jsum();
      check("المرتجع لا ينشئ قيداً: الميزان ما زال 0 = 0", eq2(tb1.d, 0) && eq2(tb1.c, 0) && tb1.n === 0, JSON.stringify(tb1));
      const invCount = await db.query(`SELECT count(*)::int AS n FROM mrg_invoices`);
      check("المرتجع لا ينشئ فاتورة (0 فواتير)", invCount.rows[0].n === 0, `invoices=${invCount.rows[0].n}`);
      const det1 = await call("getQuotationDetail", { id: qPre.data.id }, token);
      check("المرتجع مسجَّل في تفصيل العرض (كمية 1)", det1.status === 200 && det1.data.returns.length === 1 && det1.data.returns[0].qty === 1, JSON.stringify(det1.data && det1.data.returns));
      const over = await call("createPreliminaryReturn", { quotationId: qPre.data.id, quotationItemId: lineId, qty: 2, note: "" }, token);
      check("تجاوز المنصرف غير المرتجع مرفوض (بقي 1 قابل للإرجاع)", over.status !== 200, errOf(over));
      const ret2 = await call("createPreliminaryReturn", { quotationId: qPre.data.id, quotationItemId: lineId, qty: 1, note: "باقي الكمية" }, token);
      check("استكمال المرتجع يعيد المخزون 9 → 10", ret2.status === 200 && (await stockOf(token, itemId)) === 10, `stock=${await stockOf(token, itemId)}`);
      const ret3 = await call("createPreliminaryReturn", { quotationId: qPre.data.id, quotationItemId: lineId, qty: 1, note: "" }, token);
      check("مرتجع بعد استنفاد الكمية مرفوض", ret3.status !== 200, errOf(ret3));
      // المسند المالي في المسار الجديد مرفوض — له createReturn.
      const prS = await call("createProject", { clientId, type: "", address: "", description: "مشروع R02 مسند" }, token);
      const projectS = prS.data.id;
      await call("setNoAssignment", { projectId: projectS, noAssignment: true }, token);
      const qAsg = await call("createQuotation", { projectId: projectS, kind: "assigned", branchId, items: [{ itemId, name: "مادة المبدئي R02", unit: "حبة", qty: 1, unitPrice: 1000 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
      await call("sendQuotation", { id: qAsg.data.id }, token);
      await call("clientDecision", { id: qAsg.data.id, decision: "accepted", note: "موافق" }, token);
      await call("gmDecision", { id: qAsg.data.id, decision: "approved", reason: "" }, gmToken);
      const qAsgRow = await quoteBySerial(token, qAsg.data.serial);
      await call("disburse", { quotationId: qAsg.data.id, quotationItemId: qAsgRow.items[0].id, qty: 1 }, token);
      await call("approveFinancial", { quotationId: qAsg.data.id }, token);
      const retAsgNew = await call("createPreliminaryReturn", { quotationId: qAsg.data.id, quotationItemId: qAsgRow.items[0].id, qty: 1, note: "" }, token);
      check("المسند المالي مرفوض في المسار الجديد (له createReturn)", retAsgNew.status !== 200, errOf(retAsgNew));
      // مبدئي غير معمَّد (مسودة) مرفوض في المسار الجديد.
      const prD = await call("createProject", { clientId, type: "", address: "", description: "مشروع R02 مبدئي مسودة" }, token);
      const projectD = prD.data.id;
      await call("setNoAssignment", { projectId: projectD, noAssignment: true }, token);
      const qDraft = await call("createQuotation", { projectId: projectD, kind: "preliminary", branchId, items: [{ itemId, name: "مادة المبدئي R02", unit: "حبة", qty: 1, unitPrice: 1000 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
      const qDraftRow = await quoteBySerial(token, qDraft.data.serial);
      const retDraft = await call("createPreliminaryReturn", { quotationId: qDraft.data.id, quotationItemId: qDraftRow.items[0].id, qty: 1, note: "" }, token);
      check("المبدئي غير المعمَّد مرفوض في المسار الجديد", retDraft.status !== 200, errOf(retDraft));
      // الصلاحيات على المسار الجديد: أمين مخزن + محاسب يصلان، فني يُرفض.
      const prB = await call("createProject", { clientId, type: "", address: "", description: "مشروع R02 ب — صلاحيات المرتجع" }, token);
      const projectB = prB.data.id;
      await call("setNoAssignment", { projectId: projectB, noAssignment: true }, token);
      const qPreB = await call("createQuotation", { projectId: projectB, kind: "preliminary", branchId, items: [{ itemId, name: "مادة المبدئي R02", unit: "حبة", qty: 2, unitPrice: 1000 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
      await call("sendQuotation", { id: qPreB.data.id }, token);
      await call("clientDecision", { id: qPreB.data.id, decision: "accepted", note: "موافق" }, token);
      await call("gmDecision", { id: qPreB.data.id, decision: "approved", reason: "" }, gmToken);
      const qPreBRow = await quoteBySerial(token, qPreB.data.serial);
      await call("disburse", { quotationId: qPreB.data.id, quotationItemId: qPreBRow.items[0].id, qty: 2 }, token);
      const retStore = await call("createPreliminaryReturn", { quotationId: qPreB.data.id, quotationItemId: qPreBRow.items[0].id, qty: 1, note: "أمين المخزن" }, storeToken);
      check("أمين المخزن يصل للمسار الجديد بصلاحية returns", retStore.status === 200, errOf(retStore));
      const retAcc = await call("createPreliminaryReturn", { quotationId: qPreB.data.id, quotationItemId: qPreBRow.items[0].id, qty: 1, note: "المحاسب" }, accToken);
      check("المحاسب يصل للمسار الجديد بصلاحية returns", retAcc.status === 200, errOf(retAcc));
      const retTech = await call("createPreliminaryReturn", { quotationId: qPreB.data.id, quotationItemId: qPreBRow.items[0].id, qty: 1, note: "الفني" }, techToken);
      check("الفني بلا returns مرفوض في المسار الجديد", retTech.status !== 200, errOf(retTech));
    }

    // ---------- §4 وكيل الصلاحيات: createReturn على المسند يثبت أن بوابة returns تعمل للدورين ----------
    // (يُشغَّل دائماً — لا يعتمد على وجود الإجراء الجديد.)
    const prF = await call("createProject", { clientId, type: "", address: "", description: "مشروع R02 و — وكيل الصلاحيات" }, token);
    const projectF = prF.data.id;
    await call("setNoAssignment", { projectId: projectF, noAssignment: true }, token);
    const qFin = await call("createQuotation", { projectId: projectF, kind: "assigned", branchId, items: [{ itemId, name: "مادة المبدئي R02", unit: "حبة", qty: 2, unitPrice: 1000 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    await call("sendQuotation", { id: qFin.data.id }, token);
    await call("clientDecision", { id: qFin.data.id, decision: "accepted", note: "موافق" }, token);
    await call("gmDecision", { id: qFin.data.id, decision: "approved", reason: "" }, gmToken);
    const qFinRow = await quoteBySerial(token, qFin.data.serial);
    await call("disburse", { quotationId: qFin.data.id, quotationItemId: qFinRow.items[0].id, qty: 2 }, token);
    await call("approveFinancial", { quotationId: qFin.data.id }, token);
    const retStoreOld = await call("createReturn", { quotationId: qFin.data.id, quotationItemId: qFinRow.items[0].id, qty: 1, note: "وكيل" }, storeToken);
    check("وكيل الصلاحيات: أمين المخزن ينجح في createReturn (بوابة returns تعمل)", retStoreOld.status === 200, errOf(retStoreOld));
    const retTechOld = await call("createReturn", { quotationId: qFin.data.id, quotationItemId: qFinRow.items[0].id, qty: 1, note: "وكيل" }, techToken);
    check("وكيل الصلاحيات: الفني يُرفض في createReturn (بلا returns)", retTechOld.status !== 200, errOf(retTechOld));
    const tbFin = await jsum();
    check("وكيل الصلاحيات: الميزان متوازن بعد مرتجع المسند", eq2(tbFin.d, tbFin.c), JSON.stringify(tbFin));

    // ---------- §5 د-20 بلا تغيير: القفل يشمل الإسناد الفني ----------
    const techUser = await db.query(`SELECT id FROM mrg_users WHERE username = 'techtest'`);
    const assignLocked = await call("assignTechnicians", { projectId: projectA, technicianIds: [techUser.rows[0].id] }, token);
    check("د-20: إسناد فنيين جدد لمشروع مقيّد (له عرض) مرفوض", assignLocked.status !== 200 && errOf(assignLocked).includes("مقيّد"), errOf(assignLocked));
    const lockSrc = fs.readFileSync(path.join(ROOT, "server/src/actions.ts"), "utf8");
    check("د-20: نص القفل في الإسناد باقٍ حرفياً في المصدر", lockSrc.includes("لا إسناد فنيين جدد بعد قفل المشروع بعرض سعر"), "lock comment changed");

    // ---------- §6 م-ر01 بلا تغيير: المبدئي وحده لا يرفع المشروع فوق المرحلة 5 ----------
    const prI = await call("createProject", { clientId, type: "", address: "", description: "مشروع R02 معاينة — خط السير" }, token);
    const projectI = prI.data.id;
    const assignI = await call("assignTechnicians", { projectId: projectI, technicianIds: [techUser.rows[0].id] }, token);
    check("م-ر01: إسناد الفني للمشروع الجديد ينجح (قبل القفل)", assignI.status === 200, errOf(assignI));
    const tasksI = await call("listMyTasks", {}, techToken);
    const taskI = tasksI.data.tasks.find((t) => t.projectId === projectI);
    check("م-ر01: المهمة ظهرت للفني في «مهامي»", !!taskI, JSON.stringify(tasksI.data && tasksI.data.tasks));
    const accTask = await call("acceptTask", { assignmentId: taskI.assignmentId }, techToken);
    check("م-ر01: الفني يقبل المهمة", accTask.status === 200, errOf(accTask));
    await call("uploadSiteMedia", { projectId: projectI, kind: "photo", fileName: "site.jpg", mimeType: "image/jpeg", dataBase64: TINY_PNG_B64 }, techToken);
    const rep2 = await call("submitSiteReport", { projectId: projectI, report: "معاينة R02 — مقبولة" }, techToken);
    check("م-ر01: الفني يرسل تقرير المعاينة", rep2.status === 200, errOf(rep2));
    const decI = await call("decideInspection", { projectId: projectI, decision: "accepted", reason: "" }, token);
    check("م-ر01: مدير المشاريع يقبل المعاينة (المرحلة 5)", decI.status === 200, errOf(decI));
    const qPreI = await call("createQuotation", { projectId: projectI, kind: "preliminary", branchId, items: [{ itemId, name: "مادة المبدئي R02", unit: "حبة", qty: 1, unitPrice: 1000 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("م-ر01: إنشاء مبدئي بعد قبول المعاينة ينجح", qPreI.status === 200, errOf(qPreI));
    await call("sendQuotation", { id: qPreI.data.id }, token);
    await call("clientDecision", { id: qPreI.data.id, decision: "accepted", note: "موافق" }, token);
    const gmPreI = await call("gmDecision", { id: qPreI.data.id, decision: "approved", reason: "" }, gmToken);
    check("م-ر01: تعميد مبدئي المعاينة ينجح", gmPreI.status === 200, errOf(gmPreI));
    const qPreIRow = await quoteBySerial(token, qPreI.data.serial);
    await call("disburse", { quotationId: qPreI.data.id, quotationItemId: qPreIRow.items[0].id, qty: 1 }, token);
    const dash = await call("getDashboard", {}, token);
    const sc = dash.data && dash.data.stageCounts;
    check("م-ر01: خط السير — مشروع المعاينة المعمَّد مبدئياً ما زال في المرحلة 5 (s5 = 1)", sc && sc.s5 === 1, JSON.stringify(sc));
    check("م-ر01: خط السير — لا مشروع في المرحلتين 7 و8 من مبدئي وحده (s7 = 0، s8 = 0)", sc && sc.s7 === 0 && sc.s8 === 0, JSON.stringify(sc));
    check("م-ر01: نص E-04 باقٍ حرفياً في المصدر", lockSrc.includes("E-04: العرض المبدئي وحده لا يرفع المشروع فوق المرحلة 5"), "E-04 comment changed");

    // ---------- §7 شرط إنشاء العرض باقٍ بلا مساس (م-ر02 في جولة المراجعة) ----------
    const prN = await call("createProject", { clientId, type: "", address: "", description: "مشروع R02 بلا معاينة" }, token);
    const projectN = prN.data.id;
    const qNoInsp = await call("createQuotation", { projectId: projectN, kind: "preliminary", branchId, items: [{ itemId, name: "مادة المبدئي R02", unit: "حبة", qty: 1, unitPrice: 100 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    check("شرط الإنشاء باقٍ: عرض بلا قبول معاينة وبلا «عدم إسناد» مرفوض", qNoInsp.status !== 200 && errOf(qNoInsp).includes("يُنشأ عرض السعر بعد قبول معاينة الموقع من مدير المشاريع"), errOf(qNoInsp));

    const acc1b = await db.query(`SELECT id, permissions FROM mrg_users WHERE username = '1'`);
    check("الحساب 1 ما زال 22/22 في النهاية", acc1b.rows[0]?.id === 1 && JSON.parse(acc1b.rows[0].permissions).length === 22, "perms changed");
  } finally {
    server.close();
    if (global.__pgPool) await global.__pgPool.end();
  }

  console.log(`\n==== test-001005-r02-team-c: ${pass} passed, ${fail} failed, ${skip} skipped (بانتظار الفريق A) ====`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(2);
});
