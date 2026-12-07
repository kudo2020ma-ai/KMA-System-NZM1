// النظام المدمج — موزّع الأكشنات (POST /api/actions).
// يستقبل {action, args} من العميل، يتحقق من JWT وصلاحية المستخدم،
// ثم ينفّذ الأكشن المقابل من api/mrg-actions.js (مجمّع من server/src/actions.ts).
// - login عام؛ باقي الأكشنات تتطلب Bearer token صالحًا وrev مطابقًا.
// - عند نجاح login يحقن الموزّع JWT في result.token (الأكشن نفسه يعيد token: "").
// - الصلاحيات لكل مستخدم مخزّنة JSON في mrg_users.permissions (21 صلاحية:
//   20 شاشة + صلاحية تعديل قالب العقد):
//   الموزّع يفرض (أ) بوابات أدوار صارمة للأكشنات الحساسة (gmDecision لـ
//   gm/admin فقط، الإعدادات/النسخ/التصفير لـ admin فقط، حذف المستخدمين لـ
//   admin فقط، إنشاء/تعديل المستخدمين لـ admin/accounts مع قيود الحسابات)،
//   و(ب) بوابة شاشات من الصلاحيات المخزّنة لباقي الأكشنات (يطابق منطق
//   requirePerm/requireAnyPerm داخل المعالجات)؛ مدير النظام يتجاوز بوابات
//   الشاشات (21/21). المعالجات نفسها تعيد التحقق من الصلاحيات أيضًا.
// - لا يوجد أكشن bootstrap في النظام المدمج (لوحة المتابعة getDashboard
//   والإعدادات getSettings بدلًا منه)؛ وgetSettings لا يعيد setup_code أصلًا.
const lib = require("./_lib");
const { Actions } = require("./mrg-actions");
const { sql } = require("@vercel/postgres");

const ALL = ["admin", "gm", "projects_manager", "accounts", "storekeeper", "technician", "hr", "secretariat"];

// بوابات الأدوار الصارمة (تُفحص قبل بوابة الشاشات).
const ACTION_ROLES = {
  gmDecision: ["admin", "gm"],
  verifySetupCode: ["admin"],
  updateSettings: ["admin"],
  changeSetupCode: ["admin"],
  backupData: ["admin"],
  restoreData: ["admin"],
  resetSystem: ["admin"],
  deleteUser: ["admin"],
  createUser: ["admin", "accounts"],
  updateUser: ["admin", "accounts"],
};

// بوابة الشاشات: يكفي أن يملك المستخدم إحدى الشاشات المذكورة (أيّ منها).
// null تعني بلا بوابة شاشات (المعالج يقرر، أو بلا قيد كما في me/logout).
const ACTION_SCREENS = {
  listUsers: ["users"],
  createUser: ["users"],
  updateUser: ["users"],
  deleteUser: ["users"],
  verifySetupCode: ["settings"],
  updateSettings: ["settings"],
  changeSetupCode: ["settings"],
  listClients: ["projects", "clients", "reports", "finance_approval", "accounts", "quotations"],
  createClient: ["projects", "clients"],
  updateClient: ["projects", "clients", "finance_approval", "accounts"],
  deleteClient: ["projects", "clients"],
  // v001.004: الفروع بنفس صلاحية إدارة العملاء (لا صلاحية جديدة).
  // v001.005 (بند 9): أكشن التحويل إلى عرض سعر كامل أُلغي نهائياً — لا مسار له.
  listBranches: ["projects", "clients"],
  createBranch: ["projects", "clients"],
  updateBranch: ["projects", "clients"],
  deleteBranch: ["projects", "clients"],
  listProjects: ["projects", "quotations", "dashboard"],
  createProject: ["projects"],
  updateProject: ["projects"],
  deleteProject: ["projects"],
  assignTechnicians: ["projects"],
  removeAssignment: ["projects"],
  listTechnicians: ["projects", "my_tasks"],
  listMyTasks: ["my_tasks"],
  acceptTask: ["my_tasks"],
  uploadSiteMedia: ["my_tasks", "projects"],
  listSiteMedia: ["my_tasks", "projects", "quotations"],
  listItems: ["items", "quotations", "disbursement"],
  createItem: ["items"],
  updateItem: ["items"],
  deleteItem: ["items"],
  importItems: ["items"],
  listQuotations: ["quotations", "approval", "disbursement", "returns", "contracts", "finance_approval", "reports", "accounts"],
  createQuotation: ["quotations"],
  updateQuotation: ["quotations"],
  createQuotationRevision: ["quotations"],
  deleteQuotation: ["quotations"],
  sendQuotation: ["quotations"],
  clientDecision: ["quotations"],
  gmDecision: ["approval"],
  getQuotationDetail: ["quotations", "approval", "disbursement", "returns", "finance_approval", "reports"],
  disburse: ["disbursement"],
  createReturn: ["returns"],
  // R02 (ق-ر09): مرتجع الكمية للمبدئي المعمَّد بنفس صلاحية "returns" —
  // لا صلاحية جديدة؛ يصل إليه أمين المخزن والمحاسب كـ createReturn
  // (الافتراضيان: storekeeper وaccounts يملكان "returns").
  createPreliminaryReturn: ["returns"],
  listContracts: ["contracts"],
  createContract: ["contracts"],
  updateContractStatus: ["contracts"],
  deleteContract: ["contracts"],
  setNoAssignment: ["projects"],
  getDecisionReports: ["dashboard"],
  listReps: ["reps", "contracts"],
  createRep: ["reps"],
  updateRep: ["reps"],
  deleteRep: ["reps"],
  listTemplates: ["contracts"],
  getTemplate: ["contracts"],
  uploadTemplate: ["contract_template_edit"],
  deleteTemplate: ["contract_template_edit"],
  setDefaultTemplate: ["contract_template_edit"],
  approveFinancial: ["finance_approval"],
  recordPayment: ["finance_approval", "accounts"],
  listPayments: ["finance_approval", "accounts", "reports"],
  deletePayment: ["finance_approval", "accounts"],
  getAccountsSummary: ["accounts"],
  listInvoices: ["finance_approval", "accounts", "reports"],
  getLedger: ["accounts"],
  createJournalEntry: ["accounts"],
  listFinanceEntries: ["accounts"],
  createFinanceEntry: ["accounts"],
  deleteFinanceEntry: ["accounts"],
  getTrialBalance: ["reports"],
  getClientStatement: ["reports"],
  listEmployees: ["hr"],
  createEmployee: ["hr"],
  updateEmployee: ["hr"],
  deleteEmployee: ["hr"],
  createLeave: ["hr"],
  deleteLeave: ["hr"],
  listNotifications: ["notifications"],
  listAudit: ["audit"],
  getDashboard: ["dashboard"],
  backupData: ["settings"],
  restoreData: ["settings"],
  resetSystem: ["settings"],
};

