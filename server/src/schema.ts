// Drizzle schema — النظام المدمج لإدارة المشاريع على Neon Postgres.
// مطابَق لمخطط المساحة المدمجة (SQLite) عمودًا بعمود، مع التحويلات التالية فقط:
// - أسماء الجداول مسبوقة بـ mrg_ حتى لا تتداخل مع kma_records أو mshry_records
//   أو nzm1_* في قاعدة neondb نفسها.
// - integer(timestamp_ms) ← timestamp مع defaultNow() (يعيد Date في JS كما قبل).
// - integer(mode boolean) ← boolean (يعيد true/false في JS كما قبل).
// - real ← doublePrecision (أدق للمبالغ والكميات).
// - جدول sessions محذوف: المصادقة JWT + عمود rev في users (انظر api/actions.js).
// - جدول entries الهيكلي من drizzle/0001 محذوف: أُسقط في 0002 ولم يُستخدم في
//   أي أكشن (لا يوجد له export في مخطط المساحة أصلًا).
import {
  boolean,
  date,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name).defaultNow().notNull();

// ---------------------------------------------------------------- users
export const users = pgTable("mrg_users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  fullName: text("full_name").notNull(),
  role: text("role").notNull(),
  phone: text("phone").notNull().default(""),
  // JSON array of screen keys the user may open.
  permissions: text("permissions").notNull().default("[]"),
  active: boolean("active").notNull().default(true),
  // Bumped on every edit; sessions carrying an older rev are rejected.
  rev: integer("rev").notNull().default(1),
  createdAt: ts("created_at"),
});

// ---------------------------------------------------------------- business
export const clients = pgTable("mrg_clients", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  // نوع العميل: شركة / مؤسسة / جهة حكومية / فرد (شخص) — ملاحظة 4 (v001.003).
  clientType: text("client_type").notNull().default("شركة"),
  phone: text("phone").notNull().default(""),
  crNumber: text("cr_number").notNull().default(""),
  taxNumber: text("tax_number").notNull().default(""),
  email: text("email").notNull().default(""),
  city: text("city").notNull().default(""),
  district: text("district").notNull().default(""),
  street: text("street").notNull().default(""),
  buildingNumber: text("building_number").notNull().default(""),
  subNumber: text("sub_number").notNull().default(""),
  postalCode: text("postal_code").notNull().default(""),
  address: text("address").notNull().default(""),
  // v001.005 (بند 1): رابط موقع العميل من الخريطة — يُنسخ ويُحوَّل إلى
  // باركود في الواجهة؛ حقل تشغيلي بحت، لا يُخزَّن في أي مستند ولا أثر مالي له.
  locationUrl: text("location_url").notNull().default(""),
  openingBalance: doublePrecision("opening_balance").notNull().default(0),
  createdAt: ts("created_at"),
});

// المناديب: حرف المندوب (حرف عربي واحد فريد) يحدد رقم العقد.
export const reps = pgTable("mrg_reps", {
  id: serial("id").primaryKey(),
  letter: text("letter").notNull().unique(),
  name: text("name").notNull(),
  mobile: text("mobile").notNull().default(""),
  nationalId: text("national_id").notNull().default(""),
  city: text("city").notNull().default(""),
  district: text("district").notNull().default(""),
  street: text("street").notNull().default(""),
  createdAt: ts("created_at"),
});

// قوالب عقود Word (.docx) يرفعها صاحب النظام؛ الملف نفسه كـ data URL.
export const contractTemplates = pgTable("mrg_contract_templates", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  contractType: text("contract_type").notNull().default(""),
  fileName: text("file_name").notNull().default(""),
  fileData: text("file_data").notNull().default(""),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: ts("created_at"),
});

// فروع العملاء — v001.004 (ق-003): الفرع يختلف عن العميل الأب بالعنوان
// فقط؛ الرقم الضريبي والسجل التجاري يُعرضان من العميل الأب ولا يُخزنان هنا.
export const clientBranches = pgTable("mrg_client_branches", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull(),
  name: text("name").notNull().default(""),
  city: text("city").notNull().default(""),
  district: text("district").notNull().default(""),
  street: text("street").notNull().default(""),
  buildingNumber: text("building_number").notNull().default(""),
  subNumber: text("sub_number").notNull().default(""),
  postalCode: text("postal_code").notNull().default(""),
  address: text("address").notNull().default(""),
  // v001.005 (بند 1): جوال الفرع + رابط موقعه من الخريطة (باركود) —
  // حقول تشغيلية بحتة؛ الضريبي/السجل موروثان من العميل الأب ولا يُخزنان هنا.
  phone: text("phone").notNull().default(""),
  locationUrl: text("location_url").notNull().default(""),
  createdAt: ts("created_at"),
});

