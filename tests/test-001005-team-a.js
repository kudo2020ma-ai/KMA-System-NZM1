// اختبار v001.005 — الفريق أ — بنود 1، 3، 4، 6، 7، 8، 9.
// ضد PostgreSQL محلية معزولة فقط — قاعدة mrg_test_001005_rev_merge_old_a على 127.0.0.1:5432.
// لا تمس Neon الحية أبداً، ولا تستدعي tests/test-local.js، ولا تستدعي resetSystem.
// لا تختبر الدخول 1/1 بكلمة مرور إطلاقاً: مدير الاختبار مستخدم بذري
// (admintest) يُزرع مباشرة في قاعدة الاختبار ويدخل به الاختبار؛ والحساب 1
// يُفحص قراءةً فقط (22/22، وحماية الحذف).
// الاستخدام:
//   MRG_LOCAL_PG=1 POSTGRES_URL=postgres://mrgtest5a:<redacted>@127.0.0.1:5432/mrg_test_001005_rev_merge_old_a \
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
  let r = spawnSync("psql", [adminUrl, "-v", "ON_ERROR_STOP=1", "-q", "-c", "DROP DATABASE IF EXISTS mrg_test_001005_rev_merge_old_a", "-c", "CREATE DATABASE mrg_test_001005_rev_merge_old_a"], { encoding: "utf8" });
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
  const dash = async (token) => (await call("getDashboard", {}, token)).data;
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
    check("health يعدّ 29 جدول mrg_*", health.mrg_tables === 29, "mrg_tables=" + health.mrg_tables);
    const jsFile = fs.readdirSync(path.join(ROOT, "assets")).find((f) => f.endsWith(".js"));
    const bundle = fs.readFileSync(path.join(ROOT, "assets", jsFile), "utf8");
    const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    check("الحزمة المبنية تحمل الإصدار 001.005", bundle.includes("001.005"), "no 001.005 in bundle");
    // (3) نص المثال ممسوح من الحزمة كلها (الواجهة المبنية).
    check("بند 3: الحزمة المبنية بلا نص المثال من خلية الفرع", !bundle.includes("كافيه ديفني") && !indexHtml.includes("كافيه ديفني"), "example text still in bundle");
    const srcText = fs.readFileSync(path.join(ROOT, "client/src/screens/Core.tsx"), "utf8");
    check("بند 3: مصدر شاشة العملاء بلا نص المثال", !srcText.includes("كافيه ديفني"), "example text still in Core.tsx");
    const cols = await db.query(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_name IN ('mrg_clients','mrg_client_branches') AND table_schema='public'`,
    );
    const has = (t, c) => cols.rows.some((r) => r.table_name === t && r.column_name === c);
    check("بند 1: عمود location_url على mrg_clients موجود", has("mrg_clients", "location_url"));
    check("بند 1: عمودا phone وlocation_url على mrg_client_branches موجودان", has("mrg_client_branches", "phone") && has("mrg_client_branches", "location_url"));
    check("بند 1: الفرع لا يخزّن ضريبي/سجل (لا عمودين لهما)", !has("mrg_client_branches", "tax_number") && !has("mrg_client_branches", "cr_number"));
    const serverBundle = fs.readFileSync(path.join(ROOT, "api/mrg-actions.js"), "utf8");
    check("بند 9: حزمة الخادم المبنية بلا أكشن التحويل", !serverBundle.includes("convertQuotationToFull"), "convert action still in server bundle");
    check("بند 8: الحزمة تحمل ترتيب الأزرار «ارسل للعميل» قبل «تسجيل رد العميل»", bundle.indexOf("ارسل للعميل") !== -1 && bundle.indexOf("تسجيل رد العميل") !== -1 && bundle.indexOf("ارسل للعميل") < bundle.indexOf("تسجيل رد العميل"), "button order missing in bundle");
    check("بند 4: الحزمة تحمل زر «شجرة الفروع»", bundle.includes("شجرة الفروع"), "tree button missing in bundle");
    check("بند 1: الحزمة تحمل «باركود موقع» (QR)", bundle.includes("باركود"), "QR label missing in bundle");

    // ---------- دخول مدير الاختبار (بلا 1/1) ----------
    // تشغيل البذرة أولًا بمحاولة دخول فاشلة لحساب وهمي — معالج login
    // يستدعي ensureSeed قبل التحقق من كلمة المرور، فيُنشأ الحساب 1
    // بالمعرّف 1 دون أي اختبار دخول 1/1 بكلمة مرور.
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
    check("دخول مدير الاختبار admintest ناجح + JWT", login.status === 200 && login.data.user.role === "admin" && typeof token === "string", errOf(login));
    if (!token) throw new Error("no token");
    check("مدير الاختبار 22/22 صلاحية", login.data.user.permissions.length === 22, JSON.stringify(login.data.user.permissions));
    const del1 = await call("deleteUser", { id: admin1Row.id }, token);
    check("حذف حساب مدير النظام (1) مرفوض", del1.status !== 200, "status=" + del1.status);
    const tech = await call("createUser", { username: "tech1", password: "t1", fullName: "فني الاختبار", role: "technician", phone: "0500000009", permissions: ["my_tasks", "notifications", "visits"] }, token);
    check("إنشاء فني tech1", tech.status === 200, errOf(tech));
    const techLogin = await call("login", { username: "tech1", password: "t1" });
    const techToken = techLogin.data && techLogin.data.token;
    check("دخول الفني tech1", techLogin.status === 200 && typeof techToken === "string", errOf(techLogin));
    const techId = tech.data.id;
    let js;

    // ================= (1) شاشة العملاء: 4 خانات + فروع/بلا فروع =================
    const cEmpty = await call("createClient", { name: "   ", crNumber: "", taxNumber: "" }, token);
    check("1-1: اسم عميل فارغ مرفوض (الاسم إجباري)", cEmpty.status !== 200, "status=" + cEmpty.status);
    const c1 = await call("createClient", {
      name: "شركة الاختبار التجارية", crNumber: "4030000099", taxNumber: "300123456700003",
      city: "مكة المكرمة", district: "العزيزية", street: "شارع عبدالله خياط",
      buildingNumber: "12", subNumber: "7", postalCode: "24231",
      locationUrl: "https://maps.google.com/?q=21.4225,39.8262",
    }, token);
    check("1-2: إنشاء عميل بأربع خانات + عنوان + رابط موقع ينجح", c1.status === 200, errOf(c1));
    const client1 = c1.data.id;
    const cl1 = (await call("listClients", {}, token)).data.clients.find((c) => c.id === client1);
    check("1-3: رقم العميل تلقائي متسلسل CL-0001", cl1 && cl1.code === "CL-0001", JSON.stringify(cl1 && cl1.code));
    check("1-4: رابط الموقع محفوظ ويُعاد في listClients", cl1 && cl1.locationUrl === "https://maps.google.com/?q=21.4225,39.8262", JSON.stringify(cl1 && cl1.locationUrl));
    check("1-5: العنوان الكامل محفوظ (مدينة/حي/شارع/مبنى/فرعي/بريدي)", cl1 && cl1.city === "مكة المكرمة" && cl1.district === "العزيزية" && cl1.street === "شارع عبدالله خياط" && cl1.buildingNumber === "12" && cl1.subNumber === "7" && cl1.postalCode === "24231", JSON.stringify(cl1));
    const c1db = (await db.query(`SELECT phone, client_type FROM mrg_clients WHERE id=$1`, [client1])).rows[0];
    check("1-6: عميل جديد بلا جوال/نوع مرسل: الافتراضيان '' و'شركة'", c1db.phone === "" && c1db.client_type === "شركة", JSON.stringify(c1db));
    // النوع والجوال والبريد لم يعودا في النموذج — الحفظ بلا إرسالهما يُبقي القديم.
    await db.query(`UPDATE mrg_clients SET phone='0500000001', email='old@example.com', client_type='مؤسسة' WHERE id=$1`, [client1]);
    const upd1 = await call("updateClient", { id: client1, name: "شركة الاختبار التجارية", crNumber: "4030000099", taxNumber: "300123456700003", city: "مكة المكرمة", district: "العزيزية", street: "شارع عبدالله خياط", buildingNumber: "12", subNumber: "7", postalCode: "24231", locationUrl: "https://maps.google.com/?q=21.4225,39.8262" }, token);
    const c1db2 = (await db.query(`SELECT phone, email, client_type FROM mrg_clients WHERE id=$1`, [client1])).rows[0];
    check("1-7: تعديل العميل بلا جوال/بريد/نوع يُبقي قيمها القديمة (لا مسح)", upd1.status === 200 && c1db2.phone === "0500000001" && c1db2.email === "old@example.com" && c1db2.client_type === "مؤسسة", `${errOf(upd1)} ${JSON.stringify(c1db2)}`);
    const c2 = await call("createClient", { name: "عميل الفروع", crNumber: "4030000100", taxNumber: "300123456700004" }, token);
    const client2 = c2.data.id;
    const cl2 = (await call("listClients", {}, token)).data.clients.find((c) => c.id === client2);
    check("1-8: رقم العميل الثاني CL-0002 (تسلسل بلا تكرار)", cl2 && cl2.code === "CL-0002", JSON.stringify(cl2 && cl2.code));
    const b1 = await call("createBranch", { clientId: client2, name: "فرع جدة", phone: "0551112222", city: "جدة", district: "حي الروضة", street: "شارع الأمير سلطان", buildingNumber: "5", subNumber: "2", postalCode: "23432", locationUrl: "https://maps.google.com/?q=21.5433,39.1728" }, token);
    check("1-9: إنشاء فرع باسم + جوال + عنوان كامل + رابط موقع ينجح", b1.status === 200, errOf(b1));
    const branch1 = b1.data.id;
    const dupB = await call("createBranch", { clientId: client2, name: "فرع جدة", city: "جدة" }, token);
    check("1-10: اسم فرع مكرر لنفس العميل مرفوض", dupB.status !== 200 && /بهذا الاسم/.test(errOf(dupB)), `status=${dupB.status} ${errOf(dupB)}`);
    const br1 = (await call("listBranches", { clientId: client2 }, token)).data.branches.find((b) => b.id === branch1);
    check("1-11: الفرع يعيد جواله ورابط موقعه وعنوانه الكامل", br1 && br1.phone === "0551112222" && br1.locationUrl === "https://maps.google.com/?q=21.5433,39.1728" && br1.city === "جدة" && br1.district === "حي الروضة" && br1.street === "شارع الأمير سلطان" && br1.buildingNumber === "5" && br1.subNumber === "2" && br1.postalCode === "23432", JSON.stringify(br1));
    check("1-12: الفرع يرث ضريبي 300123456700004 وسجل 4030000100 من الأب", br1 && br1.taxNumber === "300123456700004" && br1.crNumber === "4030000100", JSON.stringify(br1));
    const updB = await call("updateBranch", { id: branch1, name: "فرع جدة", phone: "0551113333", city: "جدة", district: "حي الروضة", street: "شارع الأمير سلطان", buildingNumber: "5", locationUrl: "https://maps.google.com/?q=21.5433,39.1728" }, token);
    const br1b = (await call("listBranches", { clientId: client2 }, token)).data.branches.find((b) => b.id === branch1);
    check("1-13: تعديل الفرع يحدّث جواله", updB.status === 200 && br1b && br1b.phone === "0551113333", `${errOf(updB)} ${JSON.stringify(br1b)}`);
    const b2 = await call("createBranch", { clientId: client2, name: "فرع مكة", phone: "0554445555", city: "مكة المكرمة", district: "العزيزية", street: "شارع عبدالله خياط", buildingNumber: "20", locationUrl: "https://maps.google.com/?q=21.3891,39.8579" }, token);
    check("1-14: فرع ثانٍ لنفس العميل ينجح", b2.status === 200, errOf(b2));
    const branches2 = (await call("listBranches", { clientId: client2 }, token)).data.branches;
    check("1-15: قائمة فروع العميل تعيد فرعين (قائمة منسدلة لكل فرع)", branches2.length === 2, JSON.stringify(branches2.map((b) => b.name)));

    // ---------- (1) باركود/QR: توليد محلي من رابط الموقع ----------
    // نفس المكتبة ونفس المعاملات التي يستخدمها مكوّن QR في الواجهة.
    const QRCode = require("../client/node_modules/qrcode-generator");
    const qr = QRCode(0, "M");
    qr.addData("https://maps.google.com/?q=21.4225,39.8262");
    qr.make();
    const n = qr.getModuleCount();
    let dark = 0;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) dark++;
    check("1-16: QR رابط الموقع يُولَّد محلياً (مصفوفة وحدات صالحة)", n >= 21 && dark > 0, `modules=${n} dark=${dark}`);
    const qr2 = QRCode(0, "M");
    qr2.addData("https://maps.google.com/?q=21.4225,39.8262");
    qr2.make();
    check("1-17: QR حتمي — نفس الرابط يعيد نفس المصفوفة", qr2.getModuleCount() === n && qr2.isDark(0, 0) === qr.isDark(0, 0) && qr2.isDark(10, 10) === qr.isDark(10, 10), "non-deterministic QR");
    const qrSrc = fs.readFileSync(path.join(ROOT, "client/src/qr.tsx"), "utf8");
    check("1-18: مكوّن QR يعرض الرابط ويطبع الباركود", qrSrc.includes("طباعة الباركود") && qrSrc.includes("فتح الموقع في الخرائط"), "qr.tsx incomplete");

    // ---------- (4) شجرة الفروع: مصدر + بيانات ----------
    const treeIdx = srcText.indexOf("شجرة الفروع");
    const stmtIdx = srcText.indexOf("كشف حساب");
    // ق-م07: أول ظهور لـ«شجرة الفروع» في الملف عنوان نافذة الشجرة (معرّفة
    // أعلى الملف)؛ التجاور الحقيقي يُقاس من زر «كشف حساب» في سطر العميل.
    const treeAfterStmt = srcText.indexOf("شجرة الفروع", stmtIdx);
    check("4-1: زر «شجرة الفروع» في سطر العميل بجانب «كشف حساب»", stmtIdx !== -1 && treeAfterStmt !== -1 && treeAfterStmt - stmtIdx < 500, `treeAfterStmt=${treeAfterStmt} stmt=${stmtIdx}`);
    check("4-2: مكوّن شجرة الفروع يعرض الجذر والفروع والوراثة", (srcText.includes("ClientBranchTree") || srcText.includes("ClientBranchesTreeModal")) && srcText.includes("موروثان من العميل"), "tree component missing");
    check("4-3: بيانات الشجرة (listBranches) تعيد الفرعين مع الوراثة", branches2.length === 2 && branches2.every((b) => b.taxNumber === "300123456700004" && b.crNumber === "4030000100"), JSON.stringify(branches2));

    // ---------- بيانات التأسيس: أصناف ----------
    const cam = await call("createItem", { code: "ITM-0001", name: "كاميرا مراقبة", unit: "حبة", salePrice: 500, costPrice: 300, stock: 20 }, token);
    const smoke = await call("createItem", { code: "ITM-0003", name: "كاشف دخان", unit: "حبة", salePrice: 100, costPrice: 60, stock: 50 }, token);
    check("تأسيس: إنشاء صنفي كاميرا وكاشف", cam.status === 200 && smoke.status === 200, `${errOf(cam)} ${errOf(smoke)}`);
    const camId = cam.data.id, smokeId = smoke.data.id;

    // ================= (7) عدم الإسناد: تصنيف في خط سير العروض + قفل + عرض واحد =================
    const pA = await call("createProject", { clientId: client1, type: "", address: "", description: "مشروع بلا إسناد" }, token);
    check("7-1: إنشاء مشروع P-0001", pA.status === 200 && pA.data.serial === "P-0001", errOf(pA));
    const projA = pA.data.id;
    let d0 = await dash(token);
    const noAsg = await call("setNoAssignment", { projectId: projA, noAssignment: true }, token);
    check("7-2: تفعيل «عدم الإسناد» ينجح", noAsg.status === 200 && noAsg.data.ok === true, errOf(noAsg));
    let d1 = await dash(token);
    check("7-3: مشروع «عدم الإسناد» يُصنَّف في خط سير العروض (s1 −1 وs6 +1)", d1.stageCounts.s6 === d0.stageCounts.s6 + 1 && d1.stageCounts.s1 === d0.stageCounts.s1 - 1, JSON.stringify({ before: d0.stageCounts, after: d1.stageCounts }));
    const qA = await call("createQuotation", { projectId: projA, kind: "assigned", branchId: null, items: [{ itemId: camId, name: "كاميرا مراقبة", unit: "حبة", qty: 3, unitPrice: 500 }, { itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 2, unitPrice: 100 }], maintenanceIncluded: true, maintenanceType: "شاملة", maintenanceAmount: 1200, maintenanceMonths: 12 }, token);
    check("7-4: عرض سعر كامل Q-0001 لمشروع «عدم الإسناد» (بلا معاينة)", qA.status === 200 && qA.data.serial === "Q-0001", errOf(qA));
    const qAId = qA.data.id;
    const qaRow = await quoteBySerial(token, "Q-0001");
    check("7-5: إجمالي العرض 3335 (1700 مواد + 1200 صيانة + 435 ضريبة 15%)", qaRow && qaRow.subtotal === 1700 && qaRow.maintenanceAmount === 1200 && qaRow.taxAmount === 435 && qaRow.total === 3335, JSON.stringify(qaRow));
    // القفل (حارس خادم): أي تعديل على المشروع بعد عرض السعر مرفوض.
    const updP = await call("updateProject", { id: projA, description: "تعديل بعد العرض", serial: "P-0001" }, token);
    check("7-6: تعديل المشروع بعد عرض السعر مرفوض (حارس خادم)", updP.status !== 200 && /مقيّد/.test(errOf(updP)), `status=${updP.status} ${errOf(updP)}`);
    const pAdb = (await db.query(`SELECT description FROM mrg_projects WHERE id=$1`, [projA])).rows[0];
    check("7-7: وصف المشروع لم يتغير في قاعدة البيانات", pAdb.description === "مشروع بلا إسناد", JSON.stringify(pAdb));
    const deniedAudit = (await db.query(`SELECT count(*)::int AS n FROM mrg_audit_log WHERE action='update_project_denied'`)).rows[0].n;
    check("7-8: محاولة التعديل المرفوضة مسجلة في سجل التدقيق", deniedAudit === 1, "n=" + deniedAudit);
    const togNoAsg = await call("setNoAssignment", { projectId: projA, noAssignment: false }, token);
    check("7-9: تبديل «عدم الإسناد» بعد عرض السعر مرفوض", togNoAsg.status !== 200 && /مقيّد/.test(errOf(togNoAsg)), `status=${togNoAsg.status} ${errOf(togNoAsg)}`);
    const pArow = (await projects(token)).find((p) => p.id === projA);
    check("7-10: listProjects يعيد hasQuotation=true وhasLiveQuotation=true", pArow && pArow.hasQuotation === true && pArow.hasLiveQuotation === true, JSON.stringify(pArow));
    // عرض واحد فقط للمشروع (حارس خادم).
    const qA2 = await call("createQuotation", { projectId: projA, kind: "assigned", items: [{ itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 1, unitPrice: 100 }] }, token);
    check("7-11: عرض سعر ثانٍ لنفس المشروع مرفوض (حارس خادم — د-25 حرفياً)", qA2.status !== 200 && /لا يُعمل له إلا عرض مسند واحد/.test(errOf(qA2)), `status=${qA2.status} ${errOf(qA2)}`);
    const qCountA = (await db.query(`SELECT count(*)::int AS n FROM mrg_quotations WHERE project_id=$1`, [projA])).rows[0].n;
    check("7-12: قاعدة البيانات فيها عرض واحد فقط للمشروع", qCountA === 1, "n=" + qCountA);
    // والواجهة تستبعد المشروع من قائمة «عرض سعر جديد» (مصدر الشاشة).
    const quotesSrc = fs.readFileSync(path.join(ROOT, "client/src/screens/Quotes.tsx"), "utf8");
    check("7-13: واجهة عروض الأسعار تستبعد المشاريع ذات المسند الحي (د-25 — المبدئي لا يحجب)", quotesSrc.includes("liveAssignedByProject"), "dropdown filter missing");

    // ================= (6) مراجعة جديدة فاضية تماماً =================
    const rev = await call("createQuotationRevision", { id: qAId }, token);
    check("6-1: مراجعة R2 برقم جديد Q-0002", rev.status === 200 && rev.data.serial === "Q-0002" && rev.data.revision === "R2", JSON.stringify(rev.data));
    const revRow = await quoteBySerial(token, "Q-0002");
    check("6-2: المراجعة فاضية: بلا بنود", revRow && revRow.items.length === 0, JSON.stringify(revRow && revRow.items));
    check("6-3: المراجعة فاضية: المبالغ كلها صفر", revRow && revRow.subtotal === 0 && revRow.taxAmount === 0 && revRow.total === 0 && revRow.maintenanceAmount === 0, JSON.stringify(revRow));
    check("6-4: المراجعة فاضية: بلا صيانة", revRow && revRow.maintenanceIncluded === false && revRow.maintenanceType === "" && revRow.maintenanceMonths === 0, JSON.stringify(revRow));
    check("6-5: المراجعة ترث النوع والفرع من الأصل (ق-م02 — الأصل بلا فرع فيورث null)", revRow && revRow.kind === "assigned" && revRow.branchId === null, JSON.stringify(revRow && { kind: revRow.kind, branchId: revRow.branchId }));
    check("6-6: المراجعة مربوطة بالأصل كمراجعة له (الأصل مستبدَل بها)", revRow && (await quoteBySerial(token, "Q-0001")).supersededBy === revRow.id, JSON.stringify((await quoteBySerial(token, "Q-0001")).supersededBy));
    const revOfRev = await call("createQuotationRevision", { id: qAId }, token);
    check("6-7: مراجعة من عرض مستبدَل مرفوضة (تُنشأ من أحدث نسخة)", revOfRev.status !== 200 && /أحدث نسخة/.test(errOf(revOfRev)), `status=${revOfRev.status} ${errOf(revOfRev)}`);
    const sendEmpty = await call("sendQuotation", { id: rev.data.id }, token);
    check("6-8: إرسال المراجعة الفاضية مرفوض (بلا بنود)", sendEmpty.status !== 200 && /فارغ|بلا بنود/.test(errOf(sendEmpty)), `status=${sendEmpty.status} ${errOf(sendEmpty)}`);
    const bC1 = await call("createBranch", { clientId: client1, name: "فرع مكة", phone: "0557778888", city: "مكة المكرمة", district: "العزيزية", street: "شارع عبدالله خياط", buildingNumber: "20", locationUrl: "https://maps.google.com/?q=21.3891,39.8579" }, token);
    const branchC1 = bC1.data.id;
    const fillRev = await call("updateQuotation", { id: rev.data.id, branchId: branchC1, items: [{ itemId: camId, name: "كاميرا مراقبة", unit: "حبة", qty: 2, unitPrice: 500 }, { itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 5, unitPrice: 100 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    const revFilled = await quoteBySerial(token, "Q-0002");
    check("6-9: ملء المراجعة يدوياً: بنود جديدة + فرع «فرع مكة» + إجمالي 1725", fillRev.status === 200 && revFilled && revFilled.items.length === 2 && revFilled.total === 1725 && revFilled.branchId === branchC1 && revFilled.branchName === "فرع مكة", `${errOf(fillRev)} ${JSON.stringify(revFilled)}`);
    // مراجعة المبدئي تبقى مبدئية (النوع يُورَّث).
    const pPre = await call("createProject", { clientId: client1, type: "", address: "", description: "مشروع مبدئي" }, token);
    await call("setNoAssignment", { projectId: pPre.data.id, noAssignment: true }, token);
    const qPre = await call("createQuotation", { projectId: pPre.data.id, kind: "preliminary", items: [{ itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 1, unitPrice: 100 }] }, token);
    const revPre = await call("createQuotationRevision", { id: qPre.data.id }, token);
    const revPreRow = await quoteBySerial(token, revPre.data.serial);
    check("6-10: مراجعة المبدئي تبقى مبدئية وفاضية", revPre.status === 200 && revPreRow && revPreRow.kind === "preliminary" && revPreRow.total === 0 && revPreRow.items.length === 0, JSON.stringify(revPreRow));

    // ================= (8) ترتيب الأزرار + القبول → تعميد → حسابات → صرف =================
    const quotesSrc2 = fs.readFileSync(path.join(ROOT, "client/src/screens/Quotes.tsx"), "utf8");
    const cardSend = quotesSrc2.indexOf("ارسل للعميل");
    const cardReply = quotesSrc2.indexOf("تسجيل رد العميل");
    check("8-1: زر «ارسل للعميل» قبل زر «تسجيل رد العميل» في بطاقة العرض", cardSend !== -1 && cardReply !== -1 && cardSend < cardReply, `send=${cardSend} reply=${cardReply}`);
    const libSrc = fs.readFileSync(path.join(ROOT, "client/src/lib.ts"), "utf8");
    check("8-2: حالة قبول العميل تُوسم «معتمد من العميل»", libSrc.includes('client_accepted: { label: "معتمد من العميل"'), "badge label missing");
    let dBefore = await dash(token);
    const send2 = await call("sendQuotation", { id: rev.data.id }, token);
    check("8-3: إرسال المراجعة المملوءة Q-0002 ينجح", send2.status === 200, errOf(send2));
    const cdec2 = await call("clientDecision", { id: rev.data.id, decision: "accepted", note: "" }, token);
    check("8-4: تسجيل رد العميل (قبول) ينجح", cdec2.status === 200, errOf(cdec2));
    const q2row = await quoteBySerial(token, "Q-0002");
    check("8-5: العرض بعد قبول العميل بحالة client_accepted", q2row && q2row.status === "client_accepted", JSON.stringify(q2row && q2row.status));
    let dAfterAccept = await dash(token);
    check("8-6: القبول يصنّف العرض ضمن بانتظار التعميد (pendingGm +1)", dAfterAccept.pendingGm === dBefore.pendingGm + 1, JSON.stringify({ before: dBefore.pendingGm, after: dAfterAccept.pendingGm }));
    check("8-7: القبول يرفع المشروع للمرحلة 7 (قبول العميل)", dAfterAccept.stageCounts.s7 === dBefore.stageCounts.s7 + 1, JSON.stringify(dAfterAccept.stageCounts));
    const notes = (await db.query(`SELECT count(*)::int AS n FROM mrg_notifications WHERE title='قبل العميل عرض السعر' AND body LIKE '%Q-0002%'`)).rows[0].n;
    check("8-8: القبول يحوّل تلقائياً لإدارة الحسابات (إشعار «قبل العميل عرض السعر»)", notes >= 1, "n=" + notes);
    const approvalList = (await quotes(token)).filter((x) => x.status === "client_accepted");
    check("8-9: شاشة التعميد تعرض العرض المقبول من العميل", approvalList.some((x) => x.serial === "Q-0002"), JSON.stringify(approvalList.map((x) => x.serial)));
    const gm2 = await call("gmDecision", { id: rev.data.id, decision: "approved", reason: "" }, token);
    check("8-10: تعميد المدير العام ينجح", gm2.status === 200, errOf(gm2));
    let dAfterGm = await dash(token);
    check("8-11: التعميد يرفع المشروع للمرحلة 8 ويظهر في بانتظار الاعتماد المالي", dAfterGm.stageCounts.s8 === dAfterAccept.stageCounts.s8 + 1 && dAfterGm.pendingFinancial === dAfterAccept.pendingFinancial + 1, JSON.stringify(dAfterGm));
    const disbList = (await quotes(token)).filter((x) => x.status === "gm_approved");
    check("8-12: العرض المعمّد يظهر في صرف المواد (إدارة الحسابات)", disbList.some((x) => x.serial === "Q-0002"), JSON.stringify(disbList.map((x) => x.serial)));
    await disburseAll(token, rev.data.id);
    const disbDone = await call("disburse", { quotationId: rev.data.id, quotationItemId: (await quoteBySerial(token, "Q-0002")).items[0].id, qty: 1 }, token);
    check("8-13: صرف فوق الكمية المطلوبة مرفوض (حارس الكمية)", disbDone.status !== 200, "status=" + disbDone.status);
    const fin2 = await call("approveFinancial", { quotationId: rev.data.id }, token);
    check("8-14: الاعتماد المالي ينجح بعد اكتمال الصرف", fin2.status === 200, errOf(fin2));
    const invs2 = await call("listInvoices", {}, token);
    const inv2 = invs2.data.invoices.find((i) => i.quotationId === rev.data.id);
    check("8-15: الفاتورة INV-0001 بإجمالي 1725 مع لقطة فرع «فرع مكة»", !!inv2 && inv2.serial === "INV-0001" && inv2.total === 1725 && inv2.branchName === "فرع مكة", JSON.stringify(inv2));
    let dFinal = await dash(token);
    check("8-16: اكتمال خط السير حتى الفاتورة (المرحلة 10)", dFinal.stageCounts.s10 === dAfterGm.stageCounts.s10 + 1, JSON.stringify(dFinal.stageCounts));
    const stock = (await db.query(`SELECT name, stock FROM mrg_items ORDER BY code`)).rows;
    check("8-17: المخزون بعد الصرف: كاميرا 18 وكاشف 45", stock[0].stock === 18 && stock[1].stock === 45, JSON.stringify(stock));
    js = await jsum();
    check("8-18: ميزان الأستاذ متوازن بعد الفاتورة (1725=1725)", js.d === 1725 && js.c === 1725, JSON.stringify(js));

    // ================= مشروع قُبلت معاينته: عرض واحد + قفل + موقع الفني =================
    const pB = await call("createProject", { clientId: client1, type: "", address: "", description: "مشروع معاينة" }, token);
    const projB = pB.data.id;
    check("7-14: إنشاء مشروع ثانٍ P-0003", pB.status === 200 && pB.data.serial === "P-0003", errOf(pB));
    await call("assignTechnicians", { projectId: projB, technicianIds: [techId] }, token);
    const tasksB0 = (await call("listMyTasks", {}, techToken)).data.tasks.find((t) => t.projectId === projB);
    check("7-15: مهمة الفني تحمل رابط موقع العميل (بلا عرض بعد)", tasksB0 && tasksB0.locationUrl === "https://maps.google.com/?q=21.4225,39.8262", JSON.stringify(tasksB0));
    await call("acceptTask", { assignmentId: tasksB0.assignmentId }, techToken);
    await call("uploadSiteMedia", { projectId: projB, kind: "photo", fileName: "site.jpg", mimeType: "image/jpeg", dataBase64: TINY_PNG_B64 }, techToken);
    await call("submitSiteReport", { projectId: projB, report: "معاينة اختبار" }, techToken);
    const decB = await call("decideInspection", { projectId: projB, decision: "accepted", reason: "" }, token);
    check("7-16: قبول معاينة المشروع ينجح", decB.status === 200, errOf(decB));
    const qB = await call("createQuotation", { projectId: projB, kind: "assigned", branchId: branchC1, items: [{ itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 2, unitPrice: 100 }] }, token);
    check("7-17: عرض سعر Q-0005 للمشروع المقبولة معاينته (فرع مكة)", qB.status === 200 && qB.data.serial === "Q-0005", errOf(qB));
    const qBRow = await quoteBySerial(token, "Q-0005");
    check("7-18: العرض يعيد جوال الفرع ورابطي الموقع (الفرع والعميل)", qBRow && qBRow.branchPhone === "0557778888" && qBRow.branchLocationUrl === "https://maps.google.com/?q=21.3891,39.8579" && qBRow.clientLocationUrl === "https://maps.google.com/?q=21.4225,39.8262", JSON.stringify(qBRow));
    const tasksB1 = (await call("listMyTasks", {}, techToken)).data.tasks.find((t) => t.projectId === projB);
    check("7-19: مهمة الفني تتحول لرابط موقع الفرع بعد إسناد العرض", tasksB1 && tasksB1.locationUrl === "https://maps.google.com/?q=21.3891,39.8579" && tasksB1.branchName === "فرع مكة", JSON.stringify(tasksB1));
    const qB2 = await call("createQuotation", { projectId: projB, kind: "assigned", items: [{ itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 1, unitPrice: 100 }] }, token);
    check("7-20: عرض سعر ثانٍ للمشروع المقبولة معاينته مرفوض (د-25 حرفياً)", qB2.status !== 200 && /لا يُعمل له إلا عرض مسند واحد/.test(errOf(qB2)), `status=${qB2.status} ${errOf(qB2)}`);
    const updPB = await call("updateProject", { id: projB, description: "تعديل بعد العرض", serial: "P-0003" }, token);
    check("7-21: تعديل المشروع المقبولة معاينته بعد عرض السعر مرفوض", updPB.status !== 200 && /مقيّد/.test(errOf(updPB)), `status=${updPB.status} ${errOf(updPB)}`);
    const pBrow = (await projects(token)).find((p) => p.id === projB);
    check("7-22: المشروع المقبولة معاينته مقيّد (hasQuotation=true)", pBrow && pBrow.hasQuotation === true, JSON.stringify(pBrow));

    // ================= (9) إلغاء زر التحويل + المبدئي بلا تحويل =================
    const conv = await call("convertQuotationToFull", { id: qPre.data.id }, token);
    check("9-1: مسار «تحويل إلى عرض سعر كامل» غير موجود (ليس 200)", conv.status !== 200, "status=" + conv.status);
    check("9-2: الواجهة بلا أي استدعاء لأكشن التحويل", !quotesSrc2.includes("api.convertQuotationToFull"), "client still calls convert");
    check("9-3: الحزمة المبنية بلا زر «تحويل إلى عرض سعر كامل»", !bundle.includes("تحويل إلى عرض سعر كامل"), "convert button still in bundle");
    check("9-4: الحزمة المبنية بلا نص «يُحوَّل لعرض كامل لاحقًا»", !bundle.includes("يُحوَّل لعرض كامل لاحقًا"), "convert hint still in bundle");
    // المبدئي (ق-013 المراجَع — ق-دمج-ر04): يُرسل ويُقبل من العميل ثم
    // يُعمَّد ويُصرف له (بلا عقد وبلا فاتورة)؛ الاعتماد المالي ما زال محظوراً.
    const fillPre = await call("updateQuotation", { id: revPre.data.id, items: [{ itemId: smokeId, name: "كاشف دخان", unit: "حبة", qty: 1, unitPrice: 100 }], maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
    const sendPre = await call("sendQuotation", { id: revPre.data.id }, token);
    const cdecPre = await call("clientDecision", { id: revPre.data.id, decision: "accepted", note: "" }, token);
    check("9-5: العرض المبدئي يُرسل ويُقبل من العميل (بلا أثر مالي)", fillPre.status === 200 && sendPre.status === 200 && cdecPre.status === 200, `${errOf(fillPre)} ${errOf(sendPre)} ${errOf(cdecPre)}`);
    const dPre = await dash(token);
    check("9-6: المبدئي المقبول يظهر في بانتظار التعميد (pendingGm يشمل المبدئي — ق-دمج-ر01)", dPre.pendingGm >= 1, "pendingGm=" + dPre.pendingGm);
    const gmPre = await call("gmDecision", { id: revPre.data.id, decision: "approved", reason: "" }, token);
    check("9-7: تعميد العرض المبدئي ينجح (ق-013 المراجَع — بلا مسار تحويل)", gmPre.status === 200, `status=${gmPre.status} ${errOf(gmPre)}`);
    const disbPre = await call("disburse", { quotationId: revPre.data.id, quotationItemId: (await quoteBySerial(token, revPre.data.serial)).items[0].id, qty: 1 }, token);
    // المبدئي الآن معمَّد (9-7) فيُصرف له كميةً فقط بلا قيد قيمة.
    check("9-8: صرف مواد لعرض مبدئي معمَّد ينجح (ق-013 المراجَع)", disbPre.status === 200, `status=${disbPre.status} ${errOf(disbPre)}`);
    const finPre = await call("approveFinancial", { quotationId: revPre.data.id }, token);
    check("9-9: اعتماد مالي لعرض مبدئي مرفوض", finPre.status !== 200, "status=" + finPre.status);
    const preRow = await quoteBySerial(token, revPre.data.serial);
    check("9-10: المبدئي بقي مبدئياً وصار معمَّداً (gm_approved — لا تحويل)", preRow && preRow.kind === "preliminary" && preRow.status === "gm_approved", JSON.stringify(preRow && { kind: preRow.kind, status: preRow.status }));

    // ================= نهائي شامل =================
    js = await jsum();
    check("نهائي: ميزان الأستاذ متوازن (مدين = دائن)", js.d === js.c, JSON.stringify(js));
    const ledF = await call("getLedger", {}, token);
    check("نهائي: getLedger متوازن", ledF.data.totalDebit === ledF.data.totalCredit, JSON.stringify({ d: ledF.data.totalDebit, c: ledF.data.totalCredit }));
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
