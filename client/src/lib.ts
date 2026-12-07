import { createContext, useCallback, useContext, useRef, useState } from "react";
import type { ApiResponse } from "./api";
import { api } from "./api";

export type SessionUser = ApiResponse<typeof api, "me">["user"];
export type Session = { token: string; user: SessionUser };

// إصدار النظام — يُعرض في الشريط الجانبي، ويُحدَّث مع كل تعديل على النظام.
export const APP_VERSION = "001.005";

export type ScreenKey =
  | "dashboard"
  | "projects"
  | "clients"
  | "reps"
  | "my_tasks"
  | "quotations"
  | "approval"
  | "disbursement"
  | "returns"
  | "contracts"
  | "visits"
  | "finance_approval"
  | "accounts"
  | "reports"
  | "items"
  | "audit"
  | "users"
  | "hr"
  | "notifications"
  | "settings";

export const PERMISSION_LABELS: Record<string, string> = {
  dashboard: "لوحة المتابعة",
  projects: "إدارة المشاريع",
  clients: "العملاء",
  reps: "المناديب",
  my_tasks: "مهامي",
  quotations: "عروض الأسعار",
  approval: "التعميد",
  disbursement: "صرف المواد",
  returns: "مرتجع المواد",
  contracts: "العقود",
  contract_template_edit: "تعديل قالب العقد",
  visits: "الزيارات الشهرية",
  visit_survey: "استبيان الزيارة",
  finance_approval: "الاعتماد المالي والمديونيات",
  accounts: "إدارة الحسابات",
  reports: "التقارير",
  items: "الأصناف",
  audit: "التقارير الرقابية",
  users: "المستخدمون",
  hr: "الموظفون والإجازات",
  notifications: "الإشعارات",
  settings: "الإعدادات",
};

export const ALL_PERMISSION_KEYS = Object.keys(PERMISSION_LABELS);

export const ROLE_LABELS: Record<string, string> = {
  admin: "مدير النظام",
  gm: "المدير العام",
  projects_manager: "مدير المشاريع",
  accounts: "إدارة الحسابات",
  storekeeper: "أمين المستودع",
  technician: "فني",
  hr: "الموارد البشرية",
  secretariat: "السكرتارية",
};

export const ROLE_DEFAULT_PERMISSIONS: Record<string, string[]> = {
  admin: [...ALL_PERMISSION_KEYS],
  gm: ["dashboard", "projects", "clients", "reps", "quotations", "approval", "finance_approval", "accounts", "reports", "notifications", "items", "visits"],
  projects_manager: ["dashboard", "projects", "clients", "reps", "my_tasks", "quotations", "notifications", "items", "visits"],
  accounts: ["dashboard", "clients", "reps", "disbursement", "returns", "finance_approval", "accounts", "reports", "notifications", "items", "users"],
  storekeeper: ["disbursement", "returns", "notifications", "items"],
  technician: ["my_tasks", "notifications", "visits"],
  hr: ["hr", "notifications"],
  secretariat: ["contracts", "notifications", "visits"],
};

export const PROJECT_STATUS: Record<string, { label: string; tone: string }> = {
  new: { label: "جديد", tone: "bg-slate-200 text-slate-800" },
  assigned: { label: "تم الإسناد", tone: "bg-sky-200 text-sky-900" },
  inspection_sent: { label: "معاينة بانتظار القرار", tone: "bg-amber-200 text-amber-900" },
  inspection_accepted: { label: "قُبلت المعاينة", tone: "bg-emerald-200 text-emerald-900" },
  inspection_rejected: { label: "رُفضت المعاينة", tone: "bg-red-200 text-red-900" },
  completed: { label: "مكتمل", tone: "bg-emerald-300 text-emerald-950" },
  cancelled: { label: "ملغي", tone: "bg-zinc-300 text-zinc-800" },
};

export const QUOTATION_KIND: Record<string, { label: string; tone: string }> = {
  assigned: { label: "عرض سعر مسند للفنيين", tone: "bg-sky-200 text-sky-900" },
  preliminary: { label: "عرض سعر مبدئي", tone: "bg-amber-200 text-amber-900" },
};

