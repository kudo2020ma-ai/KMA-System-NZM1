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

// api/nzm1-crypto.js
var require_nzm1_crypto = __commonJS(function(exports2, module2) {
  var crypto = require("node:crypto");
  function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(password, salt, 64).toString("hex");
    return `scrypt$${salt}$${hash}`;
  }
  function verifyPassword(stored, candidate) {
    try {
      if (typeof stored !== "string")
        return false;
      const parts = stored.split("$");
      if (parts.length !== 3 || parts[0] !== "scrypt")
        return stored === candidate;
      const salt = parts[1];
      const hash = Buffer.from(parts[2], "hex");
      const candidateHash = crypto.scryptSync(candidate, salt, 64);
      return crypto.timingSafeEqual(hash, candidateHash);
    } catch {
      return false;
    }
  }
  module2.exports = { hashPassword, verifyPassword };
});

// server/src/actions.ts
var exports_actions = {};
__export(exports_actions, {
  Actions: () => Actions
});
module.exports = __toCommonJS(exports_actions);
var import_zod = require("zod");
var import_drizzle_orm = require("drizzle-orm");

// server/src/schema.ts
var import_pg_core = require("drizzle-orm/pg-core");
var users = import_pg_core.pgTable("nzm1_users", {
  id: import_pg_core.serial("id").primaryKey(),
  username: import_pg_core.text("username").notNull().unique(),
  passwordHash: import_pg_core.text("password_hash").notNull(),
  name: import_pg_core.text("name").notNull(),
  role: import_pg_core.text("role").notNull().default("gm"),
  phone: import_pg_core.text("phone").notNull().default(""),
  active: import_pg_core.integer("active").notNull().default(1),
  rev: import_pg_core.integer("rev").notNull().default(1),
  createdAt: import_pg_core.timestamp("created_at").defaultNow().notNull()
});
var clients = import_pg_core.pgTable("nzm1_clients", {
  id: import_pg_core.serial("id").primaryKey(),
  name: import_pg_core.text("name").notNull(),
  phone: import_pg_core.text("phone").notNull().default(""),
  city: import_pg_core.text("city").notNull().default(""),
  address: import_pg_core.text("address").notNull().default(""),
  notes: import_pg_core.text("notes").notNull().default(""),
  createdAt: import_pg_core.timestamp("created_at").defaultNow().notNull()
});
var projects = import_pg_core.pgTable("nzm1_projects", {
  id: import_pg_core.serial("id").primaryKey(),
  number: import_pg_core.text("number").notNull(),
  clientId: import_pg_core.integer("client_id"),
  clientName: import_pg_core.text("client_name").notNull(),
  clientPhone: import_pg_core.text("client_phone").notNull().default(""),
  title: import_pg_core.text("title").notNull(),
  city: import_pg_core.text("city").notNull().default(""),
  address: import_pg_core.text("address").notNull().default(""),
  description: import_pg_core.text("description").notNull().default(""),
  stage: import_pg_core.text("stage").notNull().default("intake"),
  technicianId: import_pg_core.integer("technician_id"),
  technicianName: import_pg_core.text("technician_name").notNull().default(""),
  managerNotes: import_pg_core.text("manager_notes").notNull().default(""),
  createdAt: import_pg_core.timestamp("created_at").defaultNow().notNull(),
  updatedAt: import_pg_core.timestamp("updated_at").defaultNow().notNull()
});
var quotations = import_pg_core.pgTable("nzm1_quotations", {
  id: import_pg_core.serial("id").primaryKey(),
  number: import_pg_core.text("number").notNull(),
  projectId: import_pg_core.integer("project_id"),
  clientName: import_pg_core.text("client_name").notNull(),
  title: import_pg_core.text("title").notNull().default(""),
  subtotal: import_pg_core.doublePrecision("subtotal").notNull().default(0),
  vatRate: import_pg_core.doublePrecision("vat_rate").notNull().default(15),
  vatAmount: import_pg_core.doublePrecision("vat_amount").notNull().default(0),
  total: import_pg_core.doublePrecision("total").notNull().default(0),
  status: import_pg_core.text("status").notNull().default("draft"),
  revision: import_pg_core.text("revision").notNull().default("R1"),
  hasMaintenance: import_pg_core.integer("has_maintenance").notNull().default(0),
  maintenanceAmount: import_pg_core.doublePrecision("maintenance_amount").notNull().default(0),
  notes: import_pg_core.text("notes").notNull().default(""),
  gmReason: import_pg_core.text("gm_reason").notNull().default(""),
  createdAt: import_pg_core.timestamp("created_at").defaultNow().notNull()
});
var quotationItems = import_pg_core.pgTable("nzm1_quotation_items", {
  id: import_pg_core.serial("id").primaryKey(),
  quotationId: import_pg_core.integer("quotation_id").notNull(),
  description: import_pg_core.text("description").notNull(),
  qty: import_pg_core.real("qty").notNull().default(1),
  unitPrice: import_pg_core.doublePrecision("unit_price").notNull().default(0),
  total: import_pg_core.doublePrecision("total").notNull().default(0)
});
var materialIssues = import_pg_core.pgTable("nzm1_material_issues", {
  id: import_pg_core.serial("id").primaryKey(),
  projectId: import_pg_core.integer("project_id"),
  quotationId: import_pg_core.integer("quotation_id"),
  itemName: import_pg_core.text("item_name").notNull(),
  orderedQty: import_pg_core.real("ordered_qty").notNull().default(0),
  issuedQty: import_pg_core.real("issued_qty").notNull().default(0),
  returnedQty: import_pg_core.real("returned_qty").notNull().default(0),
  createdAt: import_pg_core.timestamp("created_at").defaultNow().notNull()
});
var materialReturns = import_pg_core.pgTable("nzm1_material_returns", {
  id: import_pg_core.serial("id").primaryKey(),
  projectId: import_pg_core.integer("project_id"),
  clientName: import_pg_core.text("client_name").notNull().default(""),
  itemName: import_pg_core.text("item_name").notNull(),
  qty: import_pg_core.real("qty").notNull().default(0),
  unitPrice: import_pg_core.doublePrecision("unit_price").notNull().default(0),
  total: import_pg_core.doublePrecision("total").notNull().default(0),
  notes: import_pg_core.text("notes").notNull().default(""),
  createdAt: import_pg_core.timestamp("created_at").defaultNow().notNull()
});
var invoices = import_pg_core.pgTable("nzm1_invoices", {
  id: import_pg_core.serial("id").primaryKey(),
  number: import_pg_core.text("number").notNull(),
  projectId: import_pg_core.integer("project_id"),
  quotationId: import_pg_core.integer("quotation_id"),
  clientName: import_pg_core.text("client_name").notNull(),
  subtotal: import_pg_core.doublePrecision("subtotal").notNull().default(0),
  vatAmount: import_pg_core.doublePrecision("vat_amount").notNull().default(0),
  total: import_pg_core.doublePrecision("total").notNull().default(0),
  paid: import_pg_core.doublePrecision("paid").notNull().default(0),
  status: import_pg_core.text("status").notNull().default("unpaid"),
  createdAt: import_pg_core.timestamp("created_at").defaultNow().notNull()
});
var payments = import_pg_core.pgTable("nzm1_payments", {
  id: import_pg_core.serial("id").primaryKey(),
  projectId: import_pg_core.integer("project_id"),
  invoiceId: import_pg_core.integer("invoice_id"),
  clientName: import_pg_core.text("client_name").notNull().default(""),
  amount: import_pg_core.doublePrecision("amount").notNull().default(0),
  kind: import_pg_core.text("kind").notNull().default("collection"),
  method: import_pg_core.text("method").notNull().default("تحويل بنكي"),
  notes: import_pg_core.text("notes").notNull().default(""),
  dateStr: import_pg_core.text("date_str").notNull().default(""),
  createdAt: import_pg_core.timestamp("created_at").defaultNow().notNull()
});
var contracts = import_pg_core.pgTable("nzm1_contracts", {
  id: import_pg_core.serial("id").primaryKey(),
  number: import_pg_core.text("number").notNull(),
  projectId: import_pg_core.integer("project_id"),
  clientName: import_pg_core.text("client_name").notNull().default(""),
  title: import_pg_core.text("title").notNull().default("عقد صيانة"),
  amount: import_pg_core.doublePrecision("amount").notNull().default(0),
  startDate: import_pg_core.text("start_date").notNull().default(""),
  endDate: import_pg_core.text("end_date").notNull().default(""),
  status: import_pg_core.text("status").notNull().default("active"),
  createdAt: import_pg_core.timestamp("created_at").defaultNow().notNull()
});
var accounts = import_pg_core.pgTable("nzm1_accounts", {
  id: import_pg_core.serial("id").primaryKey(),
  code: import_pg_core.text("code").notNull().unique(),
  name: import_pg_core.text("name").notNull(),
  type: import_pg_core.text("type").notNull().default("asset")
});
var journal = import_pg_core.pgTable("nzm1_journal", {
  id: import_pg_core.serial("id").primaryKey(),
  dateStr: import_pg_core.text("date_str").notNull().default(""),
  description: import_pg_core.text("description").notNull(),
  accountCode: import_pg_core.text("account_code").notNull(),
  accountName: import_pg_core.text("account_name").notNull().default(""),
  debit: import_pg_core.doublePrecision("debit").notNull().default(0),
  credit: import_pg_core.doublePrecision("credit").notNull().default(0),
  projectId: import_pg_core.integer("project_id"),
  refType: import_pg_core.text("ref_type").notNull().default(""),
  createdAt: import_pg_core.timestamp("created_at").defaultNow().notNull()
});
var visits = import_pg_core.pgTable("nzm1_visits", {
  id: import_pg_core.serial("id").primaryKey(),
  projectId: import_pg_core.integer("project_id").notNull(),
  technicianName: import_pg_core.text("technician_name").notNull().default(""),
  findings: import_pg_core.text("findings").notNull().default(""),
  recommendation: import_pg_core.text("recommendation").notNull().default(""),
  createdAt: import_pg_core.timestamp("created_at").defaultNow().notNull()
});
var notifications = import_pg_core.pgTable("nzm1_notifications", {
  id: import_pg_core.serial("id").primaryKey(),
  title: import_pg_core.text("title").notNull(),
  body: import_pg_core.text("body").notNull().default(""),
  targetRole: import_pg_core.text("target_role").notNull().default(""),
  projectId: import_pg_core.integer("project_id"),
  isRead: import_pg_core.integer("is_read").notNull().default(0),
  createdAt: import_pg_core.timestamp("created_at").defaultNow().notNull()
});
var settings = import_pg_core.pgTable("nzm1_settings", {
  id: import_pg_core.serial("id").primaryKey(),
  key: import_pg_core.text("key").notNull().unique(),
  value: import_pg_core.text("value").notNull().default("")
});

