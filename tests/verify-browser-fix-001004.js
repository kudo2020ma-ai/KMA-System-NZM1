// إثبات حي في المتصفح لإصلاح D-1 (001.004) — نموذج الفرع لم يعد متداخلاً
// داخل نموذج العميل: إنشاء فرع جديد من الواجهة + تعديل فرع + حفظ العميل نفسه.
// صفحات محلية فقط (127.0.0.1) + PostgreSQL محلية معزولة جديدة على 5434.
// لا تمس Neon الحية أبداً. الاستخدام:
//   MRG_LOCAL_PG=1 JWT_SECRET=<secret> node tests/verify-browser-fix-001004.js
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const puppeteer = require("/tmp/pptr-fix/node_modules/puppeteer-core");

process.env.MRG_LOCAL_PG = "1";
process.env.POSTGRES_URL = "postgres://postgres@127.0.0.1:5434/mrg_fix_browser";
const { Pool } = require("pg");
const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
const sqlTag = function (s, ...v) { let t = s[0]; for (let i = 0; i < v.length; i++) t += "$" + (i + 1) + s[i + 1]; return sqlTag.query(t, v); };
sqlTag.query = async (q, p) => { if (typeof q === "string") return pool.query(q, p); const vals = p !== undefined ? p : (q.values || []); const c = { text: q.text, values: vals }; if (q.rowMode) c.rowMode = q.rowMode; return pool.query(c); };
const fake = { sql: sqlTag, db: sqlTag, createPool: () => sqlTag, createClient: () => sqlTag };
const Module = require("module"); const orig = Module._load;
Module._load = function (r, par, m) { if (r === "@vercel/postgres") return fake; return orig.apply(this, arguments); };
global.__pgPool = pool;

