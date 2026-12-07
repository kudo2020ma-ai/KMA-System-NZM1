// تحقق v001.005 — الفريق الإداري (Team C) — ضد PostgreSQL محلية معزولة فقط.
// قاعدة mrg_test_001005_rev_merge_old_c على 127.0.0.1:5432 — لا تمس Neon الحية أبداً.
// الدخول بحساب اختبار إداري (admintest) يُنشأ عبر SQL مباشرة — لا دخول 1/1.
// الاستخدام:
//   MRG_LOCAL_PG=1 POSTGRES_URL=postgres://mrgtest5:<pw>@127.0.0.1:5432/mrg_test_001005_rev_merge_old_c \
//     JWT_SECRET=<random> node tests/test-001005-team-c.js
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
  console.error("JWT_SECRET is required (random per run)");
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
const DB_NAME = "mrg_test_001005_rev_merge_old_c";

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
    body: JSON.stringify({ action, args: body, actionCallId: "test-001005-c" }),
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
  check("schema.sql نفّذ عبر psql على قاعدة محلية فارغة", true);
}

const ALL_PERMS = ["dashboard", "projects", "clients", "reps", "my_tasks", "quotations", "approval", "disbursement", "returns", "contracts", "contract_template_edit", "visits", "visit_survey", "finance_approval", "accounts", "reports", "items", "audit", "users", "hr", "notifications", "settings"];

