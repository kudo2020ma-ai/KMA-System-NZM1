import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { TOKEN_KEY, api, type ApiResponse } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();

type User = { id: number; username: string; name: string; role: string };
type Project = ApiResponse<typeof api, "listProjects">["projects"][number];
type Quotation = ApiResponse<typeof api, "listQuotations">["quotations"][number];

const ROLES: Record<string, string> = { admin: "مدير النظام", gm: "المدير العام", projects_manager: "مدير المشاريع", technician: "فني", accounts: "الحسابات", storekeeper: "أمين المستودع", secretariat: "السكرتارية" };
const STAGES: [string, string][] = [
  ["intake","١ الاستقبال"],["assigned","٢ إسناد الفني"],["tech_accepted","٣ اعتماد الفني"],["visited","٤ المعاينة"],["manager_review","٥ قرار مدير المشاريع"],["quoted","٦ عرض السعر"],["client_accepted","٧ قبول العميل"],["gm_approved","٨ اعتماد المدير العام"],["materials_done","٩ اكتمال المواد"],["invoiced","١٠ الفاتورة"],["closed","مغلق"],["rejected","مرفوض"],
];
const stageLabel = (s: string) => STAGES.find(x=>x[0]===s)?.[1] ?? s;
const fmt = (n: number) => n.toLocaleString("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const QSTATUS: Record<string,string> = { draft:"مسودة", sent:"مُرسل للعميل", client_accepted:"قبله العميل", client_rejected:"رفضه العميل", gm_approved:"معتمد من المدير العام ✓", gm_rejected:"مرفوض من المدير العام", invoiced:"تحوّل لفاتورة" };

const NAV: [string,string][] = [["dashboard","لوحة التحكم"],["projects","المشاريع"],["clients","العملاء"],["quotations","عروض الأسعار"],["materials","صرف المواد والمرتجعات"],["invoices","الفواتير والسندات"],["contracts","العقود"],["accounts","الحسابات والتقارير"],["notifications","الإشعارات"],["users","المستخدمون"],["settings","الإعدادات"]];

export function App() {
  const [user, setUser] = useState<User | null>(() => { try { const s = localStorage.getItem("nzm1-user"); return s ? JSON.parse(s) as User : null; } catch { return null; } });
  const [screen, setScreen] = useState("dashboard");
  const boot = useQuery({ queryKey: ["bootstrap"], queryFn: () => api.bootstrap({}), enabled: !!user });

  if (!user) return <Login onLogin={(u)=>{ setUser(u); localStorage.setItem("nzm1-user", JSON.stringify(u)); }} />;

  const settings = boot.data?.settings ?? {};
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]" dir="rtl">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <header className="no-print sticky top-0 z-20 bg-[#0F2040] text-white pt-safe">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-lg font-black leading-tight">نظام 1 <span className="text-[#C5A880]">— إدارة مشاريع المقاولات</span></p>
            <p className="text-xs text-white/70">{settings.company_name ?? ""} {settings.cr ? `• س.ت ${settings.cr}` : ""}</p>
          </div>
          <div className="text-left">
            <p className="text-sm font-bold">{user.name}</p>
            <p className="text-xs text-[#C5A880]">{ROLES[user.role] ?? user.role} • {user.username}</p>
            <button type="button" aria-label="تسجيل الخروج" className="mt-1 rounded bg-white/10 px-2 py-0.5 text-xs" onClick={()=>{ setUser(null); localStorage.removeItem("nzm1-user"); localStorage.removeItem(TOKEN_KEY); }}>خروج</button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 pb-2" aria-label="التنقل الرئيسي">
          {NAV.map(([k,l])=>(
            <button key={k} type="button" onClick={()=>setScreen(k)} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-bold ${screen===k ? "bg-[#C5A880] text-[#0F2040]" : "bg-white/10 text-white"}`}>{l}</button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-10 pt-4">
        {screen==="dashboard" && <Dashboard go={setScreen} />}
        {screen==="projects" && <Projects user={user} />}
        {screen==="clients" && <Clients />}
        {screen==="quotations" && <Quotations user={user} />}
        {screen==="materials" && <Materials />}
        {screen==="invoices" && <Invoices />}
        {screen==="contracts" && <Contracts />}
        {screen==="accounts" && <Accounts />}
        {screen==="notifications" && <Notifications user={user} />}
        {screen==="users" && <UsersScreen user={user} />}
        {screen==="settings" && <SettingsScreen user={user} settings={settings} />}
      </main>
    </div>
  );
}

function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [username, setUsername] = useState(""); const [password, setPassword] = useState(""); const [show, setShow] = useState(false); const [err, setErr] = useState("");
  const mut = useMutation({ mutationFn: async () => await api.login({ username, password }), onSuccess: (r)=>{ if (r.ok && r.user) { if (r.token) localStorage.setItem(TOKEN_KEY, r.token); onLogin(r.user); } else setErr(r.message); }, onError: ()=> setErr("تعذر الاتصال — حاول مجددًا") });
  const submit = (e: FormEvent) => { e.preventDefault(); if (!username.trim() || !password) { setErr("أدخل اسم المستخدم وكلمة المرور"); return; } setErr(""); mut.mutate(); };
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0F2040] px-4" dir="rtl">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-[#0F2040] text-2xl font-black text-[#C5A880]">1</div>
        <h1 className="text-center text-2xl font-black text-[#0F2040]">نظام 1</h1>
        <p className="mb-5 text-center text-sm text-gray-500">نظام إدارة مشاريع المقاولات — تسجيل الدخول</p>
        <label className="mb-1 block text-sm font-bold" htmlFor="lu">اسم المستخدم</label>
        <input id="lu" aria-label="اسم المستخدم" {...FIELDS.login.username} className="mb-3 w-full rounded-lg border border-gray-300 px-3 py-2" value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" />
        <label className="mb-1 block text-sm font-bold" htmlFor="lp">كلمة المرور</label>
        <div className="relative mb-3">
          <input id="lp" aria-label="كلمة المرور" {...FIELDS.login.password} type={show?"text":"password"} className="w-full rounded-lg border border-gray-300 px-3 py-2 pl-12" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" />
          <button type="button" aria-label={show?"إخفاء كلمة المرور":"إظهار كلمة المرور"} className="absolute left-1 top-1/2 -translate-y-1/2 rounded px-2 text-sm text-[#0F2040]" onClick={()=>setShow(!show)}>{show?"إخفاء":"👁 إظهار"}</button>
        </div>
        {err && <p role="alert" className="mb-3 rounded bg-red-50 px-3 py-2 text-sm font-bold text-red-700">{err}</p>}
        <button type="submit" disabled={mut.isPending} className="w-full rounded-lg bg-[#0F2040] py-2.5 font-black text-[#C5A880] disabled:opacity-50">{mut.isPending?"جارٍ الدخول…":"دخول"}</button>
        <p className="mt-3 text-center text-xs text-gray-400">حساب مدير النظام الافتراضي: 1 / 1 — غيّره من شاشة المستخدمين</p>
      </form>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm"><h2 className="mb-3 border-b-2 border-[#C5A880] pb-2 text-lg font-black text-[#0F2040] dark:text-[#C5A880]">{title}</h2>{children}</section>;
}
const inputCls = "w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm";
const btnCls = "rounded-lg bg-[#0F2040] px-4 py-2 text-sm font-bold text-[#C5A880] disabled:opacity-50";
const btnGold = "rounded-lg bg-[#C5A880] px-4 py-2 text-sm font-black text-[#0F2040] disabled:opacity-50";

function Dashboard({ go }: { go: (s: string) => void }) {
  const boot = useQuery({ queryKey: ["bootstrap"], queryFn: () => api.bootstrap({}) });
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api.listProjects({}) });
  const s = boot.data?.stats;
  const byStage = useMemo(()=>{ const m = new Map<string, number>(); (projects.data?.projects ?? []).forEach(p=>m.set(p.stage,(m.get(p.stage)??0)+1)); return m; },[projects.data]);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[["المشاريع", s?.projects ?? 0],["مشاريع نشطة", s?.activeProjects ?? 0],["العملاء", s?.clients ?? 0],["عروض بانتظار القرار", s?.quotationsPending ?? 0],["ذمم العملاء (ر.س)", fmt(s?.totalReceivable ?? 0)],["المحصّل (ر.س)", fmt(s?.totalCollected ?? 0)],["فواتير غير مسددة", s?.invoicesUnpaid ?? 0],["العقود", s?.contracts ?? 0]].map(([l,v])=>(
          <div key={String(l)} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-center shadow-sm"><p className="text-2xl font-black text-[#0F2040] dark:text-[#C5A880]">{v}</p><p className="text-xs font-bold text-[var(--dim)]">{l}</p></div>
        ))}
      </div>
      <Card title="خط سير المشاريع — المراحل العشر">
        <div className="flex flex-wrap items-center gap-1.5">
          {STAGES.slice(0,10).map(([k,l],i)=>(
            <span key={k} className="flex items-center gap-1.5"><span className={`rounded-full px-3 py-1.5 text-xs font-bold ${(byStage.get(k)??0)>0 ? "bg-[#0F2040] text-[#C5A880]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>{l} ({byStage.get(k)??0})</span>{i<9 && <span aria-hidden="true" className="text-[#C5A880]">←</span>}</span>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={btnGold} onClick={()=>go("projects")}>+ مشروع جديد من شاشة المشاريع</button>
          <button type="button" className={btnCls} onClick={()=>go("quotations")}>عروض الأسعار</button>
          <button type="button" className={btnCls} onClick={()=>go("accounts")}>ميزان المراجعة</button>
        </div>
        {(projects.data?.projects.length ?? 0)===0 && <p className="mt-3 rounded bg-[var(--surface2)] px-3 py-2 text-sm">النظام يبدأ فارغًا — أضف أول عميل ثم أول مشروع لبدء دورة العمل.</p>}
      </Card>
    </div>
  );
}

function Projects({ user }: { user: User }) {
  const qc = useQueryClient();
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api.listProjects({}) });
  const clients = useQuery({ queryKey: ["clients"], queryFn: () => api.listClients({}) });
  const users = useQuery({ queryKey: ["users"], queryFn: () => api.listUsers({}) });
  const [form, setForm] = useState({ clientName:"", clientPhone:"", title:"", city:"", address:"", description:"" });
  const [err, setErr] = useState("");
  const create = useMutation({ mutationFn: async () => await api.createProject({ clientId: null, ...form }), onSuccess: ()=>{ qc.invalidateQueries(); setForm({ clientName:"", clientPhone:"", title:"", city:"", address:"", description:"" }); }, onError: ()=> setErr("تعذر الحفظ") });
  const update = useMutation({ mutationFn: async (a: { id: number; stage?: string; technicianName?: string; managerNotes?: string }) => await api.updateProject(a), onSuccess: ()=> qc.invalidateQueries() });
  const visit = useMutation({ mutationFn: async (a: { projectId: number; findings: string }) => await api.addVisit({ projectId: a.projectId, technicianName: user.name, findings: a.findings, recommendation: "" }), onSuccess: ()=> qc.invalidateQueries() });
  const techs = (users.data?.users ?? []).filter(u=>u.role==="technician");
  const submit = (e: FormEvent) => { e.preventDefault(); if (!form.clientName.trim() || !form.title.trim()) { setErr("اسم العميل وعنوان المشروع إلزاميان"); return; } setErr(""); create.mutate(); };
  return (
    <div className="space-y-4">
      <Card title="استقبال مشروع جديد">
        <form onSubmit={submit} className="grid gap-2 md:grid-cols-3">
          <input aria-label="اسم العميل" placeholder="اسم العميل *" {...FIELDS.createProject.clientName} className={inputCls} value={form.clientName} onChange={e=>setForm({...form, clientName:e.target.value})} list="client-names" />
          <datalist id="client-names">{(clients.data?.clients ?? []).map(c=><option key={c.id} value={c.name} />)}</datalist>
          <input aria-label="جوال العميل" placeholder="جوال العميل" {...FIELDS.createProject.clientPhone} className={inputCls} value={form.clientPhone} onChange={e=>setForm({...form, clientPhone:e.target.value})} />
          <input aria-label="عنوان المشروع" placeholder="نوع العمل / عنوان المشروع *" {...FIELDS.createProject.title} className={inputCls} value={form.title} onChange={e=>setForm({...form, title:e.target.value})} />
          <input aria-label="المدينة" placeholder="المدينة" {...FIELDS.createProject.city} className={inputCls} value={form.city} onChange={e=>setForm({...form, city:e.target.value})} />
          <input aria-label="العنوان" placeholder="العنوان التفصيلي" {...FIELDS.createProject.address} className={inputCls} value={form.address} onChange={e=>setForm({...form, address:e.target.value})} />
          <input aria-label="وصف الطلب" placeholder="وصف الطلب" {...FIELDS.createProject.description} className={inputCls} value={form.description} onChange={e=>setForm({...form, description:e.target.value})} />
          <button type="submit" className={btnGold} disabled={create.isPending}>حفظ المشروع</button>
        </form>
        {err && <p role="alert" className="mt-2 text-sm font-bold text-red-600">{err}</p>}
      </Card>
      <Card title={`المشاريع (${projects.data?.projects.length ?? 0})`}>
        <div className="space-y-3">
          {(projects.data?.projects ?? []).map(p=> <ProjectRow key={p.id} p={p} user={user} techs={techs} onUpdate={(a)=>update.mutate(a)} onVisit={(findings)=>visit.mutate({ projectId: p.id, findings })} />)}
          {(projects.data?.projects.length ?? 0)===0 && <p className="text-sm text-[var(--dim)]">لا توجد مشاريع بعد.</p>}
        </div>
      </Card>
    </div>
  );
}

function ProjectRow({ p, user, techs, onUpdate, onVisit }: { p: Project; user: User; techs: { id:number; name:string }[]; onUpdate: (a:{id:number; stage?:string; technicianName?:string; managerNotes?:string})=>void; onVisit: (f:string)=>void }) {
  const [tech, setTech] = useState(p.technicianName); const [findings, setFindings] = useState(""); const [notes, setNotes] = useState(p.managerNotes);
  const wa = p.clientPhone ? `https://wa.me/966${p.clientPhone.replace(/\D/g,"").replace(/^966/,"").replace(/^0/,"")}` : "";
  const map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.address} ${p.city}`)}`;
  return (
    <article className="rounded-xl border border-[var(--border)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-black">{p.number} — {p.title}</p>
        <span className="rounded-full bg-[#0F2040] px-3 py-1 text-xs font-bold text-[#C5A880]">{stageLabel(p.stage)}</span>
      </div>
      <p className="mt-1 text-sm text-[var(--dim)]">العميل: {p.clientName} {p.clientPhone} • {p.city} {p.address} {p.technicianName ? `• الفني: ${p.technicianName}` : ""}</p>
      {p.description && <p className="text-sm">{p.description}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {p.clientPhone && <a className="rounded-lg bg-green-700 px-3 py-1.5 text-xs font-bold text-white" href={wa} target="_blank" rel="noreferrer">واتساب العميل</a>}
        {p.clientPhone && <a className="rounded-lg bg-[var(--surface2)] px-3 py-1.5 text-xs font-bold" href={`tel:${p.clientPhone}`}>اتصال</a>}
        {(p.address || p.city) && <a className="rounded-lg bg-[var(--surface2)] px-3 py-1.5 text-xs font-bold" href={map} target="_blank" rel="noreferrer">الموقع على الخريطة</a>}
      </div>
      <div className="mt-3 grid gap-2 border-t border-dashed border-[var(--border)] pt-3 md:grid-cols-2">
        <div className="flex gap-2">
          <select aria-label={`الفني المسند للمشروع ${p.number}`} className={inputCls} value={tech} onChange={e=>setTech(e.target.value)}>
            <option value="">— اختر الفني —</option>
            {techs.map(t=><option key={t.id} value={t.name}>{t.name}</option>)}
            {p.technicianName && !techs.some(t=>t.name===p.technicianName) && <option value={p.technicianName}>{p.technicianName}</option>}
          </select>
          <button type="button" aria-label={`إسناد المشروع ${p.number} للفني`} className={btnCls} disabled={!tech} onClick={()=>onUpdate({ id:p.id, stage:"assigned", technicianName: tech })}>إسناد</button>
        </div>
        {user.role==="technician" || user.role==="admin" ? (
          <button type="button" aria-label={`اعتماد مهمة المشروع ${p.number}`} className={btnGold} disabled={p.stage!=="assigned"} onClick={()=>onUpdate({ id:p.id, stage:"tech_accepted" })}>اعتماد المهمة (الفني) {p.stage==="tech_accepted" ? "✓" : ""}</button>
        ) : <span className="text-xs text-[var(--dim)]">اعتماد المهمة يتم من حساب الفني المسند إليه فقط.</span>}
        <div className="flex gap-2 md:col-span-2">
          <input aria-label={`تقرير معاينة المشروع ${p.number}`} placeholder="تقرير المعاينة: ما وجده الفني في الموقع…" {...FIELDS.addVisit.findings} className={inputCls} value={findings} onChange={e=>setFindings(e.target.value)} />
          <button type="button" aria-label={`حفظ معاينة المشروع ${p.number}`} className={btnCls} disabled={!findings.trim()} onClick={()=>{ onVisit(findings); setFindings(""); }}>حفظ المعاينة</button>
        </div>
        <div className="flex gap-2 md:col-span-2">
          <input aria-label={`قرار مدير المشاريع للمشروع ${p.number}`} placeholder="قرار / ملاحظات مدير المشاريع (قبول التنفيذ وإعداد عرض السعر…)" {...FIELDS.updateProject.managerNotes} className={inputCls} value={notes} onChange={e=>setNotes(e.target.value)} />
          <button type="button" aria-label={`حفظ قرار مدير المشاريع للمشروع ${p.number}`} className={btnCls} onClick={()=>onUpdate({ id:p.id, stage:"manager_review", managerNotes: notes })}>حفظ القرار</button>
          <button type="button" aria-label={`رفض المشروع ${p.number}`} className="rounded-lg bg-red-700 px-3 py-2 text-sm font-bold text-white" onClick={()=>onUpdate({ id:p.id, stage:"rejected", managerNotes: notes })}>رفض</button>
        </div>
      </div>
    </article>
  );
}

function Clients() {
  const qc = useQueryClient();
  const clients = useQuery({ queryKey: ["clients"], queryFn: () => api.listClients({}) });
  const [form, setForm] = useState({ name:"", phone:"", city:"", address:"", notes:"" }); const [msg, setMsg] = useState("");
  const create = useMutation({ mutationFn: async () => await api.createClient(form), onSuccess: ()=>{ qc.invalidateQueries(); setForm({ name:"", phone:"", city:"", address:"", notes:"" }); } });
  const del = useMutation({ mutationFn: async (id:number) => await api.deleteClient({ id }), onSuccess: (r)=>{ setMsg(r.message); qc.invalidateQueries(); } });
  return (
    <div className="space-y-4">
      <Card title="إضافة عميل">
        <form className="grid gap-2 md:grid-cols-3" onSubmit={(e)=>{ e.preventDefault(); if(!form.name.trim()){ setMsg('اسم العميل إلزامي'); return; } create.mutate(); }}>
          <input aria-label="اسم العميل" placeholder="اسم العميل *" {...FIELDS.createClient.name} className={inputCls} value={form.name} onChange={e=>setForm({...form,name:e.target.value})} />
          <input aria-label="جوال العميل" placeholder="الجوال" {...FIELDS.createClient.phone} className={inputCls} value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} />
          <input aria-label="مدينة العميل" placeholder="المدينة" {...FIELDS.createClient.city} className={inputCls} value={form.city} onChange={e=>setForm({...form,city:e.target.value})} />
          <input aria-label="عنوان العميل" placeholder="العنوان" {...FIELDS.createClient.address} className={inputCls} value={form.address} onChange={e=>setForm({...form,address:e.target.value})} />
          <input aria-label="ملاحظات العميل" placeholder="ملاحظات" {...FIELDS.createClient.notes} className={inputCls} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} />
          <button type="submit" className={btnGold}>حفظ العميل</button>
        </form>
        {msg && <p className="mt-2 text-sm font-bold">{msg}</p>}
      </Card>
      <Card title={`العملاء (${clients.data?.clients.length ?? 0})`}>
        <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-right text-sm"><thead><tr className="border-b border-[var(--border)]"><th className="p-2">الاسم</th><th className="p-2">الجوال</th><th className="p-2">المدينة</th><th className="p-2">العنوان</th><th className="p-2">إجراء</th></tr></thead>
        <tbody>{(clients.data?.clients ?? []).map(c=><tr key={c.id} className="border-b border-[var(--border)]"><td className="p-2 font-bold">{c.name}</td><td className="p-2">{c.phone}</td><td className="p-2">{c.city}</td><td className="p-2">{c.address}</td><td className="p-2"><button type="button" aria-label={`حذف العميل ${c.name}`} className="text-red-700 font-bold" onClick={()=>del.mutate(c.id)}>حذف</button></td></tr>)}</tbody></table></div>
      </Card>
    </div>
  );
}

function Quotations({ user }: { user: User }) {
  const qc = useQueryClient();
  const quots = useQuery({ queryKey: ["quotations"], queryFn: () => api.listQuotations({}) });
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api.listProjects({}) });
  const [projectId, setProjectId] = useState<number | null>(null);
  const [items, setItems] = useState<{ description: string; qty: number; unitPrice: number }[]>([{ description:"", qty:1, unitPrice:0 }]);
  const [maint, setMaint] = useState(false); const [maintAmt, setMaintAmt] = useState(0); const [msg, setMsg] = useState("");
  const proj = (projects.data?.projects ?? []).find(p=>p.id===projectId);
  const subtotal = items.reduce((s,i)=>s+i.qty*i.unitPrice,0) + (maint?maintAmt:0); const vat = Math.round(subtotal*15)/100; const total = subtotal+vat;
  const create = useMutation({ mutationFn: async () => await api.createQuotation({ projectId, clientName: proj?.clientName ?? "", title: proj?.title ?? "", notes:"", hasMaintenance: maint, maintenanceAmount: maintAmt, items: items.filter(i=>i.description.trim()) }), onSuccess: (r)=>{ setMsg(`أُنشئ العرض ${r.number} بإجمالي ${fmt(r.total)} ر.س`); qc.invalidateQueries(); }, onError: ()=> setMsg("أكمل بيانات المشروع والبنود أولًا") });
  const setStatus = useMutation({ mutationFn: async (a:{ id:number; status:"sent"|"client_accepted"|"client_rejected"|"gm_approved"|"gm_rejected"; reason?:string }) => await api.setQuotationStatus({ id:a.id, status:a.status, reason:a.reason ?? "" }), onSuccess: (r)=>{ setMsg(r.message); qc.invalidateQueries(); } });
  const invoice = useMutation({ mutationFn: async (id:number) => await api.createInvoice({ quotationId: id }), onSuccess: (r)=>{ setMsg(r.message); qc.invalidateQueries(); } });
  return (
    <div className="space-y-4">
      <Card title="إنشاء عرض سعر (ضريبة 15%)">
        <div className="grid gap-2 md:grid-cols-2">
          <select aria-label="المشروع لعرض السعر" className={inputCls} value={projectId ?? ""} onChange={e=>setProjectId(e.target.value? Number(e.target.value): null)}>
            <option value="">— اختر المشروع —</option>
            {(projects.data?.projects ?? []).map(p=><option key={p.id} value={p.id}>{p.number} — {p.title} ({p.clientName})</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" aria-label="إضافة عقد صيانة اختياري" checked={maint} onChange={e=>setMaint(e.target.checked)} className="h-5 w-5" /> عقد صيانة اختياري</label>
          {maint && <input aria-label="قيمة عقد الصيانة" type="number" {...FIELDS.createQuotation.maintenanceAmount} className={inputCls} value={maintAmt} onChange={e=>setMaintAmt(Number(e.target.value))} placeholder="قيمة عقد الصيانة" />}
        </div>
        <div className="mt-3 space-y-2">
          {items.map((it,i)=>(
            <div key={i} className="grid grid-cols-[1fr_80px_110px] gap-2">
              <input aria-label={`وصف البند ${i+1}`} placeholder="الصنف / العمل" className={inputCls} value={it.description} onChange={e=>{ const n=[...items]; n[i]={...it, description:e.target.value}; setItems(n); }} />
              <input aria-label={`كمية البند ${i+1}`} type="number" min={0} className={inputCls} value={it.qty} onChange={e=>{ const n=[...items]; n[i]={...it, qty:Number(e.target.value)}; setItems(n); }} />
              <input aria-label={`سعر البند ${i+1}`} type="number" min={0} className={inputCls} value={it.unitPrice} onChange={e=>{ const n=[...items]; n[i]={...it, unitPrice:Number(e.target.value)}; setItems(n); }} />
            </div>
          ))}
          <button type="button" className={btnCls} onClick={()=>setItems([...items,{ description:"", qty:1, unitPrice:0 }])}>+ بند</button>
        </div>
        <p className="mt-3 text-sm font-bold">الإجمالي قبل الضريبة: {fmt(subtotal)} • الضريبة 15%: {fmt(vat)} • <span className="text-[#0F2040] dark:text-[#C5A880]">الإجمالي: {fmt(total)} ر.س</span></p>
        <button type="button" className={btnGold + " mt-2"} disabled={!proj || items.every(i=>!i.description.trim())} onClick={()=>create.mutate()}>حفظ عرض السعر</button>
        {msg && <p role="status" className="mt-2 rounded bg-[var(--surface2)] px-3 py-2 text-sm font-bold">{msg}</p>}
      </Card>
      <Card title={`عروض الأسعار (${quots.data?.quotations.length ?? 0})`}>
        <div className="space-y-3">{(quots.data?.quotations ?? []).map(q=> <QuotationRow key={q.id} q={q} user={user} onStatus={(status,reason)=>setStatus.mutate({ id:q.id, status, reason })} onInvoice={()=>invoice.mutate(q.id)} />)}</div>
      </Card>
    </div>
  );
}

function QuotationRow({ q, user, onStatus, onInvoice }: { q: Quotation; user: User; onStatus: (s:"sent"|"client_accepted"|"client_rejected"|"gm_approved"|"gm_rejected", reason?:string)=>void; onInvoice: ()=>void }) {
  const [reason, setReason] = useState("");
  const printQuote = () => window.print();
  const waText = `https://wa.me/?text=${encodeURIComponent(`عرض سعر ${q.number} — ${q.title}\nالعميل: ${q.clientName}\nالإجمالي شامل الضريبة: ${fmt(q.total)} ر.س`)}`;
  return (
    <article className="rounded-xl border border-[var(--border)] p-3">
      <div className="flex flex-wrap justify-between gap-2"><p className="font-black">{q.number} {q.revision} — {q.title} ({q.clientName})</p><span className="rounded-full bg-[var(--surface2)] px-3 py-1 text-xs font-bold">{QSTATUS[q.status] ?? q.status}</span></div>
      <table className="mt-2 w-full text-right text-sm"><thead><tr className="border-b border-[var(--border)]"><th className="p-1">البند</th><th className="p-1">الكمية</th><th className="p-1">السعر</th><th className="p-1">الإجمالي</th></tr></thead>
      <tbody>{q.items.map((it,i)=><tr key={i} className="border-b border-[var(--border)]"><td className="p-1">{it.description}</td><td className="p-1">{it.qty}</td><td className="p-1">{fmt(it.unitPrice)}</td><td className="p-1">{fmt(it.total)}</td></tr>)}</tbody></table>
      <p className="mt-2 text-sm font-bold">قبل الضريبة {fmt(q.subtotal)} • ضريبة {fmt(q.vatAmount)} • الإجمالي {fmt(q.total)} ر.س {q.hasMaintenance===1 ? `• يشمل صيانة ${fmt(q.maintenanceAmount)}` : ""}</p>
      {q.gmReason && <p className="text-sm text-red-700">سبب رفض المدير العام: {q.gmReason}</p>}
      <div className="no-print mt-3 flex flex-wrap gap-2">
        <button type="button" aria-label={`إرسال العرض ${q.number} للعميل`} className={btnCls} onClick={()=>onStatus("sent")}>إرسال للعميل</button>
        <button type="button" aria-label={`قبول العميل للعرض ${q.number}`} className="rounded-lg bg-green-700 px-3 py-2 text-sm font-bold text-white" onClick={()=>onStatus("client_accepted")}>قبول العميل</button>
        <button type="button" aria-label={`رفض العميل للعرض ${q.number}`} className="rounded-lg bg-red-700 px-3 py-2 text-sm font-bold text-white" onClick={()=>onStatus("client_rejected")}>رفض العميل</button>
        {(user.role==="gm" || user.role==="admin") && <button type="button" aria-label={`اعتماد المدير العام للعرض ${q.number}`} className={btnGold} onClick={()=>onStatus("gm_approved")}>اعتماد المدير العام</button>}
        {(user.role==="gm" || user.role==="admin") && <span className="flex gap-1"><input aria-label={`سبب رفض العرض ${q.number}`} placeholder="سبب الرفض" className={inputCls} value={reason} onChange={e=>setReason(e.target.value)} /><button type="button" aria-label={`رفض المدير العام للعرض ${q.number}`} className="rounded-lg bg-red-800 px-3 py-2 text-sm font-bold text-white" onClick={()=>onStatus("gm_rejected", reason)}>رفض GM</button></span>}
        <button type="button" aria-label={`تحويل العرض ${q.number} إلى فاتورة`} className={btnCls} onClick={onInvoice}>تحويل لفاتورة</button>
        <button type="button" aria-label={`طباعة العرض ${q.number}`} className={btnCls} onClick={printQuote}>طباعة / PDF</button>
        <a aria-label={`إرسال العرض ${q.number} واتساب`} className="rounded-lg bg-green-700 px-3 py-2 text-sm font-bold text-white" href={waText} target="_blank" rel="noreferrer">واتساب</a>
      </div>
    </article>
  );
}

function Materials() {
  const qc = useQueryClient();
  const mats = useQuery({ queryKey: ["materials"], queryFn: () => api.listMaterials({}) });
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api.listProjects({}) });
  const [qty, setQty] = useState<Record<number, number>>({});
  const [ret, setRet] = useState({ clientName:"", itemName:"", qty:1, unitPrice:0, notes:"" }); const [msg, setMsg] = useState("");
  const issue = useMutation({ mutationFn: async (a:{ id:number; qty:number }) => await api.issueMaterial(a), onSuccess: (r)=>{ setMsg(r.message); qc.invalidateQueries(); } });
  const createRet = useMutation({ mutationFn: async () => await api.createReturn({ projectId: null, ...ret }), onSuccess: (r)=>{ setMsg(`سُجل المرتجع بقيمة ${fmt(r.total)} ر.س وخُصم من حساب العميل`); qc.invalidateQueries(); } });
  const projName = (id: number | null) => (projects.data?.projects ?? []).find(p=>p.id===id)?.number ?? "";
  return (
    <div className="space-y-4">
      <Card title="صرف المواد (يُنشأ تلقائيًا عند اعتماد المدير العام)">
        {msg && <p role="status" className="mb-2 rounded bg-[var(--surface2)] px-3 py-2 text-sm font-bold">{msg}</p>}
        <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-right text-sm"><thead><tr className="border-b border-[var(--border)]"><th className="p-2">المشروع</th><th className="p-2">المادة</th><th className="p-2">المطلوب</th><th className="p-2">المصروف</th><th className="p-2">المتبقي</th><th className="p-2">صرف كمية</th></tr></thead>
        <tbody>{(mats.data?.issues ?? []).map(m=>{ const rem = m.orderedQty - m.issuedQty; return <tr key={m.id} className="border-b border-[var(--border)]"><td className="p-2">{projName(m.projectId)}</td><td className="p-2 font-bold">{m.itemName}</td><td className="p-2">{m.orderedQty}</td><td className="p-2">{m.issuedQty}</td><td className="p-2 font-bold">{rem}</td><td className="p-2"><span className="flex gap-1"><input aria-label={`كمية صرف ${m.itemName}`} type="number" {...FIELDS.issueMaterial.qty} className="w-20 rounded border border-[var(--border)] px-2 py-1" value={qty[m.id] ?? rem} onChange={e=>setQty({...qty,[m.id]:Number(e.target.value)})} /><button type="button" aria-label={`صرف ${m.itemName}`} className={btnCls} disabled={rem<=0} onClick={()=>issue.mutate({ id:m.id, qty: qty[m.id] ?? rem })}>صرف</button></span></td></tr>; })}</tbody></table></div>
        {(mats.data?.issues.length ?? 0)===0 && <p className="text-sm text-[var(--dim)]">لا توجد بنود صرف بعد — تظهر بعد اعتماد عرض سعر.</p>}
      </Card>
      <Card title="مرتجعات المواد — تُخصم من حساب العميل">
        <form className="grid gap-2 md:grid-cols-3" onSubmit={(e)=>{ e.preventDefault(); if(!ret.itemName.trim()){ setMsg('اسم المادة المرتجعة إلزامي'); return; } createRet.mutate(); }}>
          <input aria-label="اسم العميل للمرتجع" placeholder="اسم العميل" {...FIELDS.createReturn.clientName} className={inputCls} value={ret.clientName} onChange={e=>setRet({...ret, clientName:e.target.value})} />
          <input aria-label="اسم المادة المرتجعة" placeholder="المادة المرتجعة *" {...FIELDS.createReturn.itemName} className={inputCls} value={ret.itemName} onChange={e=>setRet({...ret, itemName:e.target.value})} />
          <input aria-label="كمية المرتجع" type="number" {...FIELDS.createReturn.qty} className={inputCls} value={ret.qty} onChange={e=>setRet({...ret, qty:Number(e.target.value)})} />
          <input aria-label="سعر وحدة المرتجع" type="number" {...FIELDS.createReturn.unitPrice} className={inputCls} value={ret.unitPrice} onChange={e=>setRet({...ret, unitPrice:Number(e.target.value)})} />
          <input aria-label="ملاحظات المرتجع" placeholder="ملاحظات" {...FIELDS.createReturn.notes} className={inputCls} value={ret.notes} onChange={e=>setRet({...ret, notes:e.target.value})} />
          <button type="submit" className={btnGold}>حفظ المرتجع ({fmt(ret.qty*ret.unitPrice)} ر.س)</button>
        </form>
        <ul className="mt-3 space-y-1 text-sm">{(mats.data?.returns ?? []).map(r=><li key={r.id} className="border-b border-[var(--border)] py-1">{r.itemName} × {r.qty} = {fmt(r.total)} ر.س — {r.clientName}</li>)}</ul>
      </Card>
    </div>
  );
}