// server/src/define-action.ts
function defineAction(spec) {
  return spec;
}

// server/src/actions.ts
var import_nzm1_crypto = __toESM(require_nzm1_crypto());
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
async function ensureSeed(ctx) {
  const db = ctx.db;
  const us = await db.select().from(users).limit(1);
  if (us.length === 0) {
    await db.insert(users).values({ username: "1", passwordHash: import_nzm1_crypto.hashPassword("1"), name: "مدير النظام", role: "admin", phone: "" });
  }
  const ac = await db.select().from(accounts).limit(1);
  if (ac.length === 0) {
    for (const [code, name, type] of DEFAULT_ACCOUNTS)
      await db.insert(accounts).values({ code, name, type });
  }
  const st = await db.select().from(settings);
  if (st.length === 0) {
    const defaults = [["company_name", "شركة بصمة المشاعر المتطورة"], ["cr", "4031264916"], ["vat_rate", "15"], ["setup_code", "1805"], ["phone", "0555645215"], ["email", "bassmat.co@gmail.com"], ["address", "العزيزية — شارع عبدالله الخياط، مكة المكرمة"]];
    for (const [key, value] of defaults)
      await db.insert(settings).values({ key, value });
  }
}
function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function fmtDate(d) {
  return d.toISOString();
}
var Actions = {
  bootstrap: defineAction({
    description: "تهيئة النظام: إنشاء مدير النظام ودليل الحسابات والإعدادات عند أول تشغيل وإرجاع ملخص لوحة التحكم.",
    request: import_zod.z.object({}),
    response: import_zod.z.object({
      stats: import_zod.z.object({ projects: import_zod.z.number(), activeProjects: import_zod.z.number(), clients: import_zod.z.number(), quotationsPending: import_zod.z.number(), totalReceivable: import_zod.z.number(), totalCollected: import_zod.z.number(), invoicesUnpaid: import_zod.z.number(), contracts: import_zod.z.number() }),
      settings: import_zod.z.record(import_zod.z.string(), import_zod.z.string())
    }),
    async handler(ctx) {
      await ensureSeed(ctx);
      const db = ctx.db;
      const projects2 = await db.select().from(projects);
      const clients2 = await db.select().from(clients);
      const quots = await db.select().from(quotations);
      const invs = await db.select().from(invoices);
      const pays = await db.select().from(payments);
      const cons = await db.select().from(contracts);
      const stRows = await db.select().from(settings);
      const settings2 = {};
      stRows.forEach((r) => {
        settings2[r.key] = r.value;
      });
      const receivable = invs.reduce((s, i) => s + (i.total - i.paid), 0);
      const collected = pays.filter((p) => p.kind !== "expense").reduce((s, p) => s + p.amount, 0);
      return { stats: { projects: projects2.length, activeProjects: projects2.filter((p) => !["closed", "rejected"].includes(p.stage)).length, clients: clients2.length, quotationsPending: quots.filter((q) => ["draft", "sent", "client_accepted"].includes(q.status)).length, totalReceivable: Math.round(receivable * 100) / 100, totalCollected: Math.round(collected * 100) / 100, invoicesUnpaid: invs.filter((i) => i.status !== "paid").length, contracts: cons.length }, settings: settings2 };
    }
  }),
  login: defineAction({
    description: "تسجيل الدخول باسم المستخدم وكلمة المرور.",
    request: import_zod.z.object({ username: import_zod.z.string().trim().min(1).max(60), password: import_zod.z.string().min(1).max(100) }),
    response: import_zod.z.object({ ok: import_zod.z.boolean(), user: import_zod.z.object({ id: import_zod.z.number(), username: import_zod.z.string(), name: import_zod.z.string(), role: import_zod.z.string() }).nullable(), token: import_zod.z.string().nullable(), message: import_zod.z.string() }),
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db;
      const rows = await db.select().from(users).where(import_drizzle_orm.eq(users.username, args.username));
      const u = rows[0];
      if (!u || !import_nzm1_crypto.verifyPassword(u.passwordHash, args.password) || u.active !== 1)
        return { ok: false, user: null, token: null, message: "بيانات الدخول غير صحيحة أو الحساب موقوف" };
      return { ok: true, user: { id: u.id, username: u.username, name: u.name, role: u.role }, token: null, message: "تم تسجيل الدخول" };
    }
  }),
  listClients: defineAction({
    description: "قائمة العملاء.",
    request: import_zod.z.object({}),
    response: import_zod.z.object({ clients: import_zod.z.array(import_zod.z.object({ id: import_zod.z.number(), name: import_zod.z.string(), phone: import_zod.z.string(), city: import_zod.z.string(), address: import_zod.z.string(), notes: import_zod.z.string(), created_at: import_zod.z.string() })) }),
    async handler(ctx) {
      const db = ctx.db;
      const rows = await db.select().from(clients).orderBy(import_drizzle_orm.desc(clients.id));
      return { clients: rows.map((r) => ({ id: r.id, name: r.name, phone: r.phone, city: r.city, address: r.address, notes: r.notes, created_at: fmtDate(r.createdAt) })) };
    }
  }),
  createClient: defineAction({
    description: "إضافة عميل جديد.",
    request: import_zod.z.object({ name: import_zod.z.string().trim().min(1).max(120), phone: import_zod.z.string().max(30).default(""), city: import_zod.z.string().max(60).default(""), address: import_zod.z.string().max(200).default(""), notes: import_zod.z.string().max(500).default("") }),
    response: import_zod.z.object({ id: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [r] = await db.insert(clients).values({ name: args.name, phone: args.phone, city: args.city, address: args.address, notes: args.notes }).returning({ id: clients.id });
      ctx.invalidateQueries();
      return { id: r.id };
    }
  }),
  deleteClient: defineAction({
    description: "حذف عميل لا توجد عليه مشاريع.",
    request: import_zod.z.object({ id: import_zod.z.number() }),
    response: import_zod.z.object({ ok: import_zod.z.boolean(), message: import_zod.z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const linked = await db.select().from(projects).where(import_drizzle_orm.eq(projects.clientId, args.id));
      if (linked.length > 0)
        return { ok: false, message: "لا يمكن حذف عميل مرتبط بمشاريع — الحذف ممنوع لأي مستند تم العمل عليه" };
      await db.delete(clients).where(import_drizzle_orm.eq(clients.id, args.id));
      ctx.invalidateQueries();
      return { ok: true, message: "تم الحذف" };
    }
  }),
  listProjects: defineAction({
    description: "قائمة المشاريع مع مراحلها.",
    request: import_zod.z.object({}),
    response: import_zod.z.object({ projects: import_zod.z.array(import_zod.z.object({ id: import_zod.z.number(), number: import_zod.z.string(), clientName: import_zod.z.string(), clientPhone: import_zod.z.string(), title: import_zod.z.string(), city: import_zod.z.string(), address: import_zod.z.string(), description: import_zod.z.string(), stage: import_zod.z.string(), technicianName: import_zod.z.string(), managerNotes: import_zod.z.string(), created_at: import_zod.z.string() })) }),
    async handler(ctx) {
      const db = ctx.db;
      const rows = await db.select().from(projects).orderBy(import_drizzle_orm.desc(projects.id));
      return { projects: rows.map((r) => ({ id: r.id, number: r.number, clientName: r.clientName, clientPhone: r.clientPhone, title: r.title, city: r.city, address: r.address, description: r.description, stage: r.stage, technicianName: r.technicianName, managerNotes: r.managerNotes, created_at: fmtDate(r.createdAt) })) };
    }
  }),
  createProject: defineAction({
    description: "استقبال مشروع/طلب عميل جديد برقم تلقائي متسلسل.",
    request: import_zod.z.object({ clientId: import_zod.z.number().nullable().default(null), clientName: import_zod.z.string().trim().min(1).max(120), clientPhone: import_zod.z.string().max(30).default(""), title: import_zod.z.string().trim().min(1).max(160), city: import_zod.z.string().max(60).default(""), address: import_zod.z.string().max(200).default(""), description: import_zod.z.string().max(1000).default("") }),
    response: import_zod.z.object({ id: import_zod.z.number(), number: import_zod.z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const count = await db.select({ c: import_drizzle_orm.sql`count(*)` }).from(projects);
      const num = `P-${String(Number(count[0]?.c ?? 0) + 1).padStart(4, "0")}`;
      const [r] = await db.insert(projects).values({ number: num, clientId: args.clientId, clientName: args.clientName, clientPhone: args.clientPhone, title: args.title, city: args.city, address: args.address, description: args.description, stage: "intake" }).returning({ id: projects.id });
      await db.insert(notifications).values({ title: "طلب جديد", body: `${num} — ${args.title} (${args.clientName})`, targetRole: "projects_manager", projectId: r.id });
      ctx.invalidateQueries();
      return { id: r.id, number: num };
    }
  }),
  updateProject: defineAction({
    description: "تحديث مرحلة المشروع أو إسناده لفني أو قرار مدير المشاريع.",
    request: import_zod.z.object({ id: import_zod.z.number(), stage: import_zod.z.string().max(30).optional(), technicianName: import_zod.z.string().max(80).optional(), managerNotes: import_zod.z.string().max(1000).optional() }),
    response: import_zod.z.object({ ok: import_zod.z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const patch = { updatedAt: new Date };
      if (args.stage)
        patch.stage = args.stage;
      if (args.technicianName !== undefined)
        patch.technicianName = args.technicianName;
      if (args.managerNotes !== undefined)
        patch.managerNotes = args.managerNotes;
      await db.update(projects).set(patch).where(import_drizzle_orm.eq(projects.id, args.id));
      if (args.stage === "assigned" && args.technicianName) {
        const [p] = await db.select().from(projects).where(import_drizzle_orm.eq(projects.id, args.id));
        if (p)
          await db.insert(notifications).values({ title: "مهمة جديدة", body: `أُسند إليك المشروع ${p.number} — ${p.title} — العميل: ${p.clientName} ${p.clientPhone} — العنوان: ${p.address} ${p.city}`, targetRole: "technician", projectId: p.id });
      }
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  addVisit: defineAction({
    description: "تسجيل تقرير معاينة الفني للموقع.",
    request: import_zod.z.object({ projectId: import_zod.z.number(), technicianName: import_zod.z.string().max(80).default(""), findings: import_zod.z.string().trim().min(1).max(2000), recommendation: import_zod.z.string().max(1000).default("") }),
    response: import_zod.z.object({ id: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [r] = await db.insert(visits).values({ projectId: args.projectId, technicianName: args.technicianName, findings: args.findings, recommendation: args.recommendation }).returning({ id: visits.id });
      await db.update(projects).set({ stage: "visited", updatedAt: new Date }).where(import_drizzle_orm.eq(projects.id, args.projectId));
      ctx.invalidateQueries();
      return { id: r.id };
    }
  }),
  listVisits: defineAction({
    description: "تقارير المعاينة لمشروع.",
    request: import_zod.z.object({ projectId: import_zod.z.number() }),
    response: import_zod.z.object({ visits: import_zod.z.array(import_zod.z.object({ id: import_zod.z.number(), technicianName: import_zod.z.string(), findings: import_zod.z.string(), recommendation: import_zod.z.string(), created_at: import_zod.z.string() })) }),
    async handler(ctx, args) {
      const db = ctx.db;
      const rows = await db.select().from(visits).where(import_drizzle_orm.eq(visits.projectId, args.projectId)).orderBy(import_drizzle_orm.desc(visits.id));
      return { visits: rows.map((r) => ({ id: r.id, technicianName: r.technicianName, findings: r.findings, recommendation: r.recommendation, created_at: fmtDate(r.createdAt) })) };
    }
  }),
  listQuotations: defineAction({
    description: "قائمة عروض الأسعار مع بنودها.",
    request: import_zod.z.object({}),
    response: import_zod.z.object({ quotations: import_zod.z.array(import_zod.z.object({ id: import_zod.z.number(), number: import_zod.z.string(), projectId: import_zod.z.number().nullable(), clientName: import_zod.z.string(), title: import_zod.z.string(), subtotal: import_zod.z.number(), vatAmount: import_zod.z.number(), total: import_zod.z.number(), status: import_zod.z.string(), revision: import_zod.z.string(), hasMaintenance: import_zod.z.number(), maintenanceAmount: import_zod.z.number(), notes: import_zod.z.string(), gmReason: import_zod.z.string(), created_at: import_zod.z.string(), items: import_zod.z.array(import_zod.z.object({ description: import_zod.z.string(), qty: import_zod.z.number(), unitPrice: import_zod.z.number(), total: import_zod.z.number() })) })) }),
    async handler(ctx) {
      const db = ctx.db;
      const rows = await db.select().from(quotations).orderBy(import_drizzle_orm.desc(quotations.id));
      const items = await db.select().from(quotationItems);
      return { quotations: rows.map((r) => ({ id: r.id, number: r.number, projectId: r.projectId, clientName: r.clientName, title: r.title, subtotal: r.subtotal, vatAmount: r.vatAmount, total: r.total, status: r.status, revision: r.revision, hasMaintenance: r.hasMaintenance, maintenanceAmount: r.maintenanceAmount, notes: r.notes, gmReason: r.gmReason, created_at: fmtDate(r.createdAt), items: items.filter((i) => i.quotationId === r.id).map((i) => ({ description: i.description, qty: i.qty, unitPrice: i.unitPrice, total: i.total })) })) };
    }
  }),
  createQuotation: defineAction({
    description: "إنشاء عرض سعر ببنود وضريبة 15% وترقيم تلقائي.",
    request: import_zod.z.object({ projectId: import_zod.z.number().nullable().default(null), clientName: import_zod.z.string().trim().min(1).max(120), title: import_zod.z.string().max(160).default(""), notes: import_zod.z.string().max(1000).default(""), hasMaintenance: import_zod.z.boolean().default(false), maintenanceAmount: import_zod.z.number().min(0).default(0), items: import_zod.z.array(import_zod.z.object({ description: import_zod.z.string().trim().min(1).max(300), qty: import_zod.z.number().positive(), unitPrice: import_zod.z.number().min(0) })).min(1).max(100) }),
    response: import_zod.z.object({ id: import_zod.z.number(), number: import_zod.z.string(), total: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const stRows = await db.select().from(settings).where(import_drizzle_orm.eq(settings.key, "vat_rate"));
      const vatRate = Number(stRows[0]?.value ?? "15") || 15;
      const subtotal = args.items.reduce((s, i) => s + i.qty * i.unitPrice, 0) + (args.hasMaintenance ? args.maintenanceAmount : 0);
      const vatAmount = Math.round(subtotal * vatRate) / 100;
      const total = Math.round((subtotal + vatAmount) * 100) / 100;
      const count = await db.select({ c: import_drizzle_orm.sql`count(*)` }).from(quotations);
      const num = `Q-${String(Number(count[0]?.c ?? 0) + 1).padStart(4, "0")}`;
      const [q] = await db.insert(quotations).values({ number: num, projectId: args.projectId, clientName: args.clientName, title: args.title, subtotal: Math.round(subtotal * 100) / 100, vatRate, vatAmount, total, status: "draft", hasMaintenance: args.hasMaintenance ? 1 : 0, maintenanceAmount: args.maintenanceAmount, notes: args.notes }).returning({ id: quotations.id });
      for (const it of args.items)
        await db.insert(quotationItems).values({ quotationId: q.id, description: it.description, qty: it.qty, unitPrice: it.unitPrice, total: Math.round(it.qty * it.unitPrice * 100) / 100 });
      if (args.projectId)
        await db.update(projects).set({ stage: "quoted", updatedAt: new Date }).where(import_drizzle_orm.eq(projects.id, args.projectId));
      ctx.invalidateQueries();
      return { id: q.id, number: num, total };
    }
  }),
  setQuotationStatus: defineAction({
    description: "تغيير حالة عرض السعر: قبول/رفض العميل أو اعتماد/رفض المدير العام مع إنشاء صرف المواد والإشعارات عند الاعتماد.",
    request: import_zod.z.object({ id: import_zod.z.number(), status: import_zod.z.enum(["sent", "client_accepted", "client_rejected", "gm_approved", "gm_rejected"]), reason: import_zod.z.string().max(500).default("") }),
    response: import_zod.z.object({ ok: import_zod.z.boolean(), message: import_zod.z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [q] = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, args.id));
      if (!q)
        return { ok: false, message: "عرض السعر غير موجود" };
      await db.update(quotations).set({ status: args.status, gmReason: args.status === "gm_rejected" ? args.reason : q.gmReason }).where(import_drizzle_orm.eq(quotations.id, args.id));
      if (q.projectId) {
        const stageMap = { client_accepted: "client_accepted", gm_approved: "gm_approved", client_rejected: "rejected", gm_rejected: "manager_review" };
        const st = stageMap[args.status];
        if (st)
          await db.update(projects).set({ stage: st, updatedAt: new Date }).where(import_drizzle_orm.eq(projects.id, q.projectId));
      }
      if (args.status === "gm_approved") {
        const items = await db.select().from(quotationItems).where(import_drizzle_orm.eq(quotationItems.quotationId, args.id));
        const existing = await db.select().from(materialIssues).where(import_drizzle_orm.eq(materialIssues.quotationId, args.id));
        if (existing.length === 0)
          for (const it of items)
            await db.insert(materialIssues).values({ projectId: q.projectId, quotationId: q.id, itemName: it.description, orderedQty: it.qty, issuedQty: 0, returnedQty: 0 });
        await db.insert(notifications).values({ title: "اعتماد المدير العام", body: `اعتمد المدير العام عرض ${q.number} — على أمين المستودع صرف المواد وعلى الحسابات المتابعة`, targetRole: "storekeeper", projectId: q.projectId });
        await db.insert(notifications).values({ title: "عرض معتمد — للسكرتارية", body: `عرض ${q.number} للعميل ${q.clientName} اعتُمد — جهّز العقد إن وُجد`, targetRole: "secretariat", projectId: q.projectId });
      }
      ctx.invalidateQueries();
      return { ok: true, message: "تم تحديث الحالة" };
    }
  }),
  listMaterials: defineAction({
    description: "قائمة صرف المواد ومرتجعاتها.",
    request: import_zod.z.object({}),
    response: import_zod.z.object({ issues: import_zod.z.array(import_zod.z.object({ id: import_zod.z.number(), projectId: import_zod.z.number().nullable(), quotationId: import_zod.z.number().nullable(), itemName: import_zod.z.string(), orderedQty: import_zod.z.number(), issuedQty: import_zod.z.number(), returnedQty: import_zod.z.number() })), returns: import_zod.z.array(import_zod.z.object({ id: import_zod.z.number(), clientName: import_zod.z.string(), itemName: import_zod.z.string(), qty: import_zod.z.number(), unitPrice: import_zod.z.number(), total: import_zod.z.number(), notes: import_zod.z.string(), created_at: import_zod.z.string() })) }),
    async handler(ctx) {
      const db = ctx.db;
      const issues = await db.select().from(materialIssues).orderBy(import_drizzle_orm.desc(materialIssues.id));
      const rets = await db.select().from(materialReturns).orderBy(import_drizzle_orm.desc(materialReturns.id));
      return { issues: issues.map((r) => ({ id: r.id, projectId: r.projectId, quotationId: r.quotationId, itemName: r.itemName, orderedQty: r.orderedQty, issuedQty: r.issuedQty, returnedQty: r.returnedQty })), returns: rets.map((r) => ({ id: r.id, clientName: r.clientName, itemName: r.itemName, qty: r.qty, unitPrice: r.unitPrice, total: r.total, notes: r.notes, created_at: fmtDate(r.createdAt) })) };
    }
  }),
  issueMaterial: defineAction({
    description: "صرف كمية من مادة لمشروع.",
    request: import_zod.z.object({ id: import_zod.z.number(), qty: import_zod.z.number().positive() }),
    response: import_zod.z.object({ ok: import_zod.z.boolean(), message: import_zod.z.string(), completed: import_zod.z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [row] = await db.select().from(materialIssues).where(import_drizzle_orm.eq(materialIssues.id, args.id));
      if (!row)
        return { ok: false, message: "البند غير موجود", completed: false };
      const newIssued = Math.min(row.orderedQty, row.issuedQty + args.qty);
      await db.update(materialIssues).set({ issuedQty: newIssued }).where(import_drizzle_orm.eq(materialIssues.id, args.id));
      let completed = false;
      if (row.projectId) {
        const all = await db.select().from(materialIssues).where(import_drizzle_orm.eq(materialIssues.projectId, row.projectId));
        if (all.every((m) => (m.id === row.id ? newIssued : m.issuedQty) + m.returnedQty >= m.orderedQty) && all.length > 0) {
          completed = true;
          await db.update(projects).set({ stage: "materials_done", updatedAt: new Date }).where(import_drizzle_orm.eq(projects.id, row.projectId));
        }
      }
      ctx.invalidateQueries();
      return { ok: true, message: completed ? "اكتمل صرف كل المواد — أصبح المشروع جاهزًا للفوترة وتسجيل الدين" : "تم الصرف", completed };
    }
  }),
  createReturn: defineAction({
    description: "تسجيل مرتجع مواد يُخصم من حساب العميل.",
    request: import_zod.z.object({ projectId: import_zod.z.number().nullable().default(null), clientName: import_zod.z.string().max(120).default(""), itemName: import_zod.z.string().trim().min(1).max(200), qty: import_zod.z.number().positive(), unitPrice: import_zod.z.number().min(0), notes: import_zod.z.string().max(500).default("") }),
    response: import_zod.z.object({ id: import_zod.z.number(), total: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const total = Math.round(args.qty * args.unitPrice * 100) / 100;
      const [r] = await db.insert(materialReturns).values({ projectId: args.projectId, clientName: args.clientName, itemName: args.itemName, qty: args.qty, unitPrice: args.unitPrice, total, notes: args.notes }).returning({ id: materialReturns.id });
      await db.insert(journal).values({ dateStr: todayStr(), description: `مرتجع مواد — ${args.itemName} — ${args.clientName}`, accountCode: "41101001", accountName: "إيرادات المبيعات والمشاريع", debit: total, credit: 0, projectId: args.projectId, refType: "return" });
      await db.insert(journal).values({ dateStr: todayStr(), description: `مرتجع مواد — ${args.itemName} — ${args.clientName}`, accountCode: "12301", accountName: "العملاء", debit: 0, credit: total, projectId: args.projectId, refType: "return" });
      ctx.invalidateQueries();
      return { id: r.id, total };
    }
  }),
  listInvoices: defineAction({
    description: "قائمة الفواتير والسندات.",
    request: import_zod.z.object({}),
    response: import_zod.z.object({ invoices: import_zod.z.array(import_zod.z.object({ id: import_zod.z.number(), number: import_zod.z.string(), projectId: import_zod.z.number().nullable(), clientName: import_zod.z.string(), subtotal: import_zod.z.number(), vatAmount: import_zod.z.number(), total: import_zod.z.number(), paid: import_zod.z.number(), status: import_zod.z.string(), created_at: import_zod.z.string() })), payments: import_zod.z.array(import_zod.z.object({ id: import_zod.z.number(), clientName: import_zod.z.string(), amount: import_zod.z.number(), kind: import_zod.z.string(), method: import_zod.z.string(), notes: import_zod.z.string(), dateStr: import_zod.z.string() })) }),
    async handler(ctx) {
      const db = ctx.db;
      const invs = await db.select().from(invoices).orderBy(import_drizzle_orm.desc(invoices.id));
      const pays = await db.select().from(payments).orderBy(import_drizzle_orm.desc(payments.id));
      return { invoices: invs.map((r) => ({ id: r.id, number: r.number, projectId: r.projectId, clientName: r.clientName, subtotal: r.subtotal, vatAmount: r.vatAmount, total: r.total, paid: r.paid, status: r.status, created_at: fmtDate(r.createdAt) })), payments: pays.map((r) => ({ id: r.id, clientName: r.clientName, amount: r.amount, kind: r.kind, method: r.method, notes: r.notes, dateStr: r.dateStr })) };
    }
  }),
  createInvoice: defineAction({
    description: "إصدار فاتورة من عرض سعر معتمد مع الترحيل المحاسبي التلقائي.",
    request: import_zod.z.object({ quotationId: import_zod.z.number() }),
    response: import_zod.z.object({ ok: import_zod.z.boolean(), message: import_zod.z.string(), number: import_zod.z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [q] = await db.select().from(quotations).where(import_drizzle_orm.eq(quotations.id, args.quotationId));
      if (!q)
        return { ok: false, message: "عرض السعر غير موجود", number: "" };
      if (q.status !== "gm_approved")
        return { ok: false, message: "لا تُصدر الفاتورة إلا بعد اعتماد المدير العام واكتمال صرف المواد", number: "" };
      const count = await db.select({ c: import_drizzle_orm.sql`count(*)` }).from(invoices);
      const num = `INV-${String(Number(count[0]?.c ?? 0) + 1).padStart(4, "0")}`;
      await db.insert(invoices).values({ number: num, projectId: q.projectId, quotationId: q.id, clientName: q.clientName, subtotal: q.subtotal, vatAmount: q.vatAmount, total: q.total, paid: 0, status: "unpaid" });
      await db.update(quotations).set({ status: "invoiced" }).where(import_drizzle_orm.eq(quotations.id, q.id));
      if (q.projectId)
        await db.update(projects).set({ stage: "invoiced", updatedAt: new Date }).where(import_drizzle_orm.eq(projects.id, q.projectId));
      const d = todayStr();
      await db.insert(journal).values({ dateStr: d, description: `فاتورة ${num} — ${q.clientName}`, accountCode: "12301", accountName: "العملاء", debit: q.total, credit: 0, projectId: q.projectId, refType: "invoice" });
      await db.insert(journal).values({ dateStr: d, description: `فاتورة ${num} — ${q.clientName}`, accountCode: "41101001", accountName: "إيرادات المبيعات والمشاريع", debit: 0, credit: q.subtotal, projectId: q.projectId, refType: "invoice" });
      await db.insert(journal).values({ dateStr: d, description: `ضريبة فاتورة ${num}`, accountCode: "22106001", accountName: "ضريبة القيمة المضافة المستحقة", debit: 0, credit: q.vatAmount, projectId: q.projectId, refType: "invoice" });
      if (q.hasMaintenance === 1 && q.maintenanceAmount > 0) {
        const cCount = await db.select({ c: import_drizzle_orm.sql`count(*)` }).from(contracts);
        await db.insert(contracts).values({ number: `REP01-MNT-${String(Number(cCount[0]?.c ?? 0) + 1).padStart(4, "0")}`, projectId: q.projectId, clientName: q.clientName, title: "عقد صيانة", amount: q.maintenanceAmount, startDate: d, endDate: "", status: "active" });
      }
      ctx.invalidateQueries();
      return { ok: true, message: `صدرت الفاتورة ${num} ورُحّلت محاسبيًا`, number: num };
    }
  }),
  recordPayment: defineAction({
    description: "تسجيل دفعة مقدمة أو تحصيل أو مصروف مع الترحيل.",
    request: import_zod.z.object({ invoiceId: import_zod.z.number().nullable().default(null), projectId: import_zod.z.number().nullable().default(null), clientName: import_zod.z.string().max(120).default(""), amount: import_zod.z.number().positive(), kind: import_zod.z.enum(["advance", "collection", "expense"]).default("collection"), method: import_zod.z.string().max(40).default("تحويل بنكي"), notes: import_zod.z.string().max(500).default("") }),
    response: import_zod.z.object({ id: import_zod.z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [r] = await db.insert(payments).values({ invoiceId: args.invoiceId, projectId: args.projectId, clientName: args.clientName, amount: args.amount, kind: args.kind, method: args.method, notes: args.notes, dateStr: todayStr() }).returning({ id: payments.id });
      if (args.invoiceId) {
        const [inv] = await db.select().from(invoices).where(import_drizzle_orm.eq(invoices.id, args.invoiceId));
        if (inv) {
          const paid = Math.round((inv.paid + args.amount) * 100) / 100;
          await db.update(invoices).set({ paid, status: paid >= inv.total ? "paid" : "partial" }).where(import_drizzle_orm.eq(invoices.id, inv.id));
        }
      }
      const d = todayStr();
      if (args.kind === "expense") {
        await db.insert(journal).values({ dateStr: d, description: args.notes || "سند صرف", accountCode: "31301", accountName: "مصروفات تشغيلية", debit: args.amount, credit: 0, projectId: args.projectId, refType: "payment" });
        await db.insert(journal).values({ dateStr: d, description: args.notes || "سند صرف", accountCode: "12201001", accountName: "البنك", debit: 0, credit: args.amount, projectId: args.projectId, refType: "payment" });
      } else {
        await db.insert(journal).values({ dateStr: d, description: `سند قبض — ${args.clientName}`, accountCode: "12201001", accountName: "البنك", debit: args.amount, credit: 0, projectId: args.projectId, refType: "payment" });
        await db.insert(journal).values({ dateStr: d, description: `سند قبض — ${args.clientName}`, accountCode: "12301", accountName: "العملاء", debit: 0, credit: args.amount, projectId: args.projectId, refType: "payment" });
      }
      ctx.invalidateQueries();
      return { id: r.id };
    }
  }),
  listContracts: defineAction({
    description: "قائمة العقود.",
    request: import_zod.z.object({}),
    response: import_zod.z.object({ contracts: import_zod.z.array(import_zod.z.object({ id: import_zod.z.number(), number: import_zod.z.string(), clientName: import_zod.z.string(), title: import_zod.z.string(), amount: import_zod.z.number(), startDate: import_zod.z.string(), endDate: import_zod.z.string(), status: import_zod.z.string() })) }),
    async handler(ctx) {
      const db = ctx.db;
      const rows = await db.select().from(contracts).orderBy(import_drizzle_orm.desc(contracts.id));
      return { contracts: rows.map((r) => ({ id: r.id, number: r.number, clientName: r.clientName, title: r.title, amount: r.amount, startDate: r.startDate, endDate: r.endDate, status: r.status })) };
    }
  }),
  getAccounts: defineAction({
    description: "دليل الحسابات وميزان المراجعة وكشوف العملاء.",
    request: import_zod.z.object({}),
    response: import_zod.z.object({
      accounts: import_zod.z.array(import_zod.z.object({ code: import_zod.z.string(), name: import_zod.z.string(), type: import_zod.z.string(), debit: import_zod.z.number(), credit: import_zod.z.number(), balance: import_zod.z.number() })),
      journal: import_zod.z.array(import_zod.z.object({ id: import_zod.z.number(), dateStr: import_zod.z.string(), description: import_zod.z.string(), accountCode: import_zod.z.string(), accountName: import_zod.z.string(), debit: import_zod.z.number(), credit: import_zod.z.number() })),
      totalDebit: import_zod.z.number(),
      totalCredit: import_zod.z.number(),
      clientBalances: import_zod.z.array(import_zod.z.object({ clientName: import_zod.z.string(), invoiced: import_zod.z.number(), paid: import_zod.z.number(), returns: import_zod.z.number(), balance: import_zod.z.number() }))
    }),
    async handler(ctx) {
      await ensureSeed(ctx);
      const db = ctx.db;
      const accs = await db.select().from(accounts).orderBy(import_drizzle_orm.asc(accounts.code));
      const j = await db.select().from(journal).orderBy(import_drizzle_orm.desc(journal.id));
      const accounts2 = accs.map((a) => {
        const rows = j.filter((x) => x.accountCode === a.code);
        const debit = rows.reduce((s, x) => s + x.debit, 0);
        const credit = rows.reduce((s, x) => s + x.credit, 0);
        return { code: a.code, name: a.name, type: a.type, debit: Math.round(debit * 100) / 100, credit: Math.round(credit * 100) / 100, balance: Math.round((debit - credit) * 100) / 100 };
      });
      const invs = await db.select().from(invoices);
      const pays = await db.select().from(payments);
      const rets = await db.select().from(materialReturns);
      const names = [...new Set([...invs.map((i) => i.clientName), ...rets.map((r) => r.clientName)].filter(Boolean))];
      const clientBalances = names.map((n) => {
        const invoiced = invs.filter((i) => i.clientName === n).reduce((s, i) => s + i.total, 0);
        const paid = pays.filter((p) => p.clientName === n && p.kind !== "expense").reduce((s, p) => s + p.amount, 0);
        const returns = rets.filter((r) => r.clientName === n).reduce((s, r) => s + r.total, 0);
        return { clientName: n, invoiced: Math.round(invoiced * 100) / 100, paid: Math.round(paid * 100) / 100, returns: Math.round(returns * 100) / 100, balance: Math.round((invoiced - paid - returns) * 100) / 100 };
      });
      return { accounts: accounts2, journal: j.slice(0, 200).map((r) => ({ id: r.id, dateStr: r.dateStr, description: r.description, accountCode: r.accountCode, accountName: r.accountName, debit: r.debit, credit: r.credit })), totalDebit: Math.round(j.reduce((s, x) => s + x.debit, 0) * 100) / 100, totalCredit: Math.round(j.reduce((s, x) => s + x.credit, 0) * 100) / 100, clientBalances };
    }
  }),
  addJournal: defineAction({
    description: "قيد يومية يدوي متوازن (مدين/دائن).",
    request: import_zod.z.object({ description: import_zod.z.string().trim().min(1).max(300), debitCode: import_zod.z.string().min(1).max(20), creditCode: import_zod.z.string().min(1).max(20), amount: import_zod.z.number().positive() }),
    response: import_zod.z.object({ ok: import_zod.z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const accs = await db.select().from(accounts);
      const dn = accs.find((a) => a.code === args.debitCode)?.name ?? args.debitCode;
      const cn = accs.find((a) => a.code === args.creditCode)?.name ?? args.creditCode;
      const d = todayStr();
      await db.insert(journal).values({ dateStr: d, description: args.description, accountCode: args.debitCode, accountName: dn, debit: args.amount, credit: 0, refType: "manual" });
      await db.insert(journal).values({ dateStr: d, description: args.description, accountCode: args.creditCode, accountName: cn, debit: 0, credit: args.amount, refType: "manual" });
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  listUsers: defineAction({
    description: "قائمة المستخدمين والأدوار.",
    request: import_zod.z.object({}),
    response: import_zod.z.object({ users: import_zod.z.array(import_zod.z.object({ id: import_zod.z.number(), username: import_zod.z.string(), name: import_zod.z.string(), role: import_zod.z.string(), phone: import_zod.z.string(), active: import_zod.z.number() })) }),
    async handler(ctx) {
      await ensureSeed(ctx);
      const db = ctx.db;
      const rows = await db.select().from(users).orderBy(import_drizzle_orm.asc(users.id));
      return { users: rows.map((r) => ({ id: r.id, username: r.username, name: r.name, role: r.role, phone: r.phone, active: r.active })) };
    }
  }),
  saveUser: defineAction({
    description: "إضافة أو تعديل مستخدم (حساب 1 محمي).",
    request: import_zod.z.object({ id: import_zod.z.number().nullable().default(null), username: import_zod.z.string().trim().min(1).max(40), password: import_zod.z.string().max(100).default(""), name: import_zod.z.string().trim().min(1).max(100), role: import_zod.z.enum(["admin", "gm", "projects_manager", "technician", "accounts", "storekeeper", "secretariat"]), phone: import_zod.z.string().max(30).default(""), active: import_zod.z.boolean().default(true) }),
    response: import_zod.z.object({ ok: import_zod.z.boolean(), message: import_zod.z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      if (args.id) {
        const [old] = await db.select().from(users).where(import_drizzle_orm.eq(users.id, args.id));
        if (old?.username === "1" && (args.username !== "1" || args.role !== "admin"))
          return { ok: false, message: "حساب مدير النظام (1) محمي: لا يُغيَّر اسمه أو دوره" };
        const securityChanged = !!args.password || !old || old.role !== args.role || old.username !== args.username || old.active !== (args.active ? 1 : 0);
        const patch = { username: args.username, name: args.name, role: args.role, phone: args.phone, active: args.active ? 1 : 0 };
        if (args.password)
          patch.passwordHash = import_nzm1_crypto.hashPassword(args.password);
        if (securityChanged)
          patch.rev = (old?.rev ?? 1) + 1;
        await db.update(users).set(patch).where(import_drizzle_orm.eq(users.id, args.id));
      } else {
        if (!args.password)
          return { ok: false, message: "كلمة المرور مطلوبة للمستخدم الجديد" };
        const dup = await db.select().from(users).where(import_drizzle_orm.eq(users.username, args.username));
        if (dup.length > 0)
          return { ok: false, message: "اسم المستخدم موجود مسبقًا — الأرقام لا تتكرر" };
        await db.insert(users).values({ username: args.username, passwordHash: import_nzm1_crypto.hashPassword(args.password), name: args.name, role: args.role, phone: args.phone, active: args.active ? 1 : 0 });
      }
      ctx.invalidateQueries();
      return { ok: true, message: "تم الحفظ" };
    }
  }),
  deleteUser: defineAction({
    description: "حذف مستخدم (حساب 1 محمي من الحذف).",
    request: import_zod.z.object({ id: import_zod.z.number() }),
    response: import_zod.z.object({ ok: import_zod.z.boolean(), message: import_zod.z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [u] = await db.select().from(users).where(import_drizzle_orm.eq(users.id, args.id));
      if (!u)
        return { ok: false, message: "غير موجود" };
      if (u.username === "1")
        return { ok: false, message: "حساب مدير النظام محمي ولا يُحذف" };
      await db.delete(users).where(import_drizzle_orm.eq(users.id, args.id));
      ctx.invalidateQueries();
      return { ok: true, message: "تم الحذف" };
    }
  }),
  listNotifications: defineAction({
    description: "الإشعارات حسب الدور.",
    request: import_zod.z.object({}),
    response: import_zod.z.object({ notifications: import_zod.z.array(import_zod.z.object({ id: import_zod.z.number(), title: import_zod.z.string(), body: import_zod.z.string(), targetRole: import_zod.z.string(), created_at: import_zod.z.string() })) }),
    async handler(ctx) {
      const db = ctx.db;
      const rows = await db.select().from(notifications).orderBy(import_drizzle_orm.desc(notifications.id)).limit(100);
      return { notifications: rows.map((r) => ({ id: r.id, title: r.title, body: r.body, targetRole: r.targetRole, created_at: fmtDate(r.createdAt) })) };
    }
  }),
  updateSettings: defineAction({
    description: "حفظ إعدادات الشركة والنظام.",
    request: import_zod.z.object({ values: import_zod.z.record(import_zod.z.string(), import_zod.z.string()) }),
    response: import_zod.z.object({ ok: import_zod.z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db;
      for (const [key, value] of Object.entries(args.values)) {
        const [ex] = await db.select().from(settings).where(import_drizzle_orm.eq(settings.key, key));
        if (ex)
          await db.update(settings).set({ value }).where(import_drizzle_orm.eq(settings.key, key));
        else
          await db.insert(settings).values({ key, value });
      }
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  resetSystem: defineAction({
    description: "تصفير النظام بكود التهيئة: حذف كل البيانات التشغيلية مع إبقاء مدير النظام.",
    request: import_zod.z.object({ code: import_zod.z.string().min(1).max(20) }),
    response: import_zod.z.object({ ok: import_zod.z.boolean(), message: import_zod.z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [st] = await db.select().from(settings).where(import_drizzle_orm.eq(settings.key, "setup_code"));
      if ((st?.value ?? "1805") !== args.code)
        return { ok: false, message: "كود التهيئة غير صحيح" };
      await db.delete(projects);
      await db.delete(clients);
      await db.delete(quotations);
      await db.delete(quotationItems);
      await db.delete(materialIssues);
      await db.delete(materialReturns);
      await db.delete(invoices);
      await db.delete(payments);
      await db.delete(contracts);
      await db.delete(journal);
      await db.delete(visits);
      await db.delete(notifications);
      ctx.invalidateQueries();
      return { ok: true, message: "تم تصفير النظام" };
    }
  })
};