async function main() {
  await runSchema();
  const { createServer } = require("../local-server");
  const server = createServer();
  await new Promise((resolve, reject) => { server.listen(PORT, "127.0.0.1", resolve); server.on("error", reject); });
  const { db } = require("@vercel/postgres");
  const { hashPassword } = require("../api/mrg-crypto");

  try {
    // ---------- الصحة والحزمة والمخطط ----------
    const health = await (await fetch(`${BASE}/api/health`)).json();
    check("health ok + postgres", health.ok === true && health.db === "postgres", JSON.stringify(health));
    check("health يعدّ 29 جدول mrg_*", health.mrg_tables === 29, "mrg_tables=" + health.mrg_tables);
    const jsFile = fs.readdirSync(path.join(ROOT, "assets")).find((f) => f.endsWith(".js"));
    const bundle = fs.readFileSync(path.join(ROOT, "assets", jsFile), "utf8");
    check("الحزمة تحمل الإصدار 001.005", bundle.includes("001.005"), "no 001.005 in bundle");
    check("الحزمة بلا زر «تحويل إلى عرض سعر كامل» (بند 9)", !bundle.includes("تحويل إلى عرض سعر كامل"), "convert text present");
    check("الحزمة بلا «كافيه ديفني» (بند 3)", !bundle.includes("كافيه ديفني"), "example present");
    check("الحزمة تحمل «ارسل للعميل» أولاً (بند 8)", bundle.includes("ارسل للعميل"), "send button missing");
    check("الحزمة تحمل «تسجيل رد العميل»", bundle.includes("تسجيل رد العميل"), "reply button missing");
    check("الحزمة تحمل شارة «مقيّد» (بند 7)", bundle.includes("مقيّد"), "lock badge missing");
    check("الحزمة تحمل «شجرة الفروع» (بند 4)", bundle.includes("شجرة الفروع"), "tree missing");
    check("الحزمة تحمل زري «يوجد فروع» / «لا يوجد فروع» (بند 1)", bundle.includes("يوجد فروع") && bundle.includes("لا يوجد فروع"), "branch choice missing");
    check("الحزمة تحمل «باركود موقع العميل» (بند 1)", bundle.includes("باركود موقع العميل"), "QR block missing");
    // المصدر المشحون بلا المثال أيضاً (عدا ملفات الاختبار والتقارير الأرشيفية).
    const shipped = ["client/src", "server/src", "schema.sql", "api/mrg-actions.js", "api/actions.js"];
    let foundExample = [];
    for (const rel of shipped) {
      const p = path.join(ROOT, rel);
      const files = fs.statSync(p).isDirectory()
        ? fs.readdirSync(p, { recursive: true }).filter((f) => /\.(ts|tsx|js|sql)$/.test(f)).map((f) => path.join(p, f))
        : [p];
      for (const f of files) {
        if (fs.readFileSync(f, "utf8").includes("كافيه ديفني")) foundExample.push(path.relative(ROOT, f));
      }
    }
    check("الكود المشحون بلا «كافيه ديفني» في أي موضع", foundExample.length === 0, foundExample.join(", "));
    const cols = await db.query(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_name IN ('mrg_clients','mrg_client_branches') AND table_schema='public'`,
    );
    const has = (t, c) => cols.rows.some((r) => r.table_name === t && r.column_name === c);
    check("عمود mrg_clients.location_url موجود", has("mrg_clients", "location_url"));
    check("عمودا mrg_client_branches.phone و location_url موجودان", has("mrg_client_branches", "phone") && has("mrg_client_branches", "location_url"));
    check("الفرع ما زال بلا ضريبي/سجل مخزّنين", !has("mrg_client_branches", "tax_number") && !has("mrg_client_branches", "cr_number"));

    // ---------- دخول بحساب اختبار إداري (لا 1/1) + سلامة الحساب 1 ----------
    const testPw = crypto.randomBytes(12).toString("hex");
    await db.query(
      `INSERT INTO mrg_users (username, password_hash, full_name, role, phone, permissions, active, rev)
       VALUES ($1, $2, $3, 'admin', '', $4, TRUE, 1)`,
      ["admintest", hashPassword(testPw), "مدير الاختبار", JSON.stringify(ALL_PERMS)],
    );
    const login = await call("login", { username: "admintest", password: testPw });
    const token = login.data && login.data.token;
    check("دخول admintest الإداري ناجح + JWT", login.status === 200 && login.data.user.role === "admin" && typeof token === "string", errOf(login));
    if (!token) throw new Error("no token");
    check("حساب الاختبار 22/22 صلاحية", login.data.user.permissions.length === 22, JSON.stringify(login.data.user.permissions));
    const admin1 = await db.query(`SELECT role, permissions FROM mrg_users WHERE username='1'`);
    check("الحساب 1 موجود ومحمي (مدير نظام 22/22) دون الدخول به", admin1.rows.length === 1 && admin1.rows[0].role === "admin" && JSON.parse(admin1.rows[0].permissions).length === 22, JSON.stringify(admin1.rows));
    const settings = await call("getSettings", {}, token);
    check("ضريبة 15% في الإعدادات", settings.status === 200 && settings.data.taxRate === 15, errOf(settings));

    // ---------- (1) عميل بلا فروع: 4 خانات + رابط + باركود ----------
    const c1 = await call("createClient", {
      name: "شركة الاختبار التجارية", clientType: "شركة", phone: "0501112222",
      crNumber: "4030000111", taxNumber: "300111222200003",
      city: "مكة المكرمة", district: "العزيزية", street: "شارع عبدالله خياط",
      buildingNumber: "12", subNumber: "3", postalCode: "21955",
      locationUrl: "https://maps.app.goo.gl/test-client-1",
    }, token);
    check("إنشاء عميل برابط موقع", c1.status === 200, errOf(c1));
    const client1 = c1.data.id;
    const clients = (await call("listClients", {}, token)).data.clients;
    const c1row = clients.find((c) => c.id === client1);
    check("رقم العميل متسلسل CL-0001", c1row && c1row.code === "CL-0001", JSON.stringify(c1row && c1row.code));
    check("listClients يعيد locationUrl", c1row && c1row.locationUrl === "https://maps.app.goo.gl/test-client-1", JSON.stringify(c1row && c1row.locationUrl));
    const badClient = await call("createClient", { name: "  ", clientType: "شركة" }, token);
    check("اسم عميل فارغ مرفوض", badClient.status !== 200, "status=" + badClient.status);
    // تحديث بلا locationUrl يُبقي الرابط القديم (نمط D-2).
    const updNoMap = await call("updateClient", {
      id: client1, name: "شركة الاختبار التجارية", clientType: "شركة", phone: "0501112222",
      crNumber: "4030000111", taxNumber: "300111222200003",
      city: "مكة المكرمة", district: "العزيزية", street: "شارع عبدالله خياط",
      buildingNumber: "12", subNumber: "3", postalCode: "21955",
    }, token);
    const c1row2 = (await call("listClients", {}, token)).data.clients.find((c) => c.id === client1);
    check("تحديث العميل بلا locationUrl يُبقي الرابط", updNoMap.status === 200 && c1row2.locationUrl === "https://maps.app.goo.gl/test-client-1", errOf(updNoMap));

    // ---------- (1) فرع: جوال + رابط + وراثة ضريبي/سجل للقراءة فقط ----------
    const b1 = await call("createBranch", {
      clientId: client1, name: "فرع الاختبار الأول", phone: "0559998888",
      locationUrl: "https://maps.app.goo.gl/test-branch-1",
      city: "جدة", district: "حي الروضة", street: "شارع الأمير سلطان", buildingNumber: "5",
    }, token);
    check("إنشاء فرع بجوال ورابط موقع", b1.status === 200, errOf(b1));
    const branch1 = b1.data.id;
    const branches = (await call("listBranches", { clientId: client1 }, token)).data.branches;
    const b1row = branches.find((b) => b.id === branch1);
    check("listBranches يعيد جوال الفرع ورابطه", b1row && b1row.phone === "0559998888" && b1row.locationUrl === "https://maps.app.goo.gl/test-branch-1", JSON.stringify(b1row));
    check("الفرع يرث الضريبي/السجل من العميل للقراءة فقط", b1row && b1row.taxNumber === "300111222200003" && b1row.crNumber === "4030000111", JSON.stringify(b1row));
    const updBranchNoFields = await call("updateBranch", {
      id: branch1, name: "فرع الاختبار الأول", city: "جدة", district: "حي الروضة",
      street: "شارع الأمير سلطان — المعدّل", buildingNumber: "5",
    }, token);
    const b1row2 = (await call("listBranches", { clientId: client1 }, token)).data.branches.find((b) => b.id === branch1);
    check("تحديث الفرع بلا جوال/رابط يُبقيهما (نمط D-2)", updBranchNoFields.status === 200 && b1row2.phone === "0559998888" && b1row2.locationUrl === "https://maps.app.goo.gl/test-branch-1", errOf(updBranchNoFields));
    const dupBranch = await call("createBranch", { clientId: client1, name: "فرع الاختبار الأول", city: "جدة" }, token);
    check("فرعان بنفس الاسم لنفس العميل مرفوضان (د-08 باقٍ)", dupBranch.status !== 200, "status=" + dupBranch.status);

    // ---------- مشاريع: واحد بلا إسناد + واحد عادي ----------
    const p1 = await call("createProject", { clientId: client1, type: "", address: "", description: "تركيب كاميرات — اختبار" }, token);
    check("إنشاء مشروع P1", p1.status === 200, errOf(p1));
    const project1 = (await call("listProjects", {}, token)).data.projects.find((p) => p.id === p1.data.id);
    const serial1 = project1.serial;
    const noAsg = await call("setNoAssignment", { projectId: project1.id, noAssignment: true }, token);
    check("تفعيل «عدم الإسناد» على P1 قبل أي عرض", noAsg.status === 200, errOf(noAsg));
    const p2 = await call("createProject", { clientId: client1, type: "", address: "", description: "مشروع بلا عرض — ضابط" }, token);
    const project2 = (await call("listProjects", {}, token)).data.projects.find((p) => p.id === p2.data.id);
    check("قائمة المشاريع تحمل hasQuotation=false قبل العروض", project1.hasQuotation === false && project2.hasQuotation === false, JSON.stringify([project1.hasQuotation, project2.hasQuotation]));

    // ---------- (7) عرض واحد فقط + (6) مراجعة فارغة ----------
    const q1 = await call("createQuotation", {
      projectId: project1.id, kind: "assigned", branchId: branch1,
      items: [
        { itemId: null, name: "كاميرا مراقبة", unit: "حبة", qty: 8, unitPrice: 250 },
        { itemId: null, name: "كابل", unit: "متر", qty: 100, unitPrice: 2 },
      ],
      maintenanceIncluded: true, maintenanceType: "وقائية", maintenanceAmount: 1200, maintenanceMonths: 12,
    }, token);
    check("إنشاء عرض كامل Q1 على P1 (بلا إسناد)", q1.status === 200 && q1.data.serial === "Q-0001", errOf(q1));
    const q1id = q1.data.id;
    const q1row = (await call("listQuotations", {}, token)).data.quotations.find((x) => x.id === q1id);
    check("ضريبة العرض 15% (2200+1200=3400 → 510)", q1row && eq2(q1row.taxAmount, 510) && eq2(q1row.total, 3910), JSON.stringify(q1row && [q1row.taxAmount, q1row.total]));
    const q2nd = await call("createQuotation", {
      projectId: project1.id, kind: "assigned",
      items: [{ itemId: null, name: "مادة أخرى", unit: "حبة", qty: 1, unitPrice: 100 }],
    }, token);
    check("عرض ثانٍ مستقل لنفس المشروع مرفوض — د-25 حرفياً", q2nd.status !== 200 && /لا يُعمل له إلا عرض مسند واحد/.test(errOf(q2nd)), `status=${q2nd.status} ${errOf(q2nd)}`);
    // المراجعة الفارغة.
    const rev = await call("createQuotationRevision", { id: q1id }, token);
    check("إصدار مراجعة R2 برقم جديد", rev.status === 200 && rev.data.revision === "R2" && rev.data.serial === "Q-0002", errOf(rev));
    const revRow = (await call("listQuotations", {}, token)).data.quotations.find((x) => x.id === rev.data.id);
    check("المراجعة الجديدة فارغة: بلا بنود", revRow && revRow.items.length === 0, JSON.stringify(revRow && revRow.items.length));
    check("المراجعة الجديدة فارغة: المبالغ صفر وبلا صيانة", revRow && revRow.subtotal === 0 && revRow.taxAmount === 0 && revRow.total === 0 && revRow.maintenanceIncluded === false, JSON.stringify(revRow && [revRow.subtotal, revRow.taxAmount, revRow.total, revRow.maintenanceIncluded]));
    check("المراجعة ترث النوع والفرع والمشروع فقط", revRow && revRow.kind === "assigned" && revRow.branchId === branch1 && revRow.projectId === project1.id && revRow.status === "draft", JSON.stringify(revRow && [revRow.kind, revRow.branchId, revRow.projectId, revRow.status]));
    const oldRow = (await call("listQuotations", {}, token)).data.quotations.find((x) => x.id === q1id);
    check("العرض الأصلي استُبدل بالمراجعة (supersededBy)", oldRow && oldRow.supersededBy === rev.data.id, JSON.stringify(oldRow && oldRow.supersededBy));
    const revAgain = await call("createQuotationRevision", { id: q1id }, token);
    check("مراجعة من نسخة مستبدلة مرفوضة", revAgain.status !== 200, "status=" + revAgain.status);
    const q2ndAfterRev = await call("createQuotation", {
      projectId: project1.id, kind: "assigned",
      items: [{ itemId: null, name: "مادة أخرى", unit: "حبة", qty: 1, unitPrice: 100 }],
    }, token);
    check("عرض مستقل مرفوض أيضاً بعد المراجعة (العرض الحي R2 قائم — د-25)", q2ndAfterRev.status !== 200 && /لا يُعمل له إلا عرض مسند واحد/.test(errOf(q2ndAfterRev)), `status=${q2ndAfterRev.status} ${errOf(q2ndAfterRev)}`);

    // ---------- (7) قفل المشروع بعد صدور العرض ----------
    const updLocked = await call("updateProject", { id: project1.id, description: "تعديل بعد العرض", serial: serial1 }, token);
    check("تعديل مشروع مقيّد مرفوض — رسالة القفل", updLocked.status !== 200 && /مقيّد/.test(errOf(updLocked)), `status=${updLocked.status} ${errOf(updLocked)}`);
    const noAsgLocked = await call("setNoAssignment", { projectId: project1.id, noAssignment: false }, token);
    check("تبديل «عدم الإسناد» بعد العرض مرفوض", noAsgLocked.status !== 200 && /مقيّد/.test(errOf(noAsgLocked)), `status=${noAsgLocked.status} ${errOf(noAsgLocked)}`);
    const updFree = await call("updateProject", { id: project2.id, description: "تعديل قبل أي عرض — مسموح", serial: project2.serial }, token);
    check("تعديل مشروع بلا عرض ما زال مسموحاً (ضابط)", updFree.status === 200, errOf(updFree));
    const p1after = (await call("listProjects", {}, token)).data.projects.find((p) => p.id === project1.id);
    check("listProjects: hasQuotation=true للمقيّد", p1after && p1after.hasQuotation === true, JSON.stringify(p1after && p1after.hasQuotation));

    // ---------- (9) التحويل أُلغي + المبدئي المقبول يُعمَّد (ق-013 المراجَع) ----------
    const conv = await call("convertQuotationToFull", { id: q1id }, token);
    check("أكشن التحويل غير موجود (بند 9)", conv.status !== 200, "status=" + conv.status);
    const p3 = await call("createProject", { clientId: client1, type: "", address: "", description: "مشروع مبدئي — اختبار" }, token);
    const project3 = (await call("listProjects", {}, token)).data.projects.find((p) => p.id === p3.data.id);
    await call("setNoAssignment", { projectId: project3.id, noAssignment: true }, token);
    const qp = await call("createQuotation", {
      projectId: project3.id, kind: "preliminary",
      items: [{ itemId: null, name: "تقدير أولي", unit: "حبة", qty: 1, unitPrice: 1000 }],
    }, token);
    check("إنشاء عرض مبدئي Q-0003", qp.status === 200 && qp.data.serial === "Q-0003", errOf(qp));
    const qpid = qp.data.id;
    check("إرسال المبدئي + تسجيل قبول العميل (د-02 باقٍ)", (await call("sendQuotation", { id: qpid }, token)).status === 200
      && (await call("clientDecision", { id: qpid, decision: "accepted", note: "" }, token)).status === 200, "send/accept failed");
    const gmPrelim = await call("gmDecision", { id: qpid, decision: "approved", reason: "" }, token);
    check("تعميد المبدئي المقبول ينجح (ق-013 المراجَع — بلا طريق تحويل)", gmPrelim.status === 200, `status=${gmPrelim.status} ${errOf(gmPrelim)}`);
    const qpRow = (await call("listQuotations", {}, token)).data.quotations.find((x) => x.id === qpid);
    check("المبدئي بعد التعميد gm_approved وبقي مبدئياً", qpRow && qpRow.status === "gm_approved" && qpRow.kind === "preliminary", JSON.stringify(qpRow && { status: qpRow.status, kind: qpRow.kind }));
    // مراجعة المبدئي المعمَّد مرفوضة (ق-ر07): لا مراجعات لعرض معمَّد.
    const revP = await call("createQuotationRevision", { id: qpid }, token);
    check("مراجعة المبدئي المعمَّد مرفوضة (ق-ر07)", revP.status !== 200, "status=" + revP.status);

    // ---------- (8) دورة كاملة للعرض الحي R2: إرسال → قبول → تعميد → صرف → مالي → فاتورة ----------
    // R2 فارغة — نملؤها أولاً بالتعديل (مسودة) ثم نكمل الدورة.
    const fillR2 = await call("updateQuotation", {
      id: rev.data.id, branchId: branch1,
      items: [{ itemId: null, name: "كاميرا مراقبة", unit: "حبة", qty: 8, unitPrice: 250 }],
      maintenanceIncluded: false,
    }, token);
    check("ملء المراجعة الفارغة R2 يدوياً بالبنود", fillR2.status === 200, errOf(fillR2));
    const r2filled = (await call("listQuotations", {}, token)).data.quotations.find((x) => x.id === rev.data.id);
    check("إجمالي R2 بعد الملء 2300 (2000 + ضريبة 300)", r2filled && eq2(r2filled.total, 2300), JSON.stringify(r2filled && r2filled.total));
    const s1 = await call("sendQuotation", { id: rev.data.id }, token);
    check("ارسل للعميل (R2)", s1.status === 200, errOf(s1));
    const s2 = await call("clientDecision", { id: rev.data.id, decision: "accepted", note: "" }, token);
    check("تسجيل رد العميل: قبول (R2)", s2.status === 200, errOf(s2));
    const s3 = await call("gmDecision", { id: rev.data.id, decision: "approved", reason: "" }, token);
    check("تعميد المدير العام (R2)", s3.status === 200, errOf(s3));
    const approvedRow = (await call("listQuotations", {}, token)).data.quotations.find((x) => x.id === rev.data.id);
    check("العرض المعتمد حالته gm_approved (يظهر في التعميد)", approvedRow && approvedRow.status === "gm_approved", JSON.stringify(approvedRow && approvedRow.status));
    const notifs = await db.query(`SELECT title, body FROM mrg_notifications WHERE title='تم تعميد عرض السعر'`);
    check("إشعار التعميد وصل (للحسابات/الصرف/العقود)", notifs.rows.length > 0 && /صرف المواد/.test(notifs.rows[0].body), JSON.stringify(notifs.rows));
    const itemId = approvedRow.items[0].id;
    const dis = await call("disburse", { quotationId: rev.data.id, quotationItemId: itemId, qty: 8 }, token);
    check("صرف المواد (R2)", dis.status === 200, errOf(dis));
    const fin = await call("approveFinancial", { quotationId: rev.data.id }, token);
    check("الاعتماد المالي (R2)", fin.status === 200, errOf(fin));
    const invs = (await call("listInvoices", {}, token)).data.invoices;
    const inv = invs.find((x) => x.quotationId === rev.data.id);
    check("فاتورة صادرة للعرض المعتمد", !!inv, JSON.stringify(invs.map((x) => x.serial)));
    check("الفاتورة تحمل الفرع ولقطة عنوانه", inv && inv.branchName === "فرع الاختبار الأول" && inv.branchAddress.includes("جدة"), JSON.stringify(inv && [inv.branchName, inv.branchAddress]));
    const jsum = await db.query(`SELECT coalesce(sum(debit),0)::float AS d, coalesce(sum(credit),0)::float AS c FROM mrg_journal_entries`);
    check("ميزان المراجعة متوازن بعد الدورة", eq2(Number(jsum.rows[0].d), Number(jsum.rows[0].c)) && Number(jsum.rows[0].d) > 0, JSON.stringify(jsum.rows[0]));

    // ---------- حماية الحذف (باقية) ----------
    const delB = await call("deleteBranch", { id: branch1 }, token);
    check("حذف فرع مرتبط (عرض+فاتورة) مرفوض", delB.status !== 200 && /مرتبط/.test(errOf(delB)), `status=${delB.status} ${errOf(delB)}`);
    const delC = await call("deleteClient", { id: client1 }, token);
    check("حذف عميل لديه مشاريع مرفوض", delC.status !== 200, "status=" + delC.status);
    const delP = await call("deleteProject", { id: project1.id }, token);
    check("حذف مشروع تم العمل عليه مرفوض", delP.status !== 200, "status=" + delP.status);
    // حذف مسودة بلا روابط مسموح: أنشئ مسودة جديدة لمشروع جديد واحذفها،
    // ثم أنشئ عرضاً جديداً لمشروعه (المبدئي المعمَّد لمشروع 3 لا يُحذف — عليه عمل).
    const p4 = await call("createProject", { clientId: client1, type: "", address: "", description: "مشروع مسودة — اختبار حذف" }, token);
    const project4 = (await call("listProjects", {}, token)).data.projects.find((p) => p.id === p4.data.id);
    await call("setNoAssignment", { projectId: project4.id, noAssignment: true }, token);
    const qDraft = await call("createQuotation", {
      projectId: project4.id, kind: "preliminary",
      items: [{ itemId: null, name: "مسودة للحذف", unit: "حبة", qty: 1, unitPrice: 100 }],
    }, token);
    check("إنشاء مسودة مبدئية لمشروع جديد", qDraft.status === 200, errOf(qDraft));
    const delRevP = await call("deleteQuotation", { id: qDraft.data.id }, token);
    check("حذف مسودة (بلا روابط) مسموح", delRevP.status === 200, errOf(delRevP));
    const qNew = await call("createQuotation", {
      projectId: project4.id, kind: "assigned",
      items: [{ itemId: null, name: "عرض جديد بعد حذف المسودة", unit: "حبة", qty: 1, unitPrice: 500 }],
    }, token);
    check("عرض جديد مسموح بعد حذف المسودة الوحيدة (لا عرض حي)", qNew.status === 200, errOf(qNew));
  } finally {
    server.close();
    if (global.__pgPool) await global.__pgPool.end();
  }
  console.log(`\n==== v001.005 Team C: ${pass} passed, ${fail} failed ====`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(2);
});
