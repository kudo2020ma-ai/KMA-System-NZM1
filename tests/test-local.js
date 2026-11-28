// نظام 1 — اختبار محلي كامل ضد Neon (جداول nzm1_* فقط).
// - ينفّذ schema.sql (idempotent) ثم يشغّل local-server.js.
// - يختبر: الصحة، دخول 1/1، دورة كاملة (عميل → مشروع → عرض سعر → اعتماد
//   المدير العام → صرف مواد → فاتورة → تحصيل → مرتجع)، ميزان مراجعة متوازن،
//   ورفض الصلاحيات (فني يحاول الاعتماد، تعديل الإعدادات، حذف حساب 1).
// - ينظّف بعد نفسه (تصفير النظام + حذف المستخدم التجريبي) ويعيد النظام
//   إلى حالة أول تشغيل (مدير النظام 1 فقط + دليل الحسابات + الإعدادات).
// - لا يقرأ ولا يكتب kma_records أو mshry_records إطلاقًا.
// - لا يطبع أي سر (DATABASE_URL / JWT_SECRET لا يظهران أبدًا).
// الاستخدام: node tests/test-local.js
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

// @vercel/postgres تقرأ POSTGRES_URL؛ في بيئة الاختبار المحلية يوجد DATABASE_URL فقط.
if (!process.env.POSTGRES_URL && process.env.DATABASE_URL) {
  process.env.POSTGRES_URL = process.env.DATABASE_URL;
}

