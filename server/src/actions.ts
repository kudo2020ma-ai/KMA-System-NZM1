// نظام 1 — الأكشنات على Neon Postgres.
// نسخة من server/src/actions.ts في المساحة بعد تحويل طبقة البيانات:
// - ctx.db هو Drizzle على @vercel/postgres (بدل Bun SQLite) ويُستخدم مباشرة.
// - كلمات المرور مجزأة scrypt (api/nzm1-crypto.js) بدل النص الصريح.
// - عدّادات count(*) تُحوَّل إلى Number لأن Postgres يعيد bigint كنص.
// - login يعيد token: null هنا؛ الموزّع api/actions.js يحقن JWT الحقيقي بعد نجاح الدخول.
// - createReturn: إصلاح خطأ المساحة (.returning من جدول materialIssues بدل materialReturns).
// - saveUser: رفع rev عند تغيير كلمة المرور/الدور/اسم المستخدم/التفعيل لإبطال جلسات المستخدم.
import { z } from "zod";
import { asc, desc, eq, sql } from "drizzle-orm";
import * as schema from "./schema";
import { defineAction, type Ctx } from "./define-action";
// @ts-ignore — وحدة JS بلا أنواع؛ الإعلان في nzm1-crypto.d.ts
import { hashPassword, verifyPassword } from "../../api/nzm1-crypto";

const DEFAULT_ACCOUNTS: [string, string, string][] = [
  ["12101001", "الصندوق", "asset"], ["12201001", "البنك", "asset"], ["12301", "العملاء", "asset"], ["12401001", "المخزون", "asset"],
  ["12501", "المشاريع تحت التنفيذ WIP", "asset"], ["22101", "الموردون", "liability"], ["22106001", "ضريبة القيمة المضافة المستحقة", "liability"],
  ["31101001", "تكلفة المبيعات / المواد", "expense"], ["31201001", "الرواتب والأجور", "expense"], ["31301", "مصروفات تشغيلية", "expense"],
  ["41101001", "إيرادات المبيعات والمشاريع", "revenue"], ["41201", "إيرادات عقود الصيانة", "revenue"], ["10101", "رأس المال", "equity"],
];

async function ensureSeed(ctx: Ctx) {
  const db = ctx.db;
  const us = await db.select().from(schema.users).limit(1);
  if (us.length === 0) {
    await db.insert(schema.users).values({ username: "1", passwordHash: hashPassword("1"), name: "مدير النظام", role: "admin", phone: "" });
  }
  const ac = await db.select().from(schema.accounts).limit(1);
  if (ac.length === 0) {
    for (const [code, name, type] of DEFAULT_ACCOUNTS) await db.insert(schema.accounts).values({ code, name, type });
  }
  const st = await db.select().from(schema.settings);
  if (st.length === 0) {
    const defaults: [string, string][] = [["company_name", "شركة بصمة المشاعر المتطورة"], ["cr", "4031264916"], ["vat_rate", "15"], ["setup_code", "1805"], ["phone", "0555645215"], ["email", "bassmat.co@gmail.com"], ["address", "العزيزية — شارع عبدالله الخياط، مكة المكرمة"]];
    for (const [key, value] of defaults) await db.insert(schema.settings).values({ key, value });
  }
}

function todayStr() { return new Date().toISOString().slice(0, 10); }
function fmtDate(d: Date) { return d.toISOString(); }