export const projects = pgTable("mrg_projects", {
  id: serial("id").primaryKey(),
  serial: text("serial").notNull().unique(),
  clientId: integer("client_id").notNull(),
  type: text("type").notNull().default(""),
  address: text("address").notNull().default(""),
  description: text("description").notNull().default(""),
  status: text("status").notNull().default("new"),
  siteReport: text("site_report").notNull().default(""),
  inspectionReason: text("inspection_reason").notNull().default(""),
  decidedByName: text("decided_by_name").notNull().default(""),
  decidedAt: timestamp("decided_at"),
  createdBy: integer("created_by").notNull().default(0),
  createdAt: ts("created_at"),
  // «عدم الإسناد»: مشروع بلا فنيين يُنشأ له عرض سعر دون معاينة — ملاحظة 3 (v001.003).
  noAssignment: boolean("no_assignment").notNull().default(false),
});

export const assignments = pgTable("mrg_assignments", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull(),
  technicianId: integer("technician_id").notNull(),
  acceptedAt: timestamp("accepted_at"),
  acceptedName: text("accepted_name").notNull().default(""),
  createdAt: ts("created_at"),
});

export const siteMedia = pgTable("mrg_site_media", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull(),
  // على Vercel لا يوجد مخزن blobs كما في المساحة: يُحفظ الملف نفسه كـ data URL
  // (data:<mime>;base64,...) في هذا العمود، وlistSiteMedia يعيده كرابط عرض.
  blobKey: text("blob_key").notNull(),
  kind: text("kind").notNull(),
  fileName: text("file_name").notNull().default(""),
  mimeType: text("mime_type").notNull().default(""),
  uploadedBy: integer("uploaded_by").notNull().default(0),
  uploadedByName: text("uploaded_by_name").notNull().default(""),
  createdAt: ts("created_at"),
});

export const items = pgTable("mrg_items", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  unit: text("unit").notNull().default("حبة"),
  salePrice: doublePrecision("sale_price").notNull().default(0),
  costPrice: doublePrecision("cost_price").notNull().default(0),
  stock: doublePrecision("stock").notNull().default(0),
  createdAt: ts("created_at"),
});

export const quotations = pgTable("mrg_quotations", {
  id: serial("id").primaryKey(),
  serial: text("serial").notNull().unique(),
  // Revision label shown beside the serial: R1 for the original, R2, R3…
  revision: text("revision").notNull().default("R1"),
  // Id of the newer revision that replaced this one (null = current).
  supersededBy: integer("superseded_by"),
  projectId: integer("project_id").notNull(),
  // v001.004 (ق-001): 'assigned' = عرض يُسند للفنيين (الافتراضي؛ وكل
  // العروض القديمة تُعامل assigned) | 'preliminary' = عرض مبدئي.
  kind: text("kind").notNull().default("assigned"),
  // v001.005 (ق-010): مصدر العرض — 'project' = عرض المشروع الوحيد
  // (يخضع لحارس العرض الواحد) | 'visit' = عرض تشغيلي من زيارة منجزة
  // (مستثنى من حارس العرض الواحد؛ للعرض لاحق مرتبط بعقد قائم).
  origin: text("origin").notNull().default("project"),
  // v001.004 (ق-003): الفرع الذي صدر له العرض (NULL = عنوان العميل الأب).
  branchId: integer("branch_id"),
  status: text("status").notNull().default("draft"),
  taxRate: doublePrecision("tax_rate").notNull().default(15),
  subtotal: doublePrecision("subtotal").notNull().default(0),
  maintenanceIncluded: boolean("maintenance_included").notNull().default(false),
  maintenanceType: text("maintenance_type").notNull().default(""),
  maintenanceAmount: doublePrecision("maintenance_amount").notNull().default(0),
  maintenanceMonths: integer("maintenance_months").notNull().default(0),
  taxAmount: doublePrecision("tax_amount").notNull().default(0),
  total: doublePrecision("total").notNull().default(0),
  clientNote: text("client_note").notNull().default(""),
  gmReason: text("gm_reason").notNull().default(""),
  createdBy: integer("created_by").notNull().default(0),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
});

export const quotationItems = pgTable("mrg_quotation_items", {
  id: serial("id").primaryKey(),
  quotationId: integer("quotation_id").notNull(),
  itemId: integer("item_id"),
  name: text("name").notNull(),
  unit: text("unit").notNull().default(""),
  qty: doublePrecision("qty").notNull().default(0),
  unitPrice: doublePrecision("unit_price").notNull().default(0),
});