export const QUOTATION_STATUS: Record<string, { label: string; tone: string }> = {
  draft: { label: "مسودة", tone: "bg-slate-200 text-slate-800" },
  sent: { label: "مُرسل للعميل", tone: "bg-sky-200 text-sky-900" },
  client_accepted: { label: "معتمد من العميل", tone: "bg-teal-200 text-teal-900" },
  client_rejected: { label: "ملغي — رفضه العميل", tone: "bg-red-200 text-red-900" },
  gm_approved: { label: "معمّد من المدير العام", tone: "bg-indigo-200 text-indigo-900" },
  gm_rejected: { label: "رفض المدير العام التعميد", tone: "bg-red-300 text-red-950" },
  financially_approved: { label: "معتمد ماليًا — مديونية", tone: "bg-emerald-200 text-emerald-900" },
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  login: "تسجيل دخول",
  login_failed: "محاولة دخول فاشلة",
  logout: "تسجيل خروج",
  create_user: "إنشاء مستخدم",
  update_user: "تعديل مستخدم",
  delete_user: "حذف مستخدم",
  delete_user_denied: "محاولة حذف مستخدم مرفوضة",
  create_user_denied: "محاولة إنشاء مستخدم مرفوضة",
  update_user_denied: "محاولة تعديل مستخدم مرفوضة",
  create_client: "إنشاء عميل",
  update_client: "تعديل عميل",
  delete_client: "حذف عميل",
  delete_client_denied: "محاولة حذف عميل مرفوضة",
  create_branch: "إنشاء فرع عميل",
  update_branch: "تعديل فرع عميل",
  delete_branch: "حذف فرع عميل",
  delete_branch_denied: "محاولة حذف فرع مرتبط مرفوضة",
  quotation_convert_preliminary_to_assigned: "تحويل عرض سعر مبدئي إلى عرض سعر كامل",
  create_rep: "إنشاء مندوب",
  update_rep: "تعديل مندوب",
  delete_rep: "حذف مندوب",
  delete_rep_denied: "محاولة حذف مندوب مرفوضة",
  upload_template: "رفع قالب عقد",
  delete_template: "حذف قالب عقد",
  set_default_template: "تعيين قالب عقد افتراضي",
  create_project: "إنشاء مشروع",
  update_project: "تعديل مشروع",
  update_project_denied: "محاولة تعديل مشروع مقيّد مرفوضة",
  set_no_assignment_denied: "محاولة تبديل «عدم الإسناد» لمشروع مقيّد مرفوضة",
  assign_technicians_denied: "محاولة إسناد فنيين لمشروع مقيّد مرفوضة",
  delete_project: "حذف مشروع",
  assign_technicians: "إسناد فنيين",
  remove_assignment: "إزالة إسناد",
  accept_task: "اعتماد مهمة",
  upload_media: "رفع وسائط موقع",
  delete_media: "حذف وسائط موقع",
  submit_inspection: "إرسال معاينة",
  inspection_accepted: "قبول معاينة",
  inspection_rejected: "رفض معاينة",
  create_item: "إنشاء صنف",
  update_item: "تعديل صنف",
  delete_item: "حذف صنف",
  import_items: "استيراد أصناف",
  create_quotation: "إنشاء عرض سعر",
  quotation_revision: "إصدار مراجعة عرض سعر",
  create_journal: "قيد يومية يدوي",
  update_quotation: "تعديل عرض سعر",
  delete_quotation: "حذف عرض سعر",
  send_quotation: "إرسال عرض سعر",
  client_accepted: "قبول العميل للعرض",
  client_rejected: "رفض العميل للعرض",
  gm_approved: "تعميد المدير العام",
  gm_rejected: "رفض تعميد",
  disburse: "صرف مواد",
  material_return: "مرتجع مواد",
  create_contract: "إنشاء عقد",
  update_contract: "تحديث عقد",
  notify_secretariat: "إشعار السكرتارية بزيارة",
  notify_pm: "إشعار إدارة المشاريع بزيارة",
  assign_visit: "إسناد زيارة لفني",
  accept_visit: "اعتماد مهمة زيارة",
  reject_visit: "رفض مهمة زيارة",
  record_visit_notes: "تسجيل ملاحظات زيارة",
  create_quotation_from_visit: "إنشاء عرض سعر من زيارة",
  delete_visit: "حذف زيارة",
  delete_visit_denied: "محاولة حذف زيارة مرفوضة",
  update_contract_dates: "تعديل تواريخ عقد",
  financial_approval: "اعتماد مالي",
  record_payment: "تسجيل دفعة",
  delete_payment: "حذف دفعة",
  create_income: "تسجيل إيراد",
  create_expense: "تسجيل مصروف",
  delete_finance_entry: "حذف حركة مالية",
  create_employee: "إنشاء موظف",
  update_employee: "تعديل موظف",
  delete_employee: "حذف موظف",
  create_leave: "تسجيل إجازة",
  delete_leave: "حذف إجازة",
  update_settings: "حفظ إعدادات النظام",
  change_setup_code: "تغيير رمز التهيئة",
  setup_code_failed: "رمز تهيئة خاطئ",
  backup: "تنزيل نسخة احتياطية",
  restore: "استعادة نسخة احتياطية",
  system_reset: "تصفير النظام",
  reset_failed: "محاولة تصفير مرفوضة",
};