async function getUserRow(username) {
  const { rows } = await sql`SELECT id, username, full_name, role, permissions, rev, active FROM mrg_users WHERE username = ${username}`;
  return rows[0] || null;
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
      console.error("mrg login error", e && e.message ? e.message : e);
      return lib.sendJson(res, 500, { error: { message: (e && e.message) || "خطأ داخلي", code: "internal" } });
    }
    if (result.user) {
      const row = await getUserRow(result.user.username);
      result.token = lib.createToken(
        { username: result.user.username, fullName: result.user.fullName, role: result.user.role, permissions: result.user.permissions || [], userId: result.user.id, rev: row ? row.rev : 1 },
        lib.COMPANY_ID
      );
    }
    return lib.sendJson(res, 200, { data: result });
  }

  // ---- باقي الأكشنات: توكن + rev + دور/صلاحية ----
  const token = lib.readBearerToken(req);
  const payload = lib.verifyToken(token);
  if (!payload) return lib.sendJson(res, 401, { error: { message: "انتهت الجلسة — سجّل الدخول من جديد", code: "unauthorized" } });
  const row = await getUserRow(payload.username);
  if (!row || row.rev !== payload.rev || !row.active) {
    return lib.sendJson(res, 401, { error: { message: "انتهت الجلسة — سجّل الدخول من جديد", code: "unauthorized" } });
  }
  const user = { id: row.id, username: row.username, name: row.full_name, role: row.role };
  const permissions = lib.parsePermissions(row.permissions);
  ctx.user = user;

  // المعالجات تتوقع token في args (العميل يرسله دائمًا)؛ لكن مخططات الطلبات
  // تحدّ طوله بـ 200 حرف بينما JWT أطول من ذلك، والمعالجات هنا تتجاهل
  // args.token أصلًا (getAuth يعتمد ctx.user بعد تحقق الموزّع من JWT)،
  // فنستبدله بعنصر نائب قصير قبل تحقق zod.
  const fullArgs = args && typeof args === "object" ? { ...args } : {};
  fullArgs.token = "mrg-session";

  const allowed = ACTION_ROLES[action];
  if (allowed && !allowed.includes(user.role)) {
    return lib.sendJson(res, 403, { error: { message: "ليس لديك صلاحية لهذا الإجراء", code: "forbidden" } });
  }

  // قيود أدق حسب الأكشن:
  if ((action === "createUser" || action === "updateUser") && user.role === "accounts") {
    if (fullArgs.role === "admin" || fullArgs.username === "1") {
      return lib.sendJson(res, 403, { error: { message: "الحسابات لا تمنح دور مدير النظام ولا تمس حساب 1", code: "forbidden" } });
    }
    if (Array.isArray(fullArgs.permissions) && fullArgs.permissions.includes("audit")) {
      return lib.sendJson(res, 403, { error: { message: "صلاحية التقارير الرقابية يمنحها مدير النظام فقط", code: "forbidden" } });
    }
    if (action === "updateUser" && fullArgs.id) {
      const { rows: trows } = await sql`SELECT username FROM mrg_users WHERE id = ${fullArgs.id}`;
      if (trows[0] && trows[0].username === "1") {
        return lib.sendJson(res, 403, { error: { message: "حساب مدير النظام (1) محمي ولا يمكن تعديله", code: "forbidden" } });
      }
    }
  }

  // بوابة الشاشات من الصلاحيات المخزّنة (مدير النظام 21/21 يتجاوزها).
  const screens = ACTION_SCREENS[action];
  if (screens && user.role !== "admin" && !screens.some((s) => permissions.includes(s))) {
    return lib.sendJson(res, 403, { error: { message: "ليست لديك صلاحية لهذا الإجراء", code: "forbidden" } });
  }

  let parsed;
  try {
    parsed = def.request.parse(fullArgs || {});
  } catch (e) {
    return lib.sendJson(res, 400, { error: { message: "بيانات غير صالحة", code: "invalid_args", issues: e.issues || [] } });
  }

  let result;
  try {
    result = await def.handler(ctx, parsed);
  } catch (e) {
    console.error("mrg action error", action, e && e.message ? e.message : e);
    return lib.sendJson(res, 500, { error: { message: (e && e.message) || "خطأ داخلي", code: "internal" } });
  }

  return lib.sendJson(res, 200, { data: result });
}

module.exports = handle;