export const disbursements = pgTable("mrg_disbursements", {
  id: serial("id").primaryKey(),
  quotationId: integer("quotation_id").notNull(),
  quotationItemId: integer("quotation_item_id").notNull(),
  qty: doublePrecision("qty").notNull(),
  createdBy: integer("created_by").notNull().default(0),
  createdByName: text("created_by_name").notNull().default(""),
  createdAt: ts("created_at"),
});

export const materialReturns = pgTable("mrg_material_returns", {
  id: serial("id").primaryKey(),
  quotationId: integer("quotation_id").notNull(),
  quotationItemId: integer("quotation_item_id").notNull(),
  qty: doublePrecision("qty").notNull(),
  note: text("note").notNull().default(""),
  createdBy: integer("created_by").notNull().default(0),
  createdByName: text("created_by_name").notNull().default(""),
  createdAt: ts("created_at"),
});

export const contracts = pgTable("mrg_contracts", {
  id: serial("id").primaryKey(),
  serial: text("serial").notNull().unique(),
  quotationId: integer("quotation_id"),
  projectId: integer("project_id"),
  repId: integer("rep_id"),
  type: text("type").notNull().default("عقود صيانة"),
  title: text("title").notNull().default(""),
  // عنوان العقد (ملاحظة 2) + السجل التجاري للعميل — v001.003.
  city: text("city").notNull().default(""),
  district: text("district").notNull().default(""),
  street: text("street").notNull().default(""),
  crNumber: text("cr_number").notNull().default(""),
  // v001.004 (ق-003): الفرع الذي صدر له العقد (NULL = عنوان العميل الأب).
  branchId: integer("branch_id"),
  status: text("status").notNull().default("prepared"),
  autoCreated: boolean("auto_created").notNull().default(false),
  // تواريخ العقد بالهجري "DD/MM/YYYY" بأرقام غربية — تحدد الزيارات الشهرية.
  startDateHijri: text("start_date_hijri").notNull().default(""),
  endDateHijri: text("end_date_hijri").notNull().default(""),
  createdAt: ts("created_at"),
});

// الزيارات الشهرية: زيارة مجدولة لكل عقد؛ حالتها تمر عبر
// scheduled → notified_secretariat → notified_pm → assigned →
// accepted → done، مع rejected عند رفض الفني الإسناد.
export const visits = pgTable("mrg_visits", {
  id: serial("id").primaryKey(),
  contractId: integer("contract_id").notNull(),
  visitNo: integer("visit_no").notNull(),
  scheduledDateHijri: text("scheduled_date_hijri").notNull(),
  scheduledDateGregorian: date("scheduled_date_gregorian").notNull(),
  status: text("status").notNull().default("scheduled"),
  technicianId: integer("technician_id"),
  assignmentId: integer("assignment_id"),
  notes: text("notes").notNull().default(""),
  quotationId: integer("quotation_id"),
  notifiedSecretariatAt: timestamp("notified_secretariat_at"),
  notifiedPmAt: timestamp("notified_pm_at"),
  createdAt: ts("created_at"),
});

// استبيان الزيارة الميدانية (ملاحظة 8 — v001.003): يعبّئه الفني بعد اعتماد
// مهمة الزيارة؛ 19 بندًا (حريق/سلامة) مع خيار تركيب/صيانة/سليم/ملاحظة،
// ثم تراجعه إدارة المشاريع. لا حذف للاستبيانات (حماية الحذف).
export const visitSurveys = pgTable("mrg_visit_surveys", {
  id: serial("id").primaryKey(),
  visitId: integer("visit_id").notNull().unique(),
  contractId: integer("contract_id").notNull(),
  technicianId: integer("technician_id").notNull(),
  status: text("status").notNull().default("submitted"),
  submittedAt: ts("submitted_at"),
  reviewedAt: timestamp("reviewed_at"),
  reviewedBy: integer("reviewed_by"),
  reviewNote: text("review_note").notNull().default(""),
  createdAt: ts("created_at"),
});

export const visitSurveyItems = pgTable("mrg_visit_survey_items", {
  id: serial("id").primaryKey(),
  surveyId: integer("survey_id").notNull(),
  itemKey: text("item_key").notNull(),
  itemLabel: text("item_label").notNull(),
  itemGroup: text("item_group").notNull(),
  sortOrder: integer("sort_order").notNull(),
  choice: text("choice").notNull(),
  note: text("note").notNull().default(""),
  createdAt: ts("created_at"),
});

export const visitSurveyMedia = pgTable("mrg_visit_survey_media", {
  id: serial("id").primaryKey(),
  surveyId: integer("survey_id").notNull(),
  blobKey: text("blob_key").notNull(),
  kind: text("kind").notNull(),
  fileName: text("file_name").notNull().default(""),
  mimeType: text("mime_type").notNull().default(""),
  uploadedBy: integer("uploaded_by").notNull().default(0),
  uploadedByName: text("uploaded_by_name").notNull().default(""),
  createdAt: ts("created_at"),
});

