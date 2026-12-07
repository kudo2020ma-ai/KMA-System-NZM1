// مسبار جوال 390px — v001.005 Team C — الجولة اللاحقة R02.
// يفحص شاشة «مرتجع المواد» بعد صياغة R02 (م-ر02 = مسار المرتجع ق-ر09):
//   - المقدمة تذكر المسارين (مسند قيمة + مبدئي كمية) بلا عبارة قديمة متناقضة.
//   - قسم «مرتجع كمية (بلا قيد قيمة)» للمبدئي المعمَّد بشارة «مبدئي» ونموذج
//     بعنوانه وتوضيحه القصير وزر «تسجيل مرتجع الكمية».
//   - مرتجع المسند بصياغته القائمة بلا تغيير (نافذة «إرجاع مادة» وزر
//     «تسجيل المرتجع»).
// Chrome headless عبر CDP على عرض 390px، خادم محلي فقط، قاعدة محلية
// معزولة جديدة mrg_test_001005_r02_merge_c_probe — لا Neon حية. الدخول بحسابي
// اختبار (admintest + gmtest) عبر SQL — لا دخول 1/1.
// ملاحظة النطاق: الإجراء createPreliminaryReturn ينفذه الفريق A في شجرة
// الدمج؛ المسبار يفحص العرض والتخطيط فقط ولا يرسل النموذج.
// الاستخدام:
//   MRG_LOCAL_PG=1 POSTGRES_URL=<redacted> JWT_SECRET=<random>
//     node tests/probe-mobile-001005-r02-team-c.js
// اللقطات: tests/shots-001005-r02-c/*.png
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
const PORT = 8948;
const BASE = `http://127.0.0.1:${PORT}`;
const DB_NAME = "mrg_test_001005_r02_merge_c_probe";
const SHOTS = path.join(__dirname, "shots-001005-r02-c");
const CHROME = "/home/hatch/.cache/puppeteer/chrome/linux-158.0.8127.91/chrome-linux64/chrome";
const DEBUG_PORT = 9227;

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
    body: JSON.stringify({ action, args: body, actionCallId: "probe-001005-r02-c" }),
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

    const c1 = await call("createClient", { name: "عميل المسبار R02", clientType: "شركة", phone: "0551111111", city: "مكة المكرمة", district: "العزيزية", street: "شارع عبدالله خياط" }, token);
    const clientId = c1.data.id;
    const b1 = await call("createBranch", { clientId, name: "فرع المسبار R02", phone: "0552222222", city: "جدة", district: "حي الروضة", street: "شارع الأمير سلطان" }, token);
    const branchId = b1.data.id;
    const it = await call("createItem", { name: "مادة المسبار R02", unit: "حبة", salePrice: 1000, costPrice: 800, stock: 20 }, token);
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
    // أ: مبدئي معمَّد منصرف (مرتجع الكمية).
    const pA = await mkProject("مشروع المسبار أ — مبدئي معمَّد منصرف");
    const qA = await mkQuotation(pA.id, "preliminary", [{ itemId, name: "مادة المسبار R02", unit: "حبة", qty: 2, unitPrice: 1000 }]);
    await call("sendQuotation", { id: qA.id }, token);
    await call("clientDecision", { id: qA.id, decision: "accepted", note: "موافق" }, token);
    const gmA = await call("gmDecision", { id: qA.id, decision: "approved", reason: "" }, gmToken);
    if (gmA.status !== 200) throw new Error("gm seed A failed: " + errOf(gmA));
    const qARow = (await call("listQuotations", {}, token)).data.quotations.find((x) => x.serial === qA.serial);
    const disbA = await call("disburse", { quotationId: qA.id, quotationItemId: qARow.items[0].id, qty: 2 }, token);
    if (disbA.status !== 200) throw new Error("disburse seed A failed: " + errOf(disbA));
    // ب: مسند معتمد مالياً منصرف (مرتجع القيمة — الصياغة القائمة).
    const pB = await mkProject("مشروع المسبار ب — مسند معتمد مالياً");
    const qB = await mkQuotation(pB.id, "assigned", [{ itemId, name: "مادة المسبار R02", unit: "حبة", qty: 1, unitPrice: 1000 }]);
    await call("sendQuotation", { id: qB.id }, token);
    await call("clientDecision", { id: qB.id, decision: "accepted", note: "موافق" }, token);
    const gmB = await call("gmDecision", { id: qB.id, decision: "approved", reason: "" }, gmToken);
    if (gmB.status !== 200) throw new Error("gm seed B failed: " + errOf(gmB));
    const qBRow = (await call("listQuotations", {}, token)).data.quotations.find((x) => x.serial === qB.serial);
    await call("disburse", { quotationId: qB.id, quotationItemId: qBRow.items[0].id, qty: 1 }, token);
    const finB = await call("approveFinancial", { quotationId: qB.id }, token);
    if (finB.status !== 200) throw new Error("finance seed B failed: " + errOf(finB));
    const serials = { A: qA.serial, B: qB.serial };
    console.log("seed serials:", JSON.stringify(serials));

    // ---------- Chrome عبر CDP ----------
    const userDataDir = "/tmp/chrome-probe-001005-r02-c";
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
    const waitText = async (t, tries = 20) => {
      for (let i = 0; i < tries; i++) {
        if (await hasText(t)) return true;
        await sleep(500);
      }
      return false;
    };
    // نص النافذة المنبثقة وحدها (لا نص الصفحة خلفها).
    const modalText = async () => await evalJs(`(() => {
      const m = document.querySelector('.fixed.inset-0.z-40');
      return m ? m.innerText : 'NO-MODAL';
    })()`);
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
    const clickReturnInCard = async (serial) => await evalJs(`(() => {
      const arts = [...document.querySelectorAll('article')];
      const card = arts.find(a => a.innerText.includes(${JSON.stringify(serial)}));
      if (!card) return 'NO-CARD';
      const btn = [...card.querySelectorAll('button')].find(b => b.textContent.trim().includes('إرجاع'));
      if (!btn) return 'NO-BTN';
      btn.click(); return 'OK';
    })()`);

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send("Page.navigate", { url: BASE + "/" });
    await sleep(2500);
    await evalJs(`localStorage.setItem('mshry-projects-token', ${JSON.stringify(token)}); location.reload();`);
    await sleep(3000);
    check("التطبيق يعمل بعد الدخول (لوحة المتابعة ظاهرة)", await waitText("خط سير المشاريع"));

    // ---------- R02: شاشة مرتجع المواد ----------
    await goScreen("مرتجع المواد");
    let ov = await overflow();
    check("مرتجع المواد 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("01-returns-390");
    check("المقدمة تذكر مسار المسند (قيمة تُخصم من المديونية)", await hasText("للعرض المسند المعتمد ماليًا: تُخصم قيمة المرتجع من مديونية العميل"));
    check("المقدمة تذكر مسار المبدئي (مرتجع كمية فقط)", await hasText("وللعرض المبدئي المعمَّد: مرتجع كمية فقط"));
    check("الصفحة بلا العبارة القديمة المتناقضة", !(await hasText("المرتجع للعروض المعتمدة ماليًا فقط")));
    check("قسم المبدئي: العنوان «مرتجع كمية (بلا قيد قيمة)» ظاهر", await hasText("مرتجع كمية (بلا قيد قيمة)"));
    check("قسم المبدئي: التوضيح «يعيد المخزون فقط» ظاهر", await hasText("يعيد المخزون فقط"));
    const prelimCard = await evalJs(`(() => {
      const arts = [...document.querySelectorAll('article')];
      const card = arts.find(a => a.innerText.includes(${JSON.stringify(serials.A)}));
      if (!card) return 'NO-CARD';
      const t = card.innerText;
      return JSON.stringify({ badge: t.includes('مبدئي'), qty: t.includes('منصرف 2') && t.includes('قابل للإرجاع 2'), btn: [...card.querySelectorAll('button')].some(b => b.textContent.includes('إرجاع')) });
    })()`);
    const pc = JSON.parse(prelimCard);
    check("بطاقة المبدئي: شارة «مبدئي» ظاهرة", pc.badge === true, prelimCard);
    check("بطاقة المبدئي: منصرف 2 — قابل للإرجاع 2", pc.qty === true, prelimCard);
    check("بطاقة المبدئي: زر «إرجاع» موجود", pc.btn === true, prelimCard);
    const asgCard = await evalJs(`(() => {
      const arts = [...document.querySelectorAll('article')];
      const card = arts.find(a => a.innerText.includes(${JSON.stringify(serials.B)}));
      if (!card) return 'NO-CARD';
      const t = card.innerText;
      return JSON.stringify({ total: t.includes('الإجمالي'), btn: [...card.querySelectorAll('button')].some(b => b.textContent.includes('إرجاع')) });
    })()`);
    const ac = JSON.parse(asgCard);
    check("بطاقة المسند: ظاهرة بالإجمالي وزر إرجاع (الصياغة القائمة)", ac.total === true && ac.btn === true, asgCard);

    // ---------- R02: نموذج مرتجع الكمية ----------
    const openPrelim = await clickReturnInCard(serials.A);
    check("فتح نموذج مرتجع الكمية من بطاقة المبدئي", openPrelim === "OK", openPrelim);
    await sleep(1000);
    const prelimModal = await modalText();
    check("النافذة: العنوان «مرتجع كمية (بلا قيد قيمة) — عرض»", prelimModal.includes(`مرتجع كمية (بلا قيد قيمة) — عرض ${serials.A}`), prelimModal.slice(0, 200));
    check("النافذة: التوضيح «يعيد المخزون فقط — بلا قيد قيمة وبلا فاتورة»", prelimModal.includes("يعيد المخزون فقط — بلا قيد قيمة وبلا فاتورة"), prelimModal.slice(0, 200));
    check("النافذة: زر «تسجيل مرتجع الكمية» ظاهر", prelimModal.includes("تسجيل مرتجع الكمية"), prelimModal.slice(0, 200));
    check("النافذة: حقلا الكمية والملاحظة ظاهران", prelimModal.includes("الكمية المرجعة") && prelimModal.includes("ملاحظة"), prelimModal.slice(0, 200));
    ov = await overflow();
    check("نموذج مرتجع الكمية 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("02-preliminary-return-modal-390");
    await clickText("إلغاء");
    await sleep(600);

    // ---------- R02: نموذج مرتجع المسند بلا تغيير ----------
    const openAsg = await clickReturnInCard(serials.B);
    check("فتح نموذج مرتجع المسند من بطاقته", openAsg === "OK", openAsg);
    await sleep(1000);
    const asgModal = await modalText();
    check("نافذة المسند: العنوان القائم «إرجاع مادة — عرض»", asgModal.includes(`إرجاع مادة — عرض ${serials.B}`), asgModal.slice(0, 200));
    check("نافذة المسند: زر «تسجيل المرتجع» القائم", asgModal.includes("تسجيل المرتجع"), asgModal.slice(0, 200));
    check("نافذة المسند: بلا عبارة «بلا قيد قيمة» (مرتجع قيمة)", !asgModal.includes("بلا قيد قيمة"), asgModal.slice(0, 200));
    ov = await overflow();
    check("نموذج مرتجع المسند 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("03-assigned-return-modal-390");
  } finally {
    try { if (ws) ws.close(); } catch { /* ignore */ }
    try { if (chrome) chrome.kill("SIGKILL"); } catch { /* ignore */ }
    server.close();
    if (global.__pgPool) await global.__pgPool.end();
  }

  console.log(`\n==== probe-mobile-001005-r02-team-c: ${pass} passed, ${fail} failed ====`);
  console.log("shots: tests/shots-001005-r02-c/");
  if (fail > 0) process.exit(1);
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(2);
});