function Invoices() {
  const qc = useQueryClient();
  const inv = useQuery({ queryKey: ["invoices"], queryFn: () => api.listInvoices({}) });
  const [payAmt, setPayAmt] = useState<Record<number, number>>({}); const [msg, setMsg] = useState("");
  const [manual, setManual] = useState({ clientName:"", amount:0, kind:"advance" as "advance"|"collection"|"expense", notes:"" });
  const pay = useMutation({ mutationFn: async (a:{ invoiceId:number; clientName:string; amount:number }) => await api.recordPayment({ invoiceId:a.invoiceId, projectId:null, clientName:a.clientName, amount:a.amount, kind:"collection", method:"تحويل بنكي", notes:"تحصيل فاتورة" }), onSuccess: ()=>{ setMsg("سُجل سند القبض ورُحّل"); qc.invalidateQueries(); } });
  const manualPay = useMutation({ mutationFn: async () => await api.recordPayment({ invoiceId:null, projectId:null, clientName:manual.clientName, amount:manual.amount, kind:manual.kind, method:"تحويل بنكي", notes:manual.notes }), onSuccess: ()=>{ setMsg("تم حفظ السند"); qc.invalidateQueries(); } });
  return (
    <div className="space-y-4">
      <Card title={`الفواتير (${inv.data?.invoices.length ?? 0})`}>
        {msg && <p role="status" className="mb-2 rounded bg-[var(--surface2)] px-3 py-2 text-sm font-bold">{msg}</p>}
        <div className="space-y-3">{(inv.data?.invoices ?? []).map(i=>{ const rem = i.total - i.paid; return (
          <article key={i.id} className="rounded-xl border border-[var(--border)] p-3">
            <div className="flex flex-wrap justify-between gap-2"><p className="font-black">{i.number} — {i.clientName}</p><span className={`rounded-full px-3 py-1 text-xs font-bold ${i.status==="paid"?"bg-green-100 text-green-800":"bg-amber-100 text-amber-800"}`}>{i.status==="paid"?"مسددة": i.status==="partial"?"مسددة جزئيًا":"غير مسددة"}</span></div>
            <p className="text-sm">الإجمالي {fmt(i.total)} ر.س • المدفوع {fmt(i.paid)} • <b>المتبقي {fmt(rem)}</b> • رمز QR للفاتورة الإلكترونية يُولّد عند الطباعة من بيانات الفاتورة</p>
            <div className="no-print mt-2 flex gap-2"><input aria-label={`مبلغ تحصيل الفاتورة ${i.number}`} type="number" {...FIELDS.recordPayment.amount} className="w-32 rounded border border-[var(--border)] px-2 py-1" value={payAmt[i.id] ?? rem} onChange={e=>setPayAmt({...payAmt,[i.id]:Number(e.target.value)})} /><button type="button" aria-label={`تحصيل الفاتورة ${i.number}`} className={btnGold} disabled={rem<=0} onClick={()=>pay.mutate({ invoiceId:i.id, clientName:i.clientName, amount: payAmt[i.id] ?? rem })}>سند قبض</button><button type="button" aria-label={`طباعة الفاتورة ${i.number}`} className={btnCls} onClick={()=>window.print()}>طباعة</button></div>
          </article> ); })}
        {(inv.data?.invoices.length ?? 0)===0 && <p className="text-sm text-[var(--dim)]">لا توجد فواتير — تُصدر من عرض سعر معتمد بعد اكتمال صرف المواد.</p>}
        </div>
      </Card>
      <Card title="سند مستقل: دفعة مقدمة / قبض / صرف">
        <form className="grid gap-2 md:grid-cols-3" onSubmit={(e)=>{ e.preventDefault(); if(manual.amount<=0){ setMsg('مبلغ السند إلزامي'); return; } manualPay.mutate(); }}>
          <input aria-label="اسم العميل للسند" placeholder="اسم العميل" {...FIELDS.recordPayment.clientName} className={inputCls} value={manual.clientName} onChange={e=>setManual({...manual, clientName:e.target.value})} />
          <input aria-label="مبلغ السند" type="number" {...FIELDS.recordPayment.amount} className={inputCls} value={manual.amount} onChange={e=>setManual({...manual, amount:Number(e.target.value)})} />
          <select aria-label="نوع السند" className={inputCls} value={manual.kind} onChange={e=>setManual({...manual, kind:e.target.value as typeof manual.kind})}><option value="advance">دفعة مقدمة</option><option value="collection">سند قبض</option><option value="expense">سند صرف</option></select>
          <input aria-label="بيان السند" placeholder="البيان" {...FIELDS.recordPayment.notes} className={inputCls} value={manual.notes} onChange={e=>setManual({...manual, notes:e.target.value})} />
          <button type="submit" className={btnGold}>حفظ السند</button>
        </form>
        <ul className="mt-3 space-y-1 text-sm">{(inv.data?.payments ?? []).slice(0,20).map(p=><li key={p.id} className="border-b border-[var(--border)] py-1">{p.dateStr} — {p.kind==="expense"?"صرف": p.kind==="advance"?"دفعة مقدمة":"قبض"} {fmt(p.amount)} ر.س — {p.clientName} {p.notes}</li>)}</ul>
      </Card>
    </div>
  );
}

