// مسبار جوال 390px — v001.005 Team C — جولة المراجعة بنفس رقم الإصدار.
// يفحص الشاشات المعدَّلة بقرارات صاحب النظام الثلاثة (2026-12-07 ~03:57):
//   ق-م05 — نموذج العميل: الرقم للقراءة فقط مع النص الحرفي، في وضعي
//     «يوجد فروع» و«لا يوجد فروع».
//   ق-013 — شاشة التعميد: المبدئي المقبول بشارة «مبدئي» وأزرار اعتماد/رفض،
//     ورسالة التحويل التلقائي (د-23) للمبدئي بلا عقود وبلا فاتورة؛ وشاشة
//     صرف المواد تعرض المبدئي المعمَّد؛ وشاشتا الاعتماد المالي وتجهيز
//     العقد لا تعرضانه.
//   د-25 — قائمة إنشاء العرض: المشروع ذو المسند الحي محجوب بالرسالة
//     الجديدة حرفياً؛ والمشروع ذو المبدئي فقط ما زال في القائمة.
// Chrome headless عبر CDP على عرض 390px، خادم محلي فقط، قاعدة محلية
// معزولة جديدة mrg_test_001005_r02_merge_rev_c_probe — لا Neon حية. الدخول بحسابي
// اختبار (admintest + gmtest) عبر SQL — لا دخول 1/1.
// الاستخدام:
//   MRG_LOCAL_PG=1 POSTGRES_URL=<redacted> JWT_SECRET=<random>
//     node tests/probe-mobile-001005-rev-team-c.js
// اللقطات: tests/shots-001005-r02-c-regress/*.png
const crypto = require("node:crypto");
const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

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
const PORT = 8946;
const BASE = `http://127.0.0.1:${PORT}`;
const DB_NAME = "mrg_test_001005_r02_merge_rev_c_probe";
const SHOTS = path.join(__dirname, "shots-001005-r02-c-regress");
const CHROME = "/home/hatch/.cache/puppeteer/chrome/linux-158.0.8127.91/chrome-linux64/chrome";
const DEBUG_PORT = 9226;

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? " — " + detail : ""}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(action, args, token) {
  const body = { ...(args || {}), ...(token ? { token } : {}) };
  const res = await fetch(`${BASE}/api/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ action, args: body, actionCallId: "probe-001005-rev-c" }),
  });
  const parsed = await res.json().catch(() => ({}));
  return { status: res.status, ...parsed };
}
const errOf = (r) => (r.error && r.error.message) || JSON.stringify(r.data || r).slice(0, 300);

async function runSchema() {
  const url = process.env.POSTGRES_URL;
  const adminUrl = url.replace(/\/[^/]*$/, "/postgres");
  let r = spawnSync("psql", [adminUrl, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP DATABASE IF EXISTS ${DB_NAME}`, "-c", `CREATE DATABASE ${DB_NAME}`], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("recreate DB failed: " + (r.stderr || r.stdout));
  r = spawnSync("psql", [url, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(ROOT, "schema.sql")], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("schema.sql failed: " + (r.stderr || r.stdout));
}

const ALL_PERMS = ["dashboard", "projects", "clients", "reps", "my_tasks", "quotations", "approval", "disbursement", "returns", "contracts", "contract_template_edit", "visits", "visit_survey", "finance_approval", "accounts", "reports", "items", "audit", "users", "hr", "notifications", "settings"];

async function getJson(url) {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error("chrome devtools not reachable: " + url);
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  await runSchema();
  const { createServer } = require("../local-server");
  const server = createServer();
  await new Promise((resolve, reject) => { server.listen(PORT, "127.0.0.1", resolve); server.on("error", reject); });
  const { db } = require("@vercel/postgres");
  const { hashPassword } = require("../api/mrg-crypto");

  let chrome = null, ws = null;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++send.seq;
    send.pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  send.seq = 0; send.pending = new Map();

  try {
    // ---------- دخول اختباري + بيانات أولية ----------
    await call("login", { username: "nobody", password: "x" }); // يزرع الحساب 1 كسولاً
    const testPw = crypto.randomBytes(12).toString("hex");
    await db.query(
      `INSERT INTO mrg_users (username, password_hash, full_name, role, phone, permissions, active, rev)
       VALUES ($1, $2, $3, 'admin', '', $4, TRUE, 1)`,
      ["admintest", hashPassword(testPw), "مدير الاختبار", JSON.stringify(ALL_PERMS)],
    );
    const gmPw = crypto.randomBytes(12).toString("hex");
    await db.query(
      `INSERT INTO mrg_users (username, password_hash, full_name, role, phone, permissions, active, rev)
       VALUES ($1, $2, $3, 'gm', '', $4, TRUE, 1)`,
      ["gmtest", hashPassword(gmPw), "المدير العام للاختبار", JSON.stringify(ALL_PERMS)],
    );
    const login = await call("login", { username: "admintest", password: testPw });
    const token = login.data && login.data.token;
    if (!token) throw new Error("no token: " + errOf(login));
    const gmLogin = await call("login", { username: "gmtest", password: gmPw });
    const gmToken = gmLogin.data && gmLogin.data.token;
    if (!gmToken) throw new Error("no gm token: " + errOf(gmLogin));

    const c1 = await call("createClient", { name: "عميل المسبار", clientType: "شركة", phone: "0551111111", city: "مكة المكرمة", district: "العزيزية", street: "شارع عبدالله خياط" }, token);
    const clientId = c1.data.id;
    const b1 = await call("createBranch", { clientId, name: "فرع المسبار", phone: "0552222222", city: "جدة", district: "حي الروضة", street: "شارع الأمير سلطان" }, token);
    const branchId = b1.data.id;
    const it = await call("createItem", { name: "مادة المسبار", unit: "حبة", salePrice: 1000, costPrice: 800, stock: 20 }, token);
    const itemId = it.data.id;

    async function mkProject(desc) {
      const p = await call("createProject", { clientId, type: "", address: "", description: desc }, token);
      await call("setNoAssignment", { projectId: p.data.id, noAssignment: true }, token);
      return p.data;
    }
    async function mkQuotation(projectId, kind, items) {
      const q = await call("createQuotation", { projectId, kind, branchId, items, maintenanceIncluded: false, maintenanceType: "", maintenanceAmount: 0, maintenanceMonths: 0 }, token);
      if (q.status !== 200) throw new Error("seed quotation failed: " + errOf(q));
      return q.data;
    }
    // أ: مبدئي مقبول بانتظار التعميد.
    const pA = await mkProject("مشروع المسبار أ — مبدئي بانتظار التعميد");
    const qA = await mkQuotation(pA.id, "preliminary", [{ itemId, name: "مادة المسبار", unit: "حبة", qty: 1, unitPrice: 1000 }]);
    await call("sendQuotation", { id: qA.id }, token);
    await call("clientDecision", { id: qA.id, decision: "accepted", note: "موافق" }, token);
    // ب: مبدئي معمَّد (قرارات سابقة + صرف مواد).
    const pB = await mkProject("مشروع المسبار ب — مبدئي معمَّد");
    const qB = await mkQuotation(pB.id, "preliminary", [{ itemId, name: "مادة المسبار", unit: "حبة", qty: 1, unitPrice: 1000 }]);
    await call("sendQuotation", { id: qB.id }, token);
    await call("clientDecision", { id: qB.id, decision: "accepted", note: "موافق" }, token);
    const gmB = await call("gmDecision", { id: qB.id, decision: "approved", reason: "" }, gmToken);
    if (gmB.status !== 200) throw new Error("gm seed B failed: " + errOf(gmB));
    // ج: مسند معمَّد (اعتماد مالي + عقد).
    const pC = await mkProject("مشروع المسبار ج — مسند معمَّد");
    const qC = await mkQuotation(pC.id, "assigned", [{ itemId, name: "مادة المسبار", unit: "حبة", qty: 1, unitPrice: 1000 }]);
    await call("sendQuotation", { id: qC.id }, token);
    await call("clientDecision", { id: qC.id, decision: "accepted", note: "موافق" }, token);
    const gmC = await call("gmDecision", { id: qC.id, decision: "approved", reason: "" }, gmToken);
    if (gmC.status !== 200) throw new Error("gm seed C failed: " + errOf(gmC));
    // د: بلا عروض (قائمة الإنشاء).
    const pD = await mkProject("مشروع المسبار د — بلا عروض");
    // و: مسند مسودة (ترتيب الأزرار).
    const pF = await mkProject("مشروع المسبار و — مسند مسودة");
    const qF = await mkQuotation(pF.id, "assigned", [{ itemId, name: "مادة المسبار", unit: "حبة", qty: 1, unitPrice: 1000 }]);
    const serials = { A: qA.serial, B: qB.serial, C: qC.serial, F: qF.serial };
    console.log("seed serials:", JSON.stringify(serials));

    // ---------- Chrome عبر CDP ----------
    const userDataDir = "/tmp/chrome-probe-001005-r02-c-regress";
    fs.rmSync(userDataDir, { recursive: true, force: true });
    chrome = spawn(CHROME, [
      "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--lang=ar",
      `--remote-debugging-port=${DEBUG_PORT}`, "--user-data-dir=" + userDataDir,
      "--window-size=390,844", "about:blank",
    ], { stdio: "ignore" });
    const version = await getJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
    const targets = await getJson(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
    const page = targets.find((t) => t.type === "page");
    const WebSocket = require("ws");
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && send.pending.has(msg.id)) {
        const { resolve, reject } = send.pending.get(msg.id);
        send.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error))); else resolve(msg.result);
      }
    };
    const evalJs = async (expr) => {
      const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error("JS error: " + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    const shot = async (name) => {
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(SHOTS, name + ".png"), Buffer.from(r.data, "base64"));
    };
    const overflow = async () => await evalJs(`({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })`);
    const hasText = async (t) => await evalJs(`document.body.innerText.includes(${JSON.stringify(t)})`);
    const clickText = async (t) => await evalJs(`(() => {
      const els = [...document.querySelectorAll('button, a')];
      const el = els.find(e => e.offsetParent !== null && e.textContent.trim().includes(${JSON.stringify(t)}));
      if (!el) return 'NOT-FOUND';
      el.click(); return 'OK';
    })()`);
    const goScreen = async (label) => {
      await evalJs(`(() => { const b = [...document.querySelectorAll('button')].find(e => e.getAttribute('aria-label') === 'فتح القائمة'); if (b) b.click(); return 1; })()`);
      await sleep(500);
      const r = await clickText(label);
      if (r !== "OK") throw new Error("nav not found: " + label);
      await sleep(1200);
    };
    const setSelect = async (ariaLabel, value) => await evalJs(`(() => {
      const el = document.querySelector('select[aria-label=${JSON.stringify(ariaLabel)}]');
      if (!el) return 'NO-SELECT';
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
      setter.call(el, String(${JSON.stringify(value)}));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return 'OK';
    })()`);

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send("Page.navigate", { url: BASE + "/" });
    await sleep(2500);
    await evalJs(`localStorage.setItem('mshry-projects-token', ${JSON.stringify(token)}); location.reload();`);
    await sleep(3000);
    check("التطبيق يعمل بعد الدخول (لوحة المتابعة ظاهرة)", await hasText("خط سير المشاريع"));

    // ---------- ق-م05: نموذج العميل ----------
    await goScreen("العملاء");
    let ov = await overflow();
    check("العملاء 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("01-clients-390");
    await clickText("عميل جديد");
    await sleep(1000);
    check("نموذج العميل: النص الحرفي لق-م05 ظاهر", await hasText("يُمنح تلقائياً عند الحفظ — متسلسل تلقائياً ولا يتكرر"));
    const numReadOnly = await evalJs(`(() => {
      const spans = [...document.querySelectorAll('span')];
      const label = spans.find(s => s.textContent.trim() === 'رقم العميل *');
      if (!label) return 'NO-LABEL';
      const box = label.parentElement;
      const hasInput = !!box.querySelector('input');
      const boxText = box.innerText;
      return JSON.stringify({ hasInput, boxText });
    })()`);
    const numInfo = JSON.parse(numReadOnly);
    check("نموذج العميل: الرقم عرض فقط (بلا input في خانته)", numInfo.hasInput === false && numInfo.boxText.includes("يُمنح تلقائياً عند الحفظ"), numReadOnly);
    await clickText("يوجد فروع");
    await sleep(800);
    check("وضع «يوجد فروع»: النص الحرفي ما زال ظاهراً", await hasText("يُمنح تلقائياً عند الحفظ — متسلسل تلقائياً ولا يتكرر"));
    await shot("02-client-form-branches-390");
    await clickText("لا يوجد فروع");
    await sleep(800);
    check("وضع «لا يوجد فروع»: النص الحرفي ما زال ظاهراً + عنوان العميل", (await hasText("يُمنح تلقائياً عند الحفظ — متسلسل تلقائياً ولا يتكرر")) && (await hasText("عنوان العميل")));
    ov = await overflow();
    check("نموذج العميل 390px: بلا فيض أفقي في الوضعين", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("03-client-form-no-branches-390");
    await clickText("إغلاق");
    await sleep(600);

    // ---------- د-25 + ق-013: شاشة عروض الأسعار ----------
    await goScreen("عروض الأسعار");
    ov = await overflow();
    check("عروض الأسعار 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    check("رسالة الحجب بصياغة د-25 حرفياً (مشروع ج له مسند حي)", await hasText("المشروع الذي قَبِل عرض السعر لا يُعمل له إلا عرض مسند واحد"));
    check("الصفحة بلا «لا يُعمَّد» في أي موضع", !(await hasText("لا يُعمَّد")));
    // قائمة الإنشاء: مشروع د (بلا عروض) في القائمة؛ مشروع ج محجوب.
    const projectsInSelect = await evalJs(`(() => {
      const el = document.querySelector('select[aria-label="اختر مشروعًا مقبولة معاينته"]');
      if (!el) return 'NO-SELECT';
      return [...el.options].map(o => o.textContent.trim()).join(' | ');
    })()`);
    // خيارات القائمة نصها «رقم المشروع — اسم العميل»؛ فنطابق بالأرقام.
    check("قائمة الإنشاء تضم مشروع د (بلا عروض)", typeof projectsInSelect === "string" && projectsInSelect.includes(pD.serial), projectsInSelect);
    check("قائمة الإنشاء تحجب مشروع ج (له مسند حي)", typeof projectsInSelect === "string" && !projectsInSelect.includes(pC.serial), projectsInSelect);
    // مشروع أ له مبدئي فقط — يبقى في القائمة لمسنده الوحيد (د-25).
    check("قائمة الإنشاء تضم مشروع أ (مبدئي فقط لا يحجب المسند)", typeof projectsInSelect === "string" && projectsInSelect.includes(pA.serial), projectsInSelect);
    check("قائمة الإنشاء تحجب مشروع و (له مسند مسودة حي)", typeof projectsInSelect === "string" && !projectsInSelect.includes(pF.serial), projectsInSelect);
    await setSelect("اختر مشروعًا مقبولة معاينته", pD.id);
    await sleep(600);
    await clickText("عرض سعر جديد");
    await sleep(800);
    check("قائمة نوع العرض: وصف المبدئي الجديد ظاهر", await hasText("يُعمَّد في شاشة التعميد ليبدأ صرف المواد"));
    check("قائمة نوع العرض: وصف المبدئي بلا «لا يُعمَّد»", !(await hasText("لا يُعمَّد")));
    await shot("04-quotation-kind-menu-390");
    await clickText("عرض سعر جديد");
    await sleep(500);
    // ترتيب الأزرار في بطاقة المسودة (مشروع و).
    const btnOrder = await evalJs(`(() => {
      const arts = [...document.querySelectorAll('article')];
      const card = arts.find(a => a.innerText.includes(${JSON.stringify(serials.F)}));
      if (!card) return 'NO-CARD';
      const t = card.innerText;
      return JSON.stringify({ send: t.indexOf('ارسل للعميل'), reply: t.indexOf('تسجيل رد العميل') });
    })()`);
    const bo = JSON.parse(btnOrder);
    check("بطاقة المسودة: «ارسل للعميل» قبل «تسجيل رد العميل» بلا تغيير", bo.send !== -1 && bo.reply !== -1 && bo.send < bo.reply, btnOrder);

    // ---------- ق-013: شاشة التعميد ----------
    await goScreen("التعميد");
    ov = await overflow();
    check("التعميد 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    const awardPending = await evalJs(`(() => {
      const arts = [...document.querySelectorAll('article')];
      const card = arts.find(a => a.innerText.includes(${JSON.stringify(serials.A)}));
      if (!card) return 'NO-CARD';
      const t = card.innerText;
      return JSON.stringify({ badge: t.includes('مبدئي'), approve: t.includes('اعتماد وتعميد إلكتروني'), reject: t.includes('رفض'), oldMsg: t.includes('لا يُعمَّد') });
    })()`);
    const ap = JSON.parse(awardPending);
    check("التعميد: المبدئي المقبول بشارة «مبدئي» واضحة", ap.badge === true, awardPending);
    check("التعميد: المبدئي المقبول له زرا اعتماد ورفض (لا نص رفض)", ap.approve === true && ap.reject === true && ap.oldMsg === false, awardPending);
    check("التعميد: «قرارات سابقة» تعرض المبدئي المعمَّد «معتمد» + شارة", (await hasText("معتمد، حُوِّل تلقائياً إلى إدارة الحسابات لبدء صرف المواد")) && (await hasText(serials.B)));
    await shot("05-award-390");
    // اعتماد حي للمبدئي أ من الواجهة نفسها.
    const approveClick = await evalJs(`(() => {
      const arts = [...document.querySelectorAll('article')];
      const card = arts.find(a => a.innerText.includes(${JSON.stringify(serials.A)}));
      if (!card) return 'NO-CARD';
      const btn = [...card.querySelectorAll('button')].find(b => b.textContent.includes('اعتماد وتعميد إلكتروني'));
      if (!btn) return 'NO-BTN';
      btn.click(); return 'OK';
    })()`);
    check("الضغط على «اعتماد وتعميد إلكتروني» للمبدئي من الواجهة", approveClick === "OK", approveClick);
    await sleep(1500);
    const noticeText = await evalJs(`document.body.innerText`);
    check("رسالة التحويل (د-23) للمبدئي: صرف مواد بلا عقود وبلا فاتورة", noticeText.includes("تم تعميد عرض السعر") && noticeText.includes("حُوِّل تلقائياً إلى إدارة الحسابات لبدء صرف المواد") && !noticeText.includes("وتجهيز العقود"), "notice mismatch");
    await shot("06-award-approved-preliminary-390");

    // ---------- ق-013: صرف المواد يرى المبدئي المعمَّد ----------
    await goScreen("صرف المواد");
    ov = await overflow();
    check("صرف المواد 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    const disbRow = await evalJs(`(() => {
      const arts = [...document.querySelectorAll('article')];
      const card = arts.find(a => a.innerText.includes(${JSON.stringify(serials.B)}));
      if (!card) return 'NO-CARD';
      return JSON.stringify({ badge: card.innerText.includes('مبدئي'), hasQty: card.innerText.includes('تقدم الصرف') });
    })()`);
    const dr = JSON.parse(disbRow);
    check("صرف المواد: المبدئي المعمَّد ظاهر بشارة «مبدئي» وتقدم الصرف", dr.badge === true && dr.hasQty === true, disbRow);
    await shot("07-disbursement-390");

    // ---------- ق-013: الاعتماد المالي لا يعرض المبدئي ----------
    await goScreen("الاعتماد المالي والمديونيات");
    ov = await overflow();
    check("الاعتماد المالي 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    check("الاعتماد المالي: تنبيه استثناء المبدئي ظاهر", await hasText("العروض المبدئية المعمّدة لا تظهر هنا"));
    const finText = await evalJs(`document.body.innerText`);
    check("الاعتماد المالي: المسند المعمَّد ظاهر", finText.includes(serials.C));
    check("الاعتماد المالي: المبدئي المعمَّد غير ظاهر", !finText.includes(serials.B));
    await shot("08-finance-390");

    // ---------- ق-013: تجهيز العقد لا يعرض المبدئي ----------
    await goScreen("العقود");
    await clickText("تجهيز عقد");
    await sleep(1000);
    const contractOpts = await evalJs(`(() => {
      const sels = [...document.querySelectorAll('select')];
      const sel = sels.find(s => s.getAttribute('aria-label') === 'عرض السعر');
      if (!sel) return 'NO-SELECT';
      return [...sel.options].map(o => o.textContent.trim()).join(' | ');
    })()`);
    check("تجهيز عقد: القائمة تضم المسند المعمَّد فقط", typeof contractOpts === "string" && contractOpts.includes(serials.C) && !contractOpts.includes(serials.B), contractOpts);
    check("تجهيز عقد: تنبيه استثناء المبدئي ظاهر", await hasText("العروض المبدئية المعمّدة لا تظهر هنا"));
    ov = await overflow();
    check("تجهيز عقد 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("09-contract-modal-390");
  } finally {
    try { if (ws) ws.close(); } catch { /* ignore */ }
    try { if (chrome) chrome.kill("SIGKILL"); } catch { /* ignore */ }
    server.close();
    if (global.__pgPool) await global.__pgPool.end();
  }

  console.log(`\n==== probe-mobile-001005-rev-team-c: ${pass} passed, ${fail} failed ====`);
  console.log("shots: tests/shots-001005-r02-c-regress/");
  if (fail > 0) process.exit(1);
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(2);
});