// وضع الاختبار المحلي ضد Postgres محلي (NZM1_LOCAL_PG=1):
// الحزمة @vercel/postgres تتحدث بروتوكول Neon serverless فقط (WebSocket)،
// فلا تتصل بـ Postgres عادي عبر TCP. هنا نحقن بديلًا لها يتحدث TCP عبر pg
// (نفس واجهة client.query التي يستخدمها Drizzle والموزّع)، للتحقق المحلي فقط.
// الوضع الافتراضي (بدون المتغير) يستخدم @vercel/postgres الحقيقية ضد Neon.
if (process.env.NZM1_LOCAL_PG === "1") {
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
const PORT = 8931;
const BASE = `http://127.0.0.1:${PORT}`;

let pass = 0;
let fail = 0;
const results = [];
function check(name, ok, detail) {
  if (ok) { pass++; results.push(`PASS  ${name}`); }
  else { fail++; results.push(`FAIL  ${name}${detail ? " — " + detail : ""}`); }
}

async function call(action, args, token) {
  const res = await fetch(`${BASE}/api/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ action, args, actionCallId: "test" }),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ...body };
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
  check("schema.sql نفّذ كل الجداول (15 جدولًا + فهارس)", true);
}

function startServer() {
  // في وضع Postgres المحلي: الخادم داخل العملية نفسها (لأن بديل @vercel/postgres
  // محقون هنا فقط، وليس في عملية فرعية).
  if (process.env.NZM1_LOCAL_PG === "1") {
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
      env: { ...process.env, NZM1_TEST_PORT: String(PORT) },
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

async function main() {
  await runSchema();
  const server = await startServer();
  try {
    const health = await waitHealth();
    check("GET /api/health يعيد ok + postgres", health.ok === true && health.db === "postgres", JSON.stringify(health));
    check("health يعدّ جداول nzm1_* فقط", health.nzm1_tables === 15, "nzm1_tables=" + health.nzm1_tables);

    const staticRes = await fetch(`${BASE}/`);
    const html = await staticRes.text();
    check("الصفحة الرئيسية تُقدَّم (200 + نظام 1)", staticRes.status === 200 && html.includes("نظام 1"), "status=" + staticRes.status);
    const jsRes = await fetch(`${BASE}/assets/`);
    check("مسار غير موجود يعيد 404", jsRes.status === 404, "status=" + jsRes.status);

    // بلا توكن
    const noAuth = await call("bootstrap", {});
    check("أكشن بلا توكن يُرفض 401", noAuth.status === 401, "status=" + noAuth.status);

    // دخول خاطئ
    const bad = await call("login", { username: "1", password: "x" });
    check("دخول 1/خطأ يعيد 200 مع ok:false (بلا 401)", bad.status === 200 && bad.data && bad.data.ok === false, "status=" + bad.status + " " + JSON.stringify(bad.data));

    // دخول صحيح
    const login = await call("login", { username: "1", password: "1" });
    const token = login.data && login.data.token;
    check("دخول 1/1 ناجح + JWT", login.status === 200 && login.data.ok === true && login.data.user && login.data.user.role === "admin" && typeof token === "string" && token.split(".").length === 3, JSON.stringify(login.data && { ok: login.data.ok, user: login.data.user }));
    if (!token) throw new Error("no token — cannot continue");

    // bootstrap
    const boot = await call("bootstrap", {}, token);
    check("bootstrap: إحصاءات صفرية في أول تشغيل", boot.status === 200 && boot.data.stats.projects === 0 && boot.data.stats.clients === 0, JSON.stringify(boot.data && boot.data.stats));
    check("bootstrap: الإعدادات تتضمن الشركة + كود التهيئة للمدير", boot.data.settings.company_name === "شركة بصمة المشاعر المتطورة" && boot.data.settings.setup_code === "1805", JSON.stringify(boot.data.settings));

    // عميل + مشروع
    const cl = await call("createClient", { name: "عميل اختبار", phone: "0500000000", city: "مكة", address: "العزيزية", notes: "" }, token);
    check("إنشاء عميل", cl.status === 200 && typeof cl.data.id === "number", JSON.stringify(cl.data));
    const pr = await call("createProject", { clientId: cl.data.id, clientName: "عميل اختبار", clientPhone: "0500000000", title: "تركيب كاميرات — اختبار", city: "مكة", address: "العزيزية", description: "" }, token);
    check("إنشاء مشروع P-0001", pr.status === 200 && pr.data.number === "P-0001", JSON.stringify(pr.data));

    // عرض سعر: 3×500 + صيانة 1000 → فرعي 2500 + ضريبة 375 = 2875
    const q = await call("createQuotation", { projectId: pr.data.id, clientName: "عميل اختبار", title: "تركيب كاميرات — اختبار", notes: "", hasMaintenance: true, maintenanceAmount: 1000, items: [{ description: "كاميرات 3 ميجا", qty: 3, unitPrice: 500 }] }, token);
    check("إنشاء عرض سعر Q-0001 بإجمالي 2875", q.status === 200 && q.data.number === "Q-0001" && q.data.total === 2875, JSON.stringify(q.data));

    const acc1 = await call("setQuotationStatus", { id: q.data.id, status: "client_accepted" }, token);
    check("قبول العميل لعرض السعر", acc1.status === 200 && acc1.data.ok === true, JSON.stringify(acc1.data));
    const gm = await call("setQuotationStatus", { id: q.data.id, status: "gm_approved" }, token);
    check("اعتماد المدير العام", gm.status === 200 && gm.data.ok === true, JSON.stringify(gm.data));

    const mats = await call("listMaterials", {}, token);
    const issue = mats.data.issues.find((i) => i.quotationId === q.data.id);
    check("الاعتماد أنشأ بند صرف مواد (3 كاميرات)", mats.status === 200 && issue && issue.orderedQty === 3 && issue.issuedQty === 0, JSON.stringify(mats.data && mats.data.issues));

    const iss = await call("issueMaterial", { id: issue.id, qty: 3 }, token);
    check("صرف المواد كاملة (completed=true)", iss.status === 200 && iss.data.ok === true && iss.data.completed === true, JSON.stringify(iss.data));

    const inv = await call("createInvoice", { quotationId: q.data.id }, token);
    check("إصدار فاتورة INV-0001", inv.status === 200 && inv.data.ok === true && inv.data.number === "INV-0001", JSON.stringify(inv.data));

    const accs1 = await call("getAccounts", {}, token);
    check("ميزان المراجعة متوازن بعد الفاتورة (مدين = دائن = 2875)", accs1.status === 200 && accs1.data.totalDebit === 2875 && accs1.data.totalCredit === 2875, "debit=" + (accs1.data && accs1.data.totalDebit) + " credit=" + (accs1.data && accs1.data.totalCredit));
    const cb1 = accs1.data.clientBalances.find((c) => c.clientName === "عميل اختبار");
    check("رصيد العميل بعد الفاتورة = 2875", cb1 && cb1.balance === 2875, JSON.stringify(cb1));

    const invList = await call("listInvoices", {}, token);
    const invRowId = invList.data.invoices.find((i) => i.number === "INV-0001")?.id;
    check("الفاتورة موجودة في القائمة", typeof invRowId === "number", JSON.stringify(invList.data && invList.data.invoices));

    // الترقيم المتسلسل بعد أول عنصر (يكشف خطأ count(*) كنص في Postgres)
    const pr2 = await call("createProject", { clientId: cl.data.id, clientName: "عميل اختبار", clientPhone: "0500000000", title: "مشروع ثانٍ — اختبار ترقيم", city: "مكة", address: "العزيزية", description: "" }, token);
    check("إنشاء مشروع ثانٍ P-0002 (الترقيم لا يتكرر ولا ينكسر)", pr2.status === 200 && pr2.data.number === "P-0002", JSON.stringify(pr2.data));
    const q2 = await call("createQuotation", { projectId: pr2.data.id, clientName: "عميل اختبار", title: "مشروع ثانٍ", notes: "", hasMaintenance: false, maintenanceAmount: 0, items: [{ description: "بند اختبار", qty: 1, unitPrice: 100 }] }, token);
    check("إنشاء عرض سعر ثانٍ Q-0002 بإجمالي 115", q2.status === 200 && q2.data.number === "Q-0002" && q2.data.total === 115, JSON.stringify(q2.data));

    const pay = await call("recordPayment", { invoiceId: invRowId, projectId: pr.data.id, clientName: "عميل اختبار", amount: 1000, kind: "collection", method: "تحويل بنكي", notes: "" }, token);
    check("تسجيل تحصيل 1000", pay.status === 200 && typeof pay.data.id === "number", JSON.stringify(pay.data));

    const ret = await call("createReturn", { projectId: pr.data.id, clientName: "عميل اختبار", itemName: "كاميرات 3 ميجا", qty: 1, unitPrice: 500, notes: "اختبار" }, token);
    check("مرتجع مادة (1×500) بإجمالي 500", ret.status === 200 && ret.data.total === 500, JSON.stringify(ret.data));

    const accs2 = await call("getAccounts", {}, token);
    check("ميزان المراجعة ما زال متوازنًا بعد التحصيل والمرتجع", accs2.status === 200 && accs2.data.totalDebit === accs2.data.totalCredit, "debit=" + (accs2.data && accs2.data.totalDebit) + " credit=" + (accs2.data && accs2.data.totalCredit));
    const cb2 = accs2.data.clientBalances.find((c) => c.clientName === "عميل اختبار");
    check("رصيد العميل النهائي = 2875 − 1000 − 500 = 1375", cb2 && cb2.balance === 1375, JSON.stringify(cb2));
    const invs = await call("listInvoices", {}, token);
    const invRow = invs.data.invoices.find((i) => i.number === "INV-0001");
    check("الفاتورة مدفوعة جزئيًا (paid=1000, status=partial)", invRow && invRow.paid === 1000 && invRow.status === "partial", JSON.stringify(invRow));

    // ---- فحوص الصلاحيات ----
    const tech = await call("saveUser", { username: "900", password: "900", name: "فني اختبار", role: "technician", phone: "", active: true }, token);
    check("إنشاء مستخدم فني (900)", tech.status === 200 && tech.data.ok === true, JSON.stringify(tech.data));
    const techLogin = await call("login", { username: "900", password: "900" });
    const techToken = techLogin.data && techLogin.data.token;
    check("دخول الفني 900/900 ناجح", techLogin.status === 200 && techLogin.data.ok === true && typeof techToken === "string", JSON.stringify(techLogin.data && { ok: techLogin.data.ok }));
    const techApprove = await call("setQuotationStatus", { id: q.data.id, status: "gm_approved" }, techToken);
    check("الفني لا يستطيع اعتماد المدير العام (403)", techApprove.status === 403, "status=" + techApprove.status);
    const techSettings = await call("updateSettings", { values: { company_name: "X" } }, techToken);
    check("الفني لا يستطيع تعديل الإعدادات (403)", techSettings.status === 403, "status=" + techSettings.status);
    const techUsers = await call("saveUser", { username: "901", password: "901", name: "x", role: "technician", phone: "", active: true }, techToken);
    check("الفني لا يستطيع إضافة مستخدمين (403)", techUsers.status === 403, "status=" + techUsers.status);

    const del1 = await call("deleteUser", { id: 1 }, token);
    check("حذف حساب مدير النظام (1) مرفوض داخل الأكشن", del1.status === 200 && del1.data.ok === false, JSON.stringify(del1.data));
    const dup = await call("saveUser", { username: "900", password: "900", name: "مكرر", role: "technician", phone: "", active: true }, token);
    check("اسم مستخدم مكرر مرفوض", dup.status === 200 && dup.data.ok === false, JSON.stringify(dup.data));

    // ---- التنظيف: تصفير + حذف الفني ----
    const usersBefore = await call("listUsers", {}, token);
    const techRow = usersBefore.data.users.find((u) => u.username === "900");
    const reset = await call("resetSystem", { code: "1805" }, token);
    check("تصفير النظام بكود 1805", reset.status === 200 && reset.data.ok === true, JSON.stringify(reset.data));
    if (techRow) {
      const delTech = await call("deleteUser", { id: techRow.id }, token);
      check("حذف المستخدم التجريبي", delTech.status === 200 && delTech.data.ok === true, JSON.stringify(delTech.data));
    }
    const boot2 = await call("bootstrap", {}, token);
    check("بعد التنظيف: إحصاءات صفرية مجددًا", boot2.status === 200 && boot2.data.stats.projects === 0 && boot2.data.stats.clients === 0 && boot2.data.stats.quotationsPending === 0, JSON.stringify(boot2.data && boot2.data.stats));
    const usersAfter = await call("listUsers", {}, token);
    check("بعد التنظيف: المستخدمون = مدير النظام (1) فقط", usersAfter.status === 200 && usersAfter.data.users.length === 1 && usersAfter.data.users[0].username === "1", JSON.stringify(usersAfter.data.users));
    const accs3 = await call("getAccounts", {}, token);
    check("بعد التنظيف: ميزان المراجعة صفر ومتوازن", accs3.status === 200 && accs3.data.totalDebit === 0 && accs3.data.totalCredit === 0, JSON.stringify(accs3.data && { totalDebit: accs3.data.totalDebit, totalCredit: accs3.data.totalCredit }));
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