export const payments = pgTable("mrg_payments", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull(),
  quotationId: integer("quotation_id"),
  invoiceId: integer("invoice_id"),
  amount: doublePrecision("amount").notNull(),
  kind: text("kind").notNull().default("settlement"),
  note: text("note").notNull().default(""),
  createdBy: integer("created_by").notNull().default(0),
  createdByName: text("created_by_name").notNull().default(""),
  createdAt: ts("created_at"),
});

export const financeEntries = pgTable("mrg_finance_entries", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(),
  account: text("account").notNull().default("bank"),
  amount: doublePrecision("amount").notNull(),
  description: text("description").notNull().default(""),
  entryDate: text("entry_date").notNull(),
  createdBy: integer("created_by").notNull().default(0),
  createdAt: ts("created_at"),
});

export const employees = pgTable("mrg_employees", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  job: text("job").notNull().default(""),
  phone: text("phone").notNull().default(""),
  createdAt: ts("created_at"),
});

export const leaves = pgTable("mrg_leaves", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull(),
  fromDate: text("from_date").notNull(),
  toDate: text("to_date").notNull(),
  type: text("type").notNull().default("سنوية"),
  note: text("note").notNull().default(""),
  createdAt: ts("created_at"),
});

export const notifications = pgTable("mrg_notifications", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  read: boolean("read").notNull().default(false),
  createdAt: ts("created_at"),
});

export const auditLog = pgTable("mrg_audit_log", {
  id: serial("id").primaryKey(),
  userId: integer("user_id"),
  username: text("username").notNull().default(""),
  action: text("action").notNull(),
  details: text("details").notNull().default(""),
  createdAt: ts("created_at"),
});

export const settings = pgTable("mrg_settings", {
  id: integer("id").primaryKey(),
  companyName: text("company_name").notNull().default("شركة بصمة المشاعر المتطورة"),
  ownerName: text("owner_name").notNull().default(""),
  ownerPhone: text("owner_phone").notNull().default(""),
  taxNumber: text("tax_number").notNull().default(""),
  crNumber: text("cr_number").notNull().default("4031264916"),
  city: text("city").notNull().default(""),
  district: text("district").notNull().default(""),
  street: text("street").notNull().default(""),
  building: text("building").notNull().default(""),
  postalCode: text("postal_code").notNull().default(""),
  subNumber: text("sub_number").notNull().default(""),
  currency: text("currency").notNull().default("ر.س"),
  taxRate: doublePrecision("tax_rate").notNull().default(15),
  setupCodeHash: text("setup_code_hash").notNull().default(""),
  openingBank: doublePrecision("opening_bank").notNull().default(0),
  openingCash: doublePrecision("opening_cash").notNull().default(0),
});

export const counters = pgTable("mrg_counters", {
  name: text("name").primaryKey(),
  value: integer("value").notNull().default(0),
});

// ------------------------------------------------------- ledger (merged from نظام 1)
export const accounts = pgTable("mrg_accounts", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  type: text("type").notNull().default("asset"),
  createdAt: ts("created_at"),
});

export const journalEntries = pgTable("mrg_journal_entries", {
  id: serial("id").primaryKey(),
  entryDate: text("entry_date").notNull(),
  description: text("description").notNull().default(""),
  accountCode: text("account_code").notNull(),
  accountName: text("account_name").notNull().default(""),
  debit: doublePrecision("debit").notNull().default(0),
  credit: doublePrecision("credit").notNull().default(0),
  // invoice | payment | return | manual
  refType: text("ref_type").notNull().default(""),
  refId: integer("ref_id"),
  createdBy: integer("created_by").notNull().default(0),
  createdAt: ts("created_at"),
});

export const invoices = pgTable("mrg_invoices", {
  id: serial("id").primaryKey(),
  serial: text("serial").notNull().unique(),
  quotationId: integer("quotation_id").notNull().unique(),
  projectId: integer("project_id").notNull(),
  clientId: integer("client_id").notNull(),
  // v001.004 (ق-003/E-07): الفرع + لقطة اسمه وعنوانه وقت الإصدار.
  branchId: integer("branch_id"),
  branchName: text("branch_name").notNull().default(""),
  branchAddress: text("branch_address").notNull().default(""),
  subtotal: doublePrecision("subtotal").notNull().default(0),
  maintenanceAmount: doublePrecision("maintenance_amount").notNull().default(0),
  taxRate: doublePrecision("tax_rate").notNull().default(15),
  taxAmount: doublePrecision("tax_amount").notNull().default(0),
  total: doublePrecision("total").notNull().default(0),
  createdBy: integer("created_by").notNull().default(0),
  createdAt: ts("created_at"),
});