const ROOT = path.join(__dirname, "..");
const PORT = 8936;
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = path.join(ROOT, "browser-shots-fix");
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? " — " + detail : ""}`); }
}
async function api(action, args, token) {
  const body = { ...(args || {}), ...(token ? { token } : {}) };
  const res = await fetch(`${BASE}/api/actions`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ action, args: body, actionCallId: "browser-fix" }) });
  const parsed = await res.json().catch(() => ({}));
  return { status: res.status, ...parsed };
}
// تعبئة حقل مضبوط من React عبر واصف value الأصلي + حدث input
// (النقر الثلاثي + Backspace غير موثوق مع الحقول المعبأة مسبقاً وRTL).
async function typeInto(page, inputHandle, text) {
  await page.evaluate((el, value) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, inputHandle, text);
}

(async () => {
  // قاعدة جديدة من الصفر عبر psql.
  const url = process.env.POSTGRES_URL;
  const adminUrl = url.replace(/\/[^/]*$/, "/postgres");
  let r = spawnSync("psql", [adminUrl, "-v", "ON_ERROR_STOP=1", "-q", "-c", "DROP DATABASE IF EXISTS mrg_fix_browser", "-c", "CREATE DATABASE mrg_fix_browser"], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("recreate DB failed: " + (r.stderr || r.stdout));
  r = spawnSync("psql", [url, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(ROOT, "schema.sql")], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("schema.sql failed: " + (r.stderr || r.stdout));
  console.log("DB mrg_fix_browser جاهزة على 127.0.0.1:5434");

  const { createServer } = require("../local-server");
  const server = createServer();
  await new Promise((res) => server.listen(PORT, "127.0.0.1", res));
  const login = await api("login", { username: "1", password: "1" });
  const token = login.data.token;
  check("دخول 1/1 عبر API (بذرة الاختبار)", login.status === 200 && typeof token === "string");
  const c1 = await api("createClient", { name: "شركة المثال التجارية", clientType: "شركة", phone: "0500000000", crNumber: "4030000099", taxNumber: "300123456700003", city: "مكة المكرمة", district: "العزيزية", street: "شارع عبدالله خياط", buildingNumber: "12" }, token);
  check("عميل البذرة «شركة المثال التجارية»", c1.status === 200, JSON.stringify(c1).slice(0, 200));
  const clientId = c1.data.id;

  const browser = await puppeteer.launch({
    executablePath: "/home/hatch/.cache/puppeteer/chrome/linux-158.0.8127.91/chrome-linux64/chrome",
    headless: "new", args: ["--no-sandbox", "--disable-dev-shm-usage", "--lang=ar"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  page.on("pageerror", (e) => console.log("PAGEERROR:", String(e).slice(0, 300)));
  try {
    await page.goto(BASE + "/", { waitUntil: "networkidle0" });
    await sleep(1200);
    await page.type("#login-username", "1");
    await page.type("#login-password", "1");
    await page.evaluate(() => { [...document.querySelectorAll("button[type=submit]")].find((b) => b.textContent.includes("دخول"))?.click(); });
    await sleep(2000);
    const bodyText = () => page.evaluate(() => document.body.innerText);
    check("دخول 1/1 من الواجهة", (await bodyText()).includes("لوحة المتابعة") || (await bodyText()).includes("العملاء"));
    await page.evaluate(() => {
      const b = [...document.querySelectorAll("aside nav button")].find((x) => x.textContent && x.textContent.trim().includes("العملاء"));
      b && b.click();
    });
    await sleep(1200);
    check("شاشة العملاء تعرض عميل البذرة", (await bodyText()).includes("شركة المثال التجارية"));
    await page.evaluate(() => { document.querySelector('button[aria-label="تعديل العميل"]')?.click(); });
    await sleep(1200);
    check("نافذة «تعديل عميل» مفتوحة", (await bodyText()).includes("تعديل عميل"));
    await page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.textContent && x.textContent.trim() === "اضافه فرع جديد");
      b && b.click();
    });
    await sleep(1000);
    check("نموذج الفرع مفتوح (اسم الفرع ظاهر)", (await bodyText()).includes("اسم الفرع"));
    // --- الإثبات البنيوي للإصلاح: حقل اسم الفرع له جدّ <form> واحد فقط،
    // ونموذجا العميل والفرع شقيقان لا متداخلان ---
    const formInfo = await page.evaluate(() => {
      const inp = [...document.querySelectorAll("input")].find((i) => i.placeholder && i.placeholder.includes("كافيه ديفني"));
      if (!inp) return null;
      let forms = 0; let el = inp.parentElement;
      while (el) { if (el.tagName === "FORM") forms++; el = el.parentElement; }
      const allForms = [...document.querySelectorAll("form")];
      const nested = allForms.some((f) => f.querySelector("form"));
      return { forms, totalForms: allForms.length, nested };
    });
    check("D-1 بنيوياً: حقل اسم الفرع داخل <form> واحد فقط (لا جدّان)", !!formInfo && formInfo.forms === 1, JSON.stringify(formInfo));
    check("D-1 بنيوياً: لا نموذج <form> داخل نموذج آخر في الصفحة", !!formInfo && formInfo.nested === false, JSON.stringify(formInfo));

    // --- إنشاء فرع جديد من الواجهة ---
    const branchForm = await page.evaluateHandle(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.textContent && x.textContent.trim() === "حفظ الفرع");
      return b ? b.closest("form") : null;
    });
    const bInputs = await branchForm.$$("input");
    check("نموذج الفرع فيه 7 حقول إدخال (اسم+عنوان)", bInputs.length === 7, "inputs=" + bInputs.length);
    await typeInto(page, bInputs[0], "فرع المتصفح");
    await typeInto(page, bInputs[1], "جدة");
    await typeInto(page, bInputs[2], "حي الروضة");
    await typeInto(page, bInputs[3], "شارع الأمير سلطان");
    await typeInto(page, bInputs[4], "5");
    await sleep(300);
    await page.screenshot({ path: path.join(SHOTS, "01-branch-form-filled.png") });
    const urlBefore = page.url();
    await page.evaluate(() => {
      window.__navigated = false;
      const b = [...document.querySelectorAll("button")].find((x) => x.textContent && x.textContent.trim() === "حفظ الفرع");
      b && b.click();
    });
    await sleep(2500);
    const afterSave = await page.evaluate(() => ({
      url: location.href,
      hasBranch: document.body.innerText.includes("فرع المتصفح"),
      hasClientModal: document.body.innerText.includes("تعديل عميل"),
      hasBranchForm: document.body.innerText.includes("فرع جديد"),
    }));
    check("D-1: الضغط على «حفظ الفرع» لا يعيد تحميل التطبيق (URL ثابت)", afterSave.url === urlBefore, `${afterSave.url} vs ${urlBefore}`);
    check("D-1: نافذة العميل ما زالت مفتوحة بعد حفظ الفرع", afterSave.hasClientModal === true, JSON.stringify(afterSave));
    check("D-1: الفرع الجديد «فرع المتصفح» يظهر في قائمة الفروع", afterSave.hasBranch === true, JSON.stringify(afterSave));
    await page.screenshot({ path: path.join(SHOTS, "02-branch-in-list.png") });
    const brDb = await pool.query(`SELECT name, city, district, street FROM mrg_client_branches WHERE client_id=$1`, [clientId]);
    check("D-1: الفرع موجود في قاعدة البيانات بعنوانه", brDb.rows.length === 1 && brDb.rows[0].name === "فرع المتصفح" && brDb.rows[0].city === "جدة" && brDb.rows[0].street === "شارع الأمير سلطان", JSON.stringify(brDb.rows));
    const auditBr = await pool.query(`SELECT count(*)::int AS n FROM mrg_audit_log WHERE action='create_branch'`);
    check("D-1: سجل التدقيق فيه create_branch", auditBr.rows[0].n === 1, "n=" + auditBr.rows[0].n);
    const brList = (await api("listBranches", { clientId }, token)).data.branches.find((b) => b.name === "فرع المتصفح");
    check("D-1: listBranches يعيد الفرع مع وراثة الضريبي/السجل من الأب", !!brList && brList.taxNumber === "300123456700003" && brList.crNumber === "4030000099", JSON.stringify(brList));

    // --- تعديل الفرع الموجود من الواجهة ---
    await page.evaluate(() => { document.querySelector('button[aria-label="تعديل الفرع"]')?.click(); });
    await sleep(1000);
    check("نموذج «تعديل فرع» مفتوح", (await bodyText()).includes("تعديل فرع"));
    const editForm = await page.evaluateHandle(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.textContent && x.textContent.trim() === "حفظ الفرع");
      return b ? b.closest("form") : null;
    });
    const eInputs = await editForm.$$("input");
    await typeInto(page, eInputs[3], "شارع الأمير سلطان — المعدّل");
    await sleep(300);
    await page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.textContent && x.textContent.trim() === "حفظ الفرع");
      b && b.click();
    });
    await sleep(2000);
    const brDb2 = await pool.query(`SELECT street FROM mrg_client_branches WHERE client_id=$1`, [clientId]);
    check("D-1: تعديل الفرع من الواجهة يحدّث شارعه في قاعدة البيانات", brDb2.rows[0].street === "شارع الأمير سلطان — المعدّل", JSON.stringify(brDb2.rows));
    check("D-1: نافذة العميل ما زالت مفتوحة بعد تعديل الفرع", (await bodyText()).includes("تعديل عميل"));

    // --- حفظ العميل نفسه ما زال يعمل ---
    const clientForm = await page.evaluateHandle(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.textContent && x.textContent.trim() === "حفظ");
      return b ? b.closest("form") : null;
    });
    const cInputs = await clientForm.$$("input");
    // ترتيب حقول نموذج العميل: الاسم، الجوال، السجل، الضريبي، البريد، المدينة، الحي، الشارع، المبنى، الفرعي، البريد
    await typeInto(page, cInputs[1], "0500000001");
    await sleep(300);
    await page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.textContent && x.textContent.trim() === "حفظ");
      b && b.click();
    });
    await sleep(2000);
    const clDb = await pool.query(`SELECT phone FROM mrg_clients WHERE id=$1`, [clientId]);
    check("حفظ العميل نفسه يعمل (الجوال صار 0500000001)", clDb.rows[0].phone === "0500000001", JSON.stringify(clDb.rows));
    check("نافذة العميل أُغلقت بعد حفظ العميل", !(await bodyText()).includes("تعديل عميل"));
    const brDb3 = await pool.query(`SELECT count(*)::int AS n FROM mrg_client_branches WHERE client_id=$1`, [clientId]);
    check("الفرع ما زال موجوداً بعد حفظ العميل", brDb3.rows[0].n === 1, "n=" + brDb3.rows[0].n);
    await page.screenshot({ path: path.join(SHOTS, "03-after-client-save.png") });
  } finally {
    await browser.close();
    server.close();
    await pool.end();
  }
  console.log(`\n==== النتيجة: ${pass} ناجح / ${fail} فاشل (من ${pass + fail}) ====`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("FATAL", e); process.exit(2); });