export function fmt(n: number): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("ar-SA-u-ca-gregory", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toLocaleDateString("ar-SA-u-ca-gregory", { year: "numeric", month: "2-digit", day: "2-digit" })} ${d.toLocaleTimeString("ar-SA-u-ca-gregory", { hour: "2-digit", minute: "2-digit" })}`;
}

/** Normalize a Saudi phone number to international format for wa.me links. */
export function normalizePhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `966${digits.slice(1)}`;
  else if (digits.startsWith("5") && digits.length === 9) digits = `966${digits}`;
  return digits;
}

export function waLink(phone: string, text: string): string {
  const p = normalizePhone(phone);
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}

// رسالة قفل المشروع المقيّد (v001.005 — د-20): نص واحد موحّد في الواجهة
// والخادم، حتى لا يرى المستخدم رسالتين مختلفتين لنفس المنع.
export const PROJECT_LOCKED_TEXT =
  "هذا المشروع مقيّد — صدر له عرض سعر، ولا يقبل أي تعديل في شاشة إدارة المشاريع. للتعديل على العرض راجع شاشة عروض الأسعار.";

export function downloadTextFile(filename: string, content: string, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function toCsv(rows: string[][]): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  return `\ufeff${rows.map((r) => r.map(esc).join(",")).join("\r\n")}`;
}

export function todayStr(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  return "حدث خطأ غير متوقع";
}

// ------------------------------------------------- permission-denial surfacing
// When the server rejects a save because of permissions, the shell shows a
// persistent warning badge plus a one-time alert per session — a denial is
// never silently swallowed.
export const PERMISSION_DENIED_TEXT =
  "رفض الخادم حفظ بعض البيانات لأن صلاحيات هذا الحساب لا تسمح بها — أخبر مدير النظام. قد لا يُحفظ كل ما فعلته.";
export const PERMISSION_DENIED_BADGE =
  "تحذير: الخادم رفض حفظ بعض البيانات — صلاحيات هذا الحساب لا تسمح بها. أخبر مدير النظام.";

export function isPermissionError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : "";
  return (
    msg.includes("ليست لديك صلاحية") ||
    msg.includes("صلاحيات") ||
    msg.includes("من صلاحيات") ||
    msg.includes("سجّل الدخول بحساب المدير العام")
  );
}

type DeniedState = { denied: boolean; report: (e: unknown) => void; clear: () => void };
export const DeniedCtx = createContext<DeniedState>({
  denied: false,
  report: () => {},
  clear: () => {},
});

export function useDeniedState(): DeniedState {
  const [denied, setDenied] = useState(false);
  const alertedRef = useRef(false);
  const report = useCallback((e: unknown) => {
    if (!isPermissionError(e)) return;
    setDenied(true);
    if (!alertedRef.current) {
      alertedRef.current = true;
      window.alert(PERMISSION_DENIED_TEXT);
    }
  }, []);
  const clear = useCallback(() => setDenied(false), []);
  return { denied, report, clear };
}

export function useDenied(): DeniedState {
  return useContext(DeniedCtx);
}