export const Actions = {
  bootstrap: defineAction({
    description: "تهيئة النظام: إنشاء مدير النظام ودليل الحسابات والإعدادات عند أول تشغيل وإرجاع ملخص لوحة التحكم.",
    request: z.object({}),
    response: z.object({
      stats: z.object({ projects: z.number(), activeProjects: z.number(), clients: z.number(), quotationsPending: z.number(), totalReceivable: z.number(), totalCollected: z.number(), invoicesUnpaid: z.number(), contracts: z.number() }),
      settings: z.record(z.string(), z.string()),
    }),
    async handler(ctx) {
      await ensureSeed(ctx);
      const db = ctx.db;
      const projects = await db.select().from(schema.projects);
      const clients = await db.select().from(schema.clients);
      const quots = await db.select().from(schema.quotations);
      const invs = await db.select().from(schema.invoices);
      const pays = await db.select().from(schema.payments);
      const cons = await db.select().from(schema.contracts);
      const stRows = await db.select().from(schema.settings);
      const settings: Record<string, string> = {}; stRows.forEach(r => { settings[r.key] = r.value; });
      const receivable = invs.reduce((s, i) => s + (i.total - i.paid), 0);
      const collected = pays.filter(p => p.kind !== "expense").reduce((s, p) => s + p.amount, 0);
      return { stats: { projects: projects.length, activeProjects: projects.filter(p => !["closed", "rejected"].includes(p.stage)).length, clients: clients.length, quotationsPending: quots.filter(q => ["draft", "sent", "client_accepted"].includes(q.status)).length, totalReceivable: Math.round(receivable * 100) / 100, totalCollected: Math.round(collected * 100) / 100, invoicesUnpaid: invs.filter(i => i.status !== "paid").length, contracts: cons.length }, settings };
    },
  }),

  login: defineAction({
    description: "تسجيل الدخول باسم المستخدم وكلمة المرور.",
    request: z.object({ username: z.string().trim().min(1).max(60), password: z.string().min(1).max(100) }),
    response: z.object({ ok: z.boolean(), user: z.object({ id: z.number(), username: z.string(), name: z.string(), role: z.string() }).nullable(), token: z.string().nullable(), message: z.string() }),
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db;
      const rows = await db.select().from(schema.users).where(eq(schema.users.username, args.username));
      const u = rows[0];
      if (!u || !verifyPassword(u.passwordHash, args.password) || u.active !== 1) return { ok: false, user: null, token: null, message: "بيانات الدخول غير صحيحة أو الحساب موقوف" };
      return { ok: true, user: { id: u.id, username: u.username, name: u.name, role: u.role }, token: null, message: "تم تسجيل الدخول" };
    },
  }),

  // ---- Clients ----
  listClients: defineAction({
    description: "قائمة العملاء.",
    request: z.object({}),
    response: z.object({ clients: z.array(z.object({ id: z.number(), name: z.string(), phone: z.string(), city: z.string(), address: z.string(), notes: z.string(), created_at: z.string() })) }),
    async handler(ctx) {
      const db = ctx.db;
      const rows = await db.select().from(schema.clients).orderBy(desc(schema.clients.id));
      return { clients: rows.map(r => ({ id: r.id, name: r.name, phone: r.phone, city: r.city, address: r.address, notes: r.notes, created_at: fmtDate(r.createdAt) })) };
    },
  }),
  createClient: defineAction({
    description: "إضافة عميل جديد.",
    request: z.object({ name: z.string().trim().min(1).max(120), phone: z.string().max(30).default(""), city: z.string().max(60).default(""), address: z.string().max(200).default(""), notes: z.string().max(500).default("") }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [r] = await db.insert(schema.clients).values({ name: args.name, phone: args.phone, city: args.city, address: args.address, notes: args.notes }).returning({ id: schema.clients.id });
      ctx.invalidateQueries(); return { id: r!.id };
    },
  }),
  deleteClient: defineAction({
    description: "حذف عميل لا توجد عليه مشاريع.",
    request: z.object({ id: z.number() }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const linked = await db.select().from(schema.projects).where(eq(schema.projects.clientId, args.id));
      if (linked.length > 0) return { ok: false, message: "لا يمكن حذف عميل مرتبط بمشاريع — الحذف ممنوع لأي مستند تم العمل عليه" };
      await db.delete(schema.clients).where(eq(schema.clients.id, args.id));
      ctx.invalidateQueries(); return { ok: true, message: "تم الحذف" };
    },
  }),

  // ---- Projects ----
  listProjects: defineAction({
    description: "قائمة المشاريع مع مراحلها.",
    request: z.object({}),
    response: z.object({ projects: z.array(z.object({ id: z.number(), number: z.string(), clientName: z.string(), clientPhone: z.string(), title: z.string(), city: z.string(), address: z.string(), description: z.string(), stage: z.string(), technicianName: z.string(), managerNotes: z.string(), created_at: z.string() })) }),
    async handler(ctx) {
      const db = ctx.db;
      const rows = await db.select().from(schema.projects).orderBy(desc(schema.projects.id));
      return { projects: rows.map(r => ({ id: r.id, number: r.number, clientName: r.clientName, clientPhone: r.clientPhone, title: r.title, city: r.city, address: r.address, description: r.description, stage: r.stage, technicianName: r.technicianName, managerNotes: r.managerNotes, created_at: fmtDate(r.createdAt) })) };
    },
  }),
  createProject: defineAction({
    description: "استقبال مشروع/طلب عميل جديد برقم تلقائي متسلسل.",
    request: z.object({ clientId: z.number().nullable().default(null), clientName: z.string().trim().min(1).max(120), clientPhone: z.string().max(30).default(""), title: z.string().trim().min(1).max(160), city: z.string().max(60).default(""), address: z.string().max(200).default(""), description: z.string().max(1000).default("") }),
    response: z.object({ id: z.number(), number: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const count = await db.select({ c: sql<number>`count(*)` }).from(schema.projects);
      const num = `P-${String(Number(count[0]?.c ?? 0) + 1).padStart(4, "0")}`;
      const [r] = await db.insert(schema.projects).values({ number: num, clientId: args.clientId, clientName: args.clientName, clientPhone: args.clientPhone, title: args.title, city: args.city, address: args.address, description: args.description, stage: "intake" }).returning({ id: schema.projects.id });
      await db.insert(schema.notifications).values({ title: "طلب جديد", body: `${num} — ${args.title} (${args.clientName})`, targetRole: "projects_manager", projectId: r!.id });
      ctx.invalidateQueries(); return { id: r!.id, number: num };
    },
  }),
  updateProject: defineAction({
    description: "تحديث مرحلة المشروع أو إسناده لفني أو قرار مدير المشاريع.",
    request: z.object({ id: z.number(), stage: z.string().max(30).optional(), technicianName: z.string().max(80).optional(), managerNotes: z.string().max(1000).optional() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (args.stage) patch.stage = args.stage;
      if (args.technicianName !== undefined) patch.technicianName = args.technicianName;
      if (args.managerNotes !== undefined) patch.managerNotes = args.managerNotes;
      await db.update(schema.projects).set(patch as any).where(eq(schema.projects.id, args.id));
      if (args.stage === "assigned" && args.technicianName) {
        const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, args.id));
        if (p) await db.insert(schema.notifications).values({ title: "مهمة جديدة", body: `أُسند إليك المشروع ${p.number} — ${p.title} — العميل: ${p.clientName} ${p.clientPhone} — العنوان: ${p.address} ${p.city}`, targetRole: "technician", projectId: p.id });
      }
      ctx.invalidateQueries(); return { ok: true };
    },
  }),
  addVisit: defineAction({
    description: "تسجيل تقرير معاينة الفني للموقع.",
    request: z.object({ projectId: z.number(), technicianName: z.string().max(80).default(""), findings: z.string().trim().min(1).max(2000), recommendation: z.string().max(1000).default("") }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [r] = await db.insert(schema.visits).values({ projectId: args.projectId, technicianName: args.technicianName, findings: args.findings, recommendation: args.recommendation }).returning({ id: schema.visits.id });
      await db.update(schema.projects).set({ stage: "visited", updatedAt: new Date() }).where(eq(schema.projects.id, args.projectId));
      ctx.invalidateQueries(); return { id: r!.id };
    },
  }),
  listVisits: defineAction({
    description: "تقارير المعاينة لمشروع.",
    request: z.object({ projectId: z.number() }),
    response: z.object({ visits: z.array(z.object({ id: z.number(), technicianName: z.string(), findings: z.string(), recommendation: z.string(), created_at: z.string() })) }),
    async handler(ctx, args) {
      const db = ctx.db;
      const rows = await db.select().from(schema.visits).where(eq(schema.visits.projectId, args.projectId)).orderBy(desc(schema.visits.id));
      return { visits: rows.map(r => ({ id: r.id, technicianName: r.technicianName, findings: r.findings, recommendation: r.recommendation, created_at: fmtDate(r.createdAt) })) };
    },
  }),

  // ---- Quotations ----
  listQuotations: defineAction({
    description: "قائمة عروض الأسعار مع بنودها.",
    request: z.object({}),
    response: z.object({ quotations: z.array(z.object({ id: z.number(), number: z.string(), projectId: z.number().nullable(), clientName: z.string(), title: z.string(), subtotal: z.number(), vatAmount: z.number(), total: z.number(), status: z.string(), revision: z.string(), hasMaintenance: z.number(), maintenanceAmount: z.number(), notes: z.string(), gmReason: z.string(), created_at: z.string(), items: z.array(z.object({ description: z.string(), qty: z.number(), unitPrice: z.number(), total: z.number() })) })) }),
    async handler(ctx) {
      const db = ctx.db;
      const rows = await db.select().from(schema.quotations).orderBy(desc(schema.quotations.id));
      const items = await db.select().from(schema.quotationItems);
      return { quotations: rows.map(r => ({ id: r.id, number: r.number, projectId: r.projectId, clientName: r.clientName, title: r.title, subtotal: r.subtotal, vatAmount: r.vatAmount, total: r.total, status: r.status, revision: r.revision, hasMaintenance: r.hasMaintenance, maintenanceAmount: r.maintenanceAmount, notes: r.notes, gmReason: r.gmReason, created_at: fmtDate(r.createdAt), items: items.filter(i => i.quotationId === r.id).map(i => ({ description: i.description, qty: i.qty, unitPrice: i.unitPrice, total: i.total })) })) };
    },
  }),
  createQuotation: defineAction({
    description: "إنشاء عرض سعر ببنود وضريبة 15% وترقيم تلقائي.",
    request: z.object({ projectId: z.number().nullable().default(null), clientName: z.string().trim().min(1).max(120), title: z.string().max(160).default(""), notes: z.string().max(1000).default(""), hasMaintenance: z.boolean().default(false), maintenanceAmount: z.number().min(0).default(0), items: z.array(z.object({ description: z.string().trim().min(1).max(300), qty: z.number().positive(), unitPrice: z.number().min(0) })).min(1).max(100) }),
    response: z.object({ id: z.number(), number: z.string(), total: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const stRows = await db.select().from(schema.settings).where(eq(schema.settings.key, "vat_rate"));
      const vatRate = Number(stRows[0]?.value ?? "15") || 15;
      const subtotal = args.items.reduce((s, i) => s + i.qty * i.unitPrice, 0) + (args.hasMaintenance ? args.maintenanceAmount : 0);
      const vatAmount = Math.round(subtotal * vatRate) / 100;
      const total = Math.round((subtotal + vatAmount) * 100) / 100;
      const count = await db.select({ c: sql<number>`count(*)` }).from(schema.quotations);
      const num = `Q-${String(Number(count[0]?.c ?? 0) + 1).padStart(4, "0")}`;
      const [q] = await db.insert(schema.quotations).values({ number: num, projectId: args.projectId, clientName: args.clientName, title: args.title, subtotal: Math.round(subtotal * 100) / 100, vatRate, vatAmount, total, status: "draft", hasMaintenance: args.hasMaintenance ? 1 : 0, maintenanceAmount: args.maintenanceAmount, notes: args.notes }).returning({ id: schema.quotations.id });
      for (const it of args.items) await db.insert(schema.quotationItems).values({ quotationId: q!.id, description: it.description, qty: it.qty, unitPrice: it.unitPrice, total: Math.round(it.qty * it.unitPrice * 100) / 100 });
      if (args.projectId) await db.update(schema.projects).set({ stage: "quoted", updatedAt: new Date() }).where(eq(schema.projects.id, args.projectId));
      ctx.invalidateQueries(); return { id: q!.id, number: num, total };
    },
  }),
  setQuotationStatus: defineAction({
    description: "تغيير حالة عرض السعر: قبول/رفض العميل أو اعتماد/رفض المدير العام مع إنشاء صرف المواد والإشعارات عند الاعتماد.",
    request: z.object({ id: z.number(), status: z.enum(["sent", "client_accepted", "client_rejected", "gm_approved", "gm_rejected"]), reason: z.string().max(500).default("") }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [q] = await db.select().from(schema.quotations).where(eq(schema.quotations.id, args.id));
      if (!q) return { ok: false, message: "عرض السعر غير موجود" };
      await db.update(schema.quotations).set({ status: args.status, gmReason: args.status === "gm_rejected" ? args.reason : q.gmReason }).where(eq(schema.quotations.id, args.id));
      if (q.projectId) {
        const stageMap: Record<string, string> = { client_accepted: "client_accepted", gm_approved: "gm_approved", client_rejected: "rejected", gm_rejected: "manager_review" };
        const st = stageMap[args.status]; if (st) await db.update(schema.projects).set({ stage: st as any, updatedAt: new Date() }).where(eq(schema.projects.id, q.projectId));
      }
      if (args.status === "gm_approved") {
        const items = await db.select().from(schema.quotationItems).where(eq(schema.quotationItems.quotationId, args.id));
        const existing = await db.select().from(schema.materialIssues).where(eq(schema.materialIssues.quotationId, args.id));
        if (existing.length === 0) for (const it of items) await db.insert(schema.materialIssues).values({ projectId: q.projectId, quotationId: q.id, itemName: it.description, orderedQty: it.qty, issuedQty: 0, returnedQty: 0 });
        await db.insert(schema.notifications).values({ title: "اعتماد المدير العام", body: `اعتمد المدير العام عرض ${q.number} — على أمين المستودع صرف المواد وعلى الحسابات المتابعة`, targetRole: "storekeeper", projectId: q.projectId });
        await db.insert(schema.notifications).values({ title: "عرض معتمد — للسكرتارية", body: `عرض ${q.number} للعميل ${q.clientName} اعتُمد — جهّز العقد إن وُجد`, targetRole: "secretariat", projectId: q.projectId });
      }
      ctx.invalidateQueries(); return { ok: true, message: "تم تحديث الحالة" };
    },
  }),

  // ---- Materials ----
  listMaterials: defineAction({
    description: "قائمة صرف المواد ومرتجعاتها.",
    request: z.object({}),
    response: z.object({ issues: z.array(z.object({ id: z.number(), projectId: z.number().nullable(), quotationId: z.number().nullable(), itemName: z.string(), orderedQty: z.number(), issuedQty: z.number(), returnedQty: z.number() })), returns: z.array(z.object({ id: z.number(), clientName: z.string(), itemName: z.string(), qty: z.number(), unitPrice: z.number(), total: z.number(), notes: z.string(), created_at: z.string() })) }),
    async handler(ctx) {
      const db = ctx.db;
      const issues = await db.select().from(schema.materialIssues).orderBy(desc(schema.materialIssues.id));
      const rets = await db.select().from(schema.materialReturns).orderBy(desc(schema.materialReturns.id));
      return { issues: issues.map(r => ({ id: r.id, projectId: r.projectId, quotationId: r.quotationId, itemName: r.itemName, orderedQty: r.orderedQty, issuedQty: r.issuedQty, returnedQty: r.returnedQty })), returns: rets.map(r => ({ id: r.id, clientName: r.clientName, itemName: r.itemName, qty: r.qty, unitPrice: r.unitPrice, total: r.total, notes: r.notes, created_at: fmtDate(r.createdAt) })) };
    },
  }),
  issueMaterial: defineAction({
    description: "صرف كمية من مادة لمشروع.",
    request: z.object({ id: z.number(), qty: z.number().positive() }),
    response: z.object({ ok: z.boolean(), message: z.string(), completed: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [row] = await db.select().from(schema.materialIssues).where(eq(schema.materialIssues.id, args.id));
      if (!row) return { ok: false, message: "البند غير موجود", completed: false };
      const newIssued = Math.min(row.orderedQty, row.issuedQty + args.qty);
      await db.update(schema.materialIssues).set({ issuedQty: newIssued }).where(eq(schema.materialIssues.id, args.id));
      let completed = false;
      if (row.projectId) {
        const all = await db.select().from(schema.materialIssues).where(eq(schema.materialIssues.projectId, row.projectId));
        if (all.every(m => (m.id === row.id ? newIssued : m.issuedQty) + m.returnedQty >= m.orderedQty) && all.length > 0) { completed = true; await db.update(schema.projects).set({ stage: "materials_done", updatedAt: new Date() }).where(eq(schema.projects.id, row.projectId)); }
      }
      ctx.invalidateQueries(); return { ok: true, message: completed ? "اكتمل صرف كل المواد — أصبح المشروع جاهزًا للفوترة وتسجيل الدين" : "تم الصرف", completed };
    },
  }),
  createReturn: defineAction({
    description: "تسجيل مرتجع مواد يُخصم من حساب العميل.",
    request: z.object({ projectId: z.number().nullable().default(null), clientName: z.string().max(120).default(""), itemName: z.string().trim().min(1).max(200), qty: z.number().positive(), unitPrice: z.number().min(0), notes: z.string().max(500).default("") }),
    response: z.object({ id: z.number(), total: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const total = Math.round(args.qty * args.unitPrice * 100) / 100;
      const [r] = await db.insert(schema.materialReturns).values({ projectId: args.projectId, clientName: args.clientName, itemName: args.itemName, qty: args.qty, unitPrice: args.unitPrice, total, notes: args.notes }).returning({ id: schema.materialReturns.id });
      // journal: reduce client debt
      await db.insert(schema.journal).values({ dateStr: todayStr(), description: `مرتجع مواد — ${args.itemName} — ${args.clientName}`, accountCode: "41101001", accountName: "إيرادات المبيعات والمشاريع", debit: total, credit: 0, projectId: args.projectId, refType: "return" });
      await db.insert(schema.journal).values({ dateStr: todayStr(), description: `مرتجع مواد — ${args.itemName} — ${args.clientName}`, accountCode: "12301", accountName: "العملاء", debit: 0, credit: total, projectId: args.projectId, refType: "return" });
      ctx.invalidateQueries(); return { id: r!.id, total };
    },
  }),

  // ---- Invoices & payments ----
  listInvoices: defineAction({
    description: "قائمة الفواتير والسندات.",
    request: z.object({}),
    response: z.object({ invoices: z.array(z.object({ id: z.number(), number: z.string(), projectId: z.number().nullable(), clientName: z.string(), subtotal: z.number(), vatAmount: z.number(), total: z.number(), paid: z.number(), status: z.string(), created_at: z.string() })), payments: z.array(z.object({ id: z.number(), clientName: z.string(), amount: z.number(), kind: z.string(), method: z.string(), notes: z.string(), dateStr: z.string() })) }),
    async handler(ctx) {
      const db = ctx.db;
      const invs = await db.select().from(schema.invoices).orderBy(desc(schema.invoices.id));
      const pays = await db.select().from(schema.payments).orderBy(desc(schema.payments.id));
      return { invoices: invs.map(r => ({ id: r.id, number: r.number, projectId: r.projectId, clientName: r.clientName, subtotal: r.subtotal, vatAmount: r.vatAmount, total: r.total, paid: r.paid, status: r.status, created_at: fmtDate(r.createdAt) })), payments: pays.map(r => ({ id: r.id, clientName: r.clientName, amount: r.amount, kind: r.kind, method: r.method, notes: r.notes, dateStr: r.dateStr })) };
    },
  }),
  createInvoice: defineAction({
    description: "إصدار فاتورة من عرض سعر معتمد مع الترحيل المحاسبي التلقائي.",
    request: z.object({ quotationId: z.number() }),
    response: z.object({ ok: z.boolean(), message: z.string(), number: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [q] = await db.select().from(schema.quotations).where(eq(schema.quotations.id, args.quotationId));
      if (!q) return { ok: false, message: "عرض السعر غير موجود", number: "" };
      if (q.status !== "gm_approved") return { ok: false, message: "لا تُصدر الفاتورة إلا بعد اعتماد المدير العام واكتمال صرف المواد", number: "" };
      const count = await db.select({ c: sql<number>`count(*)` }).from(schema.invoices);
      const num = `INV-${String(Number(count[0]?.c ?? 0) + 1).padStart(4, "0")}`;
      await db.insert(schema.invoices).values({ number: num, projectId: q.projectId, quotationId: q.id, clientName: q.clientName, subtotal: q.subtotal, vatAmount: q.vatAmount, total: q.total, paid: 0, status: "unpaid" });
      await db.update(schema.quotations).set({ status: "invoiced" }).where(eq(schema.quotations.id, q.id));
      if (q.projectId) await db.update(schema.projects).set({ stage: "invoiced", updatedAt: new Date() }).where(eq(schema.projects.id, q.projectId));
      const d = todayStr();
      await db.insert(schema.journal).values({ dateStr: d, description: `فاتورة ${num} — ${q.clientName}`, accountCode: "12301", accountName: "العملاء", debit: q.total, credit: 0, projectId: q.projectId, refType: "invoice" });
      await db.insert(schema.journal).values({ dateStr: d, description: `فاتورة ${num} — ${q.clientName}`, accountCode: "41101001", accountName: "إيرادات المبيعات والمشاريع", debit: 0, credit: q.subtotal, projectId: q.projectId, refType: "invoice" });
      await db.insert(schema.journal).values({ dateStr: d, description: `ضريبة فاتورة ${num}`, accountCode: "22106001", accountName: "ضريبة القيمة المضافة المستحقة", debit: 0, credit: q.vatAmount, projectId: q.projectId, refType: "invoice" });
      if (q.hasMaintenance === 1 && q.maintenanceAmount > 0) {
        const cCount = await db.select({ c: sql<number>`count(*)` }).from(schema.contracts);
        await db.insert(schema.contracts).values({ number: `REP01-MNT-${String(Number(cCount[0]?.c ?? 0) + 1).padStart(4, "0")}`, projectId: q.projectId, clientName: q.clientName, title: "عقد صيانة", amount: q.maintenanceAmount, startDate: d, endDate: "", status: "active" });
      }
      ctx.invalidateQueries(); return { ok: true, message: `صدرت الفاتورة ${num} ورُحّلت محاسبيًا`, number: num };
    },
  }),
  recordPayment: defineAction({
    description: "تسجيل دفعة مقدمة أو تحصيل أو مصروف مع الترحيل.",
    request: z.object({ invoiceId: z.number().nullable().default(null), projectId: z.number().nullable().default(null), clientName: z.string().max(120).default(""), amount: z.number().positive(), kind: z.enum(["advance", "collection", "expense"]).default("collection"), method: z.string().max(40).default("تحويل بنكي"), notes: z.string().max(500).default("") }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [r] = await db.insert(schema.payments).values({ invoiceId: args.invoiceId, projectId: args.projectId, clientName: args.clientName, amount: args.amount, kind: args.kind, method: args.method, notes: args.notes, dateStr: todayStr() }).returning({ id: schema.payments.id });
      if (args.invoiceId) {
        const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, args.invoiceId));
        if (inv) { const paid = Math.round((inv.paid + args.amount) * 100) / 100; await db.update(schema.invoices).set({ paid, status: paid >= inv.total ? "paid" : "partial" }).where(eq(schema.invoices.id, inv.id)); }
      }
      const d = todayStr();
      if (args.kind === "expense") {
        await db.insert(schema.journal).values({ dateStr: d, description: args.notes || "سند صرف", accountCode: "31301", accountName: "مصروفات تشغيلية", debit: args.amount, credit: 0, projectId: args.projectId, refType: "payment" });
        await db.insert(schema.journal).values({ dateStr: d, description: args.notes || "سند صرف", accountCode: "12201001", accountName: "البنك", debit: 0, credit: args.amount, projectId: args.projectId, refType: "payment" });
      } else {
        await db.insert(schema.journal).values({ dateStr: d, description: `سند قبض — ${args.clientName}`, accountCode: "12201001", accountName: "البنك", debit: args.amount, credit: 0, projectId: args.projectId, refType: "payment" });
        await db.insert(schema.journal).values({ dateStr: d, description: `سند قبض — ${args.clientName}`, accountCode: "12301", accountName: "العملاء", debit: 0, credit: args.amount, projectId: args.projectId, refType: "payment" });
      }
      ctx.invalidateQueries(); return { id: r!.id };
    },
  }),

  // ---- Contracts ----
  listContracts: defineAction({
    description: "قائمة العقود.",
    request: z.object({}),
    response: z.object({ contracts: z.array(z.object({ id: z.number(), number: z.string(), clientName: z.string(), title: z.string(), amount: z.number(), startDate: z.string(), endDate: z.string(), status: z.string() })) }),
    async handler(ctx) {
      const db = ctx.db;
      const rows = await db.select().from(schema.contracts).orderBy(desc(schema.contracts.id));
      return { contracts: rows.map(r => ({ id: r.id, number: r.number, clientName: r.clientName, title: r.title, amount: r.amount, startDate: r.startDate, endDate: r.endDate, status: r.status })) };
    },
  }),

  // ---- Accounts ----
  getAccounts: defineAction({
    description: "دليل الحسابات وميزان المراجعة وكشوف العملاء.",
    request: z.object({}),
    response: z.object({
      accounts: z.array(z.object({ code: z.string(), name: z.string(), type: z.string(), debit: z.number(), credit: z.number(), balance: z.number() })),
      journal: z.array(z.object({ id: z.number(), dateStr: z.string(), description: z.string(), accountCode: z.string(), accountName: z.string(), debit: z.number(), credit: z.number() })),
      totalDebit: z.number(), totalCredit: z.number(),
      clientBalances: z.array(z.object({ clientName: z.string(), invoiced: z.number(), paid: z.number(), returns: z.number(), balance: z.number() })),
    }),
    async handler(ctx) {
      await ensureSeed(ctx);
      const db = ctx.db;
      const accs = await db.select().from(schema.accounts).orderBy(asc(schema.accounts.code));
      const j = await db.select().from(schema.journal).orderBy(desc(schema.journal.id));
      const accounts = accs.map(a => { const rows = j.filter(x => x.accountCode === a.code); const debit = rows.reduce((s, x) => s + x.debit, 0); const credit = rows.reduce((s, x) => s + x.credit, 0); return { code: a.code, name: a.name, type: a.type, debit: Math.round(debit * 100) / 100, credit: Math.round(credit * 100) / 100, balance: Math.round((debit - credit) * 100) / 100 }; });
      const invs = await db.select().from(schema.invoices); const pays = await db.select().from(schema.payments); const rets = await db.select().from(schema.materialReturns);
      const names = [...new Set([...invs.map(i => i.clientName), ...rets.map(r => r.clientName)].filter(Boolean))];
      const clientBalances = names.map(n => { const invoiced = invs.filter(i => i.clientName === n).reduce((s, i) => s + i.total, 0); const paid = pays.filter(p => p.clientName === n && p.kind !== "expense").reduce((s, p) => s + p.amount, 0); const returns = rets.filter(r => r.clientName === n).reduce((s, r) => s + r.total, 0); return { clientName: n, invoiced: Math.round(invoiced * 100) / 100, paid: Math.round(paid * 100) / 100, returns: Math.round(returns * 100) / 100, balance: Math.round((invoiced - paid - returns) * 100) / 100 }; });
      return { accounts, journal: j.slice(0, 200).map(r => ({ id: r.id, dateStr: r.dateStr, description: r.description, accountCode: r.accountCode, accountName: r.accountName, debit: r.debit, credit: r.credit })), totalDebit: Math.round(j.reduce((s, x) => s + x.debit, 0) * 100) / 100, totalCredit: Math.round(j.reduce((s, x) => s + x.credit, 0) * 100) / 100, clientBalances };
    },
  }),
  addJournal: defineAction({
    description: "قيد يومية يدوي متوازن (مدين/دائن).",
    request: z.object({ description: z.string().trim().min(1).max(300), debitCode: z.string().min(1).max(20), creditCode: z.string().min(1).max(20), amount: z.number().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const accs = await db.select().from(schema.accounts);
      const dn = accs.find(a => a.code === args.debitCode)?.name ?? args.debitCode;
      const cn = accs.find(a => a.code === args.creditCode)?.name ?? args.creditCode;
      const d = todayStr();
      await db.insert(schema.journal).values({ dateStr: d, description: args.description, accountCode: args.debitCode, accountName: dn, debit: args.amount, credit: 0, refType: "manual" });
      await db.insert(schema.journal).values({ dateStr: d, description: args.description, accountCode: args.creditCode, accountName: cn, debit: 0, credit: args.amount, refType: "manual" });
      ctx.invalidateQueries(); return { ok: true };
    },
  }),

  // ---- Users / settings / notifications ----
  listUsers: defineAction({
    description: "قائمة المستخدمين والأدوار.",
    request: z.object({}),
    response: z.object({ users: z.array(z.object({ id: z.number(), username: z.string(), name: z.string(), role: z.string(), phone: z.string(), active: z.number() })) }),
    async handler(ctx) {
      await ensureSeed(ctx);
      const db = ctx.db;
      const rows = await db.select().from(schema.users).orderBy(asc(schema.users.id));
      return { users: rows.map(r => ({ id: r.id, username: r.username, name: r.name, role: r.role, phone: r.phone, active: r.active })) };
    },
  }),
  saveUser: defineAction({
    description: "إضافة أو تعديل مستخدم (حساب 1 محمي).",
    request: z.object({ id: z.number().nullable().default(null), username: z.string().trim().min(1).max(40), password: z.string().max(100).default(""), name: z.string().trim().min(1).max(100), role: z.enum(["admin", "gm", "projects_manager", "technician", "accounts", "storekeeper", "secretariat"]), phone: z.string().max(30).default(""), active: z.boolean().default(true) }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      if (args.id) {
        const [old] = await db.select().from(schema.users).where(eq(schema.users.id, args.id));
        if (old?.username === "1" && (args.username !== "1" || args.role !== "admin")) return { ok: false, message: "حساب مدير النظام (1) محمي: لا يُغيَّر اسمه أو دوره" };
        const securityChanged = !!args.password || !old || old.role !== args.role || old.username !== args.username || old.active !== (args.active ? 1 : 0);
        const patch: Record<string, unknown> = { username: args.username, name: args.name, role: args.role, phone: args.phone, active: args.active ? 1 : 0 };
        if (args.password) patch.passwordHash = hashPassword(args.password);
        if (securityChanged) patch.rev = (old?.rev ?? 1) + 1;
        await db.update(schema.users).set(patch as any).where(eq(schema.users.id, args.id));
      } else {
        if (!args.password) return { ok: false, message: "كلمة المرور مطلوبة للمستخدم الجديد" };
        const dup = await db.select().from(schema.users).where(eq(schema.users.username, args.username));
        if (dup.length > 0) return { ok: false, message: "اسم المستخدم موجود مسبقًا — الأرقام لا تتكرر" };
        await db.insert(schema.users).values({ username: args.username, passwordHash: hashPassword(args.password), name: args.name, role: args.role, phone: args.phone, active: args.active ? 1 : 0 });
      }
      ctx.invalidateQueries(); return { ok: true, message: "تم الحفظ" };
    },
  }),
  deleteUser: defineAction({
    description: "حذف مستخدم (حساب 1 محمي من الحذف).",
    request: z.object({ id: z.number() }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [u] = await db.select().from(schema.users).where(eq(schema.users.id, args.id));
      if (!u) return { ok: false, message: "غير موجود" };
      if (u.username === "1") return { ok: false, message: "حساب مدير النظام محمي ولا يُحذف" };
      await db.delete(schema.users).where(eq(schema.users.id, args.id));
      ctx.invalidateQueries(); return { ok: true, message: "تم الحذف" };
    },
  }),
  listNotifications: defineAction({
    description: "الإشعارات حسب الدور.",
    request: z.object({}),
    response: z.object({ notifications: z.array(z.object({ id: z.number(), title: z.string(), body: z.string(), targetRole: z.string(), created_at: z.string() })) }),
    async handler(ctx) {
      const db = ctx.db;
      const rows = await db.select().from(schema.notifications).orderBy(desc(schema.notifications.id)).limit(100);
      return { notifications: rows.map(r => ({ id: r.id, title: r.title, body: r.body, targetRole: r.targetRole, created_at: fmtDate(r.createdAt) })) };
    },
  }),
  updateSettings: defineAction({
    description: "حفظ إعدادات الشركة والنظام.",
    request: z.object({ values: z.record(z.string(), z.string()) }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db;
      for (const [key, value] of Object.entries(args.values)) {
        const [ex] = await db.select().from(schema.settings).where(eq(schema.settings.key, key));
        if (ex) await db.update(schema.settings).set({ value }).where(eq(schema.settings.key, key)); else await db.insert(schema.settings).values({ key, value });
      }
      ctx.invalidateQueries(); return { ok: true };
    },
  }),
  resetSystem: defineAction({
    description: "تصفير النظام بكود التهيئة: حذف كل البيانات التشغيلية مع إبقاء مدير النظام.",
    request: z.object({ code: z.string().min(1).max(20) }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db;
      const [st] = await db.select().from(schema.settings).where(eq(schema.settings.key, "setup_code"));
      if ((st?.value ?? "1805") !== args.code) return { ok: false, message: "كود التهيئة غير صحيح" };
      await db.delete(schema.projects); await db.delete(schema.clients); await db.delete(schema.quotations); await db.delete(schema.quotationItems);
      await db.delete(schema.materialIssues); await db.delete(schema.materialReturns); await db.delete(schema.invoices); await db.delete(schema.payments);
      await db.delete(schema.contracts); await db.delete(schema.journal); await db.delete(schema.visits); await db.delete(schema.notifications);
      ctx.invalidateQueries(); return { ok: true, message: "تم تصفير النظام" };
    },
  }),
};
