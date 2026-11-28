// نظام 1 — موزّع الأكشنات (POST /api/actions).
// يستقبل {action, args} من عميل المساحة، يتحقق من JWT وصلاحية الدور،
// ثم ينفّذ الأكشن المقابل من api/nzm1-actions.js (مجمّع من server/src/actions.ts).
// - login عام؛ باقي الأكشنات تتطلب Bearer token صالحًا وrev مطابقًا.
// - عند نجاح login يحقن الموزّع JWT في result.token (الأكشن نفسه يعيد token: null).
// - bootstrap: يُحجب setup_code عن غير مدير النظام.
const lib = require("./_lib");
const { Actions } = require("./nzm1-actions");
const { sql } = require("@vercel/postgres");

const ALL = ["admin", "gm", "projects_manager", "technician", "accounts", "storekeeper", "secretariat"];

const ACTION_ROLES = {
  bootstrap: ALL,
  listClients: ["admin", "gm", "projects_manager", "accounts", "secretariat"],
  createClient: ["admin", "gm", "projects_manager", "accounts"],
  deleteClient: ["admin", "gm"],
  listProjects: ALL,
  createProject: ["admin", "gm", "projects_manager", "secretariat"],
  updateProject: ["admin", "gm", "projects_manager", "technician"],
  addVisit: ["admin", "gm", "projects_manager", "technician"],
  listVisits: ALL,
  listQuotations: ["admin", "gm", "projects_manager", "accounts"],
  createQuotation: ["admin", "gm", "projects_manager", "accounts"],
  setQuotationStatus: ["admin", "gm", "projects_manager", "accounts"], // gm_approved/gm_rejected تُضيَّق أدناه
  listMaterials: ["admin", "gm", "projects_manager", "accounts", "storekeeper"],
  issueMaterial: ["admin", "gm", "storekeeper"],
  createReturn: ["admin", "gm", "storekeeper", "accounts"],
  listInvoices: ["admin", "gm", "accounts"],
  createInvoice: ["admin", "gm", "accounts"],
  recordPayment: ["admin", "gm", "accounts"],
  listContracts: ["admin", "gm", "secretariat", "accounts"],
  getAccounts: ["admin", "gm", "accounts"],
  addJournal: ["admin", "accounts"],
  listUsers: ["admin", "accounts"],
  saveUser: ["admin", "accounts"], // accounts: إضافة/تعديل فقط، بلا admin وبلا حساب 1 (يُفحص أدناه)
  deleteUser: ["admin"],
  listNotifications: ALL,
  updateSettings: ["admin"],
  resetSystem: ["admin"],
};

async function getUserRev(username) {
  const { rows } = await sql`SELECT rev FROM nzm1_users WHERE username = ${username}`;
  return rows.length ? rows[0].rev : null;
}

// الفني يقبل مهمته فقط، ويضيف معاينة لمشروعه فقط.
async function technicianOwnsProject(user, projectId) {
  if (!projectId) return false;
  const { rows } = await sql`SELECT technician_name FROM nzm1_projects WHERE id = ${projectId}`;
  return rows.length > 0 && rows[0].technician_name === user.name;
}

