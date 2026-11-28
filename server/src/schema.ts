// نظام 1 — مخطط Drizzle لـ Neon Postgres.
// مطابَق تمامًا لمخطط المساحة (SQLite) عمودًا بعمود، مع التحويلات التالية فقط:
// - أسماء الجداول مسبوقة بـ nzm1_ حتى لا تتداخل مع أي جداول أخرى في قاعدة neondb.
// - users.password (نص صريح في المساحة) ← users.password_hash (scrypt) + عمود rev لإبطال الجلسات.
// - created_at / updated_at (أعداد ms في SQLite) ← timestamp في Postgres مع defaultNow().
// جدول entries الخاص بالقالب محذوف (غير مستخدم في أي action).
import { doublePrecision, integer, pgTable, real, serial, text, timestamp } from "drizzle-orm/pg-core";

export const users = pgTable("nzm1_users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  role: text("role").notNull().default("gm"),
  phone: text("phone").notNull().default(""),
  active: integer("active").notNull().default(1),
  rev: integer("rev").notNull().default(1),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const clients = pgTable("nzm1_clients", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull().default(""),
  city: text("city").notNull().default(""),
  address: text("address").notNull().default(""),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const projects = pgTable("nzm1_projects", {
  id: serial("id").primaryKey(),
  number: text("number").notNull(),
  clientId: integer("client_id"),
  clientName: text("client_name").notNull(),
  clientPhone: text("client_phone").notNull().default(""),
  title: text("title").notNull(),
  city: text("city").notNull().default(""),
  address: text("address").notNull().default(""),
  description: text("description").notNull().default(""),
  stage: text("stage").notNull().default("intake"),
  technicianId: integer("technician_id"),
  technicianName: text("technician_name").notNull().default(""),
  managerNotes: text("manager_notes").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const quotations = pgTable("nzm1_quotations", {
  id: serial("id").primaryKey(),
  number: text("number").notNull(),
  projectId: integer("project_id"),
  clientName: text("client_name").notNull(),
  title: text("title").notNull().default(""),
  subtotal: doublePrecision("subtotal").notNull().default(0),
  vatRate: doublePrecision("vat_rate").notNull().default(15),
  vatAmount: doublePrecision("vat_amount").notNull().default(0),
  total: doublePrecision("total").notNull().default(0),
  status: text("status").notNull().default("draft"),
  revision: text("revision").notNull().default("R1"),
  hasMaintenance: integer("has_maintenance").notNull().default(0),
  maintenanceAmount: doublePrecision("maintenance_amount").notNull().default(0),
  notes: text("notes").notNull().default(""),
  gmReason: text("gm_reason").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const quotationItems = pgTable("nzm1_quotation_items", {
  id: serial("id").primaryKey(),
  quotationId: integer("quotation_id").notNull(),
  description: text("description").notNull(),
  qty: real("qty").notNull().default(1),
  unitPrice: doublePrecision("unit_price").notNull().default(0),
  total: doublePrecision("total").notNull().default(0),
});

export const materialIssues = pgTable("nzm1_material_issues", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id"),
  quotationId: integer("quotation_id"),
  itemName: text("item_name").notNull(),
  orderedQty: real("ordered_qty").notNull().default(0),
  issuedQty: real("issued_qty").notNull().default(0),
  returnedQty: real("returned_qty").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const materialReturns = pgTable("nzm1_material_returns", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id"),
  clientName: text("client_name").notNull().default(""),
  itemName: text("item_name").notNull(),
  qty: real("qty").notNull().default(0),
  unitPrice: doublePrecision("unit_price").notNull().default(0),
  total: doublePrecision("total").notNull().default(0),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const invoices = pgTable("nzm1_invoices", {
  id: serial("id").primaryKey(),
  number: text("number").notNull(),
  projectId: integer("project_id"),
  quotationId: integer("quotation_id"),
  clientName: text("client_name").notNull(),
  subtotal: doublePrecision("subtotal").notNull().default(0),
  vatAmount: doublePrecision("vat_amount").notNull().default(0),
  total: doublePrecision("total").notNull().default(0),
  paid: doublePrecision("paid").notNull().default(0),
  status: text("status").notNull().default("unpaid"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const payments = pgTable("nzm1_payments", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id"),
  invoiceId: integer("invoice_id"),
  clientName: text("client_name").notNull().default(""),
  amount: doublePrecision("amount").notNull().default(0),
  kind: text("kind").notNull().default("collection"),
  method: text("method").notNull().default("تحويل بنكي"),
  notes: text("notes").notNull().default(""),
  dateStr: text("date_str").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const contracts = pgTable("nzm1_contracts", {
  id: serial("id").primaryKey(),
  number: text("number").notNull(),
  projectId: integer("project_id"),
  clientName: text("client_name").notNull().default(""),
  title: text("title").notNull().default("عقد صيانة"),
  amount: doublePrecision("amount").notNull().default(0),
  startDate: text("start_date").notNull().default(""),
  endDate: text("end_date").notNull().default(""),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const accounts = pgTable("nzm1_accounts", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  type: text("type").notNull().default("asset"),
});

export const journal = pgTable("nzm1_journal", {
  id: serial("id").primaryKey(),
  dateStr: text("date_str").notNull().default(""),
  description: text("description").notNull(),
  accountCode: text("account_code").notNull(),
  accountName: text("account_name").notNull().default(""),
  debit: doublePrecision("debit").notNull().default(0),
  credit: doublePrecision("credit").notNull().default(0),
  projectId: integer("project_id"),
  refType: text("ref_type").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const visits = pgTable("nzm1_visits", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull(),
  technicianName: text("technician_name").notNull().default(""),
  findings: text("findings").notNull().default(""),
  recommendation: text("recommendation").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const notifications = pgTable("nzm1_notifications", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  targetRole: text("target_role").notNull().default(""),
  projectId: integer("project_id"),
  isRead: integer("is_read").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const settings = pgTable("nzm1_settings", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  value: text("value").notNull().default(""),
});
