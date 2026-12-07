// مسبار جوال 390px — v001.005 Team C — Chrome headless عبر CDP.
// يفحص الشاشات المعدلة (العملاء، الفروع/الشجرة، عروض الأسعار، التعميد،
// المشاريع المقيّدة) على عرض 390px: نصوص، ترتيب أزرار، وبلا فيض أفقي.
// قاعدة محلية معزولة mrg_test_001005_merge_c — لا تمس الحية. الدخول بحساب
// اختبار إداري (admintest) عبر SQL — لا دخول 1/1.
// الاستخدام:
//   MRG_LOCAL_PG=1 POSTGRES_URL=postgres://mrgtest5:<pw>@127.0.0.1:5432/mrg_test_001005_merge_c \
//     JWT_SECRET=<random> node tests/probe-mobile-001005-team-c.js
const crypto = require("node:crypto");
const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

if (!process.env.POSTGRES_URL) { console.error("POSTGRES_URL is required (local test DB only)"); process.exit(2); }
if (!process.env.JWT_SECRET) { console.error("JWT_SECRET is required (random per run)"); process.exit(2); }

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
const PORT = 8935;
const BASE = `http://127.0.0.1:${PORT}`;
const DB_NAME = "mrg_test_001005_merge_c";
const SHOTS = path.join(ROOT, "browser-shots-001005-c");
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? " — " + detail : ""}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url) {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); } catch { /* retry */ }
    await sleep(200);
  }
  throw new Error("cannot reach " + url);
}
async function call(action, args, token) {
  const body = { ...(args || {}), ...(token ? { token } : {}) };
  const res = await fetch(`${BASE}/api/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ action, args: body, actionCallId: "probe-001005-c" }),
  });
  const parsed = await res.json().catch(() => ({}));
  return { status: res.status, ...parsed };
}
const errOf = (r) => (r.error && r.error.message) || JSON.stringify(r.data || r).slice(0, 200);

const ALL_PERMS = ["dashboard", "projects", "clients", "reps", "my_tasks", "quotations", "approval", "disbursement", "returns", "contracts", "contract_template_edit", "visits", "visit_survey", "finance_approval", "accounts", "reports", "items", "audit", "users", "hr", "notifications", "settings"];

async function main() {
  // ---------- قاعدة جديدة + خادم ----------
  const url = process.env.POSTGRES_URL;
  const adminUrl = url.replace(/\/[^/]*$/, "/postgres");
  let r = spawnSync("psql", [adminUrl, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP DATABASE IF EXISTS ${DB_NAME}`, "-c", `CREATE DATABASE ${DB_NAME}`], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("recreate DB failed: " + (r.stderr || r.stdout));
  r = spawnSync("psql", [url, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(ROOT, "schema.sql")], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("schema.sql failed: " + (r.stderr || r.stdout));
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
    const testPw = crypto.randomBytes(12).toString("hex");
    await db.query(
      `INSERT INTO mrg_users (username, password_hash, full_name, role, phone, permissions, active, rev)
       VALUES ($1, $2, $3, 'admin', '', $4, TRUE, 1)`,
      ["admintest", hashPassword(testPw), "مدير الاختبار", JSON.stringify(ALL_PERMS)],
    );
    const login = await call("login", { username: "admintest", password: testPw });
    const token = login.data && login.data.token;
    if (!token) throw new Error("no token: " + errOf(login));
    const c1 = await call("createClient", {
      name: "شركة الجوال التجارية", clientType: "شركة", phone: "0501112222",
      crNumber: "4030000111", taxNumber: "300111222200003",
      city: "مكة المكرمة", district: "العزيزية", street: "شارع عبدالله خياط",
      buildingNumber: "12", subNumber: "3", postalCode: "21955",
      locationUrl: "https://maps.app.goo.gl/test-mobile-1",
    }, token);
    const client1 = c1.data.id;
    const b1 = await call("createBranch", {
      clientId: client1, name: "فرع الجوال", phone: "0559998888",
      locationUrl: "https://maps.app.goo.gl/test-mobile-branch",
      city: "جدة", district: "حي الروضة", street: "شارع الأمير سلطان", buildingNumber: "5",
    }, token);
    const branch1 = b1.data.id;
    const p1 = await call("createProject", { clientId: client1, description: "مشروع جوال" }, token);
    const project1 = (await call("listProjects", {}, token)).data.projects.find((p) => p.id === p1.data.id);
    await call("setNoAssignment", { projectId: project1.id, noAssignment: true }, token);
    const qDraft = await call("createQuotation", {
      projectId: project1.id, kind: "assigned", branchId: branch1,
      items: [{ itemId: null, name: "كاميرا", unit: "حبة", qty: 2, unitPrice: 250 }],
    }, token);
    const p2 = await call("createProject", { clientId: client1, description: "مشروع مرسل" }, token);
    const project2 = (await call("listProjects", {}, token)).data.projects.find((p) => p.id === p2.data.id);
    await call("setNoAssignment", { projectId: project2.id, noAssignment: true }, token);
    const qSent = await call("createQuotation", {
      projectId: project2.id, kind: "assigned",
      items: [{ itemId: null, name: "كابل", unit: "متر", qty: 10, unitPrice: 5 }],
    }, token);
    await call("sendQuotation", { id: qSent.data.id }, token);
    // دورة تعميد كاملة للعرض المسودة حتى يظهر في «قرارات سابقة» بالتعميد.
    await call("sendQuotation", { id: qDraft.data.id }, token);
    await call("clientDecision", { id: qDraft.data.id, decision: "accepted", note: "" }, token);
    const gmOk = await call("gmDecision", { id: qDraft.data.id, decision: "approved", reason: "" }, token);
    if (gmOk.status !== 200) throw new Error("gm seed failed: " + errOf(gmOk));

    // ---------- Chrome عبر CDP ----------
    const userDataDir = "/tmp/chrome-probe-001005-c";
    fs.rmSync(userDataDir, { recursive: true, force: true });
    chrome = spawn("/home/hatch/.cache/puppeteer/chrome/linux-158.0.8127.91/chrome-linux64/chrome", [
      "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--lang=ar",
      "--remote-debugging-port=9222", "--user-data-dir=" + userDataDir,
      "--window-size=390,844", "about:blank",
    ], { stdio: "ignore" });
    const version = await getJson("http://127.0.0.1:9222/json/version");
    const targets = await getJson("http://127.0.0.1:9222/json/list");
    const page = targets.find((t) => t.type === "page");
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

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send("Page.navigate", { url: BASE + "/" });
    await sleep(2500);
    await evalJs(`localStorage.setItem('mshry-projects-token', ${JSON.stringify(token)}); location.reload();`);
    await sleep(3000);
    check("التطبيق يعمل بعد الدخول (لوحة المتابعة ظاهرة)", await hasText("خط سير المشاريع"));

    // ---------- العملاء ----------
    await goScreen("العملاء");
    check("قائمة العملاء: زر «الفروع» (الشجرة) بجانب «كشف حساب»", (await hasText("الفروع")) && (await hasText("كشف حساب")));
    let ov = await overflow();
    check("العملاء 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("01-clients-390");
    // شجرة الفروع.
    if ((await clickText("الفروع")) !== "OK") throw new Error("tree button not found");
    await sleep(1000);
    check("شجرة الفروع تفتح بعنوانها", await hasText("شجرة الفروع"));
    check("الشجرة تعرض الفرع وعنوانه", (await hasText("فرع الجوال")) && (await hasText("حي الروضة")));
    check("الشجرة تعرض الضريبي/السجل الموروثين", await hasText("300111222200003"));
    ov = await overflow();
    check("شجرة الفروع 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("02-branch-tree-390");
    await clickText("إغلاق");
    await sleep(600);
    // نموذج عميل جديد: 4 خانات + زران.
    await clickText("عميل جديد");
    await sleep(1000);
    check("نموذج العميل: الخانات الأربع فقط ظاهرة", (await hasText("اسم العميل")) && (await hasText("رقم العميل")) && (await hasText("السجل التجاري")) && (await hasText("الرقم الضريبي")));
    check("نموذج العميل: بلا حقول قديمة (نوع العميل/البريد)", !(await hasText("نوع العميل")) && !(await hasText("البريد الإلكتروني")));
    check("نموذج العميل: زرا «يوجد فروع» / «لا يوجد فروع»", (await hasText("يوجد فروع")) && (await hasText("لا يوجد فروع")));
    await shot("03-client-form-390");
    // لا يوجد فروع → خانات العنوان بالترتيب.
    await clickText("لا يوجد فروع");
    await sleep(800);
    const order = await evalJs(`(() => {
      const labels = [...document.querySelectorAll('label, span')].map(e => e.textContent.trim());
      const idx = (t) => labels.findIndex(x => x === t);
      return { city: idx('المدينة'), district: idx('الحي'), street: idx('الشارع'), bld: idx('رقم المبنى'), sub: idx('الرقم الفرعي'), post: idx('رمز البريد'), map: idx('رابط موقع العميل (انسخ الرابط من الخريطة والصقه هنا)') };
    })()`);
    check("ترتيب خانات العنوان: مدينة → حي → شارع → مبنى → فرعي → بريد → رابط", order.city >= 0 && order.city < order.district && order.district < order.street && order.street < order.bld && order.bld < order.sub && order.sub < order.post && order.post < order.map, JSON.stringify(order));
    ov = await overflow();
    check("نموذج بلا فروع 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("04-client-form-no-branch-390");
    await clickText("إلغاء");
    await sleep(600);
    // تعديل العميل القائم (له فروع) → رابط المقر الرئيسي + QR يظهران.
    const editOk = await evalJs(`(() => {
      const btns = [...document.querySelectorAll('button')].filter(e => e.offsetParent !== null && e.textContent.trim() === 'تعديل');
      if (!btns[0]) return 'NOT-FOUND';
      btns[0].click(); return 'OK';
    })()`);
    if (editOk !== "OK") throw new Error("edit button not found");
    await sleep(2500);
    check("تعديل عميل له فروع يعرض رابط المقر الرئيسي", await hasText("رابط موقع المقر الرئيسي"));
    const qrShown = await evalJs(`!!(document.querySelector('svg[aria-label="باركود موقع العميل"]') || document.querySelector('img[alt="باركود موقع العميل"]'))`);
    check("باركود QR مولّد من رابط المقر ويظهر في النموذج", qrShown === true, "qr svg/img missing");
    check("زرا طباعة الباركود وفتح الخريطة ظاهران", (await hasText("طباعة الباركود")) && ((await hasText("فتح الموقع في الخرائط")) || (await hasText("فتح الخريطة"))));
    ov = await overflow();
    check("نموذج التعديل + QR 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("05-client-form-qr-390");
    // التبديل إلى «يوجد فروع» → القائمة المنسدلة.
    await clickText("يوجد فروع");
    await sleep(1200);
    const branchSelect = await evalJs(`!!document.querySelector('select[aria-label="قائمة الفروع"]')`);
    check("قائمة منسدلة للفروع تظهر عند «يوجد فروع»", branchSelect === true);
    await evalJs(`(() => {
      const s = document.querySelector('select[aria-label="قائمة الفروع"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
      setter.call(s, ${JSON.stringify(String(branch1))});
      s.dispatchEvent(new Event('change', { bubbles: true }));
      return 1;
    })()`);
    await sleep(1200);
    check("اختيار فرع يفتح خاناته (جوال + رابط)", (await hasText("رقم الجوال")) && (await hasText("رابط موقع الفرع")));
    check("الفرع يعرض الضريبي/السجل للقراءة فقط بلا حقل إدخال لهما", await hasText("الرقم الضريبي (من العميل — للقراءة فقط)"));
    const qrBranch = await evalJs(`!!(document.querySelector('svg[aria-label="باركود موقع العميل"]') || document.querySelector('img[alt="باركود موقع العميل"]'))`);
    check("باركود QR للفرع يظهر", qrBranch === true);
    ov = await overflow();
    check("نموذج الفرع 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("06-branch-form-390");
    await clickText("إلغاء");
    await sleep(400);
    await evalJs(`(() => { const b = [...document.querySelectorAll('button')].find(e => e.getAttribute('aria-label') === 'إغلاق'); if (b) b.click(); return 1; })()`);
    await sleep(600);

    // ---------- عروض الأسعار: ترتيب الأزرار + المراجعة الفارغة ----------
    await goScreen("عروض الأسعار");
    const orderBtns = await evalJs(`(() => {
      const articles = [...document.querySelectorAll('article')].map(a => [...a.querySelectorAll('button')].map(b => b.textContent.trim()));
      const checks = articles.map(btns => {
        const send = btns.findIndex(t => t.includes('ارسل للعميل') || t.includes('أُرسل للعميل'));
        const reply = btns.findIndex(t => t.includes('تسجيل رد العميل'));
        return { send, reply, ok: send < 0 || reply < 0 || send < reply, btns: btns.slice(0, 8) };
      });
      return checks;
    })()`);
    check("ترتيب الأزرار داخل كل بطاقة: «ارسل للعميل» قبل «تسجيل رد العميل»", orderBtns.length > 0 && orderBtns.every((c) => c.ok), JSON.stringify(orderBtns));
    ov = await overflow();
    check("عروض الأسعار 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("07-quotations-390");
    await clickText("إصدار مراجعة جديدة");
    await sleep(800);
    check("تأكيد المراجعة يوضح أنها فارغة وتُدخل يدوياً", (await hasText("فارغة تماماً")) && (await hasText("تُدخل البيانات يدوياً")));
    ov = await overflow();
    check("تأكيد المراجعة 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("08-revision-confirm-390");
    await clickText("إلغاء");
    await sleep(500);

    // ---------- التعميد ----------
    await goScreen("التعميد");
    check("شاشة التعميد: قسم «قرارات سابقة» يوضح بيانات العروض المعتمدة", await hasText("قرارات سابقة"));
    check("العرض المعتمد يظهر ببيان التحويل التلقائي للحسابات", await hasText("حُوِّل تلقائياً إلى إدارة الحسابات"));
    ov = await overflow();
    check("التعميد 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("09-approval-390");

    // ---------- إدارة المشاريع: القفل ----------
    await goScreen("إدارة المشاريع");
    check("المشروع المقيّد يحمل شارة «مقيّد — له عرض سعر»", await hasText("مقيّد — له عرض سعر"));
    check("رسالة القفل ظاهرة للمستخدم", await hasText("صدر له عرض سعر، ولا يقبل أي تعديل"));
    const editDisabled = await evalJs(`(() => {
      const cards = [...document.querySelectorAll('article')];
      const card = cards.find(c => c.innerText.includes('مقيّد'));
      if (!card) return 'NO-CARD';
      const b = [...card.querySelectorAll('button')].find(x => x.textContent.trim() === 'تعديل');
      return b ? (b.disabled ? 'DISABLED' : 'ENABLED') : 'NO-BTN';
    })()`);
    check("زر «تعديل» معطّل على المشروع المقيّد", editDisabled === "DISABLED", editDisabled);
    ov = await overflow();
    check("إدارة المشاريع 390px: بلا فيض أفقي", ov.sw <= ov.iw, JSON.stringify(ov));
    await shot("10-projects-locked-390");
  } finally {
    try { if (ws) ws.close(); } catch { /* ignore */ }
    try { if (chrome) chrome.kill("SIGKILL"); } catch { /* ignore */ }
    server.close();
    if (global.__pgPool) await global.__pgPool.end();
  }
  console.log(`\n==== v001.005 Team C mobile probe: ${pass} passed, ${fail} failed ====`);
  console.log("shots in " + SHOTS);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(2);
});
