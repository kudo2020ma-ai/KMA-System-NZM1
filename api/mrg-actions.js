var __create = Object.create;
var __getProtoOf = Object.getPrototypeOf;
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __hasOwnProp = Object.prototype.hasOwnProperty;
function __accessProp(key) {
  return this[key];
}
var __toESMCache_node;
var __toESMCache_esm;
var __toESM = (mod, isNodeMode, target) => {
  var canCache = mod != null && typeof mod === "object";
  if (canCache) {
    var cache = isNodeMode ? __toESMCache_node ??= new WeakMap : __toESMCache_esm ??= new WeakMap;
    var cached = cache.get(mod);
    if (cached)
      return cached;
  }
  target = mod != null ? __create(__getProtoOf(mod)) : {};
  const to = isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", { value: mod, enumerable: true }) : target;
  if (mod && typeof mod === "object" || typeof mod === "function") {
    for (let key of __getOwnPropNames(mod))
      if (!__hasOwnProp.call(to, key))
        __defProp(to, key, {
          get: __accessProp.bind(mod, key),
          enumerable: true
        });
  }
  if (canCache)
    cache.set(mod, to);
  return to;
};
var __toCommonJS = (from) => {
  var entry = (__moduleCache ??= new WeakMap).get(from), desc;
  if (entry)
    return entry;
  entry = __defProp({}, "__esModule", { value: true });
  if (from && typeof from === "object" || typeof from === "function") {
    for (var key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(entry, key))
        __defProp(entry, key, {
          get: __accessProp.bind(from, key),
          enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
        });
  }
  __moduleCache.set(from, entry);
  return entry;
};
var __moduleCache;
var __commonJS = (cb, mod) => () => (mod || cb((mod = { exports: {} }).exports, mod), mod.exports);
var __returnValue = (v) => v;
function __exportSetter(name, newValue) {
  this[name] = __returnValue.bind(null, newValue);
}
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, {
      get: all[name],
      enumerable: true,
      configurable: true,
      set: __exportSetter.bind(all, name)
    });
};

// api/mrg-crypto.js
var require_mrg_crypto = __commonJS(function(exports2, module2) {
  var crypto = require("node:crypto");
  function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(password, salt, 64).toString("hex");
    return `scrypt:${salt}:${hash}`;
  }
  function verifyPassword(stored, candidate) {
    try {
      if (typeof stored !== "string")
        return false;
      const parts = stored.split(":");
      if (parts.length !== 3 || parts[0] !== "scrypt")
        return false;
      const salt = parts[1];
      const expected = Buffer.from(parts[2], "hex");
      if (expected.length === 0)
        return false;
      const candidateHash = crypto.scryptSync(candidate, salt, expected.length);
      return crypto.timingSafeEqual(expected, candidateHash);
    } catch {
      return false;
    }
  }
  module2.exports = { hashPassword, verifyPassword };
});

// server/src/actions.ts
var exports_actions = {};
__export(exports_actions, {
  ALL_PERMISSIONS: () => ALL_PERMISSIONS,
  Actions: () => Actions,
  DEFAULT_ACCOUNTS: () => DEFAULT_ACCOUNTS,
  ROLE_DEFAULT_PERMISSIONS: () => ROLE_DEFAULT_PERMISSIONS,
  VISIT_SURVEY_ITEMS: () => VISIT_SURVEY_ITEMS
});
module.exports = __toCommonJS(exports_actions);
var import_node_crypto = require("node:crypto");
var import_zod = require("zod");
var import_drizzle_orm = require("drizzle-orm");

// server/src/schema.ts
var import_pg_core = require("drizzle-orm/pg-core");
var ts = (name) => import_pg_core.timestamp(name).defaultNow().notNull();
var users = import_pg_core.pgTable("mrg_users", {
  id: import_pg_core.serial("id").primaryKey(),
  username: import_pg_core.text("username").notNull().unique(),
  passwordHash: import_pg_core.text("password_hash").notNull(),
  fullName: import_pg_core.text("full_name").notNull(),
  role: import_pg_core.text("role").notNull(),
  phone: import_pg_core.text("phone").notNull().default(""),
  permissions: import_pg_core.text("permissions").notNull().default("[]"),
  active: import_pg_core.boolean("active").notNull().default(true),
  rev: import_pg_core.integer("rev").notNull().default(1),
  createdAt: ts("created_at")
});
var clients = import_pg_core.pgTable("mrg_clients", {
  id: import_pg_core.serial("id").primaryKey(),
  name: import_pg_core.text("name").notNull(),
  clientType: import_pg_core.text("client_type").notNull().default("شركة"),
  phone: import_pg_core.text("phone").notNull().default(""),
  crNumber: import_pg_core.text("cr_number").notNull().default(""),
  taxNumber: import_pg_core.text("tax_number").notNull().default(""),
  email: import_pg_core.text("email").notNull().default(""),
  city: import_pg_core.text("city").notNull().default(""),
  district: import_pg_core.text("district").notNull().default(""),
  street: import_pg_core.text("street").notNull().default(""),
  buildingNumber: import_pg_core.text("building_number").notNull().default(""),
  subNumber: import_pg_core.text("sub_number").notNull().default(""),
  postalCode: import_pg_core.text("postal_code").notNull().default(""),
  address: import_pg_core.text("address").notNull().default(""),
  locationUrl: import_pg_core.text("location_url").notNull().default(""),
  openingBalance: import_pg_core.doublePrecision("opening_balance").notNull().default(0),
  createdAt: ts("created_at")
});
var reps = import_pg_core.pgTable("mrg_reps", {
  id: import_pg_core.serial("id").primaryKey(),
  letter: import_pg_core.text("letter").notNull().unique(),
  name: import_pg_core.text("name").notNull(),
  mobile: import_pg_core.text("mobile").notNull().default(""),
  nationalId: import_pg_core.text("national_id").notNull().default(""),
  city: import_pg_core.text("city").notNull().default(""),
  district: import_pg_core.text("district").notNull().default(""),
  street: import_pg_core.text("street").notNull().default(""),
  createdAt: ts("created_at")
});
var contractTemplates = import_pg_core.pgTable("mrg_contract_templates", {
  id: import_pg_core.serial("id").primaryKey(),
  name: import_pg_core.text("name").notNull(),
  contractType: import_pg_core.text("contract_type").notNull().default(""),
  fileName: import_pg_core.text("file_name").notNull().default(""),
  fileData: import_pg_core.text("file_data").notNull().default(""),
  isDefault: import_pg_core.boolean("is_default").notNull().default(false),
  createdAt: ts("created_at")
});
var clientBranches = import_pg_core.pgTable("mrg_client_branches", {
  id: import_pg_core.serial("id").primaryKey(),
  clientId: import_pg_core.integer("client_id").notNull(),
  name: import_pg_core.text("name").notNull().default(""),
  city: import_pg_core.text("city").notNull().default(""),
  district: import_pg_core.text("district").notNull().default(""),
  street: import_pg_core.text("street").notNull().default(""),
  buildingNumber: import_pg_core.text("building_number").notNull().default(""),
  subNumber: import_pg_core.text("sub_number").notNull().default(""),
  postalCode: import_pg_core.text("postal_code").notNull().default(""),
  address: import_pg_core.text("address").notNull().default(""),
  phone: import_pg_core.text("phone").notNull().default(""),
  locationUrl: import_pg_core.text("location_url").notNull().default(""),
  createdAt: ts("created_at")
});
var projects = import_pg_core.pgTable("mrg_projects", {
  id: import_pg_core.serial("id").primaryKey(),
  serial: import_pg_core.text("serial").notNull().unique(),
  clientId: import_pg_core.integer("client_id").notNull(),
  type: import_pg_core.text("type").notNull().default(""),
  address: import_pg_core.text("address").notNull().default(""),
  description: import_pg_core.text("description").notNull().default(""),
  status: import_pg_core.text("status").notNull().default("new"),
  siteReport: import_pg_core.text("site_report").notNull().default(""),
  inspectionReason: import_pg_core.text("inspection_reason").notNull().default(""),
  decidedByName: import_pg_core.text("decided_by_name").notNull().default(""),
  decidedAt: import_pg_core.timestamp("decided_at"),
  createdBy: import_pg_core.integer("created_by").notNull().default(0),
  createdAt: ts("created_at"),
  noAssignment: import_pg_core.boolean("no_assignment").notNull().default(false)
});
var assignments = import_pg_core.pgTable("mrg_assignments", {
  id: import_pg_core.serial("id").primaryKey(),
  projectId: import_pg_core.integer("project_id").notNull(),
  technicianId: import_pg_core.integer("technician_id").notNull(),
  acceptedAt: import_pg_core.timestamp("accepted_at"),
  acceptedName: import_pg_core.text("accepted_name").notNull().default(""),
  createdAt: ts("created_at")
});
var siteMedia = import_pg_core.pgTable("mrg_site_media", {
  id: import_pg_core.serial("id").primaryKey(),
  projectId: import_pg_core.integer("project_id").notNull(),
  blobKey: import_pg_core.text("blob_key").notNull(),
  kind: import_pg_core.text("kind").notNull(),
  fileName: import_pg_core.text("file_name").notNull().default(""),
  mimeType: import_pg_core.text("mime_type").notNull().default(""),
  uploadedBy: import_pg_core.integer("uploaded_by").notNull().default(0),
  uploadedByName: import_pg_core.text("uploaded_by_name").notNull().default(""),
  createdAt: ts("created_at")
});
var items = import_pg_core.pgTable("mrg_items", {
  id: import_pg_core.serial("id").primaryKey(),
  code: import_pg_core.text("code").notNull().unique(),
  name: import_pg_core.text("name").notNull(),
  unit: import_pg_core.text("unit").notNull().default("حبة"),
  salePrice: import_pg_core.doublePrecision("sale_price").notNull().default(0),
  costPrice: import_pg_core.doublePrecision("cost_price").notNull().default(0),
  stock: import_pg_core.doublePrecision("stock").notNull().default(0),
  createdAt: ts("created_at")
});
var quotations = import_pg_core.pgTable("mrg_quotations", {
  id: import_pg_core.serial("id").primaryKey(),
  serial: import_pg_core.text("serial").notNull().unique(),
  revision: import_pg_core.text("revision").notNull().default("R1"),
  supersededBy: import_pg_core.integer("superseded_by"),
  projectId: import_pg_core.integer("project_id").notNull(),
  kind: import_pg_core.text("kind").notNull().default("assigned"),
  origin: import_pg_core.text("origin").notNull().default("project"),
  branchId: import_pg_core.integer("branch_id"),
  status: import_pg_core.text("status").notNull().default("draft"),
  taxRate: import_pg_core.doublePrecision("tax_rate").notNull().default(15),
  subtotal: import_pg_core.doublePrecision("subtotal").notNull().default(0),
  maintenanceIncluded: import_pg_core.boolean("maintenance_included").notNull().default(false),
  maintenanceType: import_pg_core.text("maintenance_type").notNull().default(""),
  maintenanceAmount: import_pg_core.doublePrecision("maintenance_amount").notNull().default(0),
  maintenanceMonths: import_pg_core.integer("maintenance_months").notNull().default(0),
  taxAmount: import_pg_core.doublePrecision("tax_amount").notNull().default(0),
  total: import_pg_core.doublePrecision("total").notNull().default(0),
  clientNote: import_pg_core.text("client_note").notNull().default(""),
  gmReason: import_pg_core.text("gm_reason").notNull().default(""),
  createdBy: import_pg_core.integer("created_by").notNull().default(0),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at")
});
var quotationItems = import_pg_core.pgTable("mrg_quotation_items", {
  id: import_pg_core.serial("id").primaryKey(),
  quotationId: import_pg_core.integer("quotation_id").notNull(),
  itemId: import_pg_core.integer("item_id"),
  name: import_pg_core.text("name").notNull(),
  unit: import_pg_core.text("unit").notNull().default(""),
  qty: import_pg_core.doublePrecision("qty").notNull().default(0),
  unitPrice: import_pg_core.doublePrecision("unit_price").notNull().default(0)
});
var disbursements = import_pg_core.pgTable("mrg_disbursements", {
  id: import_pg_core.serial("id").primaryKey(),
  quotationId: import_pg_core.integer("quotation_id").notNull(),
  quotationItemId: import_pg_core.integer("quotation_item_id").notNull(),
  qty: import_pg_core.doublePrecision("qty").notNull(),
  createdBy: import_pg_core.integer("created_by").notNull().default(0),
  createdByName: import_pg_core.text("created_by_name").notNull().default(""),
  createdAt: ts("created_at")
});
var materialReturns = import_pg_core.pgTable("mrg_material_returns", {
  id: import_pg_core.serial("id").primaryKey(),
  quotationId: import_pg_core.integer("quotation_id").notNull(),
  quotationItemId: import_pg_core.integer("quotation_item_id").notNull(),
  qty: import_pg_core.doublePrecision("qty").notNull(),
  note: import_pg_core.text("note").notNull().default(""),
  createdBy: import_pg_core.integer("created_by").notNull().default(0),
  createdByName: import_pg_core.text("created_by_name").notNull().default(""),
  createdAt: ts("created_at")
});
var contracts = import_pg_core.pgTable("mrg_contracts", {
  id: import_pg_core.serial("id").primaryKey(),
  serial: import_pg_core.text("serial").notNull().unique(),
  quotationId: import_pg_core.integer("quotation_id"),
  projectId: import_pg_core.integer("project_id"),
  repId: import_pg_core.integer("rep_id"),
  type: import_pg_core.text("type").notNull().default("عقود صيانة"),
  title: import_pg_core.text("title").notNull().default(""),
  city: import_pg_core.text("city").notNull().default(""),
  district: import_pg_core.text("district").notNull().default(""),
  street: import_pg_core.text("street").notNull().default(""),
  crNumber: import_pg_core.text("cr_number").notNull().default(""),
  branchId: import_pg_core.integer("branch_id"),
  status: import_pg_core.text("status").notNull().default("prepared"),
  autoCreated: import_pg_core.boolean("auto_created").notNull().default(false),
  startDateHijri: import_pg_core.text("start_date_hijri").notNull().default(""),
  endDateHijri: import_pg_core.text("end_date_hijri").notNull().default(""),
  createdAt: ts("created_at")
});
var visits = import_pg_core.pgTable("mrg_visits", {
  id: import_pg_core.serial("id").primaryKey(),
  contractId: import_pg_core.integer("contract_id").notNull(),
  visitNo: import_pg_core.integer("visit_no").notNull(),
  scheduledDateHijri: import_pg_core.text("scheduled_date_hijri").notNull(),
  scheduledDateGregorian: import_pg_core.date("scheduled_date_gregorian").notNull(),
  status: import_pg_core.text("status").notNull().default("scheduled"),
  technicianId: import_pg_core.integer("technician_id"),
  assignmentId: import_pg_core.integer("assignment_id"),
  notes: import_pg_core.text("notes").notNull().default(""),
  quotationId: import_pg_core.integer("quotation_id"),
  notifiedSecretariatAt: import_pg_core.timestamp("notified_secretariat_at"),
  notifiedPmAt: import_pg_core.timestamp("notified_pm_at"),
  createdAt: ts("created_at")
});
var visitSurveys = import_pg_core.pgTable("mrg_visit_surveys", {
  id: import_pg_core.serial("id").primaryKey(),
  visitId: import_pg_core.integer("visit_id").notNull().unique(),
  contractId: import_pg_core.integer("contract_id").notNull(),
  technicianId: import_pg_core.integer("technician_id").notNull(),
  status: import_pg_core.text("status").notNull().default("submitted"),
  submittedAt: ts("submitted_at"),
  reviewedAt: import_pg_core.timestamp("reviewed_at"),
  reviewedBy: import_pg_core.integer("reviewed_by"),
  reviewNote: import_pg_core.text("review_note").notNull().default(""),
  createdAt: ts("created_at")
});
var visitSurveyItems = import_pg_core.pgTable("mrg_visit_survey_items", {
  id: import_pg_core.serial("id").primaryKey(),
  surveyId: import_pg_core.integer("survey_id").notNull(),
  itemKey: import_pg_core.text("item_key").notNull(),
  itemLabel: import_pg_core.text("item_label").notNull(),
  itemGroup: import_pg_core.text("item_group").notNull(),
  sortOrder: import_pg_core.integer("sort_order").notNull(),
  choice: import_pg_core.text("choice").notNull(),
  note: import_pg_core.text("note").notNull().default(""),
  createdAt: ts("created_at")
});
var visitSurveyMedia = import_pg_core.pgTable("mrg_visit_survey_media", {
  id: import_pg_core.serial("id").primaryKey(),
  surveyId: import_pg_core.integer("survey_id").notNull(),
  blobKey: import_pg_core.text("blob_key").notNull(),
  kind: import_pg_core.text("kind").notNull(),
  fileName: import_pg_core.text("file_name").notNull().default(""),
  mimeType: import_pg_core.text("mime_type").notNull().default(""),
  uploadedBy: import_pg_core.integer("uploaded_by").notNull().default(0),
  uploadedByName: import_pg_core.text("uploaded_by_name").notNull().default(""),
  createdAt: ts("created_at")
});
var payments = import_pg_core.pgTable("mrg_payments", {
  id: import_pg_core.serial("id").primaryKey(),
  clientId: import_pg_core.integer("client_id").notNull(),
  quotationId: import_pg_core.integer("quotation_id"),
  invoiceId: import_pg_core.integer("invoice_id"),
  amount: import_pg_core.doublePrecision("amount").notNull(),
  kind: import_pg_core.text("kind").notNull().default("settlement"),
  note: import_pg_core.text("note").notNull().default(""),
  createdBy: import_pg_core.integer("created_by").notNull().default(0),
  createdByName: import_pg_core.text("created_by_name").notNull().default(""),
  createdAt: ts("created_at")
});
var financeEntries = import_pg_core.pgTable("mrg_finance_entries", {
  id: import_pg_core.serial("id").primaryKey(),
  kind: import_pg_core.text("kind").notNull(),
  account: import_pg_core.text("account").notNull().default("bank"),
  amount: import_pg_core.doublePrecision("amount").notNull(),
  description: import_pg_core.text("description").notNull().default(""),
  entryDate: import_pg_core.text("entry_date").notNull(),
  createdBy: import_pg_core.integer("created_by").notNull().default(0),
  createdAt: ts("created_at")
});
var employees = import_pg_core.pgTable("mrg_employees", {
  id: import_pg_core.serial("id").primaryKey(),
  name: import_pg_core.text("name").notNull(),
  job: import_pg_core.text("job").notNull().default(""),
  phone: import_pg_core.text("phone").notNull().default(""),
  createdAt: ts("created_at")
});
var leaves = import_pg_core.pgTable("mrg_leaves", {
  id: import_pg_core.serial("id").primaryKey(),
  employeeId: import_pg_core.integer("employee_id").notNull(),
  fromDate: import_pg_core.text("from_date").notNull(),
  toDate: import_pg_core.text("to_date").notNull(),
  type: import_pg_core.text("type").notNull().default("سنوية"),
  note: import_pg_core.text("note").notNull().default(""),
  createdAt: ts("created_at")
});
var notifications = import_pg_core.pgTable("mrg_notifications", {
  id: import_pg_core.serial("id").primaryKey(),
  userId: import_pg_core.integer("user_id").notNull(),
  title: import_pg_core.text("title").notNull(),
  body: import_pg_core.text("body").notNull().default(""),
  read: import_pg_core.boolean("read").notNull().default(false),
  createdAt: ts("created_at")
});
var auditLog = import_pg_core.pgTable("mrg_audit_log", {
  id: import_pg_core.serial("id").primaryKey(),
  userId: import_pg_core.integer("user_id"),
  username: import_pg_core.text("username").notNull().default(""),
  action: import_pg_core.text("action").notNull(),
  details: import_pg_core.text("details").notNull().default(""),
  createdAt: ts("created_at")
});
var settings = import_pg_core.pgTable("mrg_settings", {
  id: import_pg_core.integer("id").primaryKey(),
  companyName: import_pg_core.text("company_name").notNull().default("شركة بصمة المشاعر المتطورة"),
  ownerName: import_pg_core.text("owner_name").notNull().default(""),
  ownerPhone: import_pg_core.text("owner_phone").notNull().default(""),
  taxNumber: import_pg_core.text("tax_number").notNull().default(""),
  crNumber: import_pg_core.text("cr_number").notNull().default("4031264916"),
  city: import_pg_core.text("city").notNull().default(""),
  district: import_pg_core.text("district").notNull().default(""),
  street: import_pg_core.text("street").notNull().default(""),
  building: import_pg_core.text("building").notNull().default(""),
  postalCode: import_pg_core.text("postal_code").notNull().default(""),
  subNumber: import_pg_core.text("sub_number").notNull().default(""),
  currency: import_pg_core.text("currency").notNull().default("ر.س"),
  taxRate: import_pg_core.doublePrecision("tax_rate").notNull().default(15),
  setupCodeHash: import_pg_core.text("setup_code_hash").notNull().default(""),
  openingBank: import_pg_core.doublePrecision("opening_bank").notNull().default(0),
  openingCash: import_pg_core.doublePrecision("opening_cash").notNull().default(0)
});
var counters = import_pg_core.pgTable("mrg_counters", {
  name: import_pg_core.text("name").primaryKey(),
  value: import_pg_core.integer("value").notNull().default(0)
});
var accounts = import_pg_core.pgTable("mrg_accounts", {
  id: import_pg_core.serial("id").primaryKey(),
  code: import_pg_core.text("code").notNull().unique(),
  name: import_pg_core.text("name").notNull(),
  type: import_pg_core.text("type").notNull().default("asset"),
  createdAt: ts("created_at")
});
var journalEntries = import_pg_core.pgTable("mrg_journal_entries", {
  id: import_pg_core.serial("id").primaryKey(),
  entryDate: import_pg_core.text("entry_date").notNull(),
  description: import_pg_core.text("description").notNull().default(""),
  accountCode: import_pg_core.text("account_code").notNull(),
  accountName: import_pg_core.text("account_name").notNull().default(""),
  debit: import_pg_core.doublePrecision("debit").notNull().default(0),
  credit: import_pg_core.doublePrecision("credit").notNull().default(0),
  refType: import_pg_core.text("ref_type").notNull().default(""),
  refId: import_pg_core.integer("ref_id"),
  createdBy: import_pg_core.integer("created_by").notNull().default(0),
  createdAt: ts("created_at")
});
var invoices = import_pg_core.pgTable("mrg_invoices", {
  id: import_pg_core.serial("id").primaryKey(),
  serial: import_pg_core.text("serial").notNull().unique(),
  quotationId: import_pg_core.integer("quotation_id").notNull().unique(),
  projectId: import_pg_core.integer("project_id").notNull(),
  clientId: import_pg_core.integer("client_id").notNull(),
  branchId: import_pg_core.integer("branch_id"),
  branchName: import_pg_core.text("branch_name").notNull().default(""),
  branchAddress: import_pg_core.text("branch_address").notNull().default(""),
  subtotal: import_pg_core.doublePrecision("subtotal").notNull().default(0),
  maintenanceAmount: import_pg_core.doublePrecision("maintenance_amount").notNull().default(0),
  taxRate: import_pg_core.doublePrecision("tax_rate").notNull().default(15),
  taxAmount: import_pg_core.doublePrecision("tax_amount").notNull().default(0),
  total: import_pg_core.doublePrecision("total").notNull().default(0),
  createdBy: import_pg_core.integer("created_by").notNull().default(0),
  createdAt: ts("created_at")
});

// server/src/contract-serial.ts
var ARABIC_INDIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
function toArabicIndic(value) {
  return String(value).replace(/[0-9]/g, (d) => ARABIC_INDIC_DIGITS[Number(d)]);
}
function hijriYearYY(d = new Date) {
  try {
    const formatted = new Intl.DateTimeFormat("en-u-ca-islamic", {
      year: "numeric"
    }).format(d);
    const digits = formatted.replace(/[^0-9]/g, "");
    if (!/^\d{3,4}$/.test(digits))
      return "48";
    const yy = digits.slice(-2);
    return /^\d{2}$/.test(yy) ? yy : "48";
  } catch {
    return "48";
  }
}
function formatContractSerial(letter, yy, seq) {
  const padded = String(Math.max(0, Math.trunc(seq))).padStart(2, "0");
  return `س-${letter}/${toArabicIndic(yy)}/${toArabicIndic(padded)}`;
}