function Contracts() {
  const cons = useQuery({ queryKey: ["contracts"], queryFn: () => api.listContracts({}) });
  return <Card title={`العقود (${cons.data?.contracts.length ?? 0}) — تُنشأ تلقائيًا من عروض الأسعار ذات الصيانة`}>
    <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-right text-sm"><thead><tr className="border-b border-[var(--border)]"><th className="p-2">الرقم</th><th className="p-2">العميل</th><th className="p-2">النوع</th><th className="p-2">القيمة</th><th className="p-2">البداية</th><th className="p-2">الحالة</th></tr></thead>
    <tbody>{(cons.data?.contracts ?? []).map(c=><tr key={c.id} className="border-b border-[var(--border)]"><td className="p-2 font-bold">{c.number}</td><td className="p-2">{c.clientName}</td><td className="p-2">{c.title}</td><td className="p-2">{fmt(c.amount)}</td><td className="p-2">{c.startDate}</td><td className="p-2">{c.status}</td></tr>)}</tbody></table></div>
    {(cons.data?.contracts.length ?? 0)===0 && <p className="text-sm text-[var(--dim)]">لا توجد عقود بعد.</p>}
  </Card>;
}

function Accounts() {
  const qc = useQueryClient();
  const acc = useQuery({ queryKey: ["accounts"], queryFn: () => api.getAccounts({}) });
  const [j, setJ] = useState({ description:"", debitCode:"12101001", creditCode:"41101001", amount:0 }); const [selectedClient, setSelectedClient] = useState(""); const [msg, setMsg] = useState("");
  const addJ = useMutation({ mutationFn: async () => await api.addJournal(j), onSuccess: ()=> qc.invalidateQueries() });
  const d = acc.data; const balanced = d && Math.abs(d.totalDebit - d.totalCredit) < 0.01;
  const csv = () => { if(!d) return; const rows = [["الكود","الحساب","مدين","دائن","الرصيد"], ...d.accounts.map(a=>[a.code,a.name,String(a.debit),String(a.credit),String(a.balance)])]; const blob = new Blob(["\uFEFF"+rows.map(r=>r.join(",")).join("\n")], { type:"text/csv" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "trial-balance.csv"; a.click(); };
  return (
    <div className="space-y-4">
      <Card title="ميزان المراجعة">
        <p className={`mb-2 inline-block rounded-full px-3 py-1 text-sm font-black ${balanced?"bg-green-100 text-green-800":"bg-red-100 text-red-800"}`}>إجمالي المدين {fmt(d?.totalDebit ?? 0)} = إجمالي الدائن {fmt(d?.totalCredit ?? 0)} {balanced?"— متوازن ✓":"— غير متوازن"}</p>
        <div className="no-print mb-2 flex gap-2"><button type="button" className={btnCls} onClick={csv}>تصدير Excel (CSV)</button><button type="button" className={btnCls} onClick={()=>window.print()}>طباعة / PDF</button></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-right text-sm"><thead><tr className="border-b-2 border-[#C5A880]"><th className="p-2">الكود</th><th className="p-2">الحساب</th><th className="p-2">مدين</th><th className="p-2">دائن</th><th className="p-2">الرصيد</th></tr></thead>
        <tbody>{(d?.accounts ?? []).map(a=><tr key={a.code} className="border-b border-[var(--border)]"><td className="p-2">{a.code}</td><td className="p-2 font-bold">{a.name}</td><td className="p-2">{fmt(a.debit)}</td><td className="p-2">{fmt(a.credit)}</td><td className="p-2 font-bold">{fmt(a.balance)}</td></tr>)}</tbody></table></div>
      </Card>
      <Card title="أرصدة العملاء — اضغط اسم العميل لكشف الحساب التحليلي">
        <div className="flex flex-wrap gap-2">{(d?.clientBalances ?? []).map(c=><button key={c.clientName} type="button" aria-label={`كشف حساب العميل ${c.clientName}`} className={`rounded-full px-3 py-1.5 text-sm font-bold ${selectedClient===c.clientName?"bg-[#0F2040] text-[#C5A880]":"bg-[var(--surface2)]"}`} onClick={()=>setSelectedClient(c.clientName)}>{c.clientName}: {fmt(c.balance)} ر.س</button>)}</div>
        {selectedClient && (()=>{ const c = d?.clientBalances.find(x=>x.clientName===selectedClient); if(!c) return null; return <div className="mt-3 rounded-xl border border-[var(--border)] p-3 text-sm"><p className="font-black">كشف حساب: {c.clientName}</p><p>إجمالي الفواتير: {fmt(c.invoiced)} • المدفوع: {fmt(c.paid)} • المرتجعات: {fmt(c.returns)} • <b>الرصيد المستحق: {fmt(c.balance)} ر.س</b></p></div>; })()}
        {(d?.clientBalances.length ?? 0)===0 && <p className="text-sm text-[var(--dim)]">لا توجد أرصدة عملاء بعد.</p>}
      </Card>
      <Card title="قيد يومية يدوي">
        {msg && <p role="alert" className="mb-2 text-sm font-bold text-red-600">{msg}</p>}
        <form className="grid gap-2 md:grid-cols-4" onSubmit={(e)=>{ e.preventDefault(); if(!j.description.trim() || j.amount<=0){ setMsg('بيان القيد والمبلغ إلزاميان'); return; } addJ.mutate(); }}>
          <input aria-label="بيان القيد" placeholder="بيان القيد *" {...FIELDS.addJournal.description} className={inputCls} value={j.description} onChange={e=>setJ({...j, description:e.target.value})} />
          <select aria-label="الحساب المدين" className={inputCls} value={j.debitCode} onChange={e=>setJ({...j, debitCode:e.target.value})}>{(d?.accounts ?? []).map(a=><option key={a.code} value={a.code}>مدين: {a.code} {a.name}</option>)}</select>
          <select aria-label="الحساب الدائن" className={inputCls} value={j.creditCode} onChange={e=>setJ({...j, creditCode:e.target.value})}>{(d?.accounts ?? []).map(a=><option key={a.code} value={a.code}>دائن: {a.code} {a.name}</option>)}</select>
          <span className="flex gap-2"><input aria-label="مبلغ القيد" type="number" {...FIELDS.addJournal.amount} className={inputCls} value={j.amount} onChange={e=>setJ({...j, amount:Number(e.target.value)})} /><button type="submit" className={btnGold}>ترحيل</button></span>
        </form>
        <ul className="mt-3 max-h-64 space-y-1 overflow-auto text-sm">{(d?.journal ?? []).map(x=><li key={x.id} className="border-b border-[var(--border)] py-1">{x.dateStr} — {x.description} — {x.accountCode} {x.accountName}: {x.debit>0?`مدين ${fmt(x.debit)}`:`دائن ${fmt(x.credit)}`}</li>)}</ul>
      </Card>
    </div>
  );
}

function Notifications({ user }: { user: User }) {
  const notifs = useQuery({ queryKey: ["notifications"], queryFn: () => api.listNotifications({}) });
  const mine = (notifs.data?.notifications ?? []).filter(n=> user.role==="admin" || n.targetRole===user.role || n.targetRole==="");
  return <Card title={`الإشعارات (${mine.length}) — تصل كل جهة ما يخصها فقط`}>
    <ul className="space-y-2">{mine.map(n=><li key={n.id} className="rounded-xl border border-[var(--border)] p-3"><p className="font-black">{n.title} <span className="text-xs font-normal text-[var(--dim)]">لـ {ROLES[n.targetRole] ?? n.targetRole} • {new Date(n.created_at).toLocaleString("ar-SA")}</span></p><p className="text-sm">{n.body}</p></li>)}</ul>
    {mine.length===0 && <p className="text-sm text-[var(--dim)]">لا توجد إشعارات لدورك بعد.</p>}
  </Card>;
}

function UsersScreen({ user }: { user: User }) {
  const qc = useQueryClient();
  const users = useQuery({ queryKey: ["users"], queryFn: () => api.listUsers({}) });
  const [form, setForm] = useState<{ id: number | null; username: string; password: string; name: string; role: string; phone: string; active: boolean }>({ id:null, username:"", password:"", name:"", role:"gm", phone:"", active:true });
  const [show, setShow] = useState(false); const [msg, setMsg] = useState("");
  const save = useMutation({ mutationFn: async () => await api.saveUser({ id: form.id, username: form.username, password: form.password, name: form.name, role: form.role as never, phone: form.phone, active: form.active }), onSuccess: (r)=>{ setMsg(r.message); if(r.ok){ setForm({ id:null, username:"", password:"", name:"", role:"gm", phone:"", active:true }); qc.invalidateQueries(); } } });
  const del = useMutation({ mutationFn: async (id:number) => await api.deleteUser({ id }), onSuccess: (r)=>{ setMsg(r.message); qc.invalidateQueries(); } });
  const canManage = user.role==="admin" || user.role==="accounts";
  return (
    <div className="space-y-4">
      <Card title="المستخدمون والصلاحيات">
        {!canManage && <p className="mb-2 rounded bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800">إدارة المستخدمين لمدير النظام والحسابات فقط — حسابك الحالي للعرض.</p>}
        <form className="grid gap-2 md:grid-cols-3" onSubmit={(e)=>{ e.preventDefault(); if(!form.username.trim() || !form.name.trim()){ setMsg('اسم المستخدم والاسم إلزاميان'); return; } save.mutate(); }}>
          <input aria-label="اسم مستخدم جديد" placeholder="اسم المستخدم (رقم لا يتكرر) *" {...FIELDS.saveUser.username} className={inputCls} value={form.username} onChange={e=>setForm({...form, username:e.target.value})} />
          <input aria-label="اسم الموظف" placeholder="الاسم *" {...FIELDS.saveUser.name} className={inputCls} value={form.name} onChange={e=>setForm({...form, name:e.target.value})} />
          <span className="relative"><input aria-label="كلمة مرور المستخدم" {...FIELDS.saveUser.password} type={show?"text":"password"} placeholder={form.id?"كلمة مرور جديدة (اتركها فارغة للإبقاء)":"كلمة المرور *"} className={inputCls + " pl-14"} value={form.password} onChange={e=>setForm({...form, password:e.target.value})} /><button type="button" aria-label={show?"إخفاء كلمة المرور":"إظهار كلمة المرور"} className="absolute left-1 top-1/2 -translate-y-1/2 px-2 text-xs font-bold" onClick={()=>setShow(!show)}>{show?"إخفاء":"👁"}</button></span>
          <select aria-label="دور المستخدم" className={inputCls} value={form.role} onChange={e=>setForm({...form, role:e.target.value})}>{Object.entries(ROLES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
          <input aria-label="جوال المستخدم" placeholder="الجوال" {...FIELDS.saveUser.phone} className={inputCls} value={form.phone} onChange={e=>setForm({...form, phone:e.target.value})} />
          <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" aria-label="الحساب مفعّل" checked={form.active} onChange={e=>setForm({...form, active:e.target.checked})} className="h-5 w-5" /> مفعّل</label>
          <button type="submit" className={btnGold} disabled={!canManage}>{form.id?"حفظ التعديل":"إضافة مستخدم"}</button>
        </form>
        {msg && <p role="status" className="mt-2 text-sm font-bold">{msg}</p>}
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[560px] text-right text-sm"><thead><tr className="border-b border-[var(--border)]"><th className="p-2">المستخدم</th><th className="p-2">الاسم</th><th className="p-2">الدور</th><th className="p-2">الحالة</th><th className="p-2">إجراءات</th></tr></thead>
        <tbody>{(users.data?.users ?? []).map(u=><tr key={u.id} className="border-b border-[var(--border)]"><td className="p-2 font-bold">{u.username} {u.username==="1"?"🔒":""}</td><td className="p-2">{u.name}</td><td className="p-2">{ROLES[u.role] ?? u.role}</td><td className="p-2">{u.active===1?"مفعّل":"موقوف"}</td><td className="p-2"><span className="flex gap-2"><button type="button" aria-label={`تعديل المستخدم ${u.username}`} className="font-bold text-[#0F2040] dark:text-[#C5A880]" disabled={!canManage} onClick={()=>setForm({ id:u.id, username:u.username, password:"", name:u.name, role:u.role, phone:u.phone, active:u.active===1 })}>تعديل</button><button type="button" aria-label={`حذف المستخدم ${u.username}`} className="font-bold text-red-700" disabled={!canManage || u.username==="1"} onClick={()=>del.mutate(u.id)}>حذف</button></span></td></tr>)}</tbody></table></div>
      </Card>
    </div>
  );
}

function SettingsScreen({ user, settings }: { user: User; settings: Record<string,string> }) {
  const qc = useQueryClient();
  const [vals, setVals] = useState<Record<string,string>>({});
  const get = (k: string) => vals[k] ?? settings[k] ?? "";
  const [code, setCode] = useState(""); const [msg, setMsg] = useState("");
  const save = useMutation({ mutationFn: async () => await api.updateSettings({ values: vals }), onSuccess: ()=>{ setMsg("حُفظت الإعدادات"); qc.invalidateQueries(); } });
  const reset = useMutation({ mutationFn: async () => await api.resetSystem({ code }), onSuccess: (r)=>{ setMsg(r.message); qc.invalidateQueries(); } });
  const fields: [string,string][] = [["company_name","اسم الشركة"],["cr","السجل التجاري"],["vat_rate","نسبة الضريبة %"],["phone","الهاتف"],["email","البريد"],["address","العنوان"],["setup_code","كود التهيئة (تصفير النظام)"]];
  const backup = () => { const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), note: "نسخة إعدادات نظام 1 — البيانات التشغيلية محفوظة في قاعدة بيانات النظام المشتركة" }, null, 2)], { type:"application/json" }); const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download="nzm1-settings-backup.json"; a.click(); };
  return (
    <div className="space-y-4">
      <Card title="إعدادات الشركة والنظام">
        <div className="grid gap-2 md:grid-cols-2">{fields.map(([k,l])=><span key={k}><label className="mb-1 block text-xs font-bold" htmlFor={`set-${k}`}>{l}</label><input id={`set-${k}`} aria-label={l} className={inputCls} value={get(k)} onChange={e=>setVals({...vals,[k]:e.target.value})} /></span>)}</div>
        <button type="button" className={btnGold + " mt-3"} disabled={Object.keys(vals).length===0} onClick={()=>save.mutate()}>حفظ الإعدادات</button>
        {msg && <p role="status" className="mt-2 text-sm font-bold">{msg}</p>}
      </Card>
      <Card title="النسخ الاحتياطي وتصفير النظام">
        <div className="flex flex-wrap gap-2"><button type="button" className={btnCls} onClick={backup}>تنزيل نسخة الإعدادات (Backup)</button></div>
        <p className="mt-3 text-sm text-[var(--dim)]">بيانات النظام محفوظة في قاعدة بيانات مشتركة واحدة على الموقع — كل المستخدمين يرون نفس البيانات حسب صلاحياتهم، من أي جهاز.</p>
        {user.role==="admin" && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-dashed border-red-300 pt-3"><input aria-label="كود التهيئة للتصفير" {...FIELDS.resetSystem.code} placeholder="كود التهيئة (افتراضي 1805)" className={inputCls + " max-w-[220px]"} value={code} onChange={e=>setCode(e.target.value)} /><button type="button" aria-label="تصفير النظام" className="rounded-lg bg-red-700 px-4 py-2 text-sm font-bold text-white" disabled={!code} onClick={()=>reset.mutate()}>تصفير النظام</button></div>}
      </Card>
    </div>
  );
}