async function handle(req, res) {
  if (lib.setCors(req, res)) return;
  if (req.method !== "POST") return lib.sendJson(res, 405, { error: { message: "Method not allowed" } });

  const body = await lib.readJsonBody(req);
  if (body === null) return lib.sendJson(res, 400, { error: { message: "Invalid JSON body", code: "invalid_json" } });
  const { action, args } = body || {};
  const def = Actions[action];
  if (!def) return lib.sendJson(res, 404, { error: { message: "Unknown action: " + String(action), code: "unknown_action" } });

  const db = lib.getDb();
  const ctx = { db, user: null, invalidateQueries: () => {} };

  // ---- login: عام، بلا توكن ----
  if (action === "login") {
    let parsed;
    try {
      parsed = def.request.parse(args || {});
    } catch (e) {
      return lib.sendJson(res, 400, { error: { message: "بيانات غير صالحة", code: "invalid_args", issues: e.issues || [] } });
    }
    let result;
    try {
      result = await def.handler(ctx, parsed);
    } catch (e) {
      console.error("nzm1 login error", e);
      return lib.sendJson(res, 500, { error: { message: "خطأ داخلي", code: "internal" } });
    }
    if (result.ok && result.user) {
      const rev = await getUserRev(result.user.username);
      result.token = lib.createToken(
        { username: result.user.username, fullName: result.user.name, role: result.user.role, permissions: lib.permissionsFor(result.user.role), userId: result.user.id, rev: rev ?? 1 },
        lib.COMPANY_ID
      );
    }
    return lib.sendJson(res, 200, { data: result });
  }

  // ---- باقي الأكشنات: توكن + rev + دور ----
  const token = lib.readBearerToken(req);
  const payload = lib.verifyToken(token);
  if (!payload) return lib.sendJson(res, 401, { error: { message: "انتهت الجلسة — سجّل الدخول من جديد", code: "unauthorized" } });
  const rev = await getUserRev(payload.username);
  if (rev === null || rev !== payload.rev) {
    return lib.sendJson(res, 401, { error: { message: "انتهت الجلسة — سجّل الدخول من جديد", code: "unauthorized" } });
  }
  const user = { id: payload.userId, username: payload.username, name: payload.fullName, role: payload.role };
  ctx.user = user;

  const allowed = ACTION_ROLES[action] || [];
  if (!allowed.includes(user.role)) {
    return lib.sendJson(res, 403, { error: { message: "ليس لديك صلاحية لهذا الإجراء", code: "forbidden" } });
  }

  // قيود أدق حسب الأكشن:
  if (action === "setQuotationStatus" && (args?.status === "gm_approved" || args?.status === "gm_rejected") && !["admin", "gm"].includes(user.role)) {
    return lib.sendJson(res, 403, { error: { message: "اعتماد/رفض المدير العام للمدير العام ومدير النظام فقط", code: "forbidden" } });
  }
  if (action === "saveUser" && user.role === "accounts") {
    if (args?.role === "admin" || args?.id === 1 || args?.username === "1") {
      return lib.sendJson(res, 403, { error: { message: "المحاسب لا يمنح دور مدير النظام ولا يعدّل حساب 1", code: "forbidden" } });
    }
  }
  if (action === "updateProject" && user.role === "technician") {
    if (args?.stage && args.stage !== "tech_accepted") {
      return lib.sendJson(res, 403, { error: { message: "الفني يقبل مهمته فقط", code: "forbidden" } });
    }
    if (!(await technicianOwnsProject(user, args?.id))) {
      return lib.sendJson(res, 403, { error: { message: "هذا المشروع ليس مسندًا إليك", code: "forbidden" } });
    }
  }
  if (action === "addVisit" && user.role === "technician") {
    if (!(await technicianOwnsProject(user, args?.projectId))) {
      return lib.sendJson(res, 403, { error: { message: "هذا المشروع ليس مسندًا إليك", code: "forbidden" } });
    }
  }

  let parsed;
  try {
    parsed = def.request.parse(args || {});
  } catch (e) {
    return lib.sendJson(res, 400, { error: { message: "بيانات غير صالحة", code: "invalid_args", issues: e.issues || [] } });
  }

  let result;
  try {
    result = await def.handler(ctx, parsed);
  } catch (e) {
    console.error("nzm1 action error", action, e);
    return lib.sendJson(res, 500, { error: { message: "خطأ داخلي", code: "internal" } });
  }

  if (action === "bootstrap" && user.role !== "admin" && result.settings) {
    delete result.settings.setup_code;
  }
  return lib.sendJson(res, 200, { data: result });
}

module.exports = handle;