// server/src/visits-schedule.ts
var HIJRI_YEAR_MIN = 1400;
var HIJRI_YEAR_MAX = 1500;
function hijriParts(date) {
  const parts = new Intl.DateTimeFormat("en-u-ca-islamic", {
    year: "numeric",
    month: "numeric",
    day: "numeric"
  }).formatToParts(date);
  let year = 0;
  let month = 0;
  let day = 0;
  for (const p of parts) {
    if (p.type === "year")
      year = parseInt(p.value, 10);
    if (p.type === "month")
      month = parseInt(p.value, 10);
    if (p.type === "day")
      day = parseInt(p.value, 10);
  }
  return { year, month, day };
}
function pad2(n) {
  return String(n).padStart(2, "0");
}
function pad4(n) {
  return String(n).padStart(4, "0");
}
function formatHijriDate(date) {
  const p = hijriParts(date);
  return `${pad2(p.day)}/${pad2(p.month)}/${pad4(p.year)}`;
}
var ARABIC_INDIC_RE = /[٠-٩]/g;
var ARABIC_INDIC_MAP = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9"
};
function normalizeHijriInput(s) {
  if (typeof s !== "string")
    return null;
  const western = s.trim().replace(ARABIC_INDIC_RE, (d) => ARABIC_INDIC_MAP[d] ?? d);
  const parts = western.split(/[/-]/);
  if (parts.length !== 3)
    return null;
  const [dStr, mStr, yStr] = parts;
  if (!/^\d{1,2}$/.test(dStr) || !/^\d{1,2}$/.test(mStr) || !/^\d{4}$/.test(yStr)) {
    return null;
  }
  const day = parseInt(dStr, 10);
  const month = parseInt(mStr, 10);
  const year = parseInt(yStr, 10);
  if (day < 1 || day > 30)
    return null;
  if (month < 1 || month > 12)
    return null;
  if (year < HIJRI_YEAR_MIN || year > HIJRI_YEAR_MAX)
    return null;
  return `${pad2(day)}/${pad2(month)}/${pad4(year)}`;
}
function hijriTuple(hijri) {
  const normalized = normalizeHijriInput(hijri);
  if (!normalized)
    return null;
  const [d, m, y] = normalized.split("/").map((v) => parseInt(v, 10));
  return { year: y, month: m, day: d };
}
function compareHijri(a, b) {
  if (a.year !== b.year)
    return a.year - b.year;
  if (a.month !== b.month)
    return a.month - b.month;
  return a.day - b.day;
}
function parseHijriToGregorian(hijri) {
  const target = hijriTuple(hijri);
  if (!target)
    return null;
  const DAY_MS = 24 * 60 * 60 * 1000;
  let lo = Date.UTC(1970, 0, 1, 12, 0, 0);
  let hi = Date.UTC(2080, 11, 31, 12, 0, 0);
  while (lo <= hi) {
    const mid = lo + Math.floor((hi - lo) / (2 * DAY_MS)) * DAY_MS;
    const parts = hijriParts(new Date(mid));
    const cmp = compareHijri(parts, target);
    if (cmp === 0)
      return new Date(mid);
    if (cmp < 0)
      lo = mid + DAY_MS;
    else
      hi = mid - DAY_MS;
  }
  return null;
}
function hijriMonthLength(year, month) {
  const first = parseHijriToGregorian(`01/${pad2(month)}/${pad4(year)}`);
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const nextFirst = parseHijriToGregorian(`01/${pad2(nextMonth)}/${pad4(nextYear)}`);
  if (!first || !nextFirst)
    return 30;
  return Math.round((nextFirst.getTime() - first.getTime()) / (24 * 60 * 60 * 1000));
}
function addHijriMonths(hijri, months) {
  const t = hijriTuple(hijri);
  if (!t)
    return null;
  const total = t.year * 12 + (t.month - 1) + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12 + 1;
  if (year < HIJRI_YEAR_MIN || year > HIJRI_YEAR_MAX)
    return null;
  const day = Math.min(t.day, hijriMonthLength(year, month));
  return `${pad2(day)}/${pad2(month)}/${pad4(year)}`;
}
function computeVisitDates(startHijri, endHijri, contractType) {
  const start = hijriTuple(startHijri);
  const end = hijriTuple(endHijri);
  if (!start || !end)
    return [];
  if (compareHijri(end, start) < 0)
    return [];
  const out = [];
  const push = (hijri) => {
    const g = parseHijriToGregorian(hijri);
    if (!g)
      return false;
    out.push({ hijri, gregorian: g.toISOString().slice(0, 10) });
    return out.length < 60;
  };
  if (!push(normalizeHijriInput(startHijri)))
    return out;
  if (contractType !== "عقود صيانة")
    return out;
  let year = start.year;
  let month = start.month;
  while (out.length < 60) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    const first = { year, month, day: 1 };
    if (compareHijri(first, end) > 0)
      break;
    if (!push(`01/${pad2(month)}/${pad4(year)}`))
      break;
  }
  return out;
}
function isVisitDue(gregorian, today = new Date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(gregorian))
    return false;
  const t = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`;
  return gregorian <= t;
}

// server/src/contract-templates.ts
var TEMPLATE_MAX_BYTES = 5 * 1024 * 1024;
var TEMPLATE_DOCX_PREFIX = "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,";
function validateTemplateUpload(input) {
  if (!input.fileName.toLowerCase().endsWith(".docx")) {
    return "ملف القالب يجب أن يكون بصيغة Word (.docx)";
  }
  if (!input.fileData.startsWith(TEMPLATE_DOCX_PREFIX)) {
    return "بيانات الملف غير صالحة — يجب أن تكون ملف Word (.docx)";
  }
  const base64Length = input.fileData.length - TEMPLATE_DOCX_PREFIX.length;
  const estimatedBytes = base64Length * 3 / 4;
  if (estimatedBytes > TEMPLATE_MAX_BYTES) {
    return "حجم القالب يتجاوز الحد الأقصى المسموح (5 ميغابايت)";
  }
  return null;
}

// server/src/define-action.ts
function defineAction(spec) {
  return spec;
}

// server/src/actions.ts
var import_mrg_crypto = __toESM(require_mrg_crypto());
var ALL_PERMISSIONS = [
  "dashboard",
  "projects",
  "clients",
  "reps",
  "my_tasks",
  "quotations",
  "approval",
  "disbursement",
  "returns",
  "contracts",
  "contract_template_edit",
  "visits",
  "visit_survey",
  "finance_approval",
  "accounts",
  "reports",
  "items",
  "audit",
  "users",
  "hr",
  "notifications",
  "settings"
];
var permEnum = import_zod.z.enum(ALL_PERMISSIONS);
var roleEnum = import_zod.z.enum([
  "admin",
  "gm",
  "projects_manager",
  "accounts",
  "storekeeper",
  "technician",
  "hr",
  "secretariat"
]);
var ROLE_DEFAULT_PERMISSIONS = {
  admin: [...ALL_PERMISSIONS],
  gm: [
    "dashboard",
    "projects",
    "clients",
    "reps",
    "quotations",
    "approval",
    "finance_approval",
    "accounts",
    "reports",
    "notifications",
    "items",
    "visits",
    "visit_survey"
  ],
  projects_manager: [
    "dashboard",
    "projects",
    "clients",
    "reps",
    "my_tasks",
    "quotations",
    "notifications",
    "items",
    "visits",
    "visit_survey"
  ],
  accounts: [
    "dashboard",
    "clients",
    "reps",
    "disbursement",
    "returns",
    "finance_approval",
    "accounts",
    "reports",
    "notifications",
    "items",
    "users"
  ],
  storekeeper: ["disbursement", "returns", "notifications", "items"],
  technician: ["my_tasks", "notifications", "visits", "visit_survey"],
  hr: ["hr", "notifications"],
  secretariat: ["contracts", "notifications", "visits"]
};
function hashSecret(secret) {
  return import_mrg_crypto.hashPassword(secret);
}
function verifySecret(secret, stored) {
  return import_mrg_crypto.verifyPassword(stored, secret);
}
var PRIV_HASH = [];
var PRIV_VERIFY = [];
var PRIV_HASH_VERIFY = [];
var PRIV_LOGIN = [];
function permsOf(user) {
  try {
    const parsed = JSON.parse(user.permissions);
    return Array.isArray(parsed) ? parsed.filter((p) => typeof p === "string") : [];
  } catch {
    return [];
  }
}
function userOut(user) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    phone: user.phone,
    permissions: permsOf(user),
    active: user.active,
    rev: user.rev,
    createdAt: user.createdAt.toISOString()
  };
}
var userOutSchema = import_zod.z.object({
  id: import_zod.z.number(),
  username: import_zod.z.string(),
  fullName: import_zod.z.string(),
  role: roleEnum,
  phone: import_zod.z.string(),
  permissions: import_zod.z.array(import_zod.z.string()),
  active: import_zod.z.boolean(),
  rev: import_zod.z.number(),
  createdAt: import_zod.z.string()
});
var okSchema = import_zod.z.object({ ok: import_zod.z.literal(true) });
async function audit(db, userId, username, action, details = "") {
  await db.insert(auditLog).values({ userId, username, action, details });
}
async function ensureSeed(ctx, db) {
  const existingSettings = await db.select().from(settings).where(import_drizzle_orm.eq(settings.id, 1));
  if (!existingSettings[0]) {
    await db.insert(settings).values({
      id: 1,
      setupCodeHash: await hashSecret("1805")
    });
  }
  const admins = await db.select().from(users).where(import_drizzle_orm.eq(users.username, "1"));
  if (!admins[0]) {
    await db.insert(users).values({
      username: "1",
      passwordHash: await hashSecret("1"),
      fullName: "مدير النظام",
      role: "admin",
      phone: "",
      permissions: JSON.stringify([...ALL_PERMISSIONS]),
      active: true,
      rev: 1
    });
  }
  await ensureAccounts(db);
  await ensureRepsSchema(db);
  await ensureSeedRep(db);
  await ensureTemplatesSchema(db);
  await ensureVisitsSchema(db);
  await ensureVisitSurveySchema(db);
  await ensureClientsSchema(db);
  await ensureContractsSchema(db);
  await ensureProjectsSchema(db);
  await ensureBranchesSchema(db);
  await ensureQuotationKindSchema(db);
  await ensureQuotationOriginSchema(db);
}
async function enforceAdminIntegrity(db) {
  const rows = await db.select().from(users).where(import_drizzle_orm.eq(users.username, "1"));
  const admin = rows[0];
  if (!admin)
    return;
  const perms = permsOf(admin);
  const broken = admin.role !== "admin" || !admin.active || admin.fullName !== "مدير النظام" || perms.length !== ALL_PERMISSIONS.length || !ALL_PERMISSIONS.every((p) => perms.includes(p));
  if (broken) {
    await db.update(users).set({
      role: "admin",
      active: true,
      fullName: "مدير النظام",
      permissions: JSON.stringify([...ALL_PERMISSIONS]),
      rev: admin.rev + 1
    }).where(import_drizzle_orm.eq(users.id, admin.id));
  }
}
async function getAuth(ctx, _token) {
  const db = ctx.db;
  const id = ctx.user?.id;
  if (!id)
    throw new Error("انتهت الجلسة — سجّل الدخول من جديد");
  const users2 = await db.select().from(users).where(import_drizzle_orm.eq(users.id, id));
  const user = users2[0];
  if (!user || !user.active) {
    throw new Error("انتهت الجلسة — سجّل الدخول من جديد");
  }
  return user;
}
function requirePerm(user, screen) {
  if (user.role === "admin")
    return;
  if (!permsOf(user).includes(screen)) {
    throw new Error("ليست لديك صلاحية الوصول إلى هذه الشاشة");
  }
}
function requireAnyPerm(user, screens) {
  if (user.role === "admin")
    return;
  const perms = permsOf(user);
  if (!screens.some((s) => perms.includes(s))) {
    throw new Error("ليست لديك صلاحية الوصول إلى هذه البيانات");
  }
}
async function notifyUsers(db, userIds, title, body) {
  const unique = [...new Set(userIds)];
  for (const userId of unique) {
    await db.insert(notifications).values({ userId, title, body });
  }
}
async function notifyByPermission(db, screen, title, body, excludeUserId) {
  const all = await db.select().from(users);
  const targets = all.filter((u) => u.active && u.id !== excludeUserId).filter((u) => u.role === "admin" || permsOf(u).includes(screen)).map((u) => u.id);
  await notifyUsers(db, targets, title, body);
}
async function nextSerial(db, counterName, prefix, isUsed) {
  const rows = await db.select().from(counters).where(import_drizzle_orm.eq(counters.name, counterName));
  let value = (rows[0]?.value ?? 0) + 1;
  let serial = `${prefix}-${String(value).padStart(4, "0")}`;
  while (await isUsed(serial)) {
    value += 1;
    serial = `${prefix}-${String(value).padStart(4, "0")}`;
  }
  if (rows[0]) {
    await db.update(counters).set({ value }).where(import_drizzle_orm.eq(counters.name, counterName));
  } else {
    await db.insert(counters).values({ name: counterName, value });
  }
  return serial;
}
function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
var tokenField = import_zod.z.string().min(10).max(200);
var DEFAULT_ACCOUNTS = [
  ["12101001", "الصندوق", "asset"],
  ["12201001", "البنك", "asset"],
  ["12301", "العملاء", "asset"],
  ["12401001", "المخزون", "asset"],
  ["12501", "المشاريع تحت التنفيذ WIP", "asset"],
  ["22101", "الموردون", "liability"],
  ["22106001", "ضريبة القيمة المضافة المستحقة", "liability"],
  ["31101001", "تكلفة المبيعات / المواد", "expense"],
  ["31201001", "الرواتب والأجور", "expense"],
  ["31301", "مصروفات تشغيلية", "expense"],
  ["41101001", "إيرادات المبيعات والمشاريع", "revenue"],
  ["41201", "إيرادات عقود الصيانة", "revenue"],
  ["10101", "رأس المال", "equity"]
];
async function ensureAccounts(db) {
  const existing = await db.select().from(accounts);
  if (existing.length > 0)
    return;
  for (const [code, name, type] of DEFAULT_ACCOUNTS) {
    await db.insert(accounts).values({
      code,
      name,
      type
    });
  }
}
async function ensureVisitsSchema(db) {
  await db.execute(import_drizzle_orm.sql`
    CREATE TABLE IF NOT EXISTS mrg_visits (
      id SERIAL PRIMARY KEY,
      contract_id INTEGER NOT NULL,
      visit_no INTEGER NOT NULL,
      scheduled_date_hijri TEXT NOT NULL,
      scheduled_date_gregorian DATE NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled',
      technician_id INTEGER,
      assignment_id INTEGER,
      notes TEXT NOT NULL DEFAULT '',
      quotation_id INTEGER,
      notified_secretariat_at TIMESTAMPTZ,
      notified_pm_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS start_date_hijri TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS end_date_hijri TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_visits_contract ON mrg_visits (contract_id)`);
  await db.execute(import_drizzle_orm.sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_visits_due ON mrg_visits (scheduled_date_gregorian)`);
}
var VISIT_SURVEY_ITEMS = [
  { key: "fire_boxes", label: "صناديق الحريق مع التمديد", group: "fire", order: 1 },
  { key: "auto_sprinkler", label: "الرش الآلي مع التمديد", group: "fire", order: 2 },
  { key: "dry_network", label: "الشبكة الجافة مع التمديد", group: "fire", order: 3 },
  { key: "wet_network", label: "الشبكة الرطبة مع التمديد", group: "fire", order: 4 },
  { key: "kitchen_suppression", label: "نظام إطفاء خاص بالمطابخ رش آلي", group: "fire", order: 5 },
  { key: "electrical_rooms", label: "نظام إطفاء خاص بغرف الكهرباء أتوماتيك", group: "fire", order: 6 },
  { key: "jockey_pump", label: "مضخة جوكي + ديزل + كهرباء", group: "fire", order: 7 },
  { key: "lightning_rod", label: "مانع الصواعق", group: "fire", order: 8 },
  { key: "gas_leak", label: "مانع شرب الغاز", group: "fire", order: 9 },
  { key: "early_warning", label: "نظام الإنذار المبكر بكامل المبنى", group: "safety", order: 10 },
  { key: "emergency_lights", label: "كشافات طوارئ", group: "safety", order: 11 },
  { key: "generator", label: "مولد كهربائي", group: "safety", order: 12 },
  { key: "pressure_points", label: "مواضع ضغط", group: "safety", order: 13 },
  { key: "suction_points", label: "مواضع شفط", group: "safety", order: 14 },
  { key: "emergency_doors", label: "أبواب طوارئ مطابقة للمواصفات", group: "safety", order: 15 },
  { key: "alarm_exits", label: "مخارج إنذار", group: "safety", order: 16 },
  { key: "fire_exits", label: "مخارج الحريق", group: "safety", order: 17 },
  { key: "emergency_stairs", label: "سلم الطوارئ", group: "safety", order: 18 },
  { key: "fire_extinguishers", label: "طفايات حريق (فحص كل ستة أشهر)", group: "safety", order: 19 }
];
var visitSurveyChoiceEnum = import_zod.z.enum(["installation", "maintenance", "ok", "note"]);
async function ensureVisitSurveySchema(db) {
  await db.execute(import_drizzle_orm.sql`
    CREATE TABLE IF NOT EXISTS mrg_visit_surveys (
      id SERIAL PRIMARY KEY,
      visit_id INTEGER NOT NULL UNIQUE,
      contract_id INTEGER NOT NULL,
      technician_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'submitted',
      submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      reviewed_at TIMESTAMPTZ,
      reviewed_by INTEGER,
      review_note TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await db.execute(import_drizzle_orm.sql`
    CREATE TABLE IF NOT EXISTS mrg_visit_survey_items (
      id SERIAL PRIMARY KEY,
      survey_id INTEGER NOT NULL,
      item_key TEXT NOT NULL,
      item_label TEXT NOT NULL,
      item_group TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      choice TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await db.execute(import_drizzle_orm.sql`
    CREATE TABLE IF NOT EXISTS mrg_visit_survey_media (
      id SERIAL PRIMARY KEY,
      survey_id INTEGER NOT NULL,
      blob_key TEXT NOT NULL,
      kind TEXT NOT NULL,
      file_name TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL DEFAULT '',
      uploaded_by INTEGER NOT NULL DEFAULT 0,
      uploaded_by_name TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await db.execute(import_drizzle_orm.sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_visit_surveys_visit ON mrg_visit_surveys (visit_id)`);
  await db.execute(import_drizzle_orm.sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_visit_surveys_contract ON mrg_visit_surveys (contract_id)`);
  await db.execute(import_drizzle_orm.sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_visit_survey_items_survey ON mrg_visit_survey_items (survey_id)`);
  await db.execute(import_drizzle_orm.sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_visit_survey_media_survey ON mrg_visit_survey_media (survey_id)`);
}
async function ensureClientsSchema(db) {
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS client_type TEXT NOT NULL DEFAULT 'شركة'`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS cr_number TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS district TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS street TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS building_number TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS sub_number TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS postal_code TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS location_url TEXT NOT NULL DEFAULT ''`);
}
async function ensureContractsSchema(db) {
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS district TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS street TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS cr_number TEXT NOT NULL DEFAULT ''`);
}
async function ensureProjectsSchema(db) {
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_projects ADD COLUMN IF NOT EXISTS no_assignment BOOLEAN NOT NULL DEFAULT FALSE`);
}
async function ensureBranchesSchema(db) {
  await db.execute(import_drizzle_orm.sql`
    CREATE TABLE IF NOT EXISTS mrg_client_branches (
      id SERIAL PRIMARY KEY,
      client_id INTEGER NOT NULL REFERENCES mrg_clients(id) ON DELETE CASCADE,
      name TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL DEFAULT '',
      street TEXT NOT NULL DEFAULT '',
      building_number TEXT NOT NULL DEFAULT '',
      sub_number TEXT NOT NULL DEFAULT '',
      postal_code TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      location_url TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_client_branches ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_client_branches ADD COLUMN IF NOT EXISTS location_url TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_client_branches_client ON mrg_client_branches (client_id)`);
  await db.execute(import_drizzle_orm.sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_mrg_client_branches_client_name ON mrg_client_branches (client_id, name)`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_quotations ADD COLUMN IF NOT EXISTS branch_id INTEGER`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS branch_id INTEGER`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_invoices ADD COLUMN IF NOT EXISTS branch_id INTEGER`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_invoices ADD COLUMN IF NOT EXISTS branch_name TEXT NOT NULL DEFAULT ''`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_invoices ADD COLUMN IF NOT EXISTS branch_address TEXT NOT NULL DEFAULT ''`);
}
async function ensureQuotationKindSchema(db) {
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_quotations ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'assigned'`);
  await db.execute(import_drizzle_orm.sql`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mrg_quotations_kind_check') THEN
        ALTER TABLE mrg_quotations ADD CONSTRAINT mrg_quotations_kind_check CHECK (kind IN ('assigned', 'preliminary'));
      END IF;
    END $$`);
}
async function ensureQuotationOriginSchema(db) {
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_quotations ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'project'`);
  await db.execute(import_drizzle_orm.sql`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mrg_quotations_origin_check') THEN
        ALTER TABLE mrg_quotations ADD CONSTRAINT mrg_quotations_origin_check CHECK (origin IN ('project', 'visit'));
      END IF;
    END $$`);
  await db.execute(import_drizzle_orm.sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_quotations_project_origin ON mrg_quotations (project_id, origin)`);
}
async function assertProjectEditable(db, projectId, deny) {
  const quotes = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.projectId, projectId));
  if (quotes.length > 0) {
    if (deny)
      await audit(db, deny.caller.id, deny.caller.username, deny.action, deny.detail);
    throw new Error("هذا المشروع مقيّد — صدر له عرض سعر، ولا يقبل أي تعديل في شاشة إدارة المشاريع. للتعديل على العرض راجع شاشة عروض الأسعار.");
  }
}
async function assertSingleRootQuotation(db, projectId, kind) {
  const roots = await db.select().from(quotations).where(import_drizzle_orm.and(import_drizzle_orm.eq(quotations.projectId, projectId), import_drizzle_orm.eq(quotations.revision, "R1"), import_drizzle_orm.eq(quotations.origin, "project")));
  if (kind === "assigned") {
    if (roots.some((q) => (q.kind ?? "assigned") === "assigned")) {
      throw new Error("المشروع قَبِل عرض السعر — لا يُعمل له إلا عرض مسند واحد (عرض سعر واحد فقط لهذا المشروع)؛ أُنشئ له عرض مسند مسبقاً، استخدم المراجعة لإعادة التسعير");
    }
  } else {
    if (roots.some((q) => (q.kind ?? "assigned") === "assigned")) {
      throw new Error("يوجد عرض سعر مسند لهذا المشروع — لا يُنشأ عرض مبدئي بعده");
    }
    if (roots.some((q) => (q.kind ?? "assigned") === "preliminary")) {
      throw new Error("يوجد عرض سعر مبدئي واحد لهذا المشروع — استخدم المراجعة لإعادة التسعير");
    }
  }
}
async function assertQuotationNotEmpty(db, quotationId) {
  const lines = await db.select().from(quotationItems).where(import_drizzle_orm.eq(quotationItems.quotationId, quotationId));
  if (lines.length === 0) {
    throw new Error("عرض السعر فارغ — أدخل بنوده أولاً قبل المتابعة");
  }
  const quoteRows = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, quotationId));
  if (!quoteRows[0] || quoteRows[0].total <= 0) {
    throw new Error("عرض السعر بإجمالي صفر — أدخل بنوده وأسعارها أولاً قبل المتابعة");
  }
}
async function getBranchForClient(db, branchId, clientId) {
  if (!branchId)
    return null;
  const rows = await db.select().from(clientBranches).where(import_drizzle_orm.eq(clientBranches.id, branchId));
  const branch = rows[0];
  if (!branch)
    throw new Error("الفرع غير موجود");
  if (branch.clientId !== clientId) {
    throw new Error("الفرع المختار لا يتبع عميل هذا المشروع");
  }
  return branch;
}
async function generateVisitsForContract(db, contractId) {
  const rows = await db.select().from(contracts).where(import_drizzle_orm.eq(contracts.id, contractId));
  const contract = rows[0];
  if (!contract)
    return;
  await db.delete(visits).where(import_drizzle_orm.and(import_drizzle_orm.eq(visits.contractId, contractId), import_drizzle_orm.eq(visits.status, "scheduled")));
  const dates = computeVisitDates(contract.startDateHijri, contract.endDateHijri, contract.type);
  for (let i = 0;i < dates.length; i++) {
    await db.insert(visits).values({
      contractId,
      visitNo: i + 1,
      scheduledDateHijri: dates[i].hijri,
      scheduledDateGregorian: dates[i].gregorian,
      status: "scheduled",
      notes: ""
    });
  }
}
function defaultContractDates(maintenanceMonths) {
  const start = formatHijriDate(new Date);
  const months = maintenanceMonths > 0 ? maintenanceMonths : 12;
  return {
    startDateHijri: start,
    endDateHijri: addHijriMonths(start, months) ?? start
  };
}
function validateContractDates(startRaw, endRaw, fallbackMonths) {
  if (startRaw === undefined && endRaw === undefined) {
    return defaultContractDates(fallbackMonths);
  }
  const start = startRaw !== undefined ? normalizeHijriInput(startRaw) : null;
  const end = endRaw !== undefined ? normalizeHijriInput(endRaw) : null;
  if (startRaw !== undefined && !start)
    throw new Error("تاريخ هجري غير صحيح");
  if (endRaw !== undefined && !end)
    throw new Error("تاريخ هجري غير صحيح");
  const startDateHijri = start ?? defaultContractDates(fallbackMonths).startDateHijri;
  const endDateHijri = end ?? addHijriMonths(startDateHijri, fallbackMonths > 0 ? fallbackMonths : 12) ?? startDateHijri;
  const startG = parseHijriToGregorian(startDateHijri);
  const endG = parseHijriToGregorian(endDateHijri);
  if (!startG || !endG || endG.getTime() < startG.getTime()) {
    throw new Error("تاريخ نهاية العقد قبل تاريخ بدايته");
  }
  return { startDateHijri, endDateHijri };
}
async function getVisitOrThrow(db, visitId) {
  const rows = await db.select().from(visits).where(import_drizzle_orm.eq(visits.id, visitId));
  const visit = rows[0];
  if (!visit)
    throw new Error("الزيارة غير موجودة");
  return visit;
}
async function getVisitContext(db, visit) {
  const contractRows = await db.select().from(contracts).where(import_drizzle_orm.eq(contracts.id, visit.contractId));
  const contract = contractRows[0];
  const quoteRows = contract?.quotationId ? await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, contract.quotationId)) : [];
  const quotation = quoteRows[0];
  const projectId = contract?.projectId ?? quotation?.projectId ?? null;
  const projectRows = projectId ? await db.select().from(projects).where(import_drizzle_orm.eq(projects.id, projectId)) : [];
  const project = projectRows[0];
  const clientRows = project ? await db.select().from(clients).where(import_drizzle_orm.eq(clients.id, project.clientId)) : [];
  return { contract, quotation, project, client: clientRows[0] };
}
async function notifyRoleUsers(db, role, title, body, excludeUserId) {
  const all = await db.select().from(users);
  const ids = all.filter((u) => u.active && u.role === role && u.id !== excludeUserId).map((u) => u.id);
  await notifyUsers(db, ids, title, body);
}
async function ensureRepsSchema(db) {
  await db.execute(import_drizzle_orm.sql`
    CREATE TABLE IF NOT EXISTS mrg_reps (
      id SERIAL PRIMARY KEY,
      letter TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      mobile TEXT NOT NULL DEFAULT '',
      national_id TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL DEFAULT '',
      street TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await db.execute(import_drizzle_orm.sql`
    ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS rep_id INTEGER`);
  await db.execute(import_drizzle_orm.sql`
    CREATE INDEX IF NOT EXISTS idx_mrg_contracts_rep ON mrg_contracts (rep_id)`);
}
async function ensureTemplatesSchema(db) {
  await db.execute(import_drizzle_orm.sql`
    CREATE TABLE IF NOT EXISTS mrg_contract_templates (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      contract_type TEXT NOT NULL DEFAULT '',
      file_name TEXT NOT NULL DEFAULT '',
      file_data TEXT NOT NULL DEFAULT '',
      is_default BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
}
async function ensureSeedRep(db) {
  const existing = await db.select().from(reps).where(import_drizzle_orm.eq(reps.letter, "س"));
  if (existing[0])
    return;
  await db.insert(reps).values({
    letter: "س",
    name: "بصمة المشاعر",
    mobile: "",
    nationalId: "",
    city: "",
    district: "",
    street: ""
  });
}
async function nextRepSerial(db, repId, letter) {
  const counterName = `REP-${repId}`;
  const rows = await db.select().from(counters).where(import_drizzle_orm.eq(counters.name, counterName));
  let value = (rows[0]?.value ?? 0) + 1;
  let serial = formatContractSerial(letter, hijriYearYY(), value);
  while (true) {
    const used = await db.select().from(contracts).where(import_drizzle_orm.eq(contracts.serial, serial));
    if (!used[0])
      break;
    value += 1;
    serial = formatContractSerial(letter, hijriYearYY(), value);
  }
  if (rows[0]) {
    await db.update(counters).set({ value }).where(import_drizzle_orm.eq(counters.name, counterName));
  } else {
    await db.insert(counters).values({ name: counterName, value });
  }
  return serial;
}
function todayStrServer() {
  const d = new Date;
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
function mapContractStatus(status) {
  switch (status) {
    case "prepared":
      return "لم يبدأ";
    case "signed":
      return "ساري";
    case "cancelled":
      return "ملغي";
    default:
      return status;
  }
}
function composeAddress(parts) {
  return parts.filter((p) => p && p.trim().length > 0).join("، ");
}
async function postJournal(db, opts) {
  const accountRows = await db.select().from(accounts);
  const nameByCode = new Map(accountRows.map((a) => [a.code, a.name]));
  const totalDebit = round2(opts.lines.filter((l) => l.debit !== 0 || l.credit !== 0).reduce((s, l) => s + l.debit, 0));
  const totalCredit = round2(opts.lines.filter((l) => l.debit !== 0 || l.credit !== 0).reduce((s, l) => s + l.credit, 0));
  if (totalDebit !== totalCredit) {
    throw new Error(`قيد يومية غير متوازن — مدين ${totalDebit} ≠ دائن ${totalCredit}: ${opts.description}`);
  }
  for (const line of opts.lines) {
    if (line.debit === 0 && line.credit === 0)
      continue;
    await db.insert(journalEntries).values({
      entryDate: opts.dateStr,
      description: opts.description,
      accountCode: line.accountCode,
      accountName: nameByCode.get(line.accountCode) ?? "",
      debit: round2(line.debit),
      credit: round2(line.credit),
      refType: opts.refType,
      refId: opts.refId,
      createdBy: opts.createdBy
    });
  }
}
var Actions = {
  login: defineAction({
    privileged: PRIV_LOGIN,
    description: "Signs a user in with username and password against the shared server database and returns a session token.",
    request: import_zod.z.object({
      username: import_zod.z.string().trim().min(1).max(60),
      password: import_zod.z.string().min(1).max(200)
    }),
    response: import_zod.z.object({ token: import_zod.z.string(), user: userOutSchema }),
    async handler(ctx, args) {
      const db = ctx.db;
      await ensureSeed(ctx, db);
      await enforceAdminIntegrity(db);
      const rows = await db.select().from(users).where(import_drizzle_orm.eq(users.username, args.username));
      const user = rows[0];
      if (!user || !await verifySecret(args.password, user.passwordHash)) {
        await audit(db, user?.id ?? null, args.username, "login_failed", "محاولة دخول فاشلة");
        throw new Error("اسم المستخدم أو كلمة المرور غير صحيحة");
      }
      if (!user.active) {
        await audit(db, user.id, user.username, "login_failed", "حساب موقوف");
        throw new Error("هذا الحساب موقوف — راجع مدير النظام");
      }
      const token = "";
      await audit(db, user.id, user.username, "login", "تسجيل دخول ناجح");
      ctx.invalidateQueries();
      return { token, user: userOut(user) };
    }
  }),
  logout: defineAction({
    description: "Signs the current session out and records it in the audit log.",
    request: import_zod.z.object({ token: tokenField }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const user = await getAuth(ctx, args.token);
      await audit(db, user.id, user.username, "logout", "تسجيل خروج");
      return { ok: true };
    }
  }),
  me: defineAction({
    description: "Returns the signed-in user and their unread notification count.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({ user: userOutSchema, unread: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const user = await getAuth(ctx, args.token);
      const notes = await db.select().from(notifications).where(import_drizzle_orm.eq(notifications.userId, user.id));
      return {
        user: userOut(user),
        unread: notes.filter((n) => !n.read).length
      };
    }
  }),
  listUsers: defineAction({
    description: "Lists all user accounts (Users screen permission required).",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({ users: import_zod.z.array(userOutSchema) }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "users");
      const rows = await db.select().from(users).orderBy(import_drizzle_orm.asc(users.id));
      return { users: rows.map(userOut) };
    }
  }),
  createUser: defineAction({
    privileged: PRIV_HASH,
    description: "Creates a user account with a unique username, a hashed password, a role and screen permissions.",
    request: import_zod.z.object({
      token: tokenField,
      username: import_zod.z.string().trim().min(1).max(60),
      password: import_zod.z.string().min(1).max(200),
      fullName: import_zod.z.string().trim().min(1).max(120),
      role: roleEnum,
      phone: import_zod.z.string().max(30).default(""),
      permissions: import_zod.z.array(permEnum).max(21)
    }),
    response: import_zod.z.object({ id: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "users");
      if (caller.role !== "admin") {
        if (args.role === "admin") {
          await audit(db, caller.id, caller.username, "create_user_denied", "محاولة تعيين دور مدير النظام");
          throw new Error("لا يمكنك تعيين دور مدير النظام");
        }
        if (args.permissions.includes("audit")) {
          await audit(db, caller.id, caller.username, "create_user_denied", "محاولة منح صلاحية التقارير الرقابية");
          throw new Error("صلاحية التقارير الرقابية يمنحها مدير النظام فقط");
        }
      }
      const existing = await db.select().from(users).where(import_drizzle_orm.eq(users.username, args.username));
      if (existing[0]) {
        throw new Error("اسم المستخدم مستخدم مسبقًا — اختر اسمًا آخر");
      }
      const inserted = await db.insert(users).values({
        username: args.username,
        passwordHash: await hashSecret(args.password),
        fullName: args.fullName,
        role: args.role,
        phone: args.phone,
        permissions: JSON.stringify(args.permissions),
        active: true,
        rev: 1
      }).returning({ id: users.id });
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر إنشاء المستخدم");
      await audit(db, caller.id, caller.username, "create_user", `إنشاء مستخدم: ${args.username} (${args.fullName})`);
      ctx.invalidateQueries();
      return { id: row.id };
    }
  }),
  updateUser: defineAction({
    privileged: PRIV_HASH,
    description: "Edits a user account; any edit bumps the user's rev and revokes their existing sessions.",
    request: import_zod.z.object({
      token: tokenField,
      id: import_zod.z.number().int().positive(),
      fullName: import_zod.z.string().trim().min(1).max(120),
      role: roleEnum,
      phone: import_zod.z.string().max(30).default(""),
      permissions: import_zod.z.array(permEnum).max(21),
      active: import_zod.z.boolean(),
      password: import_zod.z.string().max(200).optional()
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "users");
      const rows = await db.select().from(users).where(import_drizzle_orm.eq(users.id, args.id));
      const target = rows[0];
      if (!target)
        throw new Error("المستخدم غير موجود");
      if (target.username === "1") {
        if (caller.role !== "admin") {
          throw new Error("حساب مدير النظام (1) محمي ولا يمكن تعديله");
        }
        if (!args.password || args.password.length === 0) {
          throw new Error("لحساب مدير النظام يمكن تغيير كلمة المرور فقط");
        }
        await db.update(users).set({ passwordHash: await hashSecret(args.password), rev: target.rev + 1 }).where(import_drizzle_orm.eq(users.id, args.id));
        await audit(db, caller.id, caller.username, "update_user", "تغيير كلمة مرور مدير النظام");
        ctx.invalidateQueries();
        return { ok: true };
      }
      if (caller.role !== "admin") {
        if (args.role === "admin") {
          await audit(db, caller.id, caller.username, "update_user_denied", `محاولة تعيين دور مدير النظام للمستخدم ${target.username}`);
          throw new Error("لا يمكنك تعيين دور مدير النظام");
        }
        if (args.permissions.includes("audit") && !permsOf(target).includes("audit")) {
          await audit(db, caller.id, caller.username, "update_user_denied", `محاولة منح الرقابية للمستخدم ${target.username}`);
          throw new Error("صلاحية التقارير الرقابية يمنحها مدير النظام فقط");
        }
      }
      const patch = {
        fullName: args.fullName,
        role: args.role,
        phone: args.phone,
        permissions: JSON.stringify(args.permissions),
        active: args.active,
        rev: target.rev + 1
      };
      if (args.password && args.password.length > 0) {
        patch.passwordHash = await hashSecret(args.password);
      }
      await db.update(users).set(patch).where(import_drizzle_orm.eq(users.id, args.id));
      await audit(db, caller.id, caller.username, "update_user", `تعديل مستخدم: ${target.username}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  deleteUser: defineAction({
    description: "Deletes a user account permanently (system admin only; account 1 and users with assigned tasks are protected).",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "users");
      const rows = await db.select().from(users).where(import_drizzle_orm.eq(users.id, args.id));
      const target = rows[0];
      if (!target)
        throw new Error("المستخدم غير موجود");
      if (target.username === "1") {
        throw new Error("حساب مدير النظام (1) محمي ولا يمكن حذفه");
      }
      if (caller.role !== "admin") {
        await audit(db, caller.id, caller.username, "delete_user_denied", `محاولة حذف المستخدم ${target.username}`);
        throw new Error("حذف المستخدمين من صلاحية مدير النظام فقط");
      }
      const tasks = await db.select().from(assignments).where(import_drizzle_orm.eq(assignments.technicianId, args.id));
      if (tasks.length > 0) {
        throw new Error("لا يمكن حذف مستخدم لديه مهام مسندة — أوقفه بدلًا من حذفه");
      }
      await db.delete(users).where(import_drizzle_orm.eq(users.id, args.id));
      await audit(db, caller.id, caller.username, "delete_user", `حذف مستخدم: ${target.username}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  getSettings: defineAction({
    privileged: PRIV_HASH,
    description: "Returns the company settings used across screens and print templates.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      companyName: import_zod.z.string(),
      ownerName: import_zod.z.string(),
      ownerPhone: import_zod.z.string(),
      taxNumber: import_zod.z.string(),
      crNumber: import_zod.z.string(),
      city: import_zod.z.string(),
      district: import_zod.z.string(),
      street: import_zod.z.string(),
      building: import_zod.z.string(),
      postalCode: import_zod.z.string(),
      subNumber: import_zod.z.string(),
      currency: import_zod.z.string(),
      taxRate: import_zod.z.number(),
      openingBank: import_zod.z.number(),
      openingCash: import_zod.z.number()
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      await getAuth(ctx, args.token);
      await ensureSeed(ctx, db);
      const rows = await db.select().from(settings).where(import_drizzle_orm.eq(settings.id, 1));
      const s = rows[0];
      if (!s)
        throw new Error("الإعدادات غير موجودة");
      return {
        companyName: s.companyName,
        ownerName: s.ownerName,
        ownerPhone: s.ownerPhone,
        taxNumber: s.taxNumber,
        crNumber: s.crNumber,
        city: s.city,
        district: s.district,
        street: s.street,
        building: s.building,
        postalCode: s.postalCode,
        subNumber: s.subNumber,
        currency: s.currency,
        taxRate: s.taxRate,
        openingBank: s.openingBank,
        openingCash: s.openingCash
      };
    }
  }),
  verifySetupCode: defineAction({
    privileged: PRIV_VERIFY,
    description: "Checks the system-setup code (default 1805) before opening system setup.",
    request: import_zod.z.object({ token: tokenField, code: import_zod.z.string().min(1).max(40) }),
    response: import_zod.z.object({ valid: import_zod.z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "settings");
      const rows = await db.select().from(settings).where(import_drizzle_orm.eq(settings.id, 1));
      const s = rows[0];
      const valid = s ? await verifySecret(args.code, s.setupCodeHash) : false;
      if (!valid) {
        await audit(db, caller.id, caller.username, "setup_code_failed", "رمز تهيئة غير صحيح");
      }
      return { valid };
    }
  }),
  updateSettings: defineAction({
    privileged: PRIV_VERIFY,
    description: "Saves company data, tax rate and opening balances — requires the system-setup code.",
    request: import_zod.z.object({
      token: tokenField,
      code: import_zod.z.string().min(1).max(40),
      companyName: import_zod.z.string().trim().min(1).max(160),
      ownerName: import_zod.z.string().max(120).default(""),
      ownerPhone: import_zod.z.string().max(30).default(""),
      taxNumber: import_zod.z.string().max(40).default(""),
      crNumber: import_zod.z.string().max(40).default(""),
      city: import_zod.z.string().max(80).default(""),
      district: import_zod.z.string().max(80).default(""),
      street: import_zod.z.string().max(120).default(""),
      building: import_zod.z.string().max(40).default(""),
      postalCode: import_zod.z.string().max(20).default(""),
      subNumber: import_zod.z.string().max(20).default(""),
      currency: import_zod.z.string().max(20).default("ر.س"),
      taxRate: import_zod.z.number().min(0).max(100),
      openingBank: import_zod.z.number().min(0),
      openingCash: import_zod.z.number().min(0)
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "settings");
      const rows = await db.select().from(settings).where(import_drizzle_orm.eq(settings.id, 1));
      const s = rows[0];
      if (!s || !await verifySecret(args.code, s.setupCodeHash)) {
        await audit(db, caller.id, caller.username, "setup_code_failed", "محاولة حفظ إعدادات برمز خاطئ");
        throw new Error("رمز تهيئة النظام غير صحيح");
      }
      await db.update(settings).set({
        companyName: args.companyName,
        ownerName: args.ownerName,
        ownerPhone: args.ownerPhone,
        taxNumber: args.taxNumber,
        crNumber: args.crNumber,
        city: args.city,
        district: args.district,
        street: args.street,
        building: args.building,
        postalCode: args.postalCode,
        subNumber: args.subNumber,
        currency: args.currency,
        taxRate: args.taxRate,
        openingBank: args.openingBank,
        openingCash: args.openingCash
      }).where(import_drizzle_orm.eq(settings.id, 1));
      await audit(db, caller.id, caller.username, "update_settings", "حفظ بيانات تهيئة النظام");
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  changeSetupCode: defineAction({
    privileged: PRIV_HASH_VERIFY,
    description: "Changes the system-setup code after verifying the current one.",
    request: import_zod.z.object({
      token: tokenField,
      currentCode: import_zod.z.string().min(1).max(40),
      newCode: import_zod.z.string().trim().min(4).max(40)
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "settings");
      const rows = await db.select().from(settings).where(import_drizzle_orm.eq(settings.id, 1));
      const s = rows[0];
      if (!s || !await verifySecret(args.currentCode, s.setupCodeHash)) {
        throw new Error("الرمز الحالي غير صحيح");
      }
      await db.update(settings).set({ setupCodeHash: await hashSecret(args.newCode) }).where(import_drizzle_orm.eq(settings.id, 1));
      await audit(db, caller.id, caller.username, "change_setup_code", "تغيير رمز تهيئة النظام");
      return { ok: true };
    }
  }),
  listClients: defineAction({
    description: "Lists all clients.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      clients: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        code: import_zod.z.string(),
        name: import_zod.z.string(),
        clientType: import_zod.z.string(),
        phone: import_zod.z.string(),
        crNumber: import_zod.z.string(),
        taxNumber: import_zod.z.string(),
        email: import_zod.z.string(),
        city: import_zod.z.string(),
        district: import_zod.z.string(),
        street: import_zod.z.string(),
        buildingNumber: import_zod.z.string(),
        subNumber: import_zod.z.string(),
        postalCode: import_zod.z.string(),
        address: import_zod.z.string(),
        locationUrl: import_zod.z.string(),
        openingBalance: import_zod.z.number(),
        contractsCount: import_zod.z.number(),
        createdAt: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients", "reports", "finance_approval", "accounts", "quotations"]);
      await ensureClientsSchema(db);
      const rows = await db.select().from(clients).orderBy(import_drizzle_orm.asc(clients.name));
      const contractRows = await db.select().from(contracts);
      const projectRows = await db.select().from(projects);
      const quoteRows = await db.select().from(quotations);
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const contractsByClient = new Map;
      for (const c of contractRows) {
        const project = (c.projectId ? projectById.get(c.projectId) : undefined) ?? (c.quotationId ? projectById.get(quoteById.get(c.quotationId)?.projectId ?? -1) : undefined);
        if (project) {
          contractsByClient.set(project.clientId, (contractsByClient.get(project.clientId) ?? 0) + 1);
        }
      }
      return {
        clients: rows.map((c) => ({
          id: c.id,
          code: `CL-${String(c.id).padStart(4, "0")}`,
          name: c.name,
          clientType: c.clientType,
          phone: c.phone,
          crNumber: c.crNumber,
          taxNumber: c.taxNumber,
          email: c.email,
          city: c.city,
          district: c.district,
          street: c.street,
          buildingNumber: c.buildingNumber,
          subNumber: c.subNumber,
          postalCode: c.postalCode,
          address: c.address,
          locationUrl: c.locationUrl ?? "",
          openingBalance: c.openingBalance,
          contractsCount: contractsByClient.get(c.id) ?? 0,
          createdAt: c.createdAt.toISOString()
        }))
      };
    }
  }),
  createClient: defineAction({
    description: "Registers a new client in Projects management.",
    request: import_zod.z.object({
      token: tokenField,
      name: import_zod.z.string().trim().min(1).max(160),
      clientType: import_zod.z.enum(["شركة", "مؤسسة", "جهة حكومية", "فرد (شخص)"]).default("شركة"),
      phone: import_zod.z.string().max(30).default(""),
      crNumber: import_zod.z.string().max(40).default(""),
      taxNumber: import_zod.z.string().max(40).default(""),
      email: import_zod.z.string().max(120).default(""),
      city: import_zod.z.string().max(80).default(""),
      district: import_zod.z.string().max(80).default(""),
      street: import_zod.z.string().max(120).default(""),
      buildingNumber: import_zod.z.string().max(20).default(""),
      subNumber: import_zod.z.string().max(20).default(""),
      postalCode: import_zod.z.string().max(20).default(""),
      locationUrl: import_zod.z.string().max(500).default("")
    }),
    response: import_zod.z.object({ id: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients"]);
      await ensureClientsSchema(db);
      const inserted = await db.insert(clients).values({
        name: args.name,
        clientType: args.clientType,
        phone: args.phone,
        crNumber: args.crNumber,
        taxNumber: args.taxNumber,
        email: args.email,
        city: args.city,
        district: args.district,
        street: args.street,
        buildingNumber: args.buildingNumber,
        subNumber: args.subNumber,
        postalCode: args.postalCode,
        locationUrl: args.locationUrl,
        address: composeAddress([args.city, args.district, args.street, args.buildingNumber])
      }).returning({ id: clients.id });
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر إنشاء العميل");
      await audit(db, caller.id, caller.username, "create_client", `عميل جديد: ${args.name}`);
      ctx.invalidateQueries();
      return { id: row.id };
    }
  }),
  updateClient: defineAction({
    description: "Edits a client's data.",
    request: import_zod.z.object({
      token: tokenField,
      id: import_zod.z.number().int().positive(),
      name: import_zod.z.string().trim().min(1).max(160),
      clientType: import_zod.z.enum(["شركة", "مؤسسة", "جهة حكومية", "فرد (شخص)"]).optional(),
      phone: import_zod.z.string().max(30).optional(),
      crNumber: import_zod.z.string().max(40).default(""),
      taxNumber: import_zod.z.string().max(40).default(""),
      email: import_zod.z.string().max(120).optional(),
      city: import_zod.z.string().max(80).default(""),
      district: import_zod.z.string().max(80).default(""),
      street: import_zod.z.string().max(120).default(""),
      buildingNumber: import_zod.z.string().max(20).default(""),
      subNumber: import_zod.z.string().max(20).default(""),
      postalCode: import_zod.z.string().max(20).default(""),
      locationUrl: import_zod.z.string().max(500).optional()
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients", "finance_approval", "accounts"]);
      await ensureClientsSchema(db);
      await db.update(clients).set({
        name: args.name,
        ...args.clientType !== undefined ? { clientType: args.clientType } : {},
        ...args.phone !== undefined ? { phone: args.phone } : {},
        crNumber: args.crNumber,
        taxNumber: args.taxNumber,
        ...args.email !== undefined ? { email: args.email } : {},
        city: args.city,
        district: args.district,
        street: args.street,
        buildingNumber: args.buildingNumber,
        subNumber: args.subNumber,
        postalCode: args.postalCode,
        ...args.locationUrl !== undefined ? { locationUrl: args.locationUrl } : {},
        address: composeAddress([args.city, args.district, args.street, args.buildingNumber])
      }).where(import_drizzle_orm.eq(clients.id, args.id));
      await audit(db, caller.id, caller.username, "update_client", `تعديل عميل: ${args.name}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  deleteClient: defineAction({
    description: "Deletes a client that has no projects yet (delete protection).",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients"]);
      await ensureBranchesSchema(db);
      const linked = await db.select().from(projects).where(import_drizzle_orm.eq(projects.clientId, args.id));
      if (linked.length > 0) {
        await audit(db, caller.id, caller.username, "delete_client_denied", `محاولة حذف عميل لديه مشاريع مسجلة رقم ${args.id}`);
        throw new Error("لا يمكن حذف عميل لديه مشاريع مسجلة");
      }
      const branches = await db.select().from(clientBranches).where(import_drizzle_orm.eq(clientBranches.clientId, args.id));
      if (branches.length > 0) {
        await audit(db, caller.id, caller.username, "delete_client_denied", `محاولة حذف عميل لديه فروع مسجلة رقم ${args.id}`);
        throw new Error("لا يمكن حذف عميل لديه فروع مسجلة — احذف الفروع أولًا");
      }
      await db.delete(clients).where(import_drizzle_orm.eq(clients.id, args.id));
      await audit(db, caller.id, caller.username, "delete_client", `حذف عميل رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  listBranches: defineAction({
    description: "Lists a client's branches with the parent client's tax/CR numbers (inherited, read-only).",
    request: import_zod.z.object({ token: tokenField, clientId: import_zod.z.number().int().positive() }),
    response: import_zod.z.object({
      branches: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        clientId: import_zod.z.number(),
        name: import_zod.z.string(),
        city: import_zod.z.string(),
        district: import_zod.z.string(),
        street: import_zod.z.string(),
        buildingNumber: import_zod.z.string(),
        subNumber: import_zod.z.string(),
        postalCode: import_zod.z.string(),
        address: import_zod.z.string(),
        phone: import_zod.z.string(),
        locationUrl: import_zod.z.string(),
        taxNumber: import_zod.z.string(),
        crNumber: import_zod.z.string(),
        createdAt: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients"]);
      await ensureBranchesSchema(db);
      const clientRows = await db.select().from(clients).where(import_drizzle_orm.eq(clients.id, args.clientId));
      const client = clientRows[0];
      if (!client)
        throw new Error("العميل غير موجود");
      const rows = await db.select().from(clientBranches).where(import_drizzle_orm.eq(clientBranches.clientId, args.clientId)).orderBy(import_drizzle_orm.asc(clientBranches.name));
      return {
        branches: rows.map((b) => ({
          id: b.id,
          clientId: b.clientId,
          name: b.name,
          city: b.city,
          district: b.district,
          street: b.street,
          buildingNumber: b.buildingNumber,
          subNumber: b.subNumber,
          postalCode: b.postalCode,
          address: b.address,
          phone: b.phone ?? "",
          locationUrl: b.locationUrl ?? "",
          taxNumber: client.taxNumber,
          crNumber: client.crNumber,
          createdAt: b.createdAt.toISOString()
        }))
      };
    }
  }),
  createBranch: defineAction({
    description: "Adds a branch to a client (name + address only; tax/CR inherited from the parent client).",
    request: import_zod.z.object({
      token: tokenField,
      clientId: import_zod.z.number().int().positive(),
      name: import_zod.z.string().trim().min(1).max(160),
      city: import_zod.z.string().max(80).default(""),
      district: import_zod.z.string().max(80).default(""),
      street: import_zod.z.string().max(120).default(""),
      buildingNumber: import_zod.z.string().max(20).default(""),
      subNumber: import_zod.z.string().max(20).default(""),
      postalCode: import_zod.z.string().max(20).default(""),
      phone: import_zod.z.string().max(30).default(""),
      locationUrl: import_zod.z.string().max(500).default("")
    }),
    response: import_zod.z.object({ id: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients"]);
      await ensureBranchesSchema(db);
      const clientRows = await db.select().from(clients).where(import_drizzle_orm.eq(clients.id, args.clientId));
      if (!clientRows[0])
        throw new Error("العميل غير موجود");
      const clash = await db.select().from(clientBranches).where(import_drizzle_orm.and(import_drizzle_orm.eq(clientBranches.clientId, args.clientId), import_drizzle_orm.eq(clientBranches.name, args.name)));
      if (clash[0])
        throw new Error("يوجد فرع بهذا الاسم لهذا العميل");
      let inserted;
      try {
        inserted = await db.insert(clientBranches).values({
          clientId: args.clientId,
          name: args.name,
          city: args.city,
          district: args.district,
          street: args.street,
          buildingNumber: args.buildingNumber,
          subNumber: args.subNumber,
          postalCode: args.postalCode,
          phone: args.phone,
          locationUrl: args.locationUrl,
          address: composeAddress([args.city, args.district, args.street, args.buildingNumber])
        }).returning({ id: clientBranches.id });
      } catch (e) {
        if (e instanceof Error && e.message.includes("duplicate key")) {
          throw new Error("يوجد فرع بهذا الاسم لهذا العميل");
        }
        throw e;
      }
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر إنشاء الفرع");
      await audit(db, caller.id, caller.username, "create_branch", `فرع جديد «${args.name}» للعميل ${clientRows[0].name}`);
      ctx.invalidateQueries();
      return { id: row.id };
    }
  }),
  updateBranch: defineAction({
    description: "Edits a client's branch (name + address only).",
    request: import_zod.z.object({
      token: tokenField,
      id: import_zod.z.number().int().positive(),
      name: import_zod.z.string().trim().min(1).max(160),
      city: import_zod.z.string().max(80).default(""),
      district: import_zod.z.string().max(80).default(""),
      street: import_zod.z.string().max(120).default(""),
      buildingNumber: import_zod.z.string().max(20).default(""),
      subNumber: import_zod.z.string().max(20).default(""),
      postalCode: import_zod.z.string().max(20).default(""),
      phone: import_zod.z.string().max(30).optional(),
      locationUrl: import_zod.z.string().max(500).optional()
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients"]);
      await ensureBranchesSchema(db);
      const rows = await db.select().from(clientBranches).where(import_drizzle_orm.eq(clientBranches.id, args.id));
      if (!rows[0])
        throw new Error("الفرع غير موجود");
      const clash = await db.select().from(clientBranches).where(import_drizzle_orm.and(import_drizzle_orm.eq(clientBranches.clientId, rows[0].clientId), import_drizzle_orm.eq(clientBranches.name, args.name)));
      if (clash.some((b) => b.id !== args.id)) {
        throw new Error("يوجد فرع بهذا الاسم لهذا العميل");
      }
      await db.update(clientBranches).set({
        name: args.name,
        city: args.city,
        district: args.district,
        street: args.street,
        buildingNumber: args.buildingNumber,
        subNumber: args.subNumber,
        postalCode: args.postalCode,
        ...args.phone !== undefined ? { phone: args.phone } : {},
        ...args.locationUrl !== undefined ? { locationUrl: args.locationUrl } : {},
        address: composeAddress([args.city, args.district, args.street, args.buildingNumber])
      }).where(import_drizzle_orm.eq(clientBranches.id, args.id));
      await audit(db, caller.id, caller.username, "update_branch", `تعديل فرع: ${args.name}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  deleteBranch: defineAction({
    description: "Deletes a branch only when no quotation or contract references it (delete protection).",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "clients"]);
      await ensureBranchesSchema(db);
      await ensureQuotationKindSchema(db);
      const rows = await db.select().from(clientBranches).where(import_drizzle_orm.eq(clientBranches.id, args.id));
      const branch = rows[0];
      if (!branch)
        throw new Error("الفرع غير موجود");
      const [linkedQuotes, linkedContracts, linkedInvoices] = await Promise.all([
        db.select().from(quotations).where(import_drizzle_orm.eq(quotations.branchId, args.id)),
        db.select().from(contracts).where(import_drizzle_orm.eq(contracts.branchId, args.id)),
        db.select().from(invoices).where(import_drizzle_orm.eq(invoices.branchId, args.id))
      ]);
      if (linkedQuotes.length > 0 || linkedContracts.length > 0 || linkedInvoices.length > 0) {
        await audit(db, caller.id, caller.username, "delete_branch_denied", `محاولة حذف فرع مرتبط بعروض أسعار أو عقود أو فواتير «${branch.name}» رقم ${args.id}`);
        throw new Error("لا يمكن حذف فرع مرتبط بعروض أسعار أو عقود أو فواتير");
      }
      await db.delete(clientBranches).where(import_drizzle_orm.eq(clientBranches.id, args.id));
      await audit(db, caller.id, caller.username, "delete_branch", `حذف فرع «${branch.name}» رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  listReps: defineAction({
    description: "Lists reps with their contract count and next contract serial.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      reps: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        letter: import_zod.z.string(),
        name: import_zod.z.string(),
        mobile: import_zod.z.string(),
        nationalId: import_zod.z.string(),
        city: import_zod.z.string(),
        district: import_zod.z.string(),
        street: import_zod.z.string(),
        contractCount: import_zod.z.number(),
        nextSerial: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["reps", "contracts"]);
      await ensureRepsSchema(db);
      const rows = await db.select().from(reps).orderBy(import_drizzle_orm.asc(reps.name));
      const contractRows = await db.select().from(contracts);
      const yy = hijriYearYY();
      return {
        reps: rows.map((r) => {
          const contractCount = contractRows.filter((c) => c.repId === r.id).length;
          return {
            id: r.id,
            letter: r.letter,
            name: r.name,
            mobile: r.mobile,
            nationalId: r.nationalId,
            city: r.city,
            district: r.district,
            street: r.street,
            contractCount,
            nextSerial: formatContractSerial(r.letter, yy, contractCount + 1)
          };
        })
      };
    }
  }),
  createRep: defineAction({
    description: "Registers a new rep (مندوب) with a unique single Arabic letter.",
    request: import_zod.z.object({
      token: tokenField,
      letter: import_zod.z.string().trim().regex(/^[\u0621-\u064A]$/, "حرف المندوب حرف عربي واحد"),
      name: import_zod.z.string().trim().min(1).max(160),
      mobile: import_zod.z.string().max(30).default(""),
      nationalId: import_zod.z.string().max(30).default(""),
      city: import_zod.z.string().max(80).default(""),
      district: import_zod.z.string().max(80).default(""),
      street: import_zod.z.string().max(120).default("")
    }),
    response: import_zod.z.object({ id: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["reps"]);
      await ensureRepsSchema(db);
      const existing = await db.select().from(reps).where(import_drizzle_orm.eq(reps.letter, args.letter));
      if (existing[0])
        throw new Error("هذا الحرف مستخدم لمندوب آخر");
      let inserted;
      try {
        inserted = await db.insert(reps).values({
          letter: args.letter,
          name: args.name,
          mobile: args.mobile,
          nationalId: args.nationalId,
          city: args.city,
          district: args.district,
          street: args.street
        }).returning({ id: reps.id });
      } catch (e) {
        if (e instanceof Error && e.message.includes("duplicate key")) {
          throw new Error("هذا الحرف مستخدم لمندوب آخر");
        }
        throw e;
      }
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر إنشاء المندوب");
      await audit(db, caller.id, caller.username, "create_rep", `مندوب جديد: ${args.name} (${args.letter})`);
      ctx.invalidateQueries();
      return { id: row.id };
    }
  }),
  updateRep: defineAction({
    description: "Edits a rep's data; the letter stays a unique single Arabic letter.",
    request: import_zod.z.object({
      token: tokenField,
      id: import_zod.z.number().int().positive(),
      letter: import_zod.z.string().trim().regex(/^[\u0621-\u064A]$/, "حرف المندوب حرف عربي واحد"),
      name: import_zod.z.string().trim().min(1).max(160),
      mobile: import_zod.z.string().max(30).default(""),
      nationalId: import_zod.z.string().max(30).default(""),
      city: import_zod.z.string().max(80).default(""),
      district: import_zod.z.string().max(80).default(""),
      street: import_zod.z.string().max(120).default("")
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["reps"]);
      await ensureRepsSchema(db);
      const clash = await db.select().from(reps).where(import_drizzle_orm.eq(reps.letter, args.letter));
      if (clash.some((r) => r.id !== args.id)) {
        throw new Error("هذا الحرف مستخدم لمندوب آخر");
      }
      try {
        await db.update(reps).set({
          letter: args.letter,
          name: args.name,
          mobile: args.mobile,
          nationalId: args.nationalId,
          city: args.city,
          district: args.district,
          street: args.street
        }).where(import_drizzle_orm.eq(reps.id, args.id));
      } catch (e) {
        if (e instanceof Error && e.message.includes("duplicate key")) {
          throw new Error("هذا الحرف مستخدم لمندوب آخر");
        }
        throw e;
      }
      await audit(db, caller.id, caller.username, "update_rep", `تعديل مندوب: ${args.name} (${args.letter})`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  deleteRep: defineAction({
    description: "Deletes a rep that has no contracts yet (delete protection).",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["reps"]);
      await ensureRepsSchema(db);
      const linked = await db.select().from(contracts).where(import_drizzle_orm.eq(contracts.repId, args.id));
      if (linked.length > 0) {
        await audit(db, caller.id, caller.username, "delete_rep_denied", `محاولة حذف مندوب لديه عقود رقم ${args.id}`);
        throw new Error("لا يمكن حذف مندوب لديه عقود مسجلة");
      }
      await db.delete(reps).where(import_drizzle_orm.eq(reps.id, args.id));
      await audit(db, caller.id, caller.username, "delete_rep", `حذف مندوب رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  listTemplates: defineAction({
    description: "Lists contract Word templates (without file data).",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      templates: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        name: import_zod.z.string(),
        contractType: import_zod.z.string(),
        fileName: import_zod.z.string(),
        isDefault: import_zod.z.boolean(),
        createdAt: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["contracts"]);
      await ensureTemplatesSchema(db);
      const rows = await db.select().from(contractTemplates).orderBy(import_drizzle_orm.asc(contractTemplates.name));
      return {
        templates: rows.map((t) => ({
          id: t.id,
          name: t.name,
          contractType: t.contractType,
          fileName: t.fileName,
          isDefault: t.isDefault,
          createdAt: t.createdAt.toISOString()
        }))
      };
    }
  }),
  getTemplate: defineAction({
    description: "Returns one contract template with its full file data URL.",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: import_zod.z.object({
      id: import_zod.z.number(),
      name: import_zod.z.string(),
      fileName: import_zod.z.string(),
      fileData: import_zod.z.string()
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["contracts"]);
      await ensureTemplatesSchema(db);
      const rows = await db.select().from(contractTemplates).where(import_drizzle_orm.eq(contractTemplates.id, args.id));
      const row = rows[0];
      if (!row)
        throw new Error("القالب غير موجود");
      return {
        id: row.id,
        name: row.name,
        fileName: row.fileName,
        fileData: row.fileData
      };
    }
  }),
  uploadTemplate: defineAction({
    description: "Uploads a ready-made contract Word (.docx) template.",
    request: import_zod.z.object({
      token: tokenField,
      name: import_zod.z.string().trim().min(1).max(160),
      contractType: import_zod.z.union([
        import_zod.z.literal(""),
        import_zod.z.enum(["عقود صيانة", "عقود كاميرات", "عقود نظافة (مشهد)", "عقود مكافحة حشرات"])
      ]),
      fileName: import_zod.z.string().trim().min(1).max(200),
      fileData: import_zod.z.string().min(1)
    }),
    response: import_zod.z.object({ id: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contract_template_edit");
      await ensureTemplatesSchema(db);
      const error = validateTemplateUpload({
        fileName: args.fileName,
        fileData: args.fileData
      });
      if (error)
        throw new Error(error);
      const inserted = await db.insert(contractTemplates).values({
        name: args.name,
        contractType: args.contractType,
        fileName: args.fileName,
        fileData: args.fileData,
        isDefault: false
      }).returning({ id: contractTemplates.id });
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر رفع القالب");
      await audit(db, caller.id, caller.username, "upload_template", `رفع قالب عقد: ${args.name}`);
      ctx.invalidateQueries();
      return { id: row.id };
    }
  }),
  deleteTemplate: defineAction({
    description: "Deletes a contract template (the default template is protected).",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contract_template_edit");
      await ensureTemplatesSchema(db);
      const rows = await db.select().from(contractTemplates).where(import_drizzle_orm.eq(contractTemplates.id, args.id));
      const row = rows[0];
      if (!row)
        throw new Error("القالب غير موجود");
      if (row.isDefault) {
        throw new Error("لا يمكن حذف القالب الافتراضي — عيّن قالبًا افتراضيًا آخر أولًا");
      }
      await db.delete(contractTemplates).where(import_drizzle_orm.eq(contractTemplates.id, args.id));
      await audit(db, caller.id, caller.username, "delete_template", `حذف قالب عقد رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  setDefaultTemplate: defineAction({
    description: "Makes one contract template the default for generating contracts.",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contract_template_edit");
      await ensureTemplatesSchema(db);
      const rows = await db.select().from(contractTemplates).where(import_drizzle_orm.eq(contractTemplates.id, args.id));
      const row = rows[0];
      if (!row)
        throw new Error("القالب غير موجود");
      await db.update(contractTemplates).set({ isDefault: false }).where(import_drizzle_orm.ne(contractTemplates.id, args.id));
      await db.update(contractTemplates).set({ isDefault: true }).where(import_drizzle_orm.eq(contractTemplates.id, args.id));
      await audit(db, caller.id, caller.username, "set_default_template", `تعيين قالب افتراضي: ${row.name}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  listProjects: defineAction({
    description: "Lists projects with their client, assigned technicians and acceptance state.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      projects: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        serial: import_zod.z.string(),
        clientId: import_zod.z.number(),
        clientName: import_zod.z.string(),
        clientPhone: import_zod.z.string(),
        type: import_zod.z.string(),
        address: import_zod.z.string(),
        description: import_zod.z.string(),
        status: import_zod.z.string(),
        siteReport: import_zod.z.string(),
        inspectionReason: import_zod.z.string(),
        decidedByName: import_zod.z.string(),
        decidedAt: import_zod.z.string().nullable(),
        noAssignment: import_zod.z.boolean(),
        locked: import_zod.z.boolean(),
        hasQuotation: import_zod.z.boolean(),
        hasLiveQuotation: import_zod.z.boolean(),
        createdAt: import_zod.z.string(),
        assignments: import_zod.z.array(import_zod.z.object({
          id: import_zod.z.number(),
          technicianId: import_zod.z.number(),
          technicianName: import_zod.z.string(),
          technicianPhone: import_zod.z.string(),
          acceptedAt: import_zod.z.string().nullable(),
          acceptedName: import_zod.z.string()
        }))
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "quotations", "dashboard"]);
      await ensureProjectsSchema(db);
      const projectRows = await db.select().from(projects).orderBy(import_drizzle_orm.desc(projects.id));
      const clientRows = await db.select().from(clients);
      const userRows = await db.select().from(users);
      const assignmentRows = await db.select().from(assignments);
      const quoteRows = await db.select().from(quotations);
      const lockedProjectIds = new Set(quoteRows.map((q) => q.projectId));
      const liveQuotationProjectIds = new Set(quoteRows.filter((q) => !q.supersededBy).map((q) => q.projectId));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const userById = new Map(userRows.map((u) => [u.id, u]));
      return {
        projects: projectRows.map((p) => {
          const client = clientById.get(p.clientId);
          return {
            id: p.id,
            serial: p.serial,
            clientId: p.clientId,
            clientName: client?.name ?? "—",
            clientPhone: client?.phone ?? "",
            type: p.type,
            address: p.address,
            description: p.description,
            status: p.status,
            siteReport: p.siteReport,
            inspectionReason: p.inspectionReason,
            decidedByName: p.decidedByName,
            decidedAt: p.decidedAt ? p.decidedAt.toISOString() : null,
            noAssignment: p.noAssignment,
            locked: lockedProjectIds.has(p.id),
            hasQuotation: lockedProjectIds.has(p.id),
            hasLiveQuotation: liveQuotationProjectIds.has(p.id),
            createdAt: p.createdAt.toISOString(),
            assignments: assignmentRows.filter((a) => a.projectId === p.id).map((a) => {
              const tech = userById.get(a.technicianId);
              return {
                id: a.id,
                technicianId: a.technicianId,
                technicianName: tech?.fullName ?? "—",
                technicianPhone: tech?.phone ?? "",
                acceptedAt: a.acceptedAt ? a.acceptedAt.toISOString() : null,
                acceptedName: a.acceptedName
              };
            })
          };
        })
      };
    }
  }),
  createProject: defineAction({
    description: "Creates a project for a client with an automatic non-repeating serial (P-0001).",
    request: import_zod.z.object({
      token: tokenField,
      clientId: import_zod.z.number().int().positive(),
      type: import_zod.z.string().trim().max(120).default(""),
      address: import_zod.z.string().max(300).default(""),
      description: import_zod.z.string().max(1000).default(""),
      serial: import_zod.z.string().trim().max(30).optional()
    }),
    response: import_zod.z.object({ id: import_zod.z.number(), serial: import_zod.z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      const clientRows = await db.select().from(clients).where(import_drizzle_orm.eq(clients.id, args.clientId));
      if (!clientRows[0])
        throw new Error("العميل غير موجود");
      let serial = args.serial?.trim() ?? "";
      if (serial) {
        const used = await db.select().from(projects).where(import_drizzle_orm.eq(projects.serial, serial));
        if (used[0])
          throw new Error("رقم المشروع مستخدم مسبقًا — الأرقام لا تتكرر");
      } else {
        serial = await nextSerial(db, "P", "P", async (s) => {
          const used = await db.select().from(projects).where(import_drizzle_orm.eq(projects.serial, s));
          return !!used[0];
        });
      }
      const inserted = await db.insert(projects).values({
        serial,
        clientId: args.clientId,
        type: args.type,
        address: args.address,
        description: args.description,
        status: "new",
        createdBy: caller.id
      }).returning({ id: projects.id });
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر إنشاء المشروع");
      await audit(db, caller.id, caller.username, "create_project", `مشروع جديد ${serial} للعميل ${clientRows[0].name}`);
      ctx.invalidateQueries();
      return { id: row.id, serial };
    }
  }),
  updateProject: defineAction({
    description: "Edits a project's type, address, description or serial (serial must stay unique).",
    request: import_zod.z.object({
      token: tokenField,
      id: import_zod.z.number().int().positive(),
      type: import_zod.z.string().trim().max(120).optional(),
      address: import_zod.z.string().max(300).optional(),
      description: import_zod.z.string().max(1000).default(""),
      serial: import_zod.z.string().trim().min(1).max(30)
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      const rows = await db.select().from(projects).where(import_drizzle_orm.eq(projects.id, args.id));
      const project = rows[0];
      if (!project)
        throw new Error("المشروع غير موجود");
      await assertProjectEditable(db, args.id, { caller, action: "update_project_denied", detail: `محاولة تعديل مشروع مقيّد له عرض سعر ${project.serial}` });
      if (args.serial !== project.serial) {
        const used = await db.select().from(projects).where(import_drizzle_orm.eq(projects.serial, args.serial));
        if (used[0])
          throw new Error("رقم المشروع مستخدم مسبقًا — الأرقام لا تتكرر");
      }
      const patch = {
        description: args.description,
        serial: args.serial
      };
      if (args.type !== undefined)
        patch.type = args.type;
      if (args.address !== undefined)
        patch.address = args.address;
      await db.update(projects).set(patch).where(import_drizzle_orm.eq(projects.id, args.id));
      await audit(db, caller.id, caller.username, "update_project", `تعديل مشروع ${args.serial}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  deleteProject: defineAction({
    description: "Deletes a project only when no work has been done on it (no assignments, media or quotations).",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      const [asg, media, quotes] = await Promise.all([
        db.select().from(assignments).where(import_drizzle_orm.eq(assignments.projectId, args.id)),
        db.select().from(siteMedia).where(import_drizzle_orm.eq(siteMedia.projectId, args.id)),
        db.select().from(quotations).where(import_drizzle_orm.eq(quotations.projectId, args.id))
      ]);
      if (asg.length > 0 || media.length > 0 || quotes.length > 0) {
        throw new Error("لا يمكن حذف مشروع تم العمل عليه (إسناد/معاينة/عروض أسعار)");
      }
      await db.delete(projects).where(import_drizzle_orm.eq(projects.id, args.id));
      await audit(db, caller.id, caller.username, "delete_project", `حذف مشروع رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  setNoAssignment: defineAction({
    description: "Marks a project as «عدم الإسناد» (no technicians assigned) so a quotation can be created without a site inspection — ملاحظة 3 (v001.003).",
    request: import_zod.z.object({
      token: tokenField,
      projectId: import_zod.z.number().int().positive(),
      noAssignment: import_zod.z.boolean()
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      await ensureProjectsSchema(db);
      const rows = await db.select().from(projects).where(import_drizzle_orm.eq(projects.id, args.projectId));
      const project = rows[0];
      if (!project)
        throw new Error("المشروع غير موجود");
      await assertProjectEditable(db, args.projectId, { caller, action: "set_no_assignment_denied", detail: `محاولة تبديل «عدم الإسناد» لمشروع مقيّد له عرض سعر ${project.serial}` });
      await db.update(projects).set({ noAssignment: args.noAssignment }).where(import_drizzle_orm.eq(projects.id, args.projectId));
      await audit(db, caller.id, caller.username, "set_no_assignment", `${args.noAssignment ? "تفعيل" : "إلغاء"} «عدم الإسناد» للمشروع ${project.serial}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  assignTechnicians: defineAction({
    description: "Assigns technicians to a project and notifies each of them in-system with the address, client name, phone and required work.",
    request: import_zod.z.object({
      token: tokenField,
      projectId: import_zod.z.number().int().positive(),
      technicianIds: import_zod.z.array(import_zod.z.number().int().positive()).min(1).max(20)
    }),
    response: import_zod.z.object({ assigned: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      const projectRows = await db.select().from(projects).where(import_drizzle_orm.eq(projects.id, args.projectId));
      const project = projectRows[0];
      if (!project)
        throw new Error("المشروع غير موجود");
      await assertProjectEditable(db, args.projectId, { caller, action: "assign_technicians_denied", detail: `محاولة إسناد فنيين جدد لمشروع مقيّد له عرض سعر ${project.serial}` });
      const clientRows = await db.select().from(clients).where(import_drizzle_orm.eq(clients.id, project.clientId));
      const client = clientRows[0];
      const existing = await db.select().from(assignments).where(import_drizzle_orm.eq(assignments.projectId, args.projectId));
      const already = new Set(existing.map((a) => a.technicianId));
      let assigned = 0;
      for (const techId of args.technicianIds) {
        if (already.has(techId))
          continue;
        const techRows = await db.select().from(users).where(import_drizzle_orm.eq(users.id, techId));
        const tech = techRows[0];
        if (!tech || !tech.active)
          continue;
        await db.insert(assignments).values({
          projectId: args.projectId,
          technicianId: techId
        });
        await notifyUsers(db, [techId], "مهمة جديدة", `مشروع ${project.serial} — العميل: ${client?.name ?? ""} (${client?.phone ?? ""}) — العنوان: ${project.address || client?.address || ""}${project.type ? ` — العمل المطلوب: ${project.type}` : ""}${project.description ? ` — ${project.description}` : ""}`);
        assigned += 1;
      }
      if (assigned === 0) {
        throw new Error("الفنيون المحددون مسندون لهذا المشروع مسبقًا");
      }
      if (project.status === "new" || project.status === "inspection_rejected") {
        await db.update(projects).set({ status: "assigned" }).where(import_drizzle_orm.eq(projects.id, args.projectId));
      }
      await audit(db, caller.id, caller.username, "assign_technicians", `إسناد ${assigned} فني للمشروع ${project.serial}`);
      ctx.invalidateQueries();
      return { assigned };
    }
  }),
  removeAssignment: defineAction({
    description: "Removes a technician assignment that has not been accepted yet.",
    request: import_zod.z.object({ token: tokenField, assignmentId: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      const rows = await db.select().from(assignments).where(import_drizzle_orm.eq(assignments.id, args.assignmentId));
      const assignment = rows[0];
      if (!assignment)
        throw new Error("الإسناد غير موجود");
      if (assignment.acceptedAt) {
        throw new Error("لا يمكن إزالة إسناد اعتمده الفني");
      }
      await db.delete(assignments).where(import_drizzle_orm.eq(assignments.id, args.assignmentId));
      await audit(db, caller.id, caller.username, "remove_assignment", `إزالة إسناد رقم ${args.assignmentId}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  listTechnicians: defineAction({
    description: "Lists active users who can be assigned to projects (technicians).",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      technicians: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        fullName: import_zod.z.string(),
        phone: import_zod.z.string(),
        role: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["projects", "my_tasks"]);
      const rows = await db.select().from(users);
      return {
        technicians: rows.filter((u) => u.active && permsOf(u).includes("my_tasks")).map((u) => ({
          id: u.id,
          fullName: u.fullName,
          phone: u.phone,
          role: u.role
        }))
      };
    }
  }),
  listMyTasks: defineAction({
    description: "Lists the signed-in technician's assignments (or all assignments for projects managers) with project and client details.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      tasks: import_zod.z.array(import_zod.z.object({
        assignmentId: import_zod.z.number(),
        projectId: import_zod.z.number(),
        serial: import_zod.z.string(),
        type: import_zod.z.string(),
        address: import_zod.z.string(),
        description: import_zod.z.string(),
        status: import_zod.z.string(),
        clientName: import_zod.z.string(),
        clientPhone: import_zod.z.string(),
        clientAddress: import_zod.z.string(),
        locationUrl: import_zod.z.string(),
        branchName: import_zod.z.string(),
        technicianId: import_zod.z.number(),
        technicianName: import_zod.z.string(),
        acceptedAt: import_zod.z.string().nullable(),
        acceptedName: import_zod.z.string(),
        mediaCount: import_zod.z.number(),
        siteReport: import_zod.z.string(),
        createdAt: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "my_tasks");
      const seeAll = caller.role === "admin" || permsOf(caller).includes("projects");
      const assignmentRows = await db.select().from(assignments).orderBy(import_drizzle_orm.desc(assignments.id));
      const projectRows = await db.select().from(projects);
      const clientRows = await db.select().from(clients);
      const userRows = await db.select().from(users);
      const mediaRows = await db.select().from(siteMedia);
      const quoteRows = await db.select().from(quotations);
      const branchRows = await db.select().from(clientBranches);
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const userById = new Map(userRows.map((u) => [u.id, u]));
      const branchById = new Map(branchRows.map((b) => [b.id, b]));
      const latestQuoteByProject = new Map;
      for (const q of [...quoteRows].sort((a, b) => a.id - b.id)) {
        if (!q.supersededBy)
          latestQuoteByProject.set(q.projectId, q);
      }
      const tasks = assignmentRows.filter((a) => seeAll || a.technicianId === caller.id).flatMap((a) => {
        const project = projectById.get(a.projectId);
        if (!project)
          return [];
        const client = clientById.get(project.clientId);
        const quote = latestQuoteByProject.get(project.id);
        const branch = quote?.branchId ? branchById.get(quote.branchId) : undefined;
        const locationUrl = branch?.locationUrl || client?.locationUrl || "";
        return [
          {
            assignmentId: a.id,
            projectId: project.id,
            serial: project.serial,
            type: project.type,
            address: project.address,
            description: project.description,
            status: project.status,
            clientName: client?.name ?? "—",
            clientPhone: client?.phone ?? "",
            clientAddress: client?.address ?? "",
            locationUrl,
            branchName: branch?.name ?? "",
            technicianId: a.technicianId,
            technicianName: userById.get(a.technicianId)?.fullName ?? "—",
            acceptedAt: a.acceptedAt ? a.acceptedAt.toISOString() : null,
            acceptedName: a.acceptedName,
            mediaCount: mediaRows.filter((m) => m.projectId === project.id).length,
            siteReport: project.siteReport,
            createdAt: a.createdAt.toISOString()
          }
        ];
      });
      return { tasks };
    }
  }),
  acceptTask: defineAction({
    description: "The assigned technician accepts a task with their own login; acceptance is recorded with name and time.",
    request: import_zod.z.object({ token: tokenField, assignmentId: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "my_tasks");
      const rows = await db.select().from(assignments).where(import_drizzle_orm.eq(assignments.id, args.assignmentId));
      const assignment = rows[0];
      if (!assignment)
        throw new Error("المهمة غير موجودة");
      if (assignment.technicianId !== caller.id) {
        throw new Error("اعتماد المهمة يكون من الفني المسندة إليه فقط");
      }
      if (assignment.acceptedAt) {
        throw new Error("هذه المهمة معتمدة مسبقًا");
      }
      await db.update(assignments).set({ acceptedAt: new Date, acceptedName: caller.fullName }).where(import_drizzle_orm.eq(assignments.id, args.assignmentId));
      const projectRows = await db.select().from(projects).where(import_drizzle_orm.eq(projects.id, assignment.projectId));
      await notifyByPermission(db, "projects", "اعتمد الفني المهمة", `اعتمد ${caller.fullName} مهمة المشروع ${projectRows[0]?.serial ?? ""}`, caller.id);
      await audit(db, caller.id, caller.username, "accept_task", `اعتماد مهمة المشروع ${projectRows[0]?.serial ?? args.assignmentId}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  uploadSiteMedia: defineAction({
    privileged: [],
    description: "Uploads a site photo or video from the technician's phone into server blob storage.",
    request: import_zod.z.object({
      token: tokenField,
      projectId: import_zod.z.number().int().positive(),
      kind: import_zod.z.enum(["photo", "video"]),
      fileName: import_zod.z.string().max(200).default(""),
      mimeType: import_zod.z.string().max(100).default(""),
      dataBase64: import_zod.z.string().min(1).max(30000000)
    }),
    response: import_zod.z.object({ id: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["my_tasks", "projects"]);
      if (!permsOf(caller).includes("projects") && caller.role !== "admin") {
        const mine = await db.select().from(assignments).where(import_drizzle_orm.and(import_drizzle_orm.eq(assignments.projectId, args.projectId), import_drizzle_orm.eq(assignments.technicianId, caller.id)));
        if (!mine[0])
          throw new Error("يمكنك رفع وسائط لمشاريع مسندة إليك فقط");
      }
      const bytes = Buffer.from(args.dataBase64, "base64");
      if (bytes.length === 0)
        throw new Error("الملف فارغ");
      if (bytes.length > 20 * 1024 * 1024) {
        throw new Error("حجم الملف يتجاوز 20 ميجابايت");
      }
      const rand = import_node_crypto.randomBytes(6).toString("hex");
      const key = `data:${args.mimeType || (args.kind === "photo" ? "image/jpeg" : "video/mp4")};base64,${args.dataBase64}`;
      const inserted = await db.insert(siteMedia).values({
        projectId: args.projectId,
        blobKey: key,
        kind: args.kind,
        fileName: args.fileName,
        mimeType: args.mimeType,
        uploadedBy: caller.id,
        uploadedByName: caller.fullName
      }).returning({ id: siteMedia.id });
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر حفظ الملف");
      await audit(db, caller.id, caller.username, "upload_media", `رفع ${args.kind === "photo" ? "صورة" : "فيديو"} موقع للمشروع ${args.projectId}`);
      ctx.invalidateQueries();
      return { id: row.id };
    }
  }),
  listSiteMedia: defineAction({
    description: "Lists a project's site photos and videos with viewable URLs.",
    request: import_zod.z.object({ token: tokenField, projectId: import_zod.z.number().int().positive() }),
    response: import_zod.z.object({
      media: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        kind: import_zod.z.string(),
        fileName: import_zod.z.string(),
        mimeType: import_zod.z.string(),
        url: import_zod.z.string(),
        uploadedByName: import_zod.z.string(),
        uploadedBy: import_zod.z.number(),
        createdAt: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["my_tasks", "projects", "quotations"]);
      const rows = await db.select().from(siteMedia).where(import_drizzle_orm.eq(siteMedia.projectId, args.projectId)).orderBy(import_drizzle_orm.asc(siteMedia.id));
      const media = [];
      for (const m of rows) {
        media.push({
          id: m.id,
          kind: m.kind,
          fileName: m.fileName,
          mimeType: m.mimeType,
          url: m.blobKey,
          uploadedByName: m.uploadedByName,
          uploadedBy: m.uploadedBy,
          createdAt: m.createdAt.toISOString()
        });
      }
      return { media };
    }
  }),
  deleteSiteMedia: defineAction({
    description: "Deletes one site photo or video (uploader or projects manager).",
    request: import_zod.z.object({ token: tokenField, mediaId: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      const rows = await db.select().from(siteMedia).where(import_drizzle_orm.eq(siteMedia.id, args.mediaId));
      const media = rows[0];
      if (!media)
        throw new Error("الملف غير موجود");
      if (media.uploadedBy !== caller.id && !permsOf(caller).includes("projects") && caller.role !== "admin") {
        throw new Error("لا يمكنك حذف ملف رفعه غيرك");
      }
      await db.delete(siteMedia).where(import_drizzle_orm.eq(siteMedia.id, args.mediaId));
      await audit(db, caller.id, caller.username, "delete_media", `حذف ملف موقع رقم ${args.mediaId}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  submitSiteReport: defineAction({
    description: "Submits the site inspection report to the projects manager; requires at least one uploaded photo or video.",
    request: import_zod.z.object({
      token: tokenField,
      projectId: import_zod.z.number().int().positive(),
      report: import_zod.z.string().trim().min(1).max(2000)
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "my_tasks");
      const projectRows = await db.select().from(projects).where(import_drizzle_orm.eq(projects.id, args.projectId));
      const project = projectRows[0];
      if (!project)
        throw new Error("المشروع غير موجود");
      if (!permsOf(caller).includes("projects") && caller.role !== "admin") {
        const mine = await db.select().from(assignments).where(import_drizzle_orm.and(import_drizzle_orm.eq(assignments.projectId, args.projectId), import_drizzle_orm.eq(assignments.technicianId, caller.id)));
        if (!mine[0])
          throw new Error("يمكنك إرسال تقارير لمشاريع مسندة إليك فقط");
      }
      const media = await db.select().from(siteMedia).where(import_drizzle_orm.eq(siteMedia.projectId, args.projectId));
      if (media.length === 0) {
        throw new Error("ارفع صورة واحدة على الأقل من الموقع قبل إرسال المعاينة");
      }
      await db.update(projects).set({ siteReport: args.report, status: "inspection_sent" }).where(import_drizzle_orm.eq(projects.id, args.projectId));
      await notifyByPermission(db, "projects", "وصل تقرير معاينة", `أرسل ${caller.fullName} تقرير معاينة المشروع ${project.serial} — بانتظار قرار القبول أو الرفض`, caller.id);
      await audit(db, caller.id, caller.username, "submit_inspection", `إرسال معاينة المشروع ${project.serial}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  decideInspection: defineAction({
    description: "Projects manager accepts or rejects a site inspection (rejection needs a documented reason).",
    request: import_zod.z.object({
      token: tokenField,
      projectId: import_zod.z.number().int().positive(),
      decision: import_zod.z.enum(["accepted", "rejected"]),
      reason: import_zod.z.string().max(1000).default("")
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      const projectRows = await db.select().from(projects).where(import_drizzle_orm.eq(projects.id, args.projectId));
      const project = projectRows[0];
      if (!project)
        throw new Error("المشروع غير موجود");
      if (project.status !== "inspection_sent") {
        throw new Error("لا توجد معاينة مرسلة بانتظار القرار لهذا المشروع");
      }
      if (args.decision === "rejected" && !args.reason.trim()) {
        throw new Error("اكتب سبب الرفض — الرفض يكون بسبب موثق");
      }
      await db.update(projects).set({
        status: args.decision === "accepted" ? "inspection_accepted" : "inspection_rejected",
        inspectionReason: args.decision === "rejected" ? args.reason : "",
        decidedByName: caller.fullName,
        decidedAt: new Date
      }).where(import_drizzle_orm.eq(projects.id, args.projectId));
      const assignmentRows = await db.select().from(assignments).where(import_drizzle_orm.eq(assignments.projectId, args.projectId));
      await notifyUsers(db, assignmentRows.map((a) => a.technicianId), args.decision === "accepted" ? "قُبلت المعاينة" : "رُفضت المعاينة", args.decision === "accepted" ? `قبل مدير المشاريع معاينة المشروع ${project.serial} — يبدأ إعداد عرض السعر` : `رفض مدير المشاريع معاينة المشروع ${project.serial} — السبب: ${args.reason}`);
      await audit(db, caller.id, caller.username, args.decision === "accepted" ? "inspection_accepted" : "inspection_rejected", `${args.decision === "accepted" ? "قبول" : "رفض"} معاينة المشروع ${project.serial}${args.reason ? ` — ${args.reason}` : ""}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  listItems: defineAction({
    description: "Lists the materials/items catalog with stock quantities.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      items: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        code: import_zod.z.string(),
        name: import_zod.z.string(),
        unit: import_zod.z.string(),
        salePrice: import_zod.z.number(),
        costPrice: import_zod.z.number(),
        stock: import_zod.z.number()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["items", "quotations", "disbursement"]);
      const rows = await db.select().from(items).orderBy(import_drizzle_orm.asc(items.code));
      return {
        items: rows.map((i) => ({
          id: i.id,
          code: i.code,
          name: i.name,
          unit: i.unit,
          salePrice: i.salePrice,
          costPrice: i.costPrice,
          stock: i.stock
        }))
      };
    }
  }),
  createItem: defineAction({
    description: "Adds a catalog item with an automatic non-repeating code (ITM-0001) unless a unique code is given.",
    request: import_zod.z.object({
      token: tokenField,
      code: import_zod.z.string().trim().max(30).optional(),
      name: import_zod.z.string().trim().min(1).max(200),
      unit: import_zod.z.string().trim().min(1).max(30).default("حبة"),
      salePrice: import_zod.z.number().min(0).default(0),
      costPrice: import_zod.z.number().min(0).default(0),
      stock: import_zod.z.number().min(0).default(0)
    }),
    response: import_zod.z.object({ id: import_zod.z.number(), code: import_zod.z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "items");
      let code = args.code?.trim() ?? "";
      if (code) {
        const used = await db.select().from(items).where(import_drizzle_orm.eq(items.code, code));
        if (used[0])
          throw new Error("كود الصنف مستخدم مسبقًا — الأكواد لا تتكرر");
      } else {
        code = await nextSerial(db, "ITM", "ITM", async (s) => {
          const used = await db.select().from(items).where(import_drizzle_orm.eq(items.code, s));
          return !!used[0];
        });
      }
      const inserted = await db.insert(items).values({
        code,
        name: args.name,
        unit: args.unit,
        salePrice: args.salePrice,
        costPrice: args.costPrice,
        stock: args.stock
      }).returning({ id: items.id });
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر إنشاء الصنف");
      await audit(db, caller.id, caller.username, "create_item", `صنف جديد ${code}: ${args.name}`);
      ctx.invalidateQueries();
      return { id: row.id, code };
    }
  }),
  updateItem: defineAction({
    description: "Edits a catalog item (name, unit, prices, stock, code — code must stay unique).",
    request: import_zod.z.object({
      token: tokenField,
      id: import_zod.z.number().int().positive(),
      code: import_zod.z.string().trim().min(1).max(30),
      name: import_zod.z.string().trim().min(1).max(200),
      unit: import_zod.z.string().trim().min(1).max(30),
      salePrice: import_zod.z.number().min(0),
      costPrice: import_zod.z.number().min(0),
      stock: import_zod.z.number().min(0)
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "items");
      const rows = await db.select().from(items).where(import_drizzle_orm.eq(items.id, args.id));
      const item = rows[0];
      if (!item)
        throw new Error("الصنف غير موجود");
      if (args.code !== item.code) {
        const used = await db.select().from(items).where(import_drizzle_orm.eq(items.code, args.code));
        if (used[0])
          throw new Error("كود الصنف مستخدم مسبقًا — الأكواد لا تتكرر");
      }
      await db.update(items).set({
        code: args.code,
        name: args.name,
        unit: args.unit,
        salePrice: args.salePrice,
        costPrice: args.costPrice,
        stock: args.stock
      }).where(import_drizzle_orm.eq(items.id, args.id));
      await audit(db, caller.id, caller.username, "update_item", `تعديل صنف ${args.code}: ${args.name}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  deleteItem: defineAction({
    description: "Deletes a catalog item only when it has no movements in quotations, disbursements or returns.",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "items");
      const used = await db.select().from(quotationItems).where(import_drizzle_orm.eq(quotationItems.itemId, args.id));
      if (used.length > 0) {
        throw new Error("لا يمكن حذف صنف له حركات في عروض الأسعار");
      }
      await db.delete(items).where(import_drizzle_orm.eq(items.id, args.id));
      await audit(db, caller.id, caller.username, "delete_item", `حذف صنف رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  importItems: defineAction({
    description: "Imports catalog items in bulk (CSV rows), reporting imported, duplicate and rejected counts.",
    request: import_zod.z.object({
      token: tokenField,
      rows: import_zod.z.array(import_zod.z.object({
        code: import_zod.z.string().max(30).default(""),
        name: import_zod.z.string().max(200).default(""),
        unit: import_zod.z.string().max(30).default("حبة"),
        salePrice: import_zod.z.number().min(0).default(0),
        costPrice: import_zod.z.number().min(0).default(0),
        stock: import_zod.z.number().min(0).default(0)
      })).max(1000)
    }),
    response: import_zod.z.object({
      imported: import_zod.z.number(),
      duplicates: import_zod.z.number(),
      rejected: import_zod.z.number()
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "items");
      let imported = 0;
      let duplicates = 0;
      let rejected = 0;
      for (const row of args.rows) {
        const name = row.name.trim();
        if (!name) {
          rejected += 1;
          continue;
        }
        let code = row.code.trim();
        if (code) {
          const used = await db.select().from(items).where(import_drizzle_orm.eq(items.code, code));
          if (used[0]) {
            duplicates += 1;
            continue;
          }
        } else {
          code = await nextSerial(db, "ITM", "ITM", async (s) => {
            const used = await db.select().from(items).where(import_drizzle_orm.eq(items.code, s));
            return !!used[0];
          });
        }
        await db.insert(items).values({
          code,
          name,
          unit: row.unit.trim() || "حبة",
          salePrice: row.salePrice,
          costPrice: row.costPrice,
          stock: row.stock
        });
        imported += 1;
      }
      await audit(db, caller.id, caller.username, "import_items", `استيراد أصناف: ${imported} مستورد، ${duplicates} مكرر، ${rejected} مرفوض`);
      ctx.invalidateQueries();
      return { imported, duplicates, rejected };
    }
  }),
  listQuotations: defineAction({
    description: "Lists quotations with project, client, line items and disbursement progress.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      quotations: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        serial: import_zod.z.string(),
        revision: import_zod.z.string(),
        supersededBy: import_zod.z.number().nullable(),
        projectId: import_zod.z.number(),
        projectSerial: import_zod.z.string(),
        projectType: import_zod.z.string(),
        clientId: import_zod.z.number(),
        clientName: import_zod.z.string(),
        clientPhone: import_zod.z.string(),
        clientTaxNumber: import_zod.z.string(),
        clientCrNumber: import_zod.z.string(),
        kind: import_zod.z.string(),
        origin: import_zod.z.string(),
        branchId: import_zod.z.number().nullable(),
        branchName: import_zod.z.string(),
        branchAddress: import_zod.z.string(),
        branchPhone: import_zod.z.string(),
        branchLocationUrl: import_zod.z.string(),
        clientLocationUrl: import_zod.z.string(),
        status: import_zod.z.string(),
        taxRate: import_zod.z.number(),
        subtotal: import_zod.z.number(),
        maintenanceIncluded: import_zod.z.boolean(),
        maintenanceType: import_zod.z.string(),
        maintenanceAmount: import_zod.z.number(),
        maintenanceMonths: import_zod.z.number(),
        taxAmount: import_zod.z.number(),
        total: import_zod.z.number(),
        returnsValue: import_zod.z.number(),
        netTotal: import_zod.z.number(),
        clientNote: import_zod.z.string(),
        gmReason: import_zod.z.string(),
        createdAt: import_zod.z.string(),
        updatedAt: import_zod.z.string(),
        items: import_zod.z.array(import_zod.z.object({
          id: import_zod.z.number(),
          itemId: import_zod.z.number().nullable(),
          name: import_zod.z.string(),
          unit: import_zod.z.string(),
          qty: import_zod.z.number(),
          unitPrice: import_zod.z.number(),
          disbursed: import_zod.z.number(),
          returned: import_zod.z.number()
        }))
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, [
        "quotations",
        "approval",
        "disbursement",
        "returns",
        "contracts",
        "finance_approval",
        "reports",
        "accounts"
      ]);
      await ensureQuotationKindSchema(db);
      await ensureQuotationOriginSchema(db);
      await ensureBranchesSchema(db);
      const quoteRows = await db.select().from(quotations).orderBy(import_drizzle_orm.desc(quotations.id));
      const projectRows = await db.select().from(projects);
      const clientRows = await db.select().from(clients);
      const branchRows = await db.select().from(clientBranches);
      const itemRows = await db.select().from(quotationItems);
      const disbRows = await db.select().from(disbursements);
      const returnRows = await db.select().from(materialReturns);
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const branchById = new Map(branchRows.map((b) => [b.id, b]));
      return {
        quotations: quoteRows.map((q) => {
          const project = projectById.get(q.projectId);
          const client = project ? clientById.get(project.clientId) : undefined;
          const items2 = itemRows.filter((i) => i.quotationId === q.id).map((i) => ({
            id: i.id,
            itemId: i.itemId,
            name: i.name,
            unit: i.unit,
            qty: i.qty,
            unitPrice: i.unitPrice,
            disbursed: disbRows.filter((d) => d.quotationItemId === i.id).reduce((s, d) => s + d.qty, 0),
            returned: returnRows.filter((r) => r.quotationItemId === i.id).reduce((s, r) => s + r.qty, 0)
          }));
          const returnsValue = (q.kind ?? "assigned") === "preliminary" ? 0 : round2(items2.reduce((s, i) => s + i.returned * i.unitPrice * (1 + q.taxRate / 100), 0));
          return {
            id: q.id,
            serial: q.serial,
            revision: q.revision,
            supersededBy: q.supersededBy,
            projectId: q.projectId,
            projectSerial: project?.serial ?? "—",
            projectType: project?.type ?? "",
            clientId: project?.clientId ?? 0,
            clientName: client?.name ?? "—",
            clientPhone: client?.phone ?? "",
            clientTaxNumber: client?.taxNumber ?? "",
            clientCrNumber: client?.crNumber ?? "",
            kind: q.kind ?? "assigned",
            origin: q.origin ?? "project",
            branchId: q.branchId ?? null,
            branchName: q.branchId ? branchById.get(q.branchId)?.name ?? "" : "",
            branchAddress: q.branchId ? branchById.get(q.branchId)?.address ?? "" : "",
            branchPhone: q.branchId ? branchById.get(q.branchId)?.phone ?? "" : "",
            branchLocationUrl: q.branchId ? branchById.get(q.branchId)?.locationUrl ?? "" : "",
            clientLocationUrl: client?.locationUrl ?? "",
            status: q.status,
            taxRate: q.taxRate,
            subtotal: q.subtotal,
            maintenanceIncluded: q.maintenanceIncluded,
            maintenanceType: q.maintenanceType,
            maintenanceAmount: q.maintenanceAmount,
            maintenanceMonths: q.maintenanceMonths,
            taxAmount: q.taxAmount,
            total: q.total,
            returnsValue,
            netTotal: round2(q.total - returnsValue),
            clientNote: q.clientNote,
            gmReason: q.gmReason,
            createdAt: q.createdAt.toISOString(),
            updatedAt: q.updatedAt.toISOString(),
            items: items2
          };
        })
      };
    }
  }),
  createQuotation: defineAction({
    description: "Creates a quotation (draft) for a project whose site inspection was accepted, with material lines and an optional maintenance contract.",
    request: import_zod.z.object({
      token: tokenField,
      projectId: import_zod.z.number().int().positive(),
      kind: import_zod.z.enum(["assigned", "preliminary"]).default("assigned"),
      branchId: import_zod.z.number().int().positive().nullable().default(null),
      items: import_zod.z.array(import_zod.z.object({
        itemId: import_zod.z.number().int().positive().nullable().default(null),
        name: import_zod.z.string().trim().min(1).max(200),
        unit: import_zod.z.string().max(30).default(""),
        qty: import_zod.z.number().positive(),
        unitPrice: import_zod.z.number().min(0)
      })).min(1).max(200),
      maintenanceIncluded: import_zod.z.boolean().default(false),
      maintenanceType: import_zod.z.string().max(120).default(""),
      maintenanceAmount: import_zod.z.number().min(0).default(0),
      maintenanceMonths: import_zod.z.number().int().min(0).max(120).default(0)
    }),
    response: import_zod.z.object({ id: import_zod.z.number(), serial: import_zod.z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "quotations");
      await ensureProjectsSchema(db);
      await ensureQuotationKindSchema(db);
      await ensureQuotationOriginSchema(db);
      await ensureBranchesSchema(db);
      const projectRows = await db.select().from(projects).where(import_drizzle_orm.eq(projects.id, args.projectId));
      const project = projectRows[0];
      if (!project)
        throw new Error("المشروع غير موجود");
      if (project.status !== "inspection_accepted" && !project.noAssignment) {
        throw new Error("يُنشأ عرض السعر بعد قبول معاينة الموقع من مدير المشاريع");
      }
      await assertSingleRootQuotation(db, args.projectId, args.kind);
      await getBranchForClient(db, args.branchId, project.clientId);
      const settingsRows = await db.select().from(settings).where(import_drizzle_orm.eq(settings.id, 1));
      const taxRate = settingsRows[0]?.taxRate ?? 15;
      const subtotal = round2(args.items.reduce((s, i) => s + i.qty * i.unitPrice, 0));
      const maintenanceAmount = args.maintenanceIncluded ? args.maintenanceAmount : 0;
      const taxAmount = round2((subtotal + maintenanceAmount) * (taxRate / 100));
      const total = round2(subtotal + maintenanceAmount + taxAmount);
      const serial = await nextSerial(db, "Q", "Q", async (s) => {
        const used = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.serial, s));
        return !!used[0];
      });
      const inserted = await db.insert(quotations).values({
        serial,
        revision: "R1",
        projectId: args.projectId,
        kind: args.kind,
        origin: "project",
        branchId: args.branchId,
        status: "draft",
        taxRate,
        subtotal,
        maintenanceIncluded: args.maintenanceIncluded,
        maintenanceType: args.maintenanceIncluded ? args.maintenanceType : "",
        maintenanceAmount,
        maintenanceMonths: args.maintenanceIncluded ? args.maintenanceMonths : 0,
        taxAmount,
        total,
        createdBy: caller.id
      }).returning({ id: quotations.id });
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر إنشاء عرض السعر");
      for (const item of args.items) {
        await db.insert(quotationItems).values({
          quotationId: row.id,
          itemId: item.itemId,
          name: item.name,
          unit: item.unit,
          qty: item.qty,
          unitPrice: item.unitPrice
        });
      }
      await audit(db, caller.id, caller.username, "create_quotation", args.kind === "preliminary" ? `عرض سعر مبدئي جديد ${serial} للمشروع ${project.serial} — الإجمالي ${total}` : `عرض سعر جديد ${serial} للمشروع ${project.serial} — الإجمالي ${total}`);
      ctx.invalidateQueries();
      return { id: row.id, serial };
    }
  }),
  updateQuotation: defineAction({
    description: "Edits a draft quotation's lines and maintenance contract, recalculating totals.",
    request: import_zod.z.object({
      token: tokenField,
      id: import_zod.z.number().int().positive(),
      branchId: import_zod.z.number().int().positive().nullable().optional(),
      items: import_zod.z.array(import_zod.z.object({
        itemId: import_zod.z.number().int().positive().nullable().default(null),
        name: import_zod.z.string().trim().min(1).max(200),
        unit: import_zod.z.string().max(30).default(""),
        qty: import_zod.z.number().positive(),
        unitPrice: import_zod.z.number().min(0)
      })).min(1).max(200),
      maintenanceIncluded: import_zod.z.boolean().default(false),
      maintenanceType: import_zod.z.string().max(120).default(""),
      maintenanceAmount: import_zod.z.number().min(0).default(0),
      maintenanceMonths: import_zod.z.number().int().min(0).max(120).default(0)
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "quotations");
      const rows = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, args.id));
      const quotation = rows[0];
      if (!quotation)
        throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "draft") {
        throw new Error("لا يمكن تعديل عرض سعر بعد إرساله");
      }
      if (args.branchId !== undefined) {
        const projectRows = await db.select().from(projects).where(import_drizzle_orm.eq(projects.id, quotation.projectId));
        await getBranchForClient(db, args.branchId, projectRows[0]?.clientId ?? 0);
      }
      const subtotal = round2(args.items.reduce((s, i) => s + i.qty * i.unitPrice, 0));
      const maintenanceAmount = args.maintenanceIncluded ? args.maintenanceAmount : 0;
      const taxAmount = round2((subtotal + maintenanceAmount) * (quotation.taxRate / 100));
      const total = round2(subtotal + maintenanceAmount + taxAmount);
      await db.delete(quotationItems).where(import_drizzle_orm.eq(quotationItems.quotationId, args.id));
      for (const item of args.items) {
        await db.insert(quotationItems).values({
          quotationId: args.id,
          itemId: item.itemId,
          name: item.name,
          unit: item.unit,
          qty: item.qty,
          unitPrice: item.unitPrice
        });
      }
      await db.update(quotations).set({
        ...args.branchId !== undefined ? { branchId: args.branchId } : {},
        subtotal,
        maintenanceIncluded: args.maintenanceIncluded,
        maintenanceType: args.maintenanceIncluded ? args.maintenanceType : "",
        maintenanceAmount,
        maintenanceMonths: args.maintenanceIncluded ? args.maintenanceMonths : 0,
        taxAmount,
        total,
        updatedAt: new Date
      }).where(import_drizzle_orm.eq(quotations.id, args.id));
      await audit(db, caller.id, caller.username, "update_quotation", `تعديل عرض السعر ${quotation.serial}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  createQuotationRevision: defineAction({
    description: "Issues a new EMPTY revision (R2, R3…) of a quotation: a fresh draft with a new serial and the next revision label, NO copied lines, amounts or tax — the user enters the data manually; the original is marked superseded and stays unchanged. (v001.005, بند 6)",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: import_zod.z.object({ id: import_zod.z.number(), serial: import_zod.z.string(), revision: import_zod.z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "quotations");
      await ensureQuotationOriginSchema(db);
      const rows = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, args.id));
      const source = rows[0];
      if (!source)
        throw new Error("عرض السعر غير موجود");
      if (source.supersededBy) {
        throw new Error("صدرت مراجعة أحدث لهذا العرض — أنشئ المراجعة من أحدث نسخة");
      }
      if (source.status === "gm_approved" || source.status === "financially_approved") {
        throw new Error("لا تُنشأ مراجعات لعرض معمّد أو معتمد ماليًا");
      }
      const n = Number(source.revision.replace(/^R/, "")) || 1;
      const revision = `R${n + 1}`;
      const settingsRows = await db.select().from(settings).where(import_drizzle_orm.eq(settings.id, 1));
      const taxRate = settingsRows[0]?.taxRate ?? 15;
      const serial = await nextSerial(db, "Q", "Q", async (s) => {
        const used = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.serial, s));
        return !!used[0];
      });
      const inserted = await db.insert(quotations).values({
        serial,
        revision,
        projectId: source.projectId,
        kind: source.kind,
        origin: source.origin ?? "project",
        branchId: source.branchId ?? null,
        status: "draft",
        taxRate,
        subtotal: 0,
        maintenanceIncluded: false,
        maintenanceType: "",
        maintenanceAmount: 0,
        maintenanceMonths: 0,
        taxAmount: 0,
        total: 0,
        createdBy: caller.id
      }).returning({ id: quotations.id });
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر إنشاء المراجعة");
      await db.update(quotations).set({ supersededBy: row.id }).where(import_drizzle_orm.eq(quotations.id, args.id));
      await audit(db, caller.id, caller.username, "quotation_revision", `إصدار مراجعة ${revision} فارغة من عرض السعر ${source.serial} ${source.revision} — العرض الجديد ${serial} بلا بنود وبلا مبالغ؛ الأصل بقي كما هو`);
      ctx.invalidateQueries();
      return { id: row.id, serial, revision };
    }
  }),
  deleteQuotation: defineAction({
    description: "Deletes a draft quotation that was never sent.",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "quotations");
      const rows = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, args.id));
      const quotation = rows[0];
      if (!quotation)
        throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "draft") {
        throw new Error("لا يمكن حذف عرض سعر بعد إرساله");
      }
      await db.delete(quotationItems).where(import_drizzle_orm.eq(quotationItems.quotationId, args.id));
      await db.delete(quotations).where(import_drizzle_orm.eq(quotations.id, args.id));
      await audit(db, caller.id, caller.username, "delete_quotation", `حذف عرض السعر ${quotation.serial}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  sendQuotation: defineAction({
    description: "Sends a draft quotation to the client (draft → sent).",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "quotations");
      const rows = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, args.id));
      const quotation = rows[0];
      if (!quotation)
        throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "draft") {
        throw new Error("الإرسال يكون من حالة المسودة فقط");
      }
      await assertQuotationNotEmpty(db, args.id);
      await db.update(quotations).set({ status: "sent", updatedAt: new Date }).where(import_drizzle_orm.eq(quotations.id, args.id));
      await audit(db, caller.id, caller.username, "send_quotation", `إرسال عرض السعر ${quotation.serial} للعميل`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  clientDecision: defineAction({
    description: "Records the client's acceptance or rejection of a sent quotation; acceptance notifies the GM, Accounts and Secretariat.",
    request: import_zod.z.object({
      token: tokenField,
      id: import_zod.z.number().int().positive(),
      decision: import_zod.z.enum(["accepted", "rejected"]),
      note: import_zod.z.string().max(1000).default("")
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "quotations");
      const rows = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, args.id));
      const quotation = rows[0];
      if (!quotation)
        throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "sent") {
        throw new Error("رد العميل يُسجَّل على عرض مُرسل فقط");
      }
      await db.update(quotations).set({
        status: args.decision === "accepted" ? "client_accepted" : "client_rejected",
        clientNote: args.note,
        updatedAt: new Date
      }).where(import_drizzle_orm.eq(quotations.id, args.id));
      if (args.decision === "accepted") {
        const title = "قبل العميل عرض السعر";
        const isPrelim = (quotation.kind ?? "assigned") === "preliminary";
        const body = isPrelim ? `قبل العميل عرض السعر ${quotation.serial} بإجمالي ${quotation.total} — بانتظار تعميد المدير العام وبدء صرف المواد` : `قبل العميل عرض السعر ${quotation.serial} بإجمالي ${quotation.total} — بانتظار تعميد المدير العام وبدء تجهيز المواد والعقود`;
        await notifyByPermission(db, "approval", title, body, caller.id);
        await notifyByPermission(db, "accounts", title, body, caller.id);
        if (!isPrelim) {
          await notifyByPermission(db, "contracts", title, body, caller.id);
        }
      }
      await audit(db, caller.id, caller.username, args.decision === "accepted" ? "client_accepted" : "client_rejected", `${args.decision === "accepted" ? "قبول" : "رفض"} العميل لعرض السعر ${quotation.serial}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  gmDecision: defineAction({
    description: "GM electronic approval (تعميد) or rejection with reason of a client-accepted quotation (assigned or preliminary); approval of an assigned quotation auto-creates the maintenance contract and notifies Accounts, storekeeper and Contracts; approval of a preliminary quotation notifies Disbursement and Accounts only — material disbursement only, no contract, no invoice, no journal entry (ق-ر02/ق-دمج-ر02).",
    request: import_zod.z.object({
      token: tokenField,
      id: import_zod.z.number().int().positive(),
      decision: import_zod.z.enum(["approved", "rejected"]),
      reason: import_zod.z.string().max(1000).default("")
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "approval");
      await ensureQuotationKindSchema(db);
      if (caller.role !== "gm" && caller.role !== "admin") {
        throw new Error(args.decision === "approved" ? "التعميد الإلكتروني من صلاحيات المدير العام ومدير النظام فقط — سجّل الدخول بحساب المدير العام." : "رفض التعميد من صلاحيات المدير العام ومدير النظام فقط — سجّل الدخول بحساب المدير العام.");
      }
      const rows = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, args.id));
      const quotation = rows[0];
      if (!quotation)
        throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "client_accepted") {
        throw new Error("التعميد يكون على عرض قبله العميل فقط");
      }
      await assertQuotationNotEmpty(db, args.id);
      const isPreliminary = (quotation.kind ?? "assigned") === "preliminary";
      if (args.decision === "rejected" && !args.reason.trim()) {
        throw new Error("اكتب سبب رفض التعميد");
      }
      await db.update(quotations).set({
        status: args.decision === "approved" ? "gm_approved" : "gm_rejected",
        gmReason: args.decision === "rejected" ? args.reason : "",
        updatedAt: new Date
      }).where(import_drizzle_orm.eq(quotations.id, args.id));
      if (args.decision === "approved") {
        if (!isPreliminary && quotation.maintenanceIncluded) {
          const existing = await db.select().from(contracts).where(import_drizzle_orm.eq(contracts.quotationId, args.id));
          if (!existing[0]) {
            const projectRows = await db.select().from(projects).where(import_drizzle_orm.eq(projects.id, quotation.projectId));
            const clientRows = projectRows[0] ? await db.select().from(clients).where(import_drizzle_orm.eq(clients.id, projectRows[0].clientId)) : [];
            const serial = await nextSerial(db, "C", "C", async (s) => {
              const used = await db.select().from(contracts).where(import_drizzle_orm.eq(contracts.serial, s));
              return !!used[0];
            });
            const dates = defaultContractDates(quotation.maintenanceMonths);
            const insertedContract = await db.insert(contracts).values({
              serial,
              quotationId: args.id,
              projectId: quotation.projectId,
              type: "عقود صيانة",
              title: `عقد صيانة ${quotation.maintenanceType || ""} — ${clientRows[0]?.name ?? ""} (${quotation.maintenanceMonths} شهر)`,
              status: "لم يبدأ",
              autoCreated: true,
              startDateHijri: dates.startDateHijri,
              endDateHijri: dates.endDateHijri
            }).returning({ id: contracts.id });
            const contractRow = insertedContract[0];
            if (contractRow) {
              await generateVisitsForContract(db, contractRow.id);
            }
          }
        }
        const title = "تم تعميد عرض السعر";
        const body = isPreliminary ? `عمّد المدير العام عرض السعر المبدئي ${quotation.serial} — ابدأوا صرف المواد (بلا عقد وبلا فاتورة)` : `عمّد المدير العام عرض السعر ${quotation.serial} — ابدأوا صرف المواد وتجهيز العقود`;
        await notifyByPermission(db, "disbursement", title, body, caller.id);
        await notifyByPermission(db, "accounts", title, body, caller.id);
        if (!isPreliminary) {
          await notifyByPermission(db, "contracts", title, body, caller.id);
        }
      }
      await audit(db, caller.id, caller.username, args.decision === "approved" ? "gm_approved" : "gm_rejected", `${args.decision === "approved" ? "تعميد" : "رفض تعميد"} عرض السعر ${quotation.serial}${isPreliminary ? " (مبدئي — صرف مواد فقط، بلا عقد وبلا فاتورة)" : ""}${args.reason ? ` — ${args.reason}` : ""}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  getQuotationDetail: defineAction({
    description: "Returns one quotation with per-line disbursed/returned quantities and the disbursement and return records.",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: import_zod.z.object({
      disbursements: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        quotationItemId: import_zod.z.number(),
        itemName: import_zod.z.string(),
        qty: import_zod.z.number(),
        createdByName: import_zod.z.string(),
        createdAt: import_zod.z.string()
      })),
      returns: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        quotationItemId: import_zod.z.number(),
        itemName: import_zod.z.string(),
        qty: import_zod.z.number(),
        note: import_zod.z.string(),
        createdByName: import_zod.z.string(),
        createdAt: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, [
        "quotations",
        "approval",
        "disbursement",
        "returns",
        "finance_approval",
        "reports"
      ]);
      const itemRows = await db.select().from(quotationItems).where(import_drizzle_orm.eq(quotationItems.quotationId, args.id));
      const itemName = new Map(itemRows.map((i) => [i.id, i.name]));
      const disbRows = await db.select().from(disbursements).where(import_drizzle_orm.eq(disbursements.quotationId, args.id)).orderBy(import_drizzle_orm.asc(disbursements.id));
      const returnRows = await db.select().from(materialReturns).where(import_drizzle_orm.eq(materialReturns.quotationId, args.id)).orderBy(import_drizzle_orm.asc(materialReturns.id));
      return {
        disbursements: disbRows.map((d) => ({
          id: d.id,
          quotationItemId: d.quotationItemId,
          itemName: itemName.get(d.quotationItemId) ?? "—",
          qty: d.qty,
          createdByName: d.createdByName,
          createdAt: d.createdAt.toISOString()
        })),
        returns: returnRows.map((r) => ({
          id: r.id,
          quotationItemId: r.quotationItemId,
          itemName: itemName.get(r.quotationItemId) ?? "—",
          qty: r.qty,
          note: r.note,
          createdByName: r.createdByName,
          createdAt: r.createdAt.toISOString()
        }))
      };
    }
  }),
  disburse: defineAction({
    description: "Disburses materials for a GM-approved quotation line, guarding the remaining quantity and the catalog stock.",
    request: import_zod.z.object({
      token: tokenField,
      quotationId: import_zod.z.number().int().positive(),
      quotationItemId: import_zod.z.number().int().positive(),
      qty: import_zod.z.number().positive()
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "disbursement");
      await ensureQuotationKindSchema(db);
      const quoteRows = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, args.quotationId));
      const quotation = quoteRows[0];
      if (!quotation)
        throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "gm_approved") {
        throw new Error("صرف المواد يكون بعد تعميد المدير العام وقبل الاعتماد المالي");
      }
      const isPreliminary = (quotation.kind ?? "assigned") === "preliminary";
      const itemRows = await db.select().from(quotationItems).where(import_drizzle_orm.eq(quotationItems.id, args.quotationItemId));
      const line = itemRows[0];
      if (!line || line.quotationId !== args.quotationId) {
        throw new Error("بند المادة غير موجود في هذا العرض");
      }
      const disbRows = await db.select().from(disbursements).where(import_drizzle_orm.eq(disbursements.quotationItemId, args.quotationItemId));
      const already = disbRows.reduce((s, d) => s + d.qty, 0);
      if (already + args.qty > line.qty) {
        throw new Error(`لا يمكن صرف أكثر من المتبقي للبند (${line.qty - already})`);
      }
      if (line.itemId) {
        const catalogRows = await db.select().from(items).where(import_drizzle_orm.eq(items.id, line.itemId));
        const catalog = catalogRows[0];
        if (catalog) {
          if (args.qty > catalog.stock) {
            throw new Error(`رصيد الصنف في المخزون لا يكفي (المتاح ${catalog.stock})`);
          }
          await db.update(items).set({ stock: round2(catalog.stock - args.qty) }).where(import_drizzle_orm.eq(items.id, catalog.id));
        }
      }
      await db.insert(disbursements).values({
        quotationId: args.quotationId,
        quotationItemId: args.quotationItemId,
        qty: args.qty,
        createdBy: caller.id,
        createdByName: caller.fullName
      });
      const allLines = await db.select().from(quotationItems).where(import_drizzle_orm.eq(quotationItems.quotationId, args.quotationId));
      const allDisb = await db.select().from(disbursements).where(import_drizzle_orm.eq(disbursements.quotationId, args.quotationId));
      const complete = allLines.every((l) => {
        const sum = allDisb.filter((d) => d.quotationItemId === l.id).reduce((s, d) => s + d.qty, 0) + (l.id === args.quotationItemId ? 0 : 0);
        return sum >= l.qty;
      });
      if (complete && !isPreliminary) {
        await notifyByPermission(db, "finance_approval", "اكتمل صرف المواد", `اكتمل صرف مواد عرض السعر ${quotation.serial} — جاهز للاعتماد المالي وتسجيل المديونية`, caller.id);
      }
      await audit(db, caller.id, caller.username, "disburse", `صرف ${args.qty} من «${line.name}» لعرض السعر ${quotation.serial}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  createReturn: defineAction({
    description: "Returns disbursed materials for a financially approved quotation; the value reduces the client's debt and restores stock.",
    request: import_zod.z.object({
      token: tokenField,
      quotationId: import_zod.z.number().int().positive(),
      quotationItemId: import_zod.z.number().int().positive(),
      qty: import_zod.z.number().positive(),
      note: import_zod.z.string().max(500).default("")
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "returns");
      const quoteRows = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, args.quotationId));
      const quotation = quoteRows[0];
      if (!quotation)
        throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "financially_approved") {
        throw new Error("مرتجع المواد يكون لعرض معتمد ماليًا فقط");
      }
      const itemRows = await db.select().from(quotationItems).where(import_drizzle_orm.eq(quotationItems.id, args.quotationItemId));
      const line = itemRows[0];
      if (!line || line.quotationId !== args.quotationId) {
        throw new Error("بند المادة غير موجود في هذا العرض");
      }
      const disbRows = await db.select().from(disbursements).where(import_drizzle_orm.eq(disbursements.quotationItemId, args.quotationItemId));
      const disbursed = disbRows.reduce((s, d) => s + d.qty, 0);
      const returnRows = await db.select().from(materialReturns).where(import_drizzle_orm.eq(materialReturns.quotationItemId, args.quotationItemId));
      const returned = returnRows.reduce((s, r) => s + r.qty, 0);
      if (args.qty > disbursed - returned) {
        throw new Error(`الكمية تتجاوز المنصرف غير المرتجع (${disbursed - returned})`);
      }
      const insertedReturn = await db.insert(materialReturns).values({
        quotationId: args.quotationId,
        quotationItemId: args.quotationItemId,
        qty: args.qty,
        note: args.note,
        createdBy: caller.id,
        createdByName: caller.fullName
      }).returning({ id: materialReturns.id });
      const returnRow = insertedReturn[0];
      {
        const revenue = round2(args.qty * line.unitPrice);
        const total = round2(revenue * (1 + quotation.taxRate / 100));
        const vat = round2(total - revenue);
        await postJournal(db, {
          dateStr: todayStrServer(),
          description: `مرتجع مواد — ${line.name} — عرض السعر ${quotation.serial}`,
          refType: "return",
          refId: returnRow?.id ?? null,
          createdBy: caller.id,
          lines: [
            { accountCode: "41101001", debit: revenue, credit: 0 },
            { accountCode: "22106001", debit: vat, credit: 0 },
            { accountCode: "12301", debit: 0, credit: total }
          ]
        });
      }
      if (line.itemId) {
        const catalogRows = await db.select().from(items).where(import_drizzle_orm.eq(items.id, line.itemId));
        const catalog = catalogRows[0];
        if (catalog) {
          await db.update(items).set({ stock: round2(catalog.stock + args.qty) }).where(import_drizzle_orm.eq(items.id, catalog.id));
        }
      }
      await audit(db, caller.id, caller.username, "material_return", `مرتجع ${args.qty} من «${line.name}» لعرض السعر ${quotation.serial} — تُخفَّض مديونية العميل`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  createPreliminaryReturn: defineAction({
    description: "Returns disbursed materials for a GM-approved preliminary quotation, quantity only: restores catalog stock with no journal entry, no invoice and no financial approval (the preliminary quotation has no revenue entry to reverse).",
    request: import_zod.z.object({
      token: tokenField,
      quotationId: import_zod.z.number().int().positive(),
      quotationItemId: import_zod.z.number().int().positive(),
      qty: import_zod.z.number().positive(),
      note: import_zod.z.string().max(500).default("")
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "returns");
      await ensureQuotationKindSchema(db);
      const quoteRows = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, args.quotationId));
      const quotation = quoteRows[0];
      if (!quotation)
        throw new Error("عرض السعر غير موجود");
      if ((quotation.kind ?? "assigned") !== "preliminary") {
        throw new Error("هذا المسار لعرض السعر المبدئي فقط — مرتجع العرض المسند عبر مرتجع المواد (مسار القيمة)");
      }
      if (quotation.status === "financially_approved") {
        throw new Error("العرض المعتمد ماليًا مرتجعه عبر مسار القيمة (مرتجع المواد) لا عبر مرتجع الكمية");
      }
      if (quotation.status !== "gm_approved") {
        throw new Error("مرتجع كمية المبدئي يكون بعد تعميد المدير العام فقط");
      }
      const itemRows = await db.select().from(quotationItems).where(import_drizzle_orm.eq(quotationItems.id, args.quotationItemId));
      const line = itemRows[0];
      if (!line || line.quotationId !== args.quotationId) {
        throw new Error("بند المادة غير موجود في هذا العرض");
      }
      const disbRows = await db.select().from(disbursements).where(import_drizzle_orm.eq(disbursements.quotationItemId, args.quotationItemId));
      const disbursed = disbRows.reduce((s, d) => s + d.qty, 0);
      const returnRows = await db.select().from(materialReturns).where(import_drizzle_orm.eq(materialReturns.quotationItemId, args.quotationItemId));
      const returned = returnRows.reduce((s, r) => s + r.qty, 0);
      if (args.qty > disbursed - returned) {
        throw new Error(`الكمية تتجاوز المنصرف غير المرتجع (${disbursed - returned})`);
      }
      await db.insert(materialReturns).values({
        quotationId: args.quotationId,
        quotationItemId: args.quotationItemId,
        qty: args.qty,
        note: args.note,
        createdBy: caller.id,
        createdByName: caller.fullName
      });
      if (line.itemId) {
        const catalogRows = await db.select().from(items).where(import_drizzle_orm.eq(items.id, line.itemId));
        const catalog = catalogRows[0];
        if (catalog) {
          await db.update(items).set({ stock: round2(catalog.stock + args.qty) }).where(import_drizzle_orm.eq(items.id, catalog.id));
        }
      }
      await audit(db, caller.id, caller.username, "preliminary_material_return", `مرتجع كمية فقط — بلا قيد قيمة: ${args.qty} من «${line.name}» لعرض السعر المبدئي ${quotation.serial}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  listContracts: defineAction({
    description: "Lists contracts with their quotation, project and client.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      contracts: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        serial: import_zod.z.string(),
        quotationId: import_zod.z.number().nullable(),
        quotationSerial: import_zod.z.string(),
        projectSerial: import_zod.z.string(),
        clientName: import_zod.z.string(),
        type: import_zod.z.string(),
        title: import_zod.z.string(),
        city: import_zod.z.string(),
        district: import_zod.z.string(),
        street: import_zod.z.string(),
        crNumber: import_zod.z.string(),
        branchId: import_zod.z.number().nullable(),
        branchName: import_zod.z.string(),
        status: import_zod.z.string(),
        startDateHijri: import_zod.z.string(),
        endDateHijri: import_zod.z.string(),
        repId: import_zod.z.number().nullable(),
        repName: import_zod.z.string(),
        repLetter: import_zod.z.string(),
        autoCreated: import_zod.z.boolean(),
        visitsTotal: import_zod.z.number(),
        visitsDone: import_zod.z.number(),
        createdAt: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contracts");
      await ensureRepsSchema(db);
      await ensureVisitsSchema(db);
      await ensureContractsSchema(db);
      await ensureBranchesSchema(db);
      const contractRows = await db.select().from(contracts).orderBy(import_drizzle_orm.desc(contracts.id));
      const quoteRows = await db.select().from(quotations);
      const projectRows = await db.select().from(projects);
      const clientRows = await db.select().from(clients);
      const branchRows = await db.select().from(clientBranches);
      const repRows = await db.select().from(reps);
      const visitRows = await db.select().from(visits);
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const branchById = new Map(branchRows.map((b) => [b.id, b]));
      const repById = new Map(repRows.map((r) => [r.id, r]));
      return {
        contracts: contractRows.map((c) => {
          const quote = c.quotationId ? quoteById.get(c.quotationId) : undefined;
          const project = (c.projectId ? projectById.get(c.projectId) : undefined) ?? (quote ? projectById.get(quote.projectId) : undefined);
          const client = project ? clientById.get(project.clientId) : undefined;
          const rep = c.repId ? repById.get(c.repId) : undefined;
          const contractVisits = visitRows.filter((v) => v.contractId === c.id);
          return {
            id: c.id,
            serial: c.serial,
            quotationId: c.quotationId,
            quotationSerial: quote?.serial ?? "",
            projectSerial: project?.serial ?? "",
            clientName: client?.name ?? "—",
            type: c.type,
            title: c.title,
            city: c.city,
            district: c.district,
            street: c.street,
            crNumber: c.crNumber,
            branchId: c.branchId ?? null,
            branchName: c.branchId ? branchById.get(c.branchId)?.name ?? "" : "",
            status: mapContractStatus(c.status),
            startDateHijri: c.startDateHijri,
            endDateHijri: c.endDateHijri,
            repId: c.repId ?? null,
            repName: rep?.name ?? "",
            repLetter: rep?.letter ?? "",
            autoCreated: c.autoCreated,
            visitsTotal: contractVisits.length,
            visitsDone: contractVisits.filter((v) => v.status === "done").length,
            createdAt: c.createdAt.toISOString()
          };
        })
      };
    }
  }),
  createContract: defineAction({
    description: "Prepares a contract for a GM-approved quotation.",
    request: import_zod.z.object({
      token: tokenField,
      quotationId: import_zod.z.number().int().positive(),
      repId: import_zod.z.number().int().positive(),
      type: import_zod.z.enum(["عقود صيانة", "عقود كاميرات", "عقود نظافة (مشهد)", "عقود مكافحة حشرات", "عقود أخرى"]),
      title: import_zod.z.string().trim().max(300).default(""),
      city: import_zod.z.string().max(80).default(""),
      district: import_zod.z.string().max(80).default(""),
      street: import_zod.z.string().max(120).default(""),
      crNumber: import_zod.z.string().max(40).default(""),
      branchId: import_zod.z.number().int().positive().nullable().default(null),
      startDateHijri: import_zod.z.string().max(20).optional(),
      endDateHijri: import_zod.z.string().max(20).optional()
    }),
    response: import_zod.z.object({ id: import_zod.z.number(), serial: import_zod.z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contracts");
      await ensureRepsSchema(db);
      await ensureVisitsSchema(db);
      await ensureContractsSchema(db);
      await ensureBranchesSchema(db);
      await ensureQuotationKindSchema(db);
      const quoteRows = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, args.quotationId));
      const quotation = quoteRows[0];
      if (!quotation)
        throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "gm_approved" && quotation.status !== "financially_approved") {
        throw new Error("تجهيز العقود يكون للعروض المعمّدة فقط");
      }
      if ((quotation.kind ?? "assigned") === "preliminary") {
        throw new Error("لا يُجهَّز عقد من عرض سعر مبدئي — العقد من العرض المسند الوحيد للمشروع");
      }
      let branchCity = args.city;
      let branchDistrict = args.district;
      let branchStreet = args.street;
      if (args.branchId) {
        const projectRows = await db.select().from(projects).where(import_drizzle_orm.eq(projects.id, quotation.projectId));
        const branch = await getBranchForClient(db, args.branchId, projectRows[0]?.clientId ?? 0);
        if (branch) {
          if (!branchCity.trim())
            branchCity = branch.city;
          if (!branchDistrict.trim())
            branchDistrict = branch.district;
          if (!branchStreet.trim())
            branchStreet = branch.street;
        }
      }
      const dates = validateContractDates(args.startDateHijri, args.endDateHijri, quotation.maintenanceMonths);
      const repRows = await db.select().from(reps).where(import_drizzle_orm.eq(reps.id, args.repId));
      const rep = repRows[0];
      if (!rep)
        throw new Error("المندوب غير موجود");
      const title = args.title.trim().length > 0 ? args.title : composeAddress([branchCity, branchDistrict, branchStreet]);
      let inserted;
      let serial = "";
      let lastError = null;
      for (let attempt = 0;attempt < 3; attempt++) {
        serial = await nextRepSerial(db, rep.id, rep.letter);
        try {
          inserted = await db.insert(contracts).values({
            serial,
            quotationId: args.quotationId,
            projectId: quotation.projectId,
            repId: rep.id,
            type: args.type,
            title,
            city: branchCity,
            district: branchDistrict,
            street: branchStreet,
            crNumber: args.crNumber,
            branchId: args.branchId,
            status: "لم يبدأ",
            autoCreated: false,
            startDateHijri: dates.startDateHijri,
            endDateHijri: dates.endDateHijri
          }).returning({ id: contracts.id });
          lastError = null;
          break;
        } catch (e) {
          lastError = e;
          if (e instanceof Error && (e.message.includes("duplicate key") || e.message.includes("unique"))) {
            continue;
          }
          throw e;
        }
      }
      if (lastError)
        throw lastError;
      const row = inserted?.[0];
      if (!row)
        throw new Error("تعذّر إنشاء العقد");
      await generateVisitsForContract(db, row.id);
      await audit(db, caller.id, caller.username, "create_contract", `عقد جديد ${serial} لعرض السعر ${quotation.serial}`);
      ctx.invalidateQueries();
      return { id: row.id, serial };
    }
  }),
  updateContractStatus: defineAction({
    description: "Updates a contract's status (ساري / قارب على الانتهاء / لم يبدأ / منتهي / ملغي).",
    request: import_zod.z.object({
      token: tokenField,
      id: import_zod.z.number().int().positive(),
      status: import_zod.z.enum([
        "ساري",
        "قارب على الانتهاء",
        "لم يبدأ",
        "منتهي",
        "ملغي",
        "prepared",
        "signed",
        "cancelled"
      ])
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contracts");
      const status = mapContractStatus(args.status);
      await db.update(contracts).set({ status }).where(import_drizzle_orm.eq(contracts.id, args.id));
      await audit(db, caller.id, caller.username, "update_contract", `تحديث حالة عقد رقم ${args.id} إلى ${status}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  deleteContract: defineAction({
    description: "Deletes a contract only when no work has been done on it (no started visits, no invoice for its quotation, and not an active/expiring contract).",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contracts");
      await ensureVisitsSchema(db);
      const rows = await db.select().from(contracts).where(import_drizzle_orm.eq(contracts.id, args.id));
      const contract = rows[0];
      if (!contract)
        throw new Error("العقد غير موجود");
      const status = mapContractStatus(contract.status);
      const visitRows = await db.select().from(visits).where(import_drizzle_orm.eq(visits.contractId, args.id));
      const workedVisits = visitRows.filter((v) => v.status !== "scheduled");
      let hasInvoice = false;
      if (contract.quotationId) {
        const invoiceRows = await db.select().from(invoices).where(import_drizzle_orm.eq(invoices.quotationId, contract.quotationId));
        hasInvoice = invoiceRows.length > 0;
      }
      if (workedVisits.length > 0 || hasInvoice || status === "ساري" || status === "قارب على الانتهاء") {
        await audit(db, caller.id, caller.username, "delete_contract_denied", `محاولة حذف عقد تم العمل عليه ${contract.serial}`);
        throw new Error("لا يمكن حذف عقد تم العمل عليه");
      }
      await db.delete(visits).where(import_drizzle_orm.eq(visits.contractId, args.id));
      await db.delete(contracts).where(import_drizzle_orm.eq(contracts.id, args.id));
      await audit(db, caller.id, caller.username, "delete_contract", `حذف عقد ${contract.serial}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  updateContractDates: defineAction({
    description: "Updates a contract's Hijri start/end dates and regenerates its scheduled (not yet started) visits.",
    request: import_zod.z.object({
      token: tokenField,
      contractId: import_zod.z.number().int().positive(),
      startDateHijri: import_zod.z.string().max(20),
      endDateHijri: import_zod.z.string().max(20)
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "contracts");
      await ensureVisitsSchema(db);
      const rows = await db.select().from(contracts).where(import_drizzle_orm.eq(contracts.id, args.contractId));
      const contract = rows[0];
      if (!contract)
        throw new Error("العقد غير موجود");
      const dates = validateContractDates(args.startDateHijri, args.endDateHijri, 0);
      await db.update(contracts).set({
        startDateHijri: dates.startDateHijri,
        endDateHijri: dates.endDateHijri
      }).where(import_drizzle_orm.eq(contracts.id, args.contractId));
      await generateVisitsForContract(db, args.contractId);
      await audit(db, caller.id, caller.username, "update_contract_dates", `تحديث تواريخ العقد ${contract.serial} إلى ${dates.startDateHijri} – ${dates.endDateHijri}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  listVisits: defineAction({
    description: "Lists monthly visits with contract, project, client and technician details; technicians see only their own visits.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      visits: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        contractId: import_zod.z.number(),
        contractSerial: import_zod.z.string(),
        contractType: import_zod.z.string(),
        clientName: import_zod.z.string(),
        projectSerial: import_zod.z.string(),
        visitNo: import_zod.z.number(),
        scheduledDateHijri: import_zod.z.string(),
        scheduledDateGregorian: import_zod.z.string(),
        status: import_zod.z.string(),
        isDue: import_zod.z.boolean(),
        technicianId: import_zod.z.number().nullable(),
        technicianName: import_zod.z.string(),
        assignmentId: import_zod.z.number().nullable(),
        acceptedAt: import_zod.z.string().nullable(),
        acceptedName: import_zod.z.string(),
        notes: import_zod.z.string(),
        quotationId: import_zod.z.number().nullable(),
        quotationSerial: import_zod.z.string(),
        hasSurvey: import_zod.z.boolean(),
        surveyStatus: import_zod.z.string(),
        createdAt: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits"]);
      await ensureVisitsSchema(db);
      await ensureVisitSurveySchema(db);
      const visitRows = await db.select().from(visits);
      const surveyRows = await db.select().from(visitSurveys);
      const surveyByVisitId = new Map(surveyRows.map((s) => [s.visitId, s]));
      const contractRows = await db.select().from(contracts);
      const quoteRows = await db.select().from(quotations);
      const projectRows = await db.select().from(projects);
      const clientRows = await db.select().from(clients);
      const userRows = await db.select().from(users);
      const assignmentRows = await db.select().from(assignments);
      const contractById = new Map(contractRows.map((c) => [c.id, c]));
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const userById = new Map(userRows.map((u) => [u.id, u]));
      const assignmentById = new Map(assignmentRows.map((a) => [a.id, a]));
      const isTechnician = caller.role === "technician";
      const today = new Date;
      const mapped = visitRows.filter((v) => !isTechnician || v.technicianId === caller.id).map((v) => {
        const contract = contractById.get(v.contractId);
        const quote = contract?.quotationId ? quoteById.get(contract.quotationId) : undefined;
        const project = (contract?.projectId ? projectById.get(contract.projectId) : undefined) ?? (quote ? projectById.get(quote.projectId) : undefined);
        const client = project ? clientById.get(project.clientId) : undefined;
        const visitQuote = v.quotationId ? quoteById.get(v.quotationId) : undefined;
        const assignment = v.assignmentId ? assignmentById.get(v.assignmentId) : undefined;
        const due = v.status === "scheduled" && isVisitDue(v.scheduledDateGregorian, today);
        const survey = surveyByVisitId.get(v.id);
        return {
          id: v.id,
          contractId: v.contractId,
          contractSerial: contract?.serial ?? "—",
          contractType: contract?.type ?? "",
          clientName: client?.name ?? "—",
          projectSerial: project?.serial ?? "",
          visitNo: v.visitNo,
          scheduledDateHijri: v.scheduledDateHijri,
          scheduledDateGregorian: v.scheduledDateGregorian,
          status: v.status,
          isDue: due,
          technicianId: v.technicianId ?? null,
          technicianName: v.technicianId ? userById.get(v.technicianId)?.fullName ?? "—" : "",
          assignmentId: v.assignmentId ?? null,
          acceptedAt: assignment?.acceptedAt ? assignment.acceptedAt.toISOString() : null,
          acceptedName: assignment?.acceptedName ?? "",
          notes: v.notes,
          quotationId: v.quotationId ?? null,
          quotationSerial: visitQuote?.serial ?? "",
          hasSurvey: !!survey,
          surveyStatus: survey?.status ?? "",
          createdAt: v.createdAt.toISOString(),
          _dueSort: due ? 0 : 1
        };
      }).sort((a, b) => a._dueSort - b._dueSort || (a.scheduledDateGregorian < b.scheduledDateGregorian ? -1 : a.scheduledDateGregorian > b.scheduledDateGregorian ? 1 : a.id - b.id));
      return {
        visits: mapped.map(({ _dueSort: _d, ...v }) => v)
      };
    }
  }),
  notifySecretariat: defineAction({
    description: "Notifies the secretariat that a monthly visit is due so they can alert projects management.",
    request: import_zod.z.object({ token: tokenField, visitId: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits"]);
      const visit = await getVisitOrThrow(db, args.visitId);
      if (visit.status !== "scheduled") {
        throw new Error("هذه الزيارة أُشعر بها مسبقًا");
      }
      if (!isVisitDue(visit.scheduledDateGregorian)) {
        throw new Error("الزيارة لم يحن موعدها بعد");
      }
      await db.update(visits).set({ status: "notified_secretariat", notifiedSecretariatAt: new Date }).where(import_drizzle_orm.eq(visits.id, args.visitId));
      const { contract, client } = await getVisitContext(db, visit);
      await notifyRoleUsers(db, "secretariat", "زيارة مستحقة تحتاج إشعارًا", `الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""} — العميل: ${client?.name ?? "—"} — التاريخ الهجري: ${visit.scheduledDateHijri} — أخبروا إدارة المشاريع لتعيين فني`, caller.id);
      await audit(db, caller.id, caller.username, "notify_secretariat", `إشعار السكرتارية بزيارة مستحقة للعقد ${contract?.serial ?? ""} — زيارة رقم ${visit.visitNo}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  notifyProjectsManagement: defineAction({
    description: "The secretariat notifies projects management that a visit needs a technician assigned.",
    request: import_zod.z.object({ token: tokenField, visitId: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits"]);
      if (caller.role !== "secretariat" && caller.role !== "admin") {
        throw new Error("إشعار إدارة المشاريع يكون من السكرتارية");
      }
      const visit = await getVisitOrThrow(db, args.visitId);
      if (visit.status !== "notified_secretariat") {
        throw new Error("يجب إشعار السكرتارية بالزيارة أولًا");
      }
      await db.update(visits).set({ status: "notified_pm", notifiedPmAt: new Date }).where(import_drizzle_orm.eq(visits.id, args.visitId));
      const { contract, client } = await getVisitContext(db, visit);
      await notifyRoleUsers(db, "projects_manager", "زيارة تحتاج إسناد فني", `الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""} — العميل: ${client?.name ?? "—"} — التاريخ الهجري: ${visit.scheduledDateHijri} — عيّنوا فنيًا للزيارة`, caller.id);
      await audit(db, caller.id, caller.username, "notify_pm", `إشعار إدارة المشاريع بزيارة تحتاج إسنادًا للعقد ${contract?.serial ?? ""} — زيارة رقم ${visit.visitNo}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  assignVisitTechnician: defineAction({
    description: "Projects management assigns a technician to a notified visit; the technician is notified in-system.",
    request: import_zod.z.object({
      token: tokenField,
      visitId: import_zod.z.number().int().positive(),
      technicianId: import_zod.z.number().int().positive()
    }),
    response: import_zod.z.object({ assignmentId: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "projects");
      const visit = await getVisitOrThrow(db, args.visitId);
      if (visit.status !== "notified_pm" && visit.status !== "rejected") {
        throw new Error("إسناد الزيارة يكون بعد إشعار إدارة المشاريع بها");
      }
      const techRows = await db.select().from(users).where(import_drizzle_orm.eq(users.id, args.technicianId));
      const tech = techRows[0];
      if (!tech || !tech.active || !permsOf(tech).includes("my_tasks")) {
        throw new Error("الفني المحدد غير موجود أو غير مفعّل");
      }
      const { contract, project, client } = await getVisitContext(db, visit);
      if (!project)
        throw new Error("العقد بلا مشروع مسند");
      const inserted = await db.insert(assignments).values({ projectId: project.id, technicianId: args.technicianId }).returning({ id: assignments.id });
      const assignment = inserted[0];
      if (!assignment)
        throw new Error("تعذّر إسناد الزيارة");
      await db.update(visits).set({
        technicianId: args.technicianId,
        assignmentId: assignment.id,
        status: "assigned"
      }).where(import_drizzle_orm.eq(visits.id, args.visitId));
      await notifyUsers(db, [args.technicianId], "مهمة زيارة جديدة", `زيارة شهرية — العقد ${contract?.serial ?? ""} (${contract?.type ?? ""}) — العميل: ${client?.name ?? "—"} (${client?.phone ?? ""}) — العنوان: ${project.address || client?.address || ""} — التاريخ الهجري: ${visit.scheduledDateHijri}`);
      await audit(db, caller.id, caller.username, "assign_visit", `إسناد الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""} إلى الفني ${tech.fullName}`);
      ctx.invalidateQueries();
      return { assignmentId: assignment.id };
    }
  }),
  acceptVisitTask: defineAction({
    description: "The assigned technician accepts a visit task with their own login; the linked assignment is marked accepted too.",
    request: import_zod.z.object({ token: tokenField, visitId: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits", "my_tasks"]);
      const visit = await getVisitOrThrow(db, args.visitId);
      if (visit.status !== "assigned" || visit.technicianId !== caller.id) {
        throw new Error("اعتماد مهمة الزيارة يكون من الفني المسندة إليه فقط");
      }
      await db.update(visits).set({ status: "accepted" }).where(import_drizzle_orm.eq(visits.id, args.visitId));
      if (visit.assignmentId) {
        await db.update(assignments).set({ acceptedAt: new Date, acceptedName: caller.fullName }).where(import_drizzle_orm.eq(assignments.id, visit.assignmentId));
      }
      const { contract } = await getVisitContext(db, visit);
      await notifyRoleUsers(db, "projects_manager", "اعتمد الفني مهمة الزيارة", `اعتمد ${caller.fullName} مهمة الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""}`, caller.id);
      await audit(db, caller.id, caller.username, "accept_visit", `اعتماد مهمة الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  rejectVisitTask: defineAction({
    description: "The assigned technician rejects a visit task with a reason; projects management is notified so they can reassign it.",
    request: import_zod.z.object({
      token: tokenField,
      visitId: import_zod.z.number().int().positive(),
      reason: import_zod.z.string().max(500).default("")
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits", "my_tasks"]);
      const visit = await getVisitOrThrow(db, args.visitId);
      if (visit.status !== "assigned" || visit.technicianId !== caller.id) {
        throw new Error("اعتماد مهمة الزيارة يكون من الفني المسندة إليه فقط");
      }
      const reason = args.reason.trim().slice(0, 500);
      await db.update(visits).set({
        status: "rejected",
        notes: reason ? `رفض الفني: ${reason}` : visit.notes
      }).where(import_drizzle_orm.eq(visits.id, args.visitId));
      const { contract } = await getVisitContext(db, visit);
      await notifyRoleUsers(db, "projects_manager", "رفض الفني مهمة الزيارة", `رفض ${caller.fullName} مهمة الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""}${reason ? ` — السبب: ${reason}` : ""} — أعيدوا إسنادها لفني آخر`, caller.id);
      await audit(db, caller.id, caller.username, "reject_visit", `رفض مهمة الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""}${reason ? ` — ${reason}` : ""}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  recordVisitNotes: defineAction({
    description: "Records the technician's notes after an accepted visit and notifies projects management so they can start a quotation.",
    request: import_zod.z.object({
      token: tokenField,
      visitId: import_zod.z.number().int().positive(),
      notes: import_zod.z.string().trim().min(1).max(2000)
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits", "my_tasks"]);
      const visit = await getVisitOrThrow(db, args.visitId);
      const isAssignedTech = visit.technicianId === caller.id;
      const canManage = caller.role === "admin" || permsOf(caller).includes("projects");
      if (!isAssignedTech && !canManage) {
        throw new Error("تسجيل ملاحظات الزيارة يكون من الفني المسندة إليه أو مدير المشاريع");
      }
      if (visit.status !== "accepted") {
        throw new Error("تسجيل الملاحظات يكون بعد اعتماد الفني مهمة الزيارة");
      }
      await db.update(visits).set({ status: "done", notes: args.notes }).where(import_drizzle_orm.eq(visits.id, args.visitId));
      const { contract, client } = await getVisitContext(db, visit);
      await notifyRoleUsers(db, "projects_manager", "ملاحظات زيارة — جاهزة لعرض سعر", `الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""} — العميل: ${client?.name ?? "—"} — الملاحظات: ${args.notes}`, caller.id);
      await audit(db, caller.id, caller.username, "record_visit_notes", `تسجيل ملاحظات الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  submitVisitSurvey: defineAction({
    description: "The assigned technician submits the 19-item site-visit survey (with optional photos/videos) after accepting the visit; the visit is marked done and projects management is notified to review it.",
    request: import_zod.z.object({
      token: tokenField,
      visitId: import_zod.z.number().int().positive(),
      items: import_zod.z.array(import_zod.z.object({
        itemKey: import_zod.z.string(),
        choice: visitSurveyChoiceEnum,
        note: import_zod.z.string().max(500).default("")
      })),
      media: import_zod.z.array(import_zod.z.object({
        kind: import_zod.z.enum(["photo", "video"]),
        fileName: import_zod.z.string().max(200).default(""),
        mimeType: import_zod.z.string().max(100).default(""),
        dataBase64: import_zod.z.string().min(1).max(30000000)
      })).default([])
    }),
    response: import_zod.z.object({ surveyId: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits", "my_tasks"]);
      await ensureVisitSurveySchema(db);
      const visit = await getVisitOrThrow(db, args.visitId);
      const isAssignedTech = visit.technicianId === caller.id;
      const canManage = caller.role === "admin" || permsOf(caller).includes("projects");
      if (!isAssignedTech && !canManage) {
        throw new Error("تعبئة الاستبيان تكون من الفني المسندة إليه أو مدير المشاريع");
      }
      if (visit.status !== "accepted") {
        throw new Error("تعبئة الاستبيان تكون بعد اعتماد الفني مهمة الزيارة");
      }
      const existing = await db.select().from(visitSurveys).where(import_drizzle_orm.eq(visitSurveys.visitId, args.visitId));
      if (existing[0]) {
        throw new Error("أُرسل استبيان لهذه الزيارة مسبقًا");
      }
      const expectedKeys = VISIT_SURVEY_ITEMS.map((i) => i.key);
      const givenKeys = args.items.map((i) => i.itemKey);
      if (givenKeys.length !== expectedKeys.length || new Set(givenKeys).size !== expectedKeys.length || !expectedKeys.every((k) => givenKeys.includes(k))) {
        throw new Error("الاستبيان غير مكتمل — أجب عن كل البنود");
      }
      const itemByKey = new Map(VISIT_SURVEY_ITEMS.map((i) => [i.key, i]));
      for (const item of args.items) {
        if (item.choice === "note" && !item.note.trim()) {
          throw new Error("اكتب الملاحظة للبند");
        }
      }
      if (args.media.length > 10) {
        throw new Error("عدد الملفات المرفقة يتجاوز 10");
      }
      for (const m of args.media) {
        const bytes = Buffer.from(m.dataBase64, "base64");
        if (bytes.length === 0)
          throw new Error("الملف فارغ");
        if (bytes.length > 20 * 1024 * 1024) {
          throw new Error("حجم الملف يتجاوز 20 ميجابايت");
        }
      }
      const noteItems = args.items.filter((i) => i.choice === "note");
      const noteCount = noteItems.length;
      const inserted = await db.insert(visitSurveys).values({
        visitId: args.visitId,
        contractId: visit.contractId,
        technicianId: caller.id,
        status: "submitted"
      }).returning({ id: visitSurveys.id });
      const survey = inserted[0];
      if (!survey)
        throw new Error("تعذّر حفظ الاستبيان");
      for (const item of args.items) {
        const def = itemByKey.get(item.itemKey);
        await db.insert(visitSurveyItems).values({
          surveyId: survey.id,
          itemKey: def.key,
          itemLabel: def.label,
          itemGroup: def.group,
          sortOrder: def.order,
          choice: item.choice,
          note: item.note
        });
      }
      for (const m of args.media) {
        const blobKey = `data:${m.mimeType || (m.kind === "photo" ? "image/jpeg" : "video/mp4")};base64,${m.dataBase64}`;
        await db.insert(visitSurveyMedia).values({
          surveyId: survey.id,
          blobKey,
          kind: m.kind,
          fileName: m.fileName,
          mimeType: m.mimeType,
          uploadedBy: caller.id,
          uploadedByName: caller.fullName
        });
      }
      const summary = noteCount > 0 ? (`استبيان الزيارة — ${noteCount} ملاحظة: ` + noteItems.map((i) => `${itemByKey.get(i.itemKey).label}: ${i.note}`).join("; ")).slice(0, 2000) : "استبيان الزيارة — لا توجد ملاحظات";
      await db.update(visits).set({ status: "done", notes: summary }).where(import_drizzle_orm.eq(visits.id, args.visitId));
      const { contract, client } = await getVisitContext(db, visit);
      await notifyRoleUsers(db, "projects_manager", "استبيان زيارة — جاهز للمراجعة", `الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""} — العميل: ${client?.name ?? "—"} — الفني: ${caller.fullName} — ${noteCount} ملاحظة`, caller.id);
      await audit(db, caller.id, caller.username, "submit_visit_survey", `إرسال استبيان الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""} — ${noteCount} ملاحظة`);
      ctx.invalidateQueries();
      return { surveyId: survey.id };
    }
  }),
  getVisitSurvey: defineAction({
    description: "Returns one visit's submitted survey with its 19 items and attached media.",
    request: import_zod.z.object({ token: tokenField, visitId: import_zod.z.number().int().positive() }),
    response: import_zod.z.object({
      survey: import_zod.z.object({
        id: import_zod.z.number(),
        visitId: import_zod.z.number(),
        contractId: import_zod.z.number(),
        contractSerial: import_zod.z.string(),
        clientName: import_zod.z.string(),
        visitNo: import_zod.z.number(),
        technicianId: import_zod.z.number(),
        technicianName: import_zod.z.string(),
        status: import_zod.z.string(),
        submittedAt: import_zod.z.string(),
        reviewedAt: import_zod.z.string().nullable(),
        reviewedByName: import_zod.z.string(),
        reviewNote: import_zod.z.string()
      }),
      items: import_zod.z.array(import_zod.z.object({
        itemKey: import_zod.z.string(),
        itemLabel: import_zod.z.string(),
        itemGroup: import_zod.z.string(),
        sortOrder: import_zod.z.number(),
        choice: import_zod.z.string(),
        note: import_zod.z.string()
      })),
      media: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        kind: import_zod.z.string(),
        fileName: import_zod.z.string(),
        mimeType: import_zod.z.string(),
        url: import_zod.z.string(),
        uploadedByName: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "visit_survey");
      await ensureVisitSurveySchema(db);
      const visit = await getVisitOrThrow(db, args.visitId);
      if (caller.role === "technician" && visit.technicianId !== caller.id) {
        throw new Error("يمكنك عرض استبيان زياراتك فقط");
      }
      const surveyRows = await db.select().from(visitSurveys).where(import_drizzle_orm.eq(visitSurveys.visitId, args.visitId));
      const survey = surveyRows[0];
      if (!survey)
        throw new Error("لا يوجد استبيان لهذه الزيارة");
      const { contract, client } = await getVisitContext(db, visit);
      const userRows = await db.select().from(users);
      const userById = new Map(userRows.map((u) => [u.id, u]));
      const itemRows = await db.select().from(visitSurveyItems).where(import_drizzle_orm.eq(visitSurveyItems.surveyId, survey.id)).orderBy(import_drizzle_orm.asc(visitSurveyItems.sortOrder));
      const mediaRows = await db.select().from(visitSurveyMedia).where(import_drizzle_orm.eq(visitSurveyMedia.surveyId, survey.id)).orderBy(import_drizzle_orm.asc(visitSurveyMedia.id));
      return {
        survey: {
          id: survey.id,
          visitId: survey.visitId,
          contractId: survey.contractId,
          contractSerial: contract?.serial ?? "—",
          clientName: client?.name ?? "—",
          visitNo: visit.visitNo,
          technicianId: survey.technicianId,
          technicianName: userById.get(survey.technicianId)?.fullName ?? "—",
          status: survey.status,
          submittedAt: survey.submittedAt.toISOString(),
          reviewedAt: survey.reviewedAt ? survey.reviewedAt.toISOString() : null,
          reviewedByName: survey.reviewedBy ? userById.get(survey.reviewedBy)?.fullName ?? "" : "",
          reviewNote: survey.reviewNote
        },
        items: itemRows.map((i) => ({
          itemKey: i.itemKey,
          itemLabel: i.itemLabel,
          itemGroup: i.itemGroup,
          sortOrder: i.sortOrder,
          choice: i.choice,
          note: i.note
        })),
        media: mediaRows.map((m) => ({
          id: m.id,
          kind: m.kind,
          fileName: m.fileName,
          mimeType: m.mimeType,
          url: m.blobKey,
          uploadedByName: m.uploadedByName
        }))
      };
    }
  }),
  listVisitSurveys: defineAction({
    description: "Lists submitted visit surveys for review; technicians see only their own surveys.",
    request: import_zod.z.object({
      token: tokenField,
      status: import_zod.z.enum(["all", "submitted", "reviewed"]).default("all")
    }),
    response: import_zod.z.object({
      surveys: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        visitId: import_zod.z.number(),
        contractId: import_zod.z.number(),
        contractSerial: import_zod.z.string(),
        contractType: import_zod.z.string(),
        clientName: import_zod.z.string(),
        visitNo: import_zod.z.number(),
        technicianId: import_zod.z.number(),
        technicianName: import_zod.z.string(),
        status: import_zod.z.string(),
        noteCount: import_zod.z.number(),
        mediaCount: import_zod.z.number(),
        submittedAt: import_zod.z.string(),
        reviewedAt: import_zod.z.string().nullable(),
        reviewedByName: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "visit_survey");
      await ensureVisitSurveySchema(db);
      const surveyRows = await db.select().from(visitSurveys).orderBy(import_drizzle_orm.desc(visitSurveys.id));
      const itemRows = await db.select().from(visitSurveyItems);
      const mediaRows = await db.select().from(visitSurveyMedia);
      const visitRows = await db.select().from(visits);
      const contractRows = await db.select().from(contracts);
      const quoteRows = await db.select().from(quotations);
      const projectRows = await db.select().from(projects);
      const clientRows = await db.select().from(clients);
      const userRows = await db.select().from(users);
      const visitById = new Map(visitRows.map((v) => [v.id, v]));
      const contractById = new Map(contractRows.map((c) => [c.id, c]));
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const userById = new Map(userRows.map((u) => [u.id, u]));
      const noteCountBySurvey = new Map;
      for (const i of itemRows) {
        if (i.choice === "note") {
          noteCountBySurvey.set(i.surveyId, (noteCountBySurvey.get(i.surveyId) ?? 0) + 1);
        }
      }
      const mediaCountBySurvey = new Map;
      for (const m of mediaRows) {
        mediaCountBySurvey.set(m.surveyId, (mediaCountBySurvey.get(m.surveyId) ?? 0) + 1);
      }
      const isTechnician = caller.role === "technician";
      const surveys = surveyRows.filter((s) => !isTechnician || s.technicianId === caller.id).filter((s) => args.status === "all" || s.status === args.status).map((s) => {
        const visit = visitById.get(s.visitId);
        const contract = contractById.get(s.contractId);
        const quote = contract?.quotationId ? quoteById.get(contract.quotationId) : undefined;
        const project = (contract?.projectId ? projectById.get(contract.projectId) : undefined) ?? (quote ? projectById.get(quote.projectId) : undefined);
        const client = project ? clientById.get(project.clientId) : undefined;
        return {
          id: s.id,
          visitId: s.visitId,
          contractId: s.contractId,
          contractSerial: contract?.serial ?? "—",
          contractType: contract?.type ?? "",
          clientName: client?.name ?? "—",
          visitNo: visit?.visitNo ?? 0,
          technicianId: s.technicianId,
          technicianName: userById.get(s.technicianId)?.fullName ?? "—",
          status: s.status,
          noteCount: noteCountBySurvey.get(s.id) ?? 0,
          mediaCount: mediaCountBySurvey.get(s.id) ?? 0,
          submittedAt: s.submittedAt.toISOString(),
          reviewedAt: s.reviewedAt ? s.reviewedAt.toISOString() : null,
          reviewedByName: s.reviewedBy ? userById.get(s.reviewedBy)?.fullName ?? "" : ""
        };
      });
      return { surveys };
    }
  }),
  reviewVisitSurvey: defineAction({
    description: "Projects management reviews a submitted visit survey, marking it reviewed with an optional note.",
    request: import_zod.z.object({
      token: tokenField,
      surveyId: import_zod.z.number().int().positive(),
      reviewNote: import_zod.z.string().max(500).default("")
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "visit_survey");
      await ensureVisitSurveySchema(db);
      if (caller.role === "technician") {
        throw new Error("مراجعة الاستبيان من صلاحيات إدارة المشاريع");
      }
      const rows = await db.select().from(visitSurveys).where(import_drizzle_orm.eq(visitSurveys.id, args.surveyId));
      const survey = rows[0];
      if (!survey)
        throw new Error("الاستبيان غير موجود");
      if (survey.status !== "submitted") {
        throw new Error("هذا الاستبيان رُوجع مسبقًا");
      }
      await db.update(visitSurveys).set({
        status: "reviewed",
        reviewedAt: new Date,
        reviewedBy: caller.id,
        reviewNote: args.reviewNote
      }).where(import_drizzle_orm.eq(visitSurveys.id, args.surveyId));
      await audit(db, caller.id, caller.username, "review_visit_survey", `مراجعة استبيان الزيارة رقم ${args.surveyId}${args.reviewNote ? ` — ${args.reviewNote}` : ""}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  createQuotationFromVisit: defineAction({
    description: "Creates a draft quotation from a completed visit's notes, linked to the visit.",
    request: import_zod.z.object({ token: tokenField, visitId: import_zod.z.number().int().positive() }),
    response: import_zod.z.object({ quotationId: import_zod.z.number(), serial: import_zod.z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["quotations"]);
      const visit = await getVisitOrThrow(db, args.visitId);
      if (visit.status !== "done") {
        throw new Error("إنشاء عرض السعر يكون بعد إتمام الزيارة وتسجيل ملاحظاتها");
      }
      if (visit.quotationId) {
        throw new Error("أُنشئ عرض سعر لهذه الزيارة مسبقًا");
      }
      const { contract, project, client } = await getVisitContext(db, visit);
      if (!project)
        throw new Error("العقد بلا مشروع مسند");
      await ensureQuotationKindSchema(db);
      await ensureQuotationOriginSchema(db);
      const serial = await nextSerial(db, "Q", "Q", async (s) => {
        const used = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.serial, s));
        return !!used[0];
      });
      const inserted = await db.insert(quotations).values({
        serial,
        revision: "R1",
        projectId: project.id,
        kind: "assigned",
        origin: "visit",
        branchId: contract?.branchId ?? null,
        status: "draft",
        taxRate: 15,
        subtotal: 0,
        maintenanceIncluded: false,
        maintenanceType: "",
        maintenanceAmount: 0,
        maintenanceMonths: 0,
        taxAmount: 0,
        total: 0,
        clientNote: visit.notes,
        createdBy: caller.id
      }).returning({ id: quotations.id });
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر إنشاء عرض السعر");
      await db.update(visits).set({ quotationId: row.id }).where(import_drizzle_orm.eq(visits.id, args.visitId));
      await audit(db, caller.id, caller.username, "create_quotation_from_visit", `عرض سعر ${serial} من الزيارة رقم ${visit.visitNo} للعقد ${contract?.serial ?? ""} — العميل: ${client?.name ?? "—"}`);
      ctx.invalidateQueries();
      return { quotationId: row.id, serial };
    }
  }),
  deleteVisit: defineAction({
    description: "Deletes a monthly visit that no work has started on; visits already in progress cannot be deleted.",
    request: import_zod.z.object({ token: tokenField, visitId: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["visits"]);
      const visit = await getVisitOrThrow(db, args.visitId);
      if (visit.status !== "scheduled") {
        await audit(db, caller.id, caller.username, "delete_visit_denied", `محاولة حذف زيارة بدأ العمل عليها — زيارة رقم ${visit.visitNo} (حالة ${visit.status})`);
        throw new Error("لا يمكن حذف زيارة بدأ العمل عليها");
      }
      await db.delete(visits).where(import_drizzle_orm.eq(visits.id, args.visitId));
      await audit(db, caller.id, caller.username, "delete_visit", `حذف الزيارة رقم ${visit.visitNo} للعقد ${visit.contractId}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  approveFinancial: defineAction({
    description: "Financially approves a quotation once all its materials are fully disbursed; the net total becomes a debt on the client.",
    request: import_zod.z.object({ token: tokenField, quotationId: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "finance_approval");
      await ensureQuotationKindSchema(db);
      await ensureBranchesSchema(db);
      const quoteRows = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, args.quotationId));
      const quotation = quoteRows[0];
      if (!quotation)
        throw new Error("عرض السعر غير موجود");
      if (quotation.status !== "gm_approved") {
        throw new Error("الاعتماد المالي يكون بعد تعميد المدير العام");
      }
      if ((quotation.kind ?? "assigned") === "preliminary") {
        throw new Error("العرض المبدئي لا يُعتمد ماليًا ولا تُصدر له فاتورة — الفاتورة من العرض المسند الوحيد للمشروع");
      }
      await assertQuotationNotEmpty(db, args.quotationId);
      const lines = await db.select().from(quotationItems).where(import_drizzle_orm.eq(quotationItems.quotationId, args.quotationId));
      const disbRows = await db.select().from(disbursements).where(import_drizzle_orm.eq(disbursements.quotationId, args.quotationId));
      const incomplete = lines.some((l) => {
        const sum = disbRows.filter((d) => d.quotationItemId === l.id).reduce((s, d) => s + d.qty, 0);
        return sum < l.qty;
      });
      if (incomplete) {
        throw new Error("لا اعتماد مالي قبل اكتمال صرف جميع المواد");
      }
      await db.update(quotations).set({ status: "financially_approved", updatedAt: new Date }).where(import_drizzle_orm.eq(quotations.id, args.quotationId));
      const projectRows = await db.select().from(projects).where(import_drizzle_orm.eq(projects.id, quotation.projectId));
      const project = projectRows[0];
      let invoiceSerial = "";
      const existingInvoice = await db.select().from(invoices).where(import_drizzle_orm.eq(invoices.quotationId, args.quotationId));
      if (!existingInvoice[0] && project) {
        let branchName = "";
        let branchAddress = "";
        if (quotation.branchId) {
          const bRows = await db.select().from(clientBranches).where(import_drizzle_orm.eq(clientBranches.id, quotation.branchId));
          if (bRows[0]) {
            branchName = bRows[0].name;
            branchAddress = bRows[0].address;
          }
        }
        invoiceSerial = await nextSerial(db, "INV", "INV", async (s) => {
          const used = await db.select().from(invoices).where(import_drizzle_orm.eq(invoices.serial, s));
          return !!used[0];
        });
        const insertedInvoice = await db.insert(invoices).values({
          serial: invoiceSerial,
          quotationId: args.quotationId,
          projectId: quotation.projectId,
          clientId: project.clientId,
          branchId: quotation.branchId ?? null,
          branchName,
          branchAddress,
          subtotal: quotation.subtotal,
          maintenanceAmount: quotation.maintenanceAmount,
          taxRate: quotation.taxRate,
          taxAmount: quotation.taxAmount,
          total: quotation.total,
          createdBy: caller.id
        }).returning({ id: invoices.id });
        const invoiceRow = insertedInvoice[0];
        if (invoiceRow) {
          const netRevenue = round2(quotation.subtotal);
          const maintenanceRevenue = round2(quotation.maintenanceAmount);
          await postJournal(db, {
            dateStr: todayStrServer(),
            description: `فاتورة ${invoiceSerial} — عرض السعر ${quotation.serial} ${quotation.revision}`,
            refType: "invoice",
            refId: invoiceRow.id,
            createdBy: caller.id,
            lines: [
              { accountCode: "12301", debit: quotation.total, credit: 0 },
              { accountCode: "41101001", debit: 0, credit: netRevenue },
              { accountCode: "41201", debit: 0, credit: maintenanceRevenue },
              { accountCode: "22106001", debit: 0, credit: quotation.taxAmount }
            ]
          });
        }
      }
      await audit(db, caller.id, caller.username, "financial_approval", `اعتماد مالي لعرض السعر ${quotation.serial} — سُجّلت مديونية ${quotation.total} على العميل${invoiceSerial ? ` — صدرت الفاتورة ${invoiceSerial} ورُحّلت محاسبيًا` : ""}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  recordPayment: defineAction({
    description: "Records a client payment (advance or settlement) reducing the client's debt; a settlement may be linked to an invoice and is posted to the ledger (Dr bank/cash, Cr customers).",
    request: import_zod.z.object({
      token: tokenField,
      clientId: import_zod.z.number().int().positive(),
      quotationId: import_zod.z.number().int().positive().nullable().default(null),
      invoiceId: import_zod.z.number().int().positive().nullable().default(null),
      amount: import_zod.z.number().positive(),
      kind: import_zod.z.enum(["advance", "settlement"]).default("settlement"),
      account: import_zod.z.enum(["bank", "cash"]).default("bank"),
      note: import_zod.z.string().max(500).default("")
    }),
    response: import_zod.z.object({ id: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["finance_approval", "accounts"]);
      await ensureQuotationKindSchema(db);
      const clientRows = await db.select().from(clients).where(import_drizzle_orm.eq(clients.id, args.clientId));
      if (!clientRows[0])
        throw new Error("العميل غير موجود");
      if (args.quotationId) {
        const qRows = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, args.quotationId));
        const linkedQuote = qRows[0];
        if (!linkedQuote)
          throw new Error("عرض السعر غير موجود");
        if ((linkedQuote.kind ?? "assigned") === "preliminary") {
          throw new Error("لا تُسجَّل دفعات على عرض سعر مبدئي — الدفعات على فاتورة العرض المسند الوحيد للمشروع");
        }
      }
      let invoice;
      if (args.invoiceId) {
        const invRows = await db.select().from(invoices).where(import_drizzle_orm.eq(invoices.id, args.invoiceId));
        invoice = invRows[0];
        if (!invoice)
          throw new Error("الفاتورة غير موجودة");
        if (invoice.clientId !== args.clientId) {
          throw new Error("الفاتورة لا تخص هذا العميل");
        }
      } else if (args.quotationId) {
        const invRows = await db.select().from(invoices).where(import_drizzle_orm.eq(invoices.quotationId, args.quotationId));
        invoice = invRows[0];
      }
      if (args.kind === "settlement" && !invoice) {
        throw new Error("لا سداد بلا فاتورة — الدفعة المقدَّمة (advance) هي المسموحة قبل الفوترة");
      }
      if (args.kind === "settlement" && invoice) {
        const linked = await db.select().from(payments).where(import_drizzle_orm.eq(payments.invoiceId, invoice.id));
        const paidSoFar = linked.reduce((s, p) => s + p.amount, 0);
        if (round2(paidSoFar + args.amount) > round2(invoice.total)) {
          throw new Error(`المبلغ يتجاوز المتبقي على الفاتورة ${invoice.serial} (${round2(invoice.total - paidSoFar)})`);
        }
      }
      const inserted = await db.insert(payments).values({
        clientId: args.clientId,
        quotationId: args.quotationId,
        invoiceId: invoice?.id ?? null,
        amount: args.amount,
        kind: args.kind,
        note: args.note,
        createdBy: caller.id,
        createdByName: caller.fullName
      }).returning({ id: payments.id });
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر تسجيل الدفعة");
      if (args.kind === "settlement") {
        await postJournal(db, {
          dateStr: todayStrServer(),
          description: invoice ? `سند قبض — سداد فاتورة ${invoice.serial} — ${clientRows[0].name}` : `سند قبض — سداد — ${clientRows[0].name}`,
          refType: "payment",
          refId: row.id,
          createdBy: caller.id,
          lines: [
            {
              accountCode: args.account === "cash" ? "12101001" : "12201001",
              debit: args.amount,
              credit: 0
            },
            { accountCode: "12301", debit: 0, credit: args.amount }
          ]
        });
      }
      await audit(db, caller.id, caller.username, "record_payment", `دفعة ${args.kind === "advance" ? "مقدمة" : "سداد"} ${args.amount} من العميل ${clientRows[0].name}${invoice ? ` — فاتورة ${invoice.serial}` : ""}`);
      ctx.invalidateQueries();
      return { id: row.id };
    }
  }),
  listPayments: defineAction({
    description: "Lists recorded client payments, optionally for one client.",
    request: import_zod.z.object({
      token: tokenField,
      clientId: import_zod.z.number().int().positive().optional()
    }),
    response: import_zod.z.object({
      payments: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        clientId: import_zod.z.number(),
        clientName: import_zod.z.string(),
        quotationId: import_zod.z.number().nullable(),
        quotationSerial: import_zod.z.string(),
        invoiceId: import_zod.z.number().nullable(),
        invoiceSerial: import_zod.z.string(),
        amount: import_zod.z.number(),
        kind: import_zod.z.string(),
        note: import_zod.z.string(),
        createdByName: import_zod.z.string(),
        createdAt: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["finance_approval", "accounts", "reports"]);
      const rows = await db.select().from(payments).orderBy(import_drizzle_orm.desc(payments.id));
      const clientRows = await db.select().from(clients);
      const quoteRows = await db.select().from(quotations);
      const invoiceRows = await db.select().from(invoices);
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const invoiceById = new Map(invoiceRows.map((i) => [i.id, i]));
      return {
        payments: rows.filter((p) => !args.clientId || p.clientId === args.clientId).map((p) => ({
          id: p.id,
          clientId: p.clientId,
          clientName: clientById.get(p.clientId)?.name ?? "—",
          quotationId: p.quotationId,
          quotationSerial: p.quotationId ? quoteById.get(p.quotationId)?.serial ?? "" : "",
          invoiceId: p.invoiceId,
          invoiceSerial: p.invoiceId ? invoiceById.get(p.invoiceId)?.serial ?? "" : "",
          amount: p.amount,
          kind: p.kind,
          note: p.note,
          createdByName: p.createdByName,
          createdAt: p.createdAt.toISOString()
        }))
      };
    }
  }),
  deletePayment: defineAction({
    description: "Deletes a payment recorded in error; its ledger journal is reversed so the trial balance stays balanced.",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["finance_approval", "accounts"]);
      const rows = await db.select().from(payments).where(import_drizzle_orm.eq(payments.id, args.id));
      const payment = rows[0];
      if (payment && payment.kind === "settlement") {
        const original = await db.select().from(journalEntries).where(import_drizzle_orm.and(import_drizzle_orm.eq(journalEntries.refType, "payment"), import_drizzle_orm.eq(journalEntries.refId, payment.id)));
        for (const line of original) {
          await db.insert(journalEntries).values({
            entryDate: todayStrServer(),
            description: `عكس قيد — حذف دفعة رقم ${payment.id}`,
            accountCode: line.accountCode,
            accountName: line.accountName,
            debit: line.credit,
            credit: line.debit,
            refType: "payment_reversal",
            refId: payment.id,
            createdBy: caller.id
          });
        }
      }
      await db.delete(payments).where(import_drizzle_orm.eq(payments.id, args.id));
      await audit(db, caller.id, caller.username, "delete_payment", `حذف دفعة رقم ${args.id}${payment?.kind === "settlement" ? " — عُكس قيدها المحاسبي" : ""}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  getAccountsSummary: defineAction({
    description: "Financial dashboard: bank/cash balances, income, expenses, net, monthly performance, expense distribution, recent entries and total client debts.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      bankBalance: import_zod.z.number(),
      cashBalance: import_zod.z.number(),
      totalIncome: import_zod.z.number(),
      totalExpense: import_zod.z.number(),
      netProfit: import_zod.z.number(),
      collections: import_zod.z.number(),
      totalDebts: import_zod.z.number(),
      monthly: import_zod.z.array(import_zod.z.object({ month: import_zod.z.string(), income: import_zod.z.number(), expense: import_zod.z.number() })),
      expenseBreakdown: import_zod.z.array(import_zod.z.object({ name: import_zod.z.string(), value: import_zod.z.number() })),
      recent: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        kind: import_zod.z.string(),
        account: import_zod.z.string(),
        amount: import_zod.z.number(),
        description: import_zod.z.string(),
        entryDate: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "accounts");
      const settingsRows = await db.select().from(settings).where(import_drizzle_orm.eq(settings.id, 1));
      const s = settingsRows[0];
      const entries = await db.select().from(financeEntries);
      const paymentRows = await db.select().from(payments);
      const sum = (list, kind, account) => round2(list.filter((e) => e.kind === kind && (!account || e.account === account)).reduce((t, e) => t + e.amount, 0));
      const collections = round2(paymentRows.reduce((t, p) => t + p.amount, 0));
      const bankBalance = round2((s?.openingBank ?? 0) + sum(entries, "income", "bank") - sum(entries, "expense", "bank"));
      const cashBalance = round2((s?.openingCash ?? 0) + sum(entries, "income", "cash") - sum(entries, "expense", "cash") + collections);
      const totalIncome = round2(sum(entries, "income") + collections);
      const totalExpense = sum(entries, "expense");
      const monthlyMap = new Map;
      const now = new Date;
      for (let i = 5;i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        monthlyMap.set(key, { income: 0, expense: 0 });
      }
      for (const e of entries) {
        const key = e.entryDate.slice(0, 7);
        const bucket = monthlyMap.get(key);
        if (!bucket)
          continue;
        if (e.kind === "income")
          bucket.income += e.amount;
        else
          bucket.expense += e.amount;
      }
      for (const p of paymentRows) {
        const key = p.createdAt.toISOString().slice(0, 7);
        const bucket = monthlyMap.get(key);
        if (bucket)
          bucket.income += p.amount;
      }
      const byDesc = new Map;
      for (const e of entries.filter((x) => x.kind === "expense")) {
        const key = e.description.trim() || "مصروفات أخرى";
        byDesc.set(key, (byDesc.get(key) ?? 0) + e.amount);
      }
      const clientRows = await db.select().from(clients);
      const projectRows = await db.select().from(projects);
      const quoteRows = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.status, "financially_approved"));
      const returnRows = await db.select().from(materialReturns);
      const quoteItemRows = await db.select().from(quotationItems);
      const projectClient = new Map(projectRows.map((p) => [p.id, p.clientId]));
      const itemById = new Map(quoteItemRows.map((i) => [i.id, i]));
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      let totalDebts = 0;
      for (const c of clientRows)
        totalDebts += c.openingBalance;
      for (const q of quoteRows)
        totalDebts += q.total;
      for (const r of returnRows) {
        const item = itemById.get(r.quotationItemId);
        const quote = quoteById.get(r.quotationId);
        if (item && quote) {
          totalDebts -= r.qty * item.unitPrice * (1 + quote.taxRate / 100);
        }
      }
      totalDebts = round2(totalDebts - collections);
      const recent = [...entries].sort((a, b) => b.id - a.id).slice(0, 8).map((e) => ({
        id: e.id,
        kind: e.kind,
        account: e.account,
        amount: e.amount,
        description: e.description,
        entryDate: e.entryDate
      }));
      return {
        bankBalance,
        cashBalance,
        totalIncome,
        totalExpense,
        netProfit: round2(totalIncome - totalExpense),
        collections,
        totalDebts,
        monthly: [...monthlyMap.entries()].map(([month, v]) => ({
          month,
          income: round2(v.income),
          expense: round2(v.expense)
        })),
        expenseBreakdown: [...byDesc.entries()].map(([name, value]) => ({ name, value: round2(value) })).sort((a, b) => b.value - a.value).slice(0, 6),
        recent
      };
    }
  }),
  listInvoices: defineAction({
    description: "Lists official invoices (INV-0001…) issued at financial approval, with paid/remaining amounts and payment status.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      invoices: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        serial: import_zod.z.string(),
        quotationId: import_zod.z.number(),
        quotationSerial: import_zod.z.string(),
        revision: import_zod.z.string(),
        projectSerial: import_zod.z.string(),
        projectType: import_zod.z.string(),
        clientId: import_zod.z.number(),
        clientName: import_zod.z.string(),
        clientPhone: import_zod.z.string(),
        clientTaxNumber: import_zod.z.string(),
        clientCrNumber: import_zod.z.string(),
        branchId: import_zod.z.number().nullable(),
        branchName: import_zod.z.string(),
        branchAddress: import_zod.z.string(),
        subtotal: import_zod.z.number(),
        maintenanceAmount: import_zod.z.number(),
        taxRate: import_zod.z.number(),
        taxAmount: import_zod.z.number(),
        total: import_zod.z.number(),
        paid: import_zod.z.number(),
        remaining: import_zod.z.number(),
        status: import_zod.z.string(),
        createdAt: import_zod.z.string(),
        items: import_zod.z.array(import_zod.z.object({
          id: import_zod.z.number(),
          name: import_zod.z.string(),
          unit: import_zod.z.string(),
          qty: import_zod.z.number(),
          unitPrice: import_zod.z.number()
        }))
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requireAnyPerm(caller, ["finance_approval", "accounts", "reports"]);
      await ensureBranchesSchema(db);
      const invoiceRows = await db.select().from(invoices).orderBy(import_drizzle_orm.desc(invoices.id));
      const quoteRows = await db.select().from(quotations);
      const projectRows = await db.select().from(projects);
      const clientRows = await db.select().from(clients);
      const itemRows = await db.select().from(quotationItems);
      const paymentRows = await db.select().from(payments);
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      return {
        invoices: invoiceRows.map((inv) => {
          const quote = quoteById.get(inv.quotationId);
          const project = projectById.get(inv.projectId);
          const client = clientById.get(inv.clientId);
          const paid = round2(paymentRows.filter((p) => p.invoiceId === inv.id).reduce((s, p) => s + p.amount, 0));
          const remaining = round2(inv.total - paid);
          return {
            id: inv.id,
            serial: inv.serial,
            quotationId: inv.quotationId,
            quotationSerial: quote?.serial ?? "",
            revision: quote?.revision ?? "R1",
            projectSerial: project?.serial ?? "",
            projectType: project?.type ?? "",
            clientId: inv.clientId,
            clientName: client?.name ?? "—",
            clientPhone: client?.phone ?? "",
            clientTaxNumber: client?.taxNumber ?? "",
            clientCrNumber: client?.crNumber ?? "",
            branchId: inv.branchId ?? null,
            branchName: inv.branchName || "",
            branchAddress: inv.branchAddress || "",
            subtotal: inv.subtotal,
            maintenanceAmount: inv.maintenanceAmount,
            taxRate: inv.taxRate,
            taxAmount: inv.taxAmount,
            total: inv.total,
            paid,
            remaining,
            status: remaining <= 0 ? "paid" : paid > 0 ? "partial" : "unpaid",
            createdAt: inv.createdAt.toISOString(),
            items: itemRows.filter((i) => i.quotationId === inv.quotationId).map((i) => ({
              id: i.id,
              name: i.name,
              unit: i.unit,
              qty: i.qty,
              unitPrice: i.unitPrice
            }))
          };
        })
      };
    }
  }),
  getLedger: defineAction({
    description: "Chart of accounts with per-account debit/credit totals (ledger trial balance, balanced when total debit = total credit) plus the latest journal entries.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      accounts: import_zod.z.array(import_zod.z.object({
        code: import_zod.z.string(),
        name: import_zod.z.string(),
        type: import_zod.z.string(),
        debit: import_zod.z.number(),
        credit: import_zod.z.number(),
        balance: import_zod.z.number()
      })),
      totalDebit: import_zod.z.number(),
      totalCredit: import_zod.z.number(),
      balanced: import_zod.z.boolean(),
      journal: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        entryDate: import_zod.z.string(),
        description: import_zod.z.string(),
        accountCode: import_zod.z.string(),
        accountName: import_zod.z.string(),
        debit: import_zod.z.number(),
        credit: import_zod.z.number(),
        refType: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "accounts");
      await ensureAccounts(db);
      const accountRows = await db.select().from(accounts).orderBy(import_drizzle_orm.asc(accounts.code));
      const journalRows = await db.select().from(journalEntries).orderBy(import_drizzle_orm.desc(journalEntries.id));
      const accounts2 = accountRows.map((a) => {
        const lines = journalRows.filter((j) => j.accountCode === a.code);
        const debit = round2(lines.reduce((s, j) => s + j.debit, 0));
        const credit = round2(lines.reduce((s, j) => s + j.credit, 0));
        return {
          code: a.code,
          name: a.name,
          type: a.type,
          debit,
          credit,
          balance: round2(debit - credit)
        };
      });
      const totalDebit = round2(journalRows.reduce((s, j) => s + j.debit, 0));
      const totalCredit = round2(journalRows.reduce((s, j) => s + j.credit, 0));
      return {
        accounts: accounts2,
        totalDebit,
        totalCredit,
        balanced: totalDebit === totalCredit,
        journal: journalRows.slice(0, 200).map((j) => ({
          id: j.id,
          entryDate: j.entryDate,
          description: j.description,
          accountCode: j.accountCode,
          accountName: j.accountName,
          debit: j.debit,
          credit: j.credit,
          refType: j.refType
        }))
      };
    }
  }),
  createJournalEntry: defineAction({
    description: "Posts a manual balanced journal entry (one debit account, one credit account, equal amount).",
    request: import_zod.z.object({
      token: tokenField,
      debitCode: import_zod.z.string().trim().min(1).max(20),
      creditCode: import_zod.z.string().trim().min(1).max(20),
      amount: import_zod.z.number().positive(),
      description: import_zod.z.string().trim().min(1).max(300),
      entryDate: import_zod.z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "accounts");
      if (args.debitCode === args.creditCode) {
        throw new Error("حساب المدين والدائن لا يمكن أن يكونا الحساب نفسه");
      }
      await ensureAccounts(db);
      const accountRows = await db.select().from(accounts);
      const codes = new Set(accountRows.map((a) => a.code));
      if (!codes.has(args.debitCode) || !codes.has(args.creditCode)) {
        throw new Error("أحد الحسابين غير موجود في دليل الحسابات");
      }
      await postJournal(db, {
        dateStr: args.entryDate ?? todayStrServer(),
        description: args.description,
        refType: "manual",
        refId: null,
        createdBy: caller.id,
        lines: [
          { accountCode: args.debitCode, debit: args.amount, credit: 0 },
          { accountCode: args.creditCode, debit: 0, credit: args.amount }
        ]
      });
      await audit(db, caller.id, caller.username, "create_journal", `قيد يومية يدوي: مدين ${args.debitCode} / دائن ${args.creditCode} بمبلغ ${args.amount} — ${args.description}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  listFinanceEntries: defineAction({
    description: "Lists manual income/expense entries.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      entries: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        kind: import_zod.z.string(),
        account: import_zod.z.string(),
        amount: import_zod.z.number(),
        description: import_zod.z.string(),
        entryDate: import_zod.z.string(),
        createdAt: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "accounts");
      const rows = await db.select().from(financeEntries).orderBy(import_drizzle_orm.desc(financeEntries.id));
      return {
        entries: rows.map((e) => ({
          id: e.id,
          kind: e.kind,
          account: e.account,
          amount: e.amount,
          description: e.description,
          entryDate: e.entryDate,
          createdAt: e.createdAt.toISOString()
        }))
      };
    }
  }),
  createFinanceEntry: defineAction({
    description: "Records a manual income or expense entry on the bank or cash account.",
    request: import_zod.z.object({
      token: tokenField,
      kind: import_zod.z.enum(["income", "expense"]),
      account: import_zod.z.enum(["bank", "cash"]),
      amount: import_zod.z.number().positive(),
      description: import_zod.z.string().trim().min(1).max(300),
      entryDate: import_zod.z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
    }),
    response: import_zod.z.object({ id: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "accounts");
      const inserted = await db.insert(financeEntries).values({
        kind: args.kind,
        account: args.account,
        amount: args.amount,
        description: args.description,
        entryDate: args.entryDate,
        createdBy: caller.id
      }).returning({ id: financeEntries.id });
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر تسجيل الحركة");
      await audit(db, caller.id, caller.username, args.kind === "income" ? "create_income" : "create_expense", `${args.kind === "income" ? "إيراد" : "مصروف"} ${args.amount} — ${args.description}`);
      ctx.invalidateQueries();
      return { id: row.id };
    }
  }),
  deleteFinanceEntry: defineAction({
    description: "Deletes a manual finance entry recorded in error.",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "accounts");
      await db.delete(financeEntries).where(import_drizzle_orm.eq(financeEntries.id, args.id));
      await audit(db, caller.id, caller.username, "delete_finance_entry", `حذف حركة مالية رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  getTrialBalance: defineAction({
    description: "Customer trial balance: per-client opening balance, approved debts, material returns, payments and closing balance, with totals.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      rows: import_zod.z.array(import_zod.z.object({
        clientId: import_zod.z.number(),
        clientName: import_zod.z.string(),
        opening: import_zod.z.number(),
        debts: import_zod.z.number(),
        returns: import_zod.z.number(),
        payments: import_zod.z.number(),
        balance: import_zod.z.number()
      })),
      totals: import_zod.z.object({
        opening: import_zod.z.number(),
        debts: import_zod.z.number(),
        returns: import_zod.z.number(),
        payments: import_zod.z.number(),
        balance: import_zod.z.number()
      })
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "reports");
      const clientRows = await db.select().from(clients).orderBy(import_drizzle_orm.asc(clients.name));
      const projectRows = await db.select().from(projects);
      const quoteRows = (await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.status, "financially_approved"))).filter((q) => (q.kind ?? "assigned") === "assigned");
      const itemRows = await db.select().from(quotationItems);
      const returnRows = await db.select().from(materialReturns);
      const paymentRows = await db.select().from(payments);
      const projectClient = new Map(projectRows.map((p) => [p.id, p.clientId]));
      const itemById = new Map(itemRows.map((i) => [i.id, i]));
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const rows = clientRows.map((c) => {
        const debts = round2(quoteRows.filter((q) => projectClient.get(q.projectId) === c.id).reduce((s, q) => s + q.total, 0));
        const returns = round2(returnRows.filter((r) => {
          const q = quoteById.get(r.quotationId);
          return q && projectClient.get(q.projectId) === c.id;
        }).reduce((s, r) => {
          const item = itemById.get(r.quotationItemId);
          const q = quoteById.get(r.quotationId);
          if (!item || !q)
            return s;
          return s + r.qty * item.unitPrice * (1 + q.taxRate / 100);
        }, 0));
        const payments2 = round2(paymentRows.filter((p) => p.clientId === c.id).reduce((s, p) => s + p.amount, 0));
        const opening = round2(c.openingBalance);
        return {
          clientId: c.id,
          clientName: c.name,
          opening,
          debts,
          returns,
          payments: payments2,
          balance: round2(opening + debts - returns - payments2)
        };
      });
      const totals = rows.reduce((t, r) => ({
        opening: round2(t.opening + r.opening),
        debts: round2(t.debts + r.debts),
        returns: round2(t.returns + r.returns),
        payments: round2(t.payments + r.payments),
        balance: round2(t.balance + r.balance)
      }), { opening: 0, debts: 0, returns: 0, payments: 0, balance: 0 });
      return { rows, totals };
    }
  }),
  getClientStatement: defineAction({
    description: "Analytical statement for one client: opening balance, approved quotations, returns and payments with a running balance.",
    request: import_zod.z.object({ token: tokenField, clientId: import_zod.z.number().int().positive() }),
    response: import_zod.z.object({
      client: import_zod.z.object({
        id: import_zod.z.number(),
        name: import_zod.z.string(),
        phone: import_zod.z.string(),
        openingBalance: import_zod.z.number()
      }),
      lines: import_zod.z.array(import_zod.z.object({
        date: import_zod.z.string(),
        description: import_zod.z.string(),
        debit: import_zod.z.number(),
        credit: import_zod.z.number(),
        balance: import_zod.z.number()
      })),
      totalDebit: import_zod.z.number(),
      totalCredit: import_zod.z.number(),
      closingBalance: import_zod.z.number()
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "reports");
      const clientRows = await db.select().from(clients).where(import_drizzle_orm.eq(clients.id, args.clientId));
      const client = clientRows[0];
      if (!client)
        throw new Error("العميل غير موجود");
      const projectRows = await db.select().from(projects).where(import_drizzle_orm.eq(projects.clientId, args.clientId));
      const projectIds = new Set(projectRows.map((p) => p.id));
      const quoteRows = (await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.status, "financially_approved"))).filter((q) => projectIds.has(q.projectId)).filter((q) => (q.kind ?? "assigned") === "assigned");
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const branchRows = await db.select().from(clientBranches);
      const branchById = new Map(branchRows.map((b) => [b.id, b]));
      const itemRows = await db.select().from(quotationItems);
      const itemById = new Map(itemRows.map((i) => [i.id, i]));
      const returnRows = (await db.select().from(materialReturns)).filter((r) => quoteById.has(r.quotationId));
      const paymentRows = await db.select().from(payments).where(import_drizzle_orm.eq(payments.clientId, args.clientId));
      const raw = [];
      raw.push({
        date: client.createdAt.toISOString(),
        description: "رصيد افتتاحي",
        debit: Math.max(client.openingBalance, 0),
        credit: Math.max(-client.openingBalance, 0),
        balance: 0,
        sortKey: client.createdAt.getTime()
      });
      for (const q of quoteRows) {
        const bName = q.branchId ? branchById.get(q.branchId)?.name ?? "" : "";
        raw.push({
          date: q.updatedAt.toISOString(),
          description: `عرض سعر معتمد ماليًا ${q.serial}${bName ? ` — فرع: ${bName}` : ""}`,
          debit: q.total,
          credit: 0,
          balance: 0,
          sortKey: q.updatedAt.getTime()
        });
      }
      for (const r of returnRows) {
        const item = itemById.get(r.quotationItemId);
        const q = quoteById.get(r.quotationId);
        if (!item || !q)
          continue;
        raw.push({
          date: r.createdAt.toISOString(),
          description: `مرتجع مواد — ${item.name} (${q.serial})`,
          debit: 0,
          credit: round2(r.qty * item.unitPrice * (1 + q.taxRate / 100)),
          balance: 0,
          sortKey: r.createdAt.getTime()
        });
      }
      for (const p of paymentRows) {
        raw.push({
          date: p.createdAt.toISOString(),
          description: p.kind === "advance" ? "دفعة مقدمة" : "سداد",
          debit: 0,
          credit: p.amount,
          balance: 0,
          sortKey: p.createdAt.getTime()
        });
      }
      raw.sort((a, b) => a.sortKey - b.sortKey);
      let running = 0;
      let totalDebit = 0;
      let totalCredit = 0;
      const lines = raw.map((l) => {
        running = round2(running + l.debit - l.credit);
        totalDebit = round2(totalDebit + l.debit);
        totalCredit = round2(totalCredit + l.credit);
        return {
          date: l.date,
          description: l.description,
          debit: l.debit,
          credit: l.credit,
          balance: running
        };
      });
      return {
        client: {
          id: client.id,
          name: client.name,
          phone: client.phone,
          openingBalance: client.openingBalance
        },
        lines,
        totalDebit,
        totalCredit,
        closingBalance: running
      };
    }
  }),
  listEmployees: defineAction({
    description: "Lists employees and their leaves.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      employees: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        name: import_zod.z.string(),
        job: import_zod.z.string(),
        phone: import_zod.z.string(),
        leaves: import_zod.z.array(import_zod.z.object({
          id: import_zod.z.number(),
          fromDate: import_zod.z.string(),
          toDate: import_zod.z.string(),
          type: import_zod.z.string(),
          note: import_zod.z.string()
        }))
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "hr");
      const employeeRows = await db.select().from(employees).orderBy(import_drizzle_orm.asc(employees.name));
      const leaveRows = await db.select().from(leaves);
      return {
        employees: employeeRows.map((e) => ({
          id: e.id,
          name: e.name,
          job: e.job,
          phone: e.phone,
          leaves: leaveRows.filter((l) => l.employeeId === e.id).map((l) => ({
            id: l.id,
            fromDate: l.fromDate,
            toDate: l.toDate,
            type: l.type,
            note: l.note
          }))
        }))
      };
    }
  }),
  createEmployee: defineAction({
    description: "Adds an employee record.",
    request: import_zod.z.object({
      token: tokenField,
      name: import_zod.z.string().trim().min(1).max(160),
      job: import_zod.z.string().max(120).default(""),
      phone: import_zod.z.string().max(30).default("")
    }),
    response: import_zod.z.object({ id: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "hr");
      const inserted = await db.insert(employees).values({ name: args.name, job: args.job, phone: args.phone }).returning({ id: employees.id });
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر إنشاء الموظف");
      await audit(db, caller.id, caller.username, "create_employee", `موظف جديد: ${args.name}`);
      ctx.invalidateQueries();
      return { id: row.id };
    }
  }),
  updateEmployee: defineAction({
    description: "Edits an employee record.",
    request: import_zod.z.object({
      token: tokenField,
      id: import_zod.z.number().int().positive(),
      name: import_zod.z.string().trim().min(1).max(160),
      job: import_zod.z.string().max(120).default(""),
      phone: import_zod.z.string().max(30).default("")
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "hr");
      await db.update(employees).set({ name: args.name, job: args.job, phone: args.phone }).where(import_drizzle_orm.eq(employees.id, args.id));
      await audit(db, caller.id, caller.username, "update_employee", `تعديل موظف: ${args.name}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  deleteEmployee: defineAction({
    description: "Deletes an employee and their leave records.",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "hr");
      await db.delete(leaves).where(import_drizzle_orm.eq(leaves.employeeId, args.id));
      await db.delete(employees).where(import_drizzle_orm.eq(employees.id, args.id));
      await audit(db, caller.id, caller.username, "delete_employee", `حذف موظف رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  createLeave: defineAction({
    description: "Records an employee leave.",
    request: import_zod.z.object({
      token: tokenField,
      employeeId: import_zod.z.number().int().positive(),
      fromDate: import_zod.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      toDate: import_zod.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      type: import_zod.z.string().max(60).default("سنوية"),
      note: import_zod.z.string().max(300).default("")
    }),
    response: import_zod.z.object({ id: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "hr");
      const inserted = await db.insert(leaves).values({
        employeeId: args.employeeId,
        fromDate: args.fromDate,
        toDate: args.toDate,
        type: args.type,
        note: args.note
      }).returning({ id: leaves.id });
      const row = inserted[0];
      if (!row)
        throw new Error("تعذّر تسجيل الإجازة");
      await audit(db, caller.id, caller.username, "create_leave", `إجازة ${args.type} من ${args.fromDate} إلى ${args.toDate}`);
      ctx.invalidateQueries();
      return { id: row.id };
    }
  }),
  deleteLeave: defineAction({
    description: "Deletes a leave record.",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "hr");
      await db.delete(leaves).where(import_drizzle_orm.eq(leaves.id, args.id));
      await audit(db, caller.id, caller.username, "delete_leave", `حذف إجازة رقم ${args.id}`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  listNotifications: defineAction({
    description: "Lists the signed-in user's notifications, newest first.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      notifications: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        title: import_zod.z.string(),
        body: import_zod.z.string(),
        read: import_zod.z.boolean(),
        createdAt: import_zod.z.string()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "notifications");
      const rows = await db.select().from(notifications).where(import_drizzle_orm.eq(notifications.userId, caller.id)).orderBy(import_drizzle_orm.desc(notifications.id)).limit(200);
      return {
        notifications: rows.map((n) => ({
          id: n.id,
          title: n.title,
          body: n.body,
          read: n.read,
          createdAt: n.createdAt.toISOString()
        }))
      };
    }
  }),
  markNotificationRead: defineAction({
    description: "Marks one notification as read.",
    request: import_zod.z.object({ token: tokenField, id: import_zod.z.number().int().positive() }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      await db.update(notifications).set({ read: true }).where(import_drizzle_orm.and(import_drizzle_orm.eq(notifications.id, args.id), import_drizzle_orm.eq(notifications.userId, caller.id)));
      return { ok: true };
    }
  }),
  markAllNotificationsRead: defineAction({
    description: "Marks all of the signed-in user's notifications as read.",
    request: import_zod.z.object({ token: tokenField }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      await db.update(notifications).set({ read: true }).where(import_drizzle_orm.eq(notifications.userId, caller.id));
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  listAudit: defineAction({
    description: "Control reports: every operation by every user with date and time, filterable by user, action, period and search text. The audit log cannot be deleted.",
    request: import_zod.z.object({
      token: tokenField,
      userId: import_zod.z.number().int().positive().optional(),
      action: import_zod.z.string().max(60).optional(),
      from: import_zod.z.string().max(10).optional(),
      to: import_zod.z.string().max(10).optional(),
      search: import_zod.z.string().max(120).optional(),
      limit: import_zod.z.number().int().positive().max(1000).default(300)
    }),
    response: import_zod.z.object({
      entries: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        userId: import_zod.z.number().nullable(),
        userName: import_zod.z.string(),
        username: import_zod.z.string(),
        action: import_zod.z.string(),
        details: import_zod.z.string(),
        createdAt: import_zod.z.string()
      })),
      users: import_zod.z.array(import_zod.z.object({ id: import_zod.z.number(), fullName: import_zod.z.string(), username: import_zod.z.string() }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "audit");
      const userRows = await db.select().from(users);
      const userById = new Map(userRows.map((u) => [u.id, u]));
      const rows = await db.select().from(auditLog).orderBy(import_drizzle_orm.desc(auditLog.id)).limit(5000);
      const fromMs = args.from ? new Date(`${args.from}T00:00:00`).getTime() : null;
      const toMs = args.to ? new Date(`${args.to}T23:59:59`).getTime() : null;
      const search = args.search?.trim().toLowerCase() ?? "";
      const filtered = rows.filter((r) => {
        if (args.userId && r.userId !== args.userId)
          return false;
        if (args.action && r.action !== args.action)
          return false;
        const t = r.createdAt.getTime();
        if (fromMs !== null && t < fromMs)
          return false;
        if (toMs !== null && t > toMs)
          return false;
        if (search && !`${r.details} ${r.username} ${userById.get(r.userId ?? -1)?.fullName ?? ""}`.toLowerCase().includes(search)) {
          return false;
        }
        return true;
      });
      return {
        entries: filtered.slice(0, args.limit).map((r) => ({
          id: r.id,
          userId: r.userId,
          userName: r.userId ? userById.get(r.userId)?.fullName ?? r.username : r.username,
          username: r.username,
          action: r.action,
          details: r.details,
          createdAt: r.createdAt.toISOString()
        })),
        users: userRows.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          username: u.username
        }))
      };
    }
  }),
  getDashboard: defineAction({
    description: "Dashboard: the numbered ten-stage workflow pipeline (١ الاستقبال … ١٠ الفاتورة) with per-stage counts, closed/rejected counts, pending approvals, totals and the caller's pending tasks.",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({
      clientsCount: import_zod.z.number(),
      projectsCount: import_zod.z.number(),
      stageCounts: import_zod.z.object({
        s1: import_zod.z.number(),
        s2: import_zod.z.number(),
        s3: import_zod.z.number(),
        s4: import_zod.z.number(),
        s5: import_zod.z.number(),
        s6: import_zod.z.number(),
        s7: import_zod.z.number(),
        s8: import_zod.z.number(),
        s9: import_zod.z.number(),
        s10: import_zod.z.number(),
        closed: import_zod.z.number(),
        rejected: import_zod.z.number()
      }),
      pendingGm: import_zod.z.number(),
      pendingFinancial: import_zod.z.number(),
      quotationsCount: import_zod.z.number(),
      totalDebts: import_zod.z.number(),
      myPendingTasks: import_zod.z.number(),
      unread: import_zod.z.number()
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "dashboard");
      const projectRows = await db.select().from(projects);
      const quoteRows = await db.select().from(quotations);
      const clientRows = await db.select().from(clients);
      const assignmentRows = await db.select().from(assignments);
      const noteRows = await db.select().from(notifications).where(import_drizzle_orm.eq(notifications.userId, caller.id));
      const latestQuoteByProject = new Map;
      for (const q of [...quoteRows].sort((a, b) => a.id - b.id)) {
        if (!q.supersededBy)
          latestQuoteByProject.set(q.projectId, q);
      }
      const stageOf = (p) => {
        const q = latestQuoteByProject.get(p.id);
        if (q && (q.kind ?? "assigned") !== "preliminary") {
          switch (q.status) {
            case "draft":
            case "sent":
              return 6;
            case "client_accepted":
              return 7;
            case "gm_approved":
              return 8;
            case "financially_approved":
              return 10;
            default:
              break;
          }
        }
        if (p.noAssignment)
          return 6;
        switch (p.status) {
          case "new":
            return 1;
          case "assigned": {
            const mine = assignmentRows.filter((a) => a.projectId === p.id);
            return mine.some((a) => a.acceptedAt) ? 4 : 2;
          }
          case "inspection_sent":
            return 4;
          case "inspection_accepted":
            return 5;
          case "inspection_rejected":
            return 2;
          default:
            return 1;
        }
      };
      const stageCounts = {
        s1: 0,
        s2: 0,
        s3: 0,
        s4: 0,
        s5: 0,
        s6: 0,
        s7: 0,
        s8: 0,
        s9: 0,
        s10: 0,
        closed: 0,
        rejected: 0
      };
      const disbRows = await db.select().from(disbursements);
      const allQuoteItems = await db.select().from(quotationItems);
      for (const p of projectRows) {
        if (p.status === "completed") {
          stageCounts.closed += 1;
          continue;
        }
        if (p.status === "cancelled") {
          stageCounts.rejected += 1;
          continue;
        }
        const q = latestQuoteByProject.get(p.id);
        if (q && (q.status === "client_rejected" || q.status === "gm_rejected")) {
          stageCounts.rejected += 1;
          continue;
        }
        let stage = stageOf(p);
        if (q && q.status === "gm_approved" && (q.kind ?? "assigned") === "assigned") {
          const lines = allQuoteItems.filter((i) => i.quotationId === q.id);
          const complete = lines.length > 0 && lines.every((l) => disbRows.filter((d) => d.quotationItemId === l.id).reduce((s, d) => s + d.qty, 0) >= l.qty);
          if (complete)
            stage = 9;
        }
        if (stage === 4) {
          const mine = assignmentRows.filter((a) => a.projectId === p.id);
          const anyAccepted = mine.some((a) => a.acceptedAt);
          if (anyAccepted && p.status === "assigned")
            stage = 3;
        }
        const key = `s${stage}`;
        stageCounts[key] += 1;
      }
      const approvedQuotes = quoteRows.filter((q) => q.status === "financially_approved" && (q.kind ?? "assigned") === "assigned");
      const itemRows = await db.select().from(quotationItems);
      const returnRows = await db.select().from(materialReturns);
      const paymentRows = await db.select().from(payments);
      const itemById = new Map(itemRows.map((i) => [i.id, i]));
      const quoteById = new Map(approvedQuotes.map((q) => [q.id, q]));
      let debts = clientRows.reduce((s, c) => s + c.openingBalance, 0);
      debts += approvedQuotes.reduce((s, q) => s + q.total, 0);
      for (const r of returnRows) {
        const item = itemById.get(r.quotationItemId);
        const q = quoteById.get(r.quotationId);
        if (item && q)
          debts -= r.qty * item.unitPrice * (1 + q.taxRate / 100);
      }
      debts -= paymentRows.reduce((s, p) => s + p.amount, 0);
      return {
        clientsCount: clientRows.length,
        projectsCount: projectRows.length,
        stageCounts,
        pendingGm: quoteRows.filter((q) => q.status === "client_accepted").length,
        pendingFinancial: quoteRows.filter((q) => q.status === "gm_approved" && (q.kind ?? "assigned") === "assigned").length,
        quotationsCount: quoteRows.length,
        totalDebts: round2(debts),
        myPendingTasks: assignmentRows.filter((a) => a.technicianId === caller.id && !a.acceptedAt).length,
        unread: noteRows.filter((n) => !n.read).length
      };
    }
  }),
  getDecisionReports: defineAction({
    description: "Decision-support reports for the dashboard (ملاحظة 7, v001.003): status breakdowns, expiring contracts, revenue, top clients, visits summary, monthly trend and technician workload, with optional filters.",
    request: import_zod.z.object({
      token: tokenField,
      from: import_zod.z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      to: import_zod.z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      clientId: import_zod.z.number().int().positive().optional(),
      contractType: import_zod.z.string().max(120).optional(),
      repId: import_zod.z.number().int().positive().optional()
    }),
    response: import_zod.z.object({
      projectsByStatus: import_zod.z.array(import_zod.z.object({ status: import_zod.z.string(), count: import_zod.z.number() })),
      quotationsByStatus: import_zod.z.array(import_zod.z.object({ status: import_zod.z.string(), count: import_zod.z.number(), total: import_zod.z.number() })),
      contractsByStatus: import_zod.z.array(import_zod.z.object({ status: import_zod.z.string(), count: import_zod.z.number() })),
      contractsExpiringSoon: import_zod.z.array(import_zod.z.object({
        id: import_zod.z.number(),
        serial: import_zod.z.string(),
        clientName: import_zod.z.string(),
        endDateHijri: import_zod.z.string(),
        status: import_zod.z.string()
      })),
      revenue: import_zod.z.object({
        invoicedTotal: import_zod.z.number(),
        paidTotal: import_zod.z.number(),
        remainingTotal: import_zod.z.number(),
        quotationsTotal: import_zod.z.number(),
        preliminaryTotal: import_zod.z.number(),
        preliminaryCount: import_zod.z.number()
      }),
      topClients: import_zod.z.array(import_zod.z.object({
        clientId: import_zod.z.number(),
        clientName: import_zod.z.string(),
        total: import_zod.z.number(),
        paid: import_zod.z.number(),
        remaining: import_zod.z.number()
      })),
      visitsSummary: import_zod.z.object({
        scheduled: import_zod.z.number(),
        done: import_zod.z.number(),
        overdue: import_zod.z.number(),
        total: import_zod.z.number()
      }),
      monthlyTrend: import_zod.z.array(import_zod.z.object({
        month: import_zod.z.string(),
        projects: import_zod.z.number(),
        quotations: import_zod.z.number(),
        invoices: import_zod.z.number(),
        revenue: import_zod.z.number()
      })),
      technicianWorkload: import_zod.z.array(import_zod.z.object({
        technicianId: import_zod.z.number(),
        name: import_zod.z.string(),
        assigned: import_zod.z.number(),
        accepted: import_zod.z.number(),
        visitsDone: import_zod.z.number()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "dashboard");
      await ensureVisitsSchema(db);
      await ensureContractsSchema(db);
      await ensureProjectsSchema(db);
      const dateOf = (d) => {
        if (typeof d === "string")
          return d.slice(0, 10);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      };
      const inRange = (d) => {
        const s = dateOf(d);
        if (args.from && s < args.from)
          return false;
        if (args.to && s > args.to)
          return false;
        return true;
      };
      const groupCount = (rows, key) => {
        const map = new Map;
        for (const r of rows)
          map.set(key(r), (map.get(key(r)) ?? 0) + 1);
        return [...map.entries()].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count || a.status.localeCompare(b.status));
      };
      const projectRows = await db.select().from(projects);
      const quoteRows = await db.select().from(quotations);
      const contractRows = await db.select().from(contracts);
      const invoiceRows = await db.select().from(invoices);
      const paymentRows = await db.select().from(payments);
      const visitRows = await db.select().from(visits);
      const clientRows = await db.select().from(clients);
      const userRows = await db.select().from(users);
      const assignmentRows = await db.select().from(assignments);
      const projectById = new Map(projectRows.map((p) => [p.id, p]));
      const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
      const clientById = new Map(clientRows.map((c) => [c.id, c]));
      const contractProject = (c) => (c.projectId ? projectById.get(c.projectId) : undefined) ?? (c.quotationId ? projectById.get(quoteById.get(c.quotationId)?.projectId ?? -1) : undefined);
      const projects2 = projectRows.filter((p) => (!args.clientId || p.clientId === args.clientId) && inRange(p.createdAt));
      const quotations2 = quoteRows.filter((q) => {
        const p = projectById.get(q.projectId);
        if (args.clientId && p?.clientId !== args.clientId)
          return false;
        return inRange(q.createdAt);
      });
      const contracts2 = contractRows.filter((c) => {
        if (args.contractType && c.type !== args.contractType)
          return false;
        if (args.repId && c.repId !== args.repId)
          return false;
        const p = contractProject(c);
        if (args.clientId && p?.clientId !== args.clientId)
          return false;
        return inRange(c.createdAt);
      });
      const invoices2 = invoiceRows.filter((i) => (!args.clientId || i.clientId === args.clientId) && inRange(i.createdAt));
      const invoiceIds = new Set(invoices2.map((i) => i.id));
      const invoicePayments = paymentRows.filter((p) => invoiceIds.has(p.invoiceId ?? -1));
      const quotationsByStatusMap = new Map;
      for (const q of quotations2) {
        const cur = quotationsByStatusMap.get(q.status) ?? { count: 0, total: 0 };
        cur.count += 1;
        cur.total = round2(cur.total + q.total);
        quotationsByStatusMap.set(q.status, cur);
      }
      const invoicedTotal = round2(invoices2.reduce((s, i) => s + i.total, 0));
      const paidTotal = round2(invoicePayments.reduce((s, p) => s + p.amount, 0));
      const topByClient = new Map;
      for (const inv of invoices2) {
        const cur = topByClient.get(inv.clientId) ?? { total: 0, paid: 0 };
        cur.total = round2(cur.total + inv.total);
        topByClient.set(inv.clientId, cur);
      }
      for (const p of invoicePayments) {
        const inv = invoiceRows.find((i) => i.id === p.invoiceId);
        if (!inv)
          continue;
        const cur = topByClient.get(inv.clientId);
        if (cur)
          cur.paid = round2(cur.paid + p.amount);
      }
      const topClients = [...topByClient.entries()].map(([clientId, v]) => ({
        clientId,
        clientName: clientById.get(clientId)?.name ?? "—",
        total: v.total,
        paid: v.paid,
        remaining: round2(v.total - v.paid)
      })).sort((a, b) => b.total - a.total).slice(0, 10);
      const visits2 = visitRows.filter((v) => {
        if (args.clientId) {
          const c = contractRows.find((x) => x.id === v.contractId);
          const p = c ? contractProject(c) : undefined;
          if (p?.clientId !== args.clientId)
            return false;
        }
        return inRange(v.createdAt);
      });
      const today = todayStrServer();
      const visitsSummary = {
        scheduled: visits2.filter((v) => v.status === "scheduled").length,
        done: visits2.filter((v) => v.status === "done").length,
        overdue: visits2.filter((v) => v.status !== "done" && dateOf(v.scheduledDateGregorian) < today).length,
        total: visits2.length
      };
      const months = [];
      if (args.from && args.to) {
        const [fy, fm] = args.from.split("-").map(Number);
        const [ty, tm] = args.to.split("-").map(Number);
        let y = fy;
        let m = fm;
        while (y < ty || y === ty && m <= tm) {
          months.push(`${y}-${String(m).padStart(2, "0")}`);
          m += 1;
          if (m > 12) {
            m = 1;
            y += 1;
          }
          if (months.length > 36)
            break;
        }
      } else {
        const now = new Date;
        for (let i = 5;i >= 0; i--) {
          const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
          months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
        }
      }
      const monthOf = (d) => {
        if (typeof d === "string")
          return d.slice(0, 7);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      };
      const monthlyTrend = months.map((month) => ({
        month,
        projects: projectRows.filter((p) => monthOf(p.createdAt) === month && (!args.clientId || p.clientId === args.clientId)).length,
        quotations: quoteRows.filter((q) => {
          if (monthOf(q.createdAt) !== month)
            return false;
          const p = projectById.get(q.projectId);
          return !args.clientId || p?.clientId === args.clientId;
        }).length,
        invoices: invoices2.filter((i) => monthOf(i.createdAt) === month).length,
        revenue: round2(invoices2.filter((i) => monthOf(i.createdAt) === month).reduce((s, i) => s + i.total, 0))
      }));
      const technicianWorkload = userRows.filter((u) => u.role === "technician").map((u) => {
        const assignedRows = assignmentRows.filter((a) => a.technicianId === u.id && inRange(a.createdAt));
        return {
          technicianId: u.id,
          name: u.fullName,
          assigned: assignedRows.length,
          accepted: assignedRows.filter((a) => a.acceptedAt).length,
          visitsDone: visitRows.filter((v) => v.technicianId === u.id && v.status === "done" && inRange(v.createdAt)).length
        };
      }).sort((a, b) => b.assigned - a.assigned || a.name.localeCompare(b.name));
      return {
        projectsByStatus: groupCount(projects2, (p) => p.status),
        quotationsByStatus: [...quotationsByStatusMap.entries()].map(([status, v]) => ({ status, count: v.count, total: v.total })).sort((a, b) => b.count - a.count || a.status.localeCompare(b.status)),
        contractsByStatus: groupCount(contracts2, (c) => mapContractStatus(c.status)),
        contractsExpiringSoon: contracts2.filter((c) => mapContractStatus(c.status) === "قارب على الانتهاء").map((c) => {
          const proj = contractProject(c);
          return {
            id: c.id,
            serial: c.serial,
            clientName: proj ? clientById.get(proj.clientId)?.name ?? "—" : "—",
            endDateHijri: c.endDateHijri,
            status: "قارب على الانتهاء"
          };
        }),
        revenue: {
          invoicedTotal,
          paidTotal,
          remainingTotal: round2(invoicedTotal - paidTotal),
          quotationsTotal: round2(quotations2.filter((q) => (q.kind ?? "assigned") === "assigned").reduce((s, q) => s + q.total, 0)),
          preliminaryTotal: round2(quotations2.filter((q) => (q.kind ?? "assigned") === "preliminary").reduce((s, q) => s + q.total, 0)),
          preliminaryCount: quotations2.filter((q) => (q.kind ?? "assigned") === "preliminary").length
        },
        topClients,
        visitsSummary,
        monthlyTrend,
        technicianWorkload
      };
    }
  }),
  backupData: defineAction({
    description: "Exports a full JSON backup of all business data (the audit log is intentionally excluded and is preserved on restore).",
    request: import_zod.z.object({ token: tokenField }),
    response: import_zod.z.object({ json: import_zod.z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "settings");
      const data = {
        version: 1,
        exportedAt: new Date().toISOString(),
        users: await db.select().from(users),
        clients: await db.select().from(clients),
        projects: await db.select().from(projects),
        assignments: await db.select().from(assignments),
        siteMedia: await db.select().from(siteMedia),
        items: await db.select().from(items),
        quotations: await db.select().from(quotations),
        quotationItems: await db.select().from(quotationItems),
        disbursements: await db.select().from(disbursements),
        materialReturns: await db.select().from(materialReturns),
        contracts: await db.select().from(contracts),
        visits: await db.select().from(visits),
        reps: await db.select().from(reps),
        contractTemplates: await db.select().from(contractTemplates),
        payments: await db.select().from(payments),
        financeEntries: await db.select().from(financeEntries),
        employees: await db.select().from(employees),
        leaves: await db.select().from(leaves),
        notifications: await db.select().from(notifications),
        counters: await db.select().from(counters),
        accounts: await db.select().from(accounts),
        journalEntries: await db.select().from(journalEntries),
        invoices: await db.select().from(invoices),
        settings: await db.select().from(settings)
      };
      await audit(db, caller.id, caller.username, "backup", "تنزيل نسخة احتياطية");
      return { json: JSON.stringify(data) };
    }
  }),
  restoreData: defineAction({
    privileged: PRIV_HASH_VERIFY,
    description: "Restores a JSON backup, replacing all business data; the audit log is preserved. Requires the system-setup code.",
    request: import_zod.z.object({
      token: tokenField,
      code: import_zod.z.string().min(1).max(40),
      json: import_zod.z.string().min(2).max(60000000)
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "settings");
      const settingsRows = await db.select().from(settings).where(import_drizzle_orm.eq(settings.id, 1));
      const s = settingsRows[0];
      if (!s || !await verifySecret(args.code, s.setupCodeHash)) {
        throw new Error("رمز تهيئة النظام غير صحيح");
      }
      let data;
      try {
        const parsed = JSON.parse(args.json);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("bad");
        }
        data = parsed;
      } catch {
        throw new Error("ملف النسخة الاحتياطية غير صالح");
      }
      const rowsOf = (key) => {
        const v = data[key];
        return Array.isArray(v) ? v : [];
      };
      const revive = (row) => {
        const out = {};
        for (const [k, v] of Object.entries(row)) {
          if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) {
            out[k] = new Date(v);
          } else {
            out[k] = v;
          }
        }
        return out;
      };
      await db.delete(notifications);
      await db.delete(leaves);
      await db.delete(employees);
      await db.delete(financeEntries);
      await db.delete(journalEntries);
      await db.delete(invoices);
      await db.delete(accounts);
      await db.delete(payments);
      await db.delete(visits);
      await db.delete(contracts);
      await db.delete(reps);
      await db.delete(contractTemplates);
      await db.delete(materialReturns);
      await db.delete(disbursements);
      await db.delete(quotationItems);
      await db.delete(quotations);
      await db.delete(items);
      await db.delete(siteMedia);
      await db.delete(assignments);
      await db.delete(projects);
      await db.delete(clients);
      await db.delete(users);
      await db.delete(counters);
      const insertAll = async (table, key) => {
        for (const row of rowsOf(key)) {
          await db.insert(table).values(revive(row));
        }
      };
      await insertAll(users, "users");
      await insertAll(clients, "clients");
      await insertAll(projects, "projects");
      await insertAll(assignments, "assignments");
      await insertAll(siteMedia, "siteMedia");
      await insertAll(items, "items");
      await insertAll(quotations, "quotations");
      await insertAll(quotationItems, "quotationItems");
      await insertAll(disbursements, "disbursements");
      await insertAll(materialReturns, "materialReturns");
      await insertAll(reps, "reps");
      await insertAll(contractTemplates, "contractTemplates");
      await insertAll(contracts, "contracts");
      await insertAll(visits, "visits");
      await insertAll(payments, "payments");
      await insertAll(financeEntries, "financeEntries");
      await insertAll(employees, "employees");
      await insertAll(leaves, "leaves");
      await insertAll(notifications, "notifications");
      await insertAll(counters, "counters");
      await insertAll(accounts, "accounts");
      await insertAll(journalEntries, "journalEntries");
      await insertAll(invoices, "invoices");
      const settingsBackup = rowsOf("settings")[0];
      if (settingsBackup) {
        const revived = revive(settingsBackup);
        delete revived["id"];
        await db.update(settings).set(revived).where(import_drizzle_orm.eq(settings.id, 1));
      }
      await ensureSeed(ctx, db);
      await enforceAdminIntegrity(db);
      await audit(db, caller.id, caller.username, "restore", "استعادة نسخة احتياطية");
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  resetSystem: defineAction({
    privileged: PRIV_HASH_VERIFY,
    description: "System reset (تصفير النظام): permanently wipes all business data and user accounts, keeping company settings; the admin account returns to 1/1. Requires the system-setup code.",
    request: import_zod.z.object({
      token: tokenField,
      code: import_zod.z.string().min(1).max(40)
    }),
    response: okSchema,
    handler: async (ctx, args) => {
      const db = ctx.db;
      const caller = await getAuth(ctx, args.token);
      requirePerm(caller, "settings");
      const settingsRows = await db.select().from(settings).where(import_drizzle_orm.eq(settings.id, 1));
      const s = settingsRows[0];
      if (!s || !await verifySecret(args.code, s.setupCodeHash)) {
        await audit(db, caller.id, caller.username, "reset_failed", "محاولة تصفير برمز خاطئ");
        throw new Error("رمز تهيئة النظام غير صحيح");
      }
      await db.delete(notifications);
      await db.delete(leaves);
      await db.delete(employees);
      await db.delete(financeEntries);
      await db.delete(journalEntries);
      await db.delete(invoices);
      await db.delete(accounts);
      await db.delete(payments);
      await db.delete(visits);
      await db.delete(contracts);
      await db.delete(reps);
      await db.delete(contractTemplates);
      await db.delete(materialReturns);
      await db.delete(disbursements);
      await db.delete(quotationItems);
      await db.delete(quotations);
      await db.delete(items);
      await db.delete(siteMedia);
      await db.delete(assignments);
      await db.delete(projects);
      await db.delete(clients);
      await db.delete(users);
      await db.delete(counters);
      await db.delete(auditLog);
      await ensureSeed(ctx, db);
      await audit(db, null, caller.username, "system_reset", `تصفير النظام بواسطة ${caller.fullName} — عادت الحسابات إلى مدير النظام 1/1 فقط`);
      ctx.invalidateQueries();
      return { ok: true };
    }
  })
};
