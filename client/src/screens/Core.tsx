import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
Bell,
Camera,
CheckCircle2,
ClipboardList,
FileText,
MapPin,
Network,
Phone,
Plus,
Printer,
QrCode,
Search,
Send,
Trash2,
Upload,
UserPlus,
Users,
Video,
Wallet,
XCircle,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../../server/src/actions";
import { api, type ApiResponse } from "../api";
import { CONTRACT_TYPES } from "../contractDoc";
import {
PROJECT_LOCKED_TEXT,
PROJECT_STATUS,
QUOTATION_STATUS,
errMsg,
fmt,
fmtDate,
fmtDateTime,
useDenied,
waLink,
type ScreenKey,
} from "../lib";
import { LocationQr } from "../qr";
import {
Badge,
Btn,
Confirm,
EmptyState,
ErrorBox,
Field,
LoadingBox,
Modal,
fileToBase64,
inputCls,
useCan,
useSession,
} from "../ui";

const FIELDS = actionFields<typeof Actions>();

type ProjectsData = ApiResponse<typeof api, "listProjects">;
export type ProjectRow = ProjectsData["projects"][number];
type ClientsData = ApiResponse<typeof api, "listClients">;
type ClientRow = ClientsData["clients"][number];
type BranchRow = ApiResponse<typeof api, "listBranches">["branches"][number];
type RepsData = ApiResponse<typeof api, "listReps">;
type RepRow = RepsData["reps"][number];

// ================================================================ dashboard
const STAGES = [
  { key: "s1", num: "١", label: "الاستقبال" },
  { key: "s2", num: "٢", label: "إسناد الفني" },
  { key: "s3", num: "٣", label: "اعتماد الفني" },
  { key: "s4", num: "٤", label: "المعاينة" },
  { key: "s5", num: "٥", label: "قرار مدير المشاريع" },
  { key: "s6", num: "٦", label: "عرض السعر" },
  { key: "s7", num: "٧", label: "قبول العميل" },
  { key: "s8", num: "٨", label: "اعتماد المدير العام" },
  { key: "s9", num: "٩", label: "اكتمال المواد" },
  { key: "s10", num: "١٠", label: "الفاتورة" },
] as const;

export function Dashboard({ go }: { go: (s: ScreenKey) => void }) {
  const { token } = useSession();
  const canAccounts = useCan("accounts");
  const denied = useDenied();
  const q = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.getDashboard({ token }),
  });
  useEffect(() => {
    if (q.isError) denied.report(q.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.isError]);
  if (q.isLoading) return <LoadingBox />;
  if (q.isError) return <ErrorBox message={errMsg(q.error)} />;
  const d = q.data;
  if (!d) return <EmptyState text="لا توجد بيانات" />;
  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-[var(--navy)] p-5 text-white shadow">
        <h2 className="mb-4 text-lg font-bold text-[var(--gold)]">
          خط سير المشاريع — المراحل العشر
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-10">
          {STAGES.map((s) => (
            <div
              key={s.key}
              className="rounded-xl bg-[var(--navy-2)] p-3 text-center"
            >
              <div className="text-sm font-bold text-[var(--gold)]">{s.num}</div>
              <div className="text-3xl font-bold">{d.stageCounts[s.key]}</div>
              <div className="mt-1 text-xs leading-5 text-slate-300">{s.label}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <span className="rounded-full bg-emerald-700/60 px-3 py-1">
            مغلق: {d.stageCounts.closed}
          </span>
          <span className="rounded-full bg-red-800/70 px-3 py-1">
            مرفوض: {d.stageCounts.rejected}
          </span>
        </div>
      </div>

      <DecisionReports />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          icon={<Users size={20} />}
          label="العملاء"
          value={String(d.clientsCount)}
          onClick={() => go("projects")}
        />
        <StatCard
          icon={<ClipboardList size={20} />}
          label="المشاريع"
          value={String(d.projectsCount)}
          onClick={() => go("projects")}
        />
        <StatCard
          icon={<FileText size={20} />}
          label="عروض الأسعار"
          value={String(d.quotationsCount)}
          onClick={() => go("quotations")}
        />
        <StatCard
          icon={<Wallet size={20} />}
          label="إجمالي مديونيات العملاء"
          value={fmt(d.totalDebts)}
          onClick={() => go("reports")}
        />
        <StatCard
          icon={<CheckCircle2 size={20} />}
          label="بانتظار تعميد المدير العام"
          value={String(d.pendingGm)}
          onClick={() => go("approval")}
        />
        <StatCard
          icon={<Wallet size={20} />}
          label="بانتظار الاعتماد المالي"
          value={String(d.pendingFinancial)}
          onClick={() => go("finance_approval")}
        />
        <StatCard
          icon={<ClipboardList size={20} />}
          label="مهامي بانتظار الاعتماد"
          value={String(d.myPendingTasks)}
          onClick={() => go("my_tasks")}
        />
        <StatCard
          icon={<Bell size={20} />}
          label="إشعارات غير مقروءة"
          value={String(d.unread)}
          onClick={() => go("notifications")}
        />
      </div>
      {canAccounts && (
        <p className="text-sm text-[var(--dim)]">
          الأرقام المالية محدثة لحظيًا من قاعدة البيانات المشتركة — كل ما يُسجَّل
          من أي مستخدم يظهر هنا مباشرة.
        </p>
      )}
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-right shadow-sm transition hover:border-[var(--gold)]"
    >
      <div className="mb-2 flex items-center gap-2 text-[var(--gold)]">
        {icon}
        <span className="text-sm text-[var(--dim)]">{label}</span>
      </div>
      <div className="text-2xl font-bold">{value}</div>
    </button>
  );
}

// ================================================================ decision reports
// تقارير دعم اتخاذ القرار (الملاحظة 7) — قابلة للتصفية حسب التاريخ والعميل
// ونوع العقد والمندوب.
type DecisionReportsData = ApiResponse<typeof api, "getDecisionReports">;

const CONTRACT_STATUS_LABELS: Record<string, string> = {
  "ساري": "ساري",
  "قارب على الانتهاء": "قارب على الانتهاء",
  "لم يبدأ": "لم يبدأ",
  "منتهي": "منتهي",
  "ملغي": "ملغي",
  prepared: "لم يبدأ",
  signed: "ساري",
  cancelled: "ملغي",
};

// أنواع العقود الخمسة للفلترة (الأربعة المعتمدة + «عقود أخرى» من الملاحظة 2).
const DECISION_CONTRACT_TYPES = [...CONTRACT_TYPES, "عقود أخرى"] as const;

const CLIENT_TYPES = ["شركة", "مؤسسة", "جهة حكومية", "فرد (شخص)"] as const;
type ClientType = (typeof CLIENT_TYPES)[number];

type ReportFilters = {
  from: string;
  to: string;
  clientId: number;
  contractType: string;
  repId: number;
};

const EMPTY_FILTERS: ReportFilters = {
  from: "",
  to: "",
  clientId: 0,
  contractType: "",
  repId: 0,
};

function DecisionReports() {
  const { token } = useSession();
  const [draft, setDraft] = useState<ReportFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<ReportFilters>(EMPTY_FILTERS);
  const clientsQ = useQuery({
    queryKey: ["clients"],
    queryFn: () => api.listClients({ token }),
  });
  const repsQ = useQuery({
    queryKey: ["reps"],
    queryFn: () => api.listReps({ token }),
  });
  const q = useQuery({
    queryKey: ["decision-reports", applied],
    queryFn: () =>
      api.getDecisionReports({
        token,
        from: applied.from || undefined,
        to: applied.to || undefined,
        clientId: applied.clientId || undefined,
        contractType: applied.contractType || undefined,
        repId: applied.repId || undefined,
      }),
  });
  const d: DecisionReportsData | undefined = q.data;
  const hasActiveFilter =
    applied.from !== "" ||
    applied.to !== "" ||
    applied.clientId !== 0 ||
    applied.contractType !== "" ||
    applied.repId !== 0;

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
      <h3 className="mb-3 text-base font-bold">تقارير دعم اتخاذ القرار</h3>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Field label="من تاريخ">
          <input
            type="date"
            className={inputCls}
            value={draft.from}
            onChange={(e) => setDraft({ ...draft, from: e.target.value })}
          />
        </Field>
        <Field label="إلى تاريخ">
          <input
            type="date"
            className={inputCls}
            value={draft.to}
            onChange={(e) => setDraft({ ...draft, to: e.target.value })}
          />
        </Field>
        <Field label="العميل">
          <select
            className={inputCls}
            value={draft.clientId}
            onChange={(e) => setDraft({ ...draft, clientId: Number(e.target.value) })}
            aria-label="العميل"
          >
            <option value={0}>كل العملاء</option>
            {(clientsQ.data?.clients ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="نوع العقد">
          <select
            className={inputCls}
            value={draft.contractType}
            onChange={(e) => setDraft({ ...draft, contractType: e.target.value })}
            aria-label="نوع العقد"
          >
            <option value="">كل الأنواع</option>
            {DECISION_CONTRACT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>
        <Field label="المندوب">
          <select
            className={inputCls}
            value={draft.repId}
            onChange={(e) => setDraft({ ...draft, repId: Number(e.target.value) })}
            aria-label="المندوب"
          >
            <option value={0}>كل المناديب</option>
            {(repsQ.data?.reps ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="flex items-end gap-2">
          <Btn variant="gold" onClick={() => setApplied(draft)}>
            <Search size={15} /> تصفية
          </Btn>
          <Btn
            variant="ghost"
            disabled={!hasActiveFilter && draft.from === "" && draft.to === "" && draft.clientId === 0 && draft.contractType === "" && draft.repId === 0}
            onClick={() => {
              setDraft(EMPTY_FILTERS);
              setApplied(EMPTY_FILTERS);
            }}
          >
            إعادة تعيين
          </Btn>
        </div>
      </div>

      {q.isLoading && <LoadingBox />}
      {q.isError && <ErrorBox message={errMsg(q.error)} />}
      {d && (
        <div className="space-y-4">
          {/* (أ) المشاريع حسب الحالة */}
          <ReportBlock title="المشاريع حسب الحالة">
            {d.projectsByStatus.length === 0 ? (
              <EmptyState text="لا توجد مشاريع مطابقة" />
            ) : (
              <div className="flex flex-wrap gap-2">
                {d.projectsByStatus.map((r) => (
                  <span
                    key={r.status}
                    className="inline-flex items-center gap-2 rounded-full bg-[var(--surface-alt)] px-3 py-1 text-sm"
                  >
                    {(PROJECT_STATUS[r.status]?.label ?? r.status)}
                    <b>{r.count}</b>
                  </span>
                ))}
              </div>
            )}
          </ReportBlock>

          {/* (ب) عروض الأسعار حسب الحالة */}
          <ReportBlock title="عروض الأسعار حسب الحالة">
            {d.quotationsByStatus.length === 0 ? (
              <EmptyState text="لا توجد عروض أسعار مطابقة" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-right text-[var(--dim)]">
                      <th className="py-1">الحالة</th>
                      <th>العدد</th>
                      <th>الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.quotationsByStatus.map((r) => (
                      <tr key={r.status} className="border-b border-[var(--border)]">
                        <td className="py-1.5">
                          {(QUOTATION_STATUS[r.status]?.label ?? r.status)}
                        </td>
                        <td>{r.count}</td>
                        <td>{fmt(r.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </ReportBlock>

          {/* (ج) العقود حسب الحالة */}
          <ReportBlock title="العقود حسب الحالة">
            {d.contractsByStatus.length === 0 ? (
              <EmptyState text="لا توجد عقود مطابقة" />
            ) : (
              <div className="flex flex-wrap gap-2">
                {d.contractsByStatus.map((r) => (
                  <span
                    key={r.status}
                    className="inline-flex items-center gap-2 rounded-full bg-[var(--surface-alt)] px-3 py-1 text-sm"
                  >
                    {(CONTRACT_STATUS_LABELS[r.status] ?? r.status)}
                    <b>{r.count}</b>
                  </span>
                ))}
              </div>
            )}
          </ReportBlock>

          {/* (د) عقود قاربت على الانتهاء */}
          <ReportBlock title="عقود قاربت على الانتهاء">
            {d.contractsExpiringSoon.length === 0 ? (
              <EmptyState text="لا توجد عقود قاربت على الانتهاء" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-right text-[var(--dim)]">
                      <th className="py-1">العقد</th>
                      <th>العميل</th>
                      <th>تاريخ الانتهاء (هجري)</th>
                      <th>الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.contractsExpiringSoon.map((c) => (
                      <tr key={c.id} className="border-b border-[var(--border)]">
                        <td className="py-1.5 font-mono font-bold">{c.serial}</td>
                        <td>{c.clientName}</td>
                        <td>{c.endDateHijri}</td>
                        <td>{CONTRACT_STATUS_LABELS[c.status] ?? c.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </ReportBlock>

          {/* (هـ) الإيرادات */}
          <ReportBlock title="الإيرادات">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <MiniStat label="إجمالي الفواتير" value={fmt(d.revenue.invoicedTotal)} />
              <MiniStat label="المسدد" value={fmt(d.revenue.paidTotal)} />
              <MiniStat label="المتبقي" value={fmt(d.revenue.remainingTotal)} />
              <MiniStat label="إجمالي عروض الأسعار (الكاملة)" value={fmt(d.revenue.quotationsTotal)} />
              <MiniStat label="عروض مبدئية (تقديرية — لا تُفوتر)" value={fmt(d.revenue.preliminaryTotal)} />
              <MiniStat label="عدد العروض المبدئية" value={String(d.revenue.preliminaryCount)} />
            </div>
          </ReportBlock>

          {/* (و) أكبر العملاء */}
          <ReportBlock title="أكبر العملاء">
            {d.topClients.length === 0 ? (
              <EmptyState text="لا توجد بيانات عملاء مطابقة" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-right text-[var(--dim)]">
                      <th className="py-1">العميل</th>
                      <th>الإجمالي</th>
                      <th>المسدد</th>
                      <th>المتبقي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.topClients.map((c) => (
                      <tr key={c.clientId} className="border-b border-[var(--border)]">
                        <td className="py-1.5 font-bold">{c.clientName}</td>
                        <td>{fmt(c.total)}</td>
                        <td>{fmt(c.paid)}</td>
                        <td className="font-bold">{fmt(c.remaining)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </ReportBlock>

          {/* (ز) ملخص الزيارات */}
          <ReportBlock title="ملخص الزيارات">
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-2 rounded-full bg-[var(--surface-alt)] px-3 py-1 text-sm">
                مجدولة <b>{d.visitsSummary.scheduled}</b>
              </span>
              <span className="inline-flex items-center gap-2 rounded-full bg-[var(--surface-alt)] px-3 py-1 text-sm">
                منجزة <b>{d.visitsSummary.done}</b>
              </span>
              <span className="inline-flex items-center gap-2 rounded-full bg-[var(--surface-alt)] px-3 py-1 text-sm">
                متأخرة <b>{d.visitsSummary.overdue}</b>
              </span>
              <span className="inline-flex items-center gap-2 rounded-full bg-[var(--surface-alt)] px-3 py-1 text-sm">
                الإجمالي <b>{d.visitsSummary.total}</b>
              </span>
            </div>
          </ReportBlock>

          {/* (ح) الاتجاه الشهري */}
          <ReportBlock title="الاتجاه الشهري">
            {d.monthlyTrend.length === 0 ? (
              <EmptyState text="لا توجد بيانات شهرية مطابقة" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-right text-[var(--dim)]">
                      <th className="py-1">الشهر</th>
                      <th>المشاريع</th>
                      <th>عروض الأسعار</th>
                      <th>الفواتير</th>
                      <th>الإيراد</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.monthlyTrend.map((m) => (
                      <tr key={m.month} className="border-b border-[var(--border)]">
                        <td className="py-1.5 font-mono font-bold" dir="ltr">{m.month}</td>
                        <td>{m.projects}</td>
                        <td>{m.quotations}</td>
                        <td>{m.invoices}</td>
                        <td>{fmt(m.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </ReportBlock>

          {/* (ط) عبء الفنيين */}
          <ReportBlock title="عبء الفنيين">
            {d.technicianWorkload.length === 0 ? (
              <EmptyState text="لا توجد بيانات فنيين مطابقة" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-right text-[var(--dim)]">
                      <th className="py-1">الفني</th>
                      <th>مسندة</th>
                      <th>معتمدة</th>
                      <th>زيارات منجزة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.technicianWorkload.map((t) => (
                      <tr key={t.technicianId} className="border-b border-[var(--border)]">
                        <td className="py-1.5 font-bold">{t.name}</td>
                        <td>{t.assigned}</td>
                        <td>{t.accepted}</td>
                        <td>{t.visitsDone}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </ReportBlock>
        </div>
      )}
    </section>
  );
}

function ReportBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="mb-2 text-sm font-bold text-[var(--navy)] dark:text-[var(--gold)]">{title}</h4>
      {children}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] p-3">
      <div className="text-xs text-[var(--dim)]">{label}</div>
      <div className="mt-1 text-lg font-bold">{value}</div>
    </div>
  );
}

// ================================================================ media
export function ProjectMedia({
  projectId,
  canUpload,
}: {
  projectId: number;
  canUpload: boolean;
}) {
  const { token } = useSession();
  const qc = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const photoRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const q = useQuery({
    queryKey: ["media", projectId],
    queryFn: () => api.listSiteMedia({ token, projectId }),
  });
  const del = useMutation({
    mutationFn: async (mediaId: number) =>
      await api.deleteSiteMedia({ token, mediaId }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["media", projectId] });
      void qc.invalidateQueries();
    },
  });

  const upload = async (file: File, kind: "photo" | "video") => {
    setUploadError("");
    if (file.size > 20 * 1024 * 1024) {
      setUploadError("حجم الملف يتجاوز 20 ميجابايت");
      return;
    }
    setUploading(true);
    try {
      const dataBase64 = await fileToBase64(file);
      await api.uploadSiteMedia({
        token,
        projectId,
        kind,
        fileName: file.name,
        mimeType: file.type,
        dataBase64,
      });
      void qc.invalidateQueries({ queryKey: ["media", projectId] });
      void qc.invalidateQueries();
    } catch (e) {
      setUploadError(errMsg(e));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      {canUpload && (
        <div className="mb-3 flex flex-wrap gap-2">
          <input
            ref={photoRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            aria-label="رفع صورة من الموقع"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f, "photo");
              e.target.value = "";
            }}
          />
          <input
            ref={videoRef}
            type="file"
            accept="video/*"
            capture="environment"
            className="hidden"
            aria-label="رفع فيديو من الموقع"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f, "video");
              e.target.value = "";
            }}
          />
          <Btn variant="gold" onClick={() => photoRef.current?.click()} disabled={uploading}>
            <Camera size={16} /> تصوير / رفع صورة
          </Btn>
          <Btn variant="soft" onClick={() => videoRef.current?.click()} disabled={uploading}>
            <Video size={16} /> رفع فيديو
          </Btn>
          {uploading && <span className="text-sm text-[var(--dim)]">جارٍ الرفع…</span>}
        </div>
      )}
      {uploadError && <ErrorBox message={uploadError} />}
      {q.isLoading && <LoadingBox />}
      {q.data && q.data.media.length === 0 && (
        <EmptyState text="لا توجد صور أو فيديو للموقع بعد" />
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {q.data?.media.map((m) => (
          <figure
            key={m.id}
            className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]"
          >
            {m.kind === "photo" ? (
              <img src={m.url} alt={m.fileName || "صورة موقع"} className="h-36 w-full object-cover" />
            ) : (
              <video src={m.url} controls className="h-36 w-full object-cover" />
            )}
            <figcaption className="flex items-center justify-between gap-1 p-2 text-xs text-[var(--dim)]">
              <span>
                {m.uploadedByName} — {fmtDateTime(m.createdAt)}
              </span>
              <button
                type="button"
                aria-label="حذف الملف"
                className="text-[var(--danger)]"
                onClick={() => del.mutate(m.id)}
              >
                <Trash2 size={15} />
              </button>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

// ================================================================ رمز QR لرابط الموقع (v001.005 — د-16)
// يُولَّد لحظياً في المتصفح من الرابط ولا يُخزَّن كصورة أبداً — لا في
// قاعدة البيانات ولا في ملف؛ تعديل الرابط يحدّث الباركود تلقائياً.
function MapQr({ url, title, lines }: { url: string; title: string; lines: string[] }) {
  // ق-م07: QR من A (qr.tsx — توليد لحظي SVG في المتصفح، لا يُخزَّن صورة
  // أبداً) بدل توليد C بمكتبة qrcode؛ نفس مواضع العرض والعناوين من C.
  return (
    <LocationQr
      url={url}
      label={title}
      sub={lines.filter(Boolean).join(" — ")}
    />
  );
}

// ================================================================ شجرة فروع العميل (v001.005 — د-18)
// عميل ← فروعه مع عناوينها؛ قراءة فقط (التعديل من نموذج العميل).
function ClientBranchesTreeModal({
  client,
  onClose,
}: {
  client: ClientRow;
  onClose: () => void;
}) {
  const { token } = useSession();
  const q = useQuery({
    queryKey: ["branches", client.id],
    queryFn: () => api.listBranches({ token, clientId: client.id }),
  });
  const branches = q.data?.branches ?? [];
  return (
    <Modal title={`شجرة الفروع — ${client.name}`} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <div className="rounded-xl border border-[var(--gold)] bg-[var(--surface-alt)] p-3">
          <div className="font-bold">
            {client.name} <span className="font-mono text-[var(--dim)]" dir="ltr">{client.code}</span>
          </div>
          <div className="mt-1 text-xs leading-5 text-[var(--dim)]">
            السجل التجاري: <span dir="ltr">{client.crNumber || "—"}</span>
            {" — "}الرقم الضريبي: <span dir="ltr">{client.taxNumber || "—"}</span>
          </div>
          {client.address && <div className="mt-1 text-xs text-[var(--dim)]">عنوان العميل: {client.address}</div>}
        </div>
        {q.isLoading && <LoadingBox />}
        {q.isError && <ErrorBox message={errMsg(q.error)} />}
        {q.data && branches.length === 0 && (
          <p className="text-[var(--dim)]">
            لا توجد فروع لهذا العميل — عنوانه في بطاقته (بلا فروع).
          </p>
        )}
        {branches.length > 0 && (
          <ul className="space-y-2 border-r-2 border-[var(--gold)] pr-3">
            {branches.map((b) => (
              <li key={b.id} className="rounded-lg bg-[var(--surface-alt)] p-3">
                <div className="font-bold">└─ {b.name}</div>
                <div className="mt-1 text-xs leading-5 text-[var(--dim)]">
                  {b.phone && (
                    <>
                      الجوال: <span dir="ltr">{b.phone}</span>
                      <br />
                    </>
                  )}
                  العنوان: {b.address || [b.city, b.district, b.street, b.buildingNumber].filter(Boolean).join("، ") || "—"}
                  <br />
                  السجل التجاري: <span dir="ltr">{client.crNumber || "—"}</span>
                  {" — "}الرقم الضريبي: <span dir="ltr">{client.taxNumber || "—"}</span>
                  {" "}(موروثان من العميل)
                </div>
                {b.locationUrl && (
                  <a
                    href={b.locationUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-[var(--navy)] underline dark:text-[var(--gold)]"
                  >
                    <MapPin size={13} /> فتح موقع الفرع على الخريطة
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end">
          <Btn variant="ghost" onClick={onClose}>إغلاق</Btn>
        </div>
      </div>
    </Modal>
  );
}

// ================================================================ clients
export function Clients() {
  const { token } = useSession();
  const qc = useQueryClient();
  const clientsQ = useQuery({
    queryKey: ["clients"],
    queryFn: () => api.listClients({ token }),
  });
  const [search, setSearch] = useState("");
  const [clientModal, setClientModal] = useState<ClientRow | "new" | null>(null);
  const [confirmDel, setConfirmDel] = useState<ClientRow | null>(null);
  const [statementClient, setStatementClient] = useState<ClientRow | null>(null);
  const [treeClient, setTreeClient] = useState<ClientRow | null>(null);
  const delClient = useMutation({
    mutationFn: async (id: number) => await api.deleteClient({ token, id }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setConfirmDel(null);
    },
  });
  const q = search.trim().toLowerCase();
  const filtered = (clientsQ.data?.clients ?? []).filter((c) => {
    if (!q) return true;
    return [c.name, c.phone, c.city, c.code]
      .filter(Boolean)
      .some((v) => v.toLowerCase().includes(q));
  });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">العملاء</h2>
        <Btn variant="gold" onClick={() => setClientModal("new")}>
          <Plus size={16} /> عميل جديد
        </Btn>
      </div>
      <div className="relative">
        <Search
          size={16}
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--dim)]"
        />
        <input
          className={`${inputCls} pr-9`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث بالاسم أو الجوال أو المدينة أو الكود..."
          aria-label="بحث في العملاء"
        />
      </div>
      {clientsQ.isLoading && <LoadingBox />}
      {clientsQ.isError && <ErrorBox message={errMsg(clientsQ.error)} />}
      {clientsQ.data && clientsQ.data.clients.length === 0 && (
        <EmptyState text="لا يوجد عملاء بعد — سجّل أول عميل عند قدومه" />
      )}
      {clientsQ.data && clientsQ.data.clients.length > 0 && filtered.length === 0 && (
        <EmptyState text="لا توجد نتائج مطابقة للبحث" />
      )}
      {filtered.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b-2 border-[var(--gold)] bg-[var(--navy)] text-right text-white">
                <th className="p-3">الكود</th>
                <th>اسم العميل</th>
                <th>النوع</th>
                <th>الجوال</th>
                <th>المدينة</th>
                <th>العقود</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id} className="border-b border-[var(--border)]">
                  <td className="p-3 font-mono font-bold" dir="ltr">{c.code}</td>
                  <td className="font-bold">{c.name}</td>
                  <td>{c.clientType}</td>
                  <td dir="ltr">{c.phone || "—"}</td>
                  <td>{c.city || "—"}</td>
                  <td>{c.contractsCount}</td>
                  <td>
                    <div className="flex flex-wrap gap-1 py-1">
                      <Btn variant="soft" onClick={() => setClientModal(c)} ariaLabel="تعديل العميل">
                        تعديل
                      </Btn>
                      <Btn variant="soft" onClick={() => setStatementClient(c)} ariaLabel="كشف حساب العميل">
                        <FileText size={15} /> كشف حساب
                      </Btn>
                      <Btn variant="soft" onClick={() => setTreeClient(c)} ariaLabel="شجرة فروع العميل" title="عرض العميل وفروعه وعناوينها على هيئة شجرة">
                        <Network size={15} /> شجرة الفروع
                      </Btn>
                      <Btn
                        variant="soft"
                        onClick={() => setConfirmDel(c)}
                        ariaLabel="حذف العميل"
                      >
                        <Trash2 size={15} />
                      </Btn>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {clientModal && (
        <ClientForm
          row={clientModal === "new" ? null : clientModal}
          onClose={() => setClientModal(null)}
        />
      )}
      {statementClient && (
        <ClientStatementModal
          client={statementClient}
          onClose={() => setStatementClient(null)}
        />
      )}
      {treeClient && (
        <ClientBranchesTreeModal
          client={treeClient}
          onClose={() => setTreeClient(null)}
        />
      )}
      {confirmDel && (
        <Confirm
          text={`حذف العميل «${confirmDel.name}» نهائيًا من قاعدة البيانات المشتركة؟ لا يمكن حذف عميل لديه مشاريع مسجلة.`}
          confirmLabel="حذف نهائي"
          onCancel={() => setConfirmDel(null)}
          onConfirm={() => delClient.mutate(confirmDel.id)}
          busy={delClient.isPending}
        />
      )}
    </div>
  );
}

// كشف حساب العميل — نفس بيانات getClientStatement المستخدمة في شاشة التقارير.
function ClientStatementModal({ client, onClose }: { client: ClientRow; onClose: () => void }) {
  const { token } = useSession();
  const q = useQuery({
    queryKey: ["statement", client.id],
    queryFn: () => api.getClientStatement({ token, clientId: client.id }),
  });
  return (
    <Modal title={`كشف حساب — ${client.name}`} onClose={onClose} wide>
      {q.isLoading && <LoadingBox />}
      {q.isError && <ErrorBox message={errMsg(q.error)} />}
      {q.data && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-right text-[var(--dim)]">
                <th className="py-2">التاريخ</th>
                <th>البيان</th>
                <th>مدين</th>
                <th>دائن</th>
                <th>الرصيد</th>
              </tr>
            </thead>
            <tbody>
              {q.data.lines.map((l, i) => (
                <tr key={i} className="border-b border-[var(--border)]">
                  <td className="py-2">{fmtDate(l.date)}</td>
                  <td className="font-medium">{l.description}</td>
                  <td>{l.debit ? fmt(l.debit) : "—"}</td>
                  <td>{l.credit ? fmt(l.credit) : "—"}</td>
                  <td className="font-bold">{fmt(l.balance)}</td>
                </tr>
              ))}
              <tr className="bg-[var(--surface-alt)] font-bold">
                <td className="py-2" colSpan={2}>الإجمالي / الرصيد الختامي</td>
                <td>{fmt(q.data.totalDebit)}</td>
                <td>{fmt(q.data.totalCredit)}</td>
                <td>{fmt(q.data.closingBalance)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4 flex justify-end">
        <Btn variant="ghost" onClick={onClose}>إغلاق</Btn>
      </div>
    </Modal>
  );
}

// ================================================================ reps
export function Reps() {
  const { token } = useSession();
  const qc = useQueryClient();
  const repsQ = useQuery({
    queryKey: ["reps"],
    queryFn: () => api.listReps({ token }),
  });
  const [search, setSearch] = useState("");
  const [repModal, setRepModal] = useState<RepRow | "new" | null>(null);
  const [confirmDel, setConfirmDel] = useState<RepRow | null>(null);
  const [delError, setDelError] = useState("");
  const delRep = useMutation({
    mutationFn: async (id: number) => await api.deleteRep({ token, id }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setConfirmDel(null);
      setDelError("");
    },
    onError: (e) => {
      setDelError(errMsg(e));
      setConfirmDel(null);
    },
  });
  const q = search.trim().toLowerCase();
  const filtered = (repsQ.data?.reps ?? []).filter((r) => {
    if (!q) return true;
    return [r.name, r.mobile, r.letter]
      .filter(Boolean)
      .some((v) => v.toLowerCase().includes(q));
  });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">المناديب</h2>
        <Btn variant="gold" onClick={() => setRepModal("new")}>
          <Plus size={16} /> مندوب جديد
        </Btn>
      </div>
      <div className="relative">
        <Search
          size={16}
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--dim)]"
        />
        <input
          className={`${inputCls} pr-9`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث بالاسم أو الجوال أو الحرف..."
          aria-label="بحث في المناديب"
        />
      </div>
      {repsQ.isLoading && <LoadingBox />}
      {repsQ.isError && <ErrorBox message={errMsg(repsQ.error)} />}
      {delError && <ErrorBox message={delError} />}
      {repsQ.data && repsQ.data.reps.length === 0 && (
        <EmptyState text="لا يوجد مناديب بعد — سجّل أول مندوب" />
      )}
      {repsQ.data && repsQ.data.reps.length > 0 && filtered.length === 0 && (
        <EmptyState text="لا توجد نتائج مطابقة للبحث" />
      )}
      {filtered.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b-2 border-[var(--gold)] bg-[var(--navy)] text-right text-white">
                <th className="p-3">الحرف</th>
                <th>الاسم</th>
                <th>الجوال</th>
                <th>الهوية الوطنية</th>
                <th>المدينة</th>
                <th>الحي</th>
                <th>الشارع</th>
                <th>العقود</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="border-b border-[var(--border)]">
                  <td className="p-3">
                    <span className="rounded-full bg-[var(--gold-soft)] px-2 py-0.5 text-xs font-bold text-[#7a5c00]">
                      {r.letter}
                    </span>
                  </td>
                  <td>
                    <div className="font-bold">{r.name}</div>
                    <div className="text-xs text-[var(--dim)]">
                      العقد التالي:{" "}
                      <span className="font-mono font-bold text-[var(--text)]">
                        {r.nextSerial}
                      </span>
                    </div>
                  </td>
                  <td dir="ltr">{r.mobile || "—"}</td>
                  <td dir="ltr">{r.nationalId || "—"}</td>
                  <td>{r.city || "—"}</td>
                  <td>{r.district || "—"}</td>
                  <td>{r.street || "—"}</td>
                  <td>{r.contractCount}</td>
                  <td>
                    <div className="flex flex-wrap gap-1 py-1">
                      <Btn variant="soft" onClick={() => setRepModal(r)} ariaLabel="تعديل المندوب">
                        تعديل
                      </Btn>
                      <Btn
                        variant="soft"
                        onClick={() => setConfirmDel(r)}
                        ariaLabel="حذف المندوب"
                      >
                        <Trash2 size={15} />
                      </Btn>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {repModal && (
        <RepForm
          row={repModal === "new" ? null : repModal}
          onClose={() => setRepModal(null)}
        />
      )}
      {confirmDel && (
        <Confirm
          text={`حذف المندوب «${confirmDel.name}» نهائيًا من قاعدة البيانات المشتركة؟ لا يمكن حذف مندوب لديه عقود مسجلة.`}
          confirmLabel="حذف نهائي"
          onCancel={() => setConfirmDel(null)}
          onConfirm={() => delRep.mutate(confirmDel.id)}
          busy={delRep.isPending}
        />
      )}
    </div>
  );
}

function RepForm({ row, onClose }: { row: RepRow | null; onClose: () => void }) {
  const { token } = useSession();
  const qc = useQueryClient();
  const [name, setName] = useState(row?.name ?? "");
  const [letter, setLetter] = useState(row?.letter ?? "");
  const [mobile, setMobile] = useState(row?.mobile ?? "");
  const [nationalId, setNationalId] = useState(row?.nationalId ?? "");
  const [city, setCity] = useState(row?.city ?? "");
  const [district, setDistrict] = useState(row?.district ?? "");
  const [street, setStreet] = useState(row?.street ?? "");
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        token,
        letter: letter.trim(),
        name: name.trim(),
        mobile,
        nationalId,
        city,
        district,
        street,
      };
      return row
        ? await api.updateRep({ ...payload, id: row.id })
        : await api.createRep(payload);
    },
    onSuccess: () => {
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("اكتب اسم المندوب");
      return;
    }
    if (!/^[\u0621-\u064A]$/.test(letter.trim())) {
      setError("حرف المندوب حرف عربي واحد");
      return;
    }
    save.mutate();
  };
  return (
    <Modal title={row ? "تعديل مندوب" : "تسجيل مندوب جديد"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="اسم المندوب *">
          <input {...FIELDS.createRep.name} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="حرف المندوب *">
            <input
              {...FIELDS.createRep.letter}
              className={inputCls}
              value={letter}
              maxLength={1}
              onChange={(e) => setLetter(e.target.value)}
              placeholder="مثال: س"
            />
          </Field>
          <Field label="رقم الجوال">
            <input {...FIELDS.createRep.mobile} className={inputCls} value={mobile} onChange={(e) => setMobile(e.target.value)} dir="ltr" />
          </Field>
        </div>
        <Field label="رقم الهوية">
          <input {...FIELDS.createRep.nationalId} className={inputCls} value={nationalId} onChange={(e) => setNationalId(e.target.value)} dir="ltr" />
        </Field>
        <div className="rounded-xl border border-[var(--border)] p-3">
          <span className="mb-2 block text-sm font-medium text-[var(--dim)]">العنوان</span>
          <div className="grid grid-cols-3 gap-3">
            <Field label="المدينة">
              <input {...FIELDS.createRep.city} className={inputCls} value={city} onChange={(e) => setCity(e.target.value)} />
            </Field>
            <Field label="الحي">
              <input {...FIELDS.createRep.district} className={inputCls} value={district} onChange={(e) => setDistrict(e.target.value)} />
            </Field>
            <Field label="الشارع">
              <input {...FIELDS.createRep.street} className={inputCls} value={street} onChange={(e) => setStreet(e.target.value)} />
            </Field>
          </div>
        </div>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2 pt-1">
          <Btn variant="ghost" onClick={onClose}>إلغاء</Btn>
          <Btn variant="gold" type="submit" disabled={save.isPending}>حفظ</Btn>
        </div>
      </form>
    </Modal>
  );
}

// ================================================================ projects
export function Projects({ go }: { go?: (s: ScreenKey) => void }) {
  const { token } = useSession();
  const qc = useQueryClient();
  const clientsQ = useQuery({
    queryKey: ["clients"],
    queryFn: () => api.listClients({ token }),
  });
  const projectsQ = useQuery({
    queryKey: ["projects"],
    queryFn: () => api.listProjects({ token }),
  });
  const techsQ = useQuery({
    queryKey: ["technicians"],
    queryFn: () => api.listTechnicians({ token }),
  });
  const [projectModal, setProjectModal] = useState<ProjectRow | "new" | null>(null);
  const [assignFor, setAssignFor] = useState<ProjectRow | null>(null);
  const [mediaFor, setMediaFor] = useState<ProjectRow | null>(null);
  const [confirmDel, setConfirmDel] = useState<ProjectRow | null>(null);
  const [quoteHint, setQuoteHint] = useState<number | null>(null);
  const [noAssignError, setNoAssignError] = useState("");
  const [noAssignBusy, setNoAssignBusy] = useState<number | null>(null);
  const [decision, setDecision] = useState<{
    project: ProjectRow;
    decision: "accepted" | "rejected";
  } | null>(null);

  const invalidate = () => void qc.invalidateQueries();
  const delProject = useMutation({
    mutationFn: async (id: number) => await api.deleteProject({ token, id }),
    onSuccess: () => {
      invalidate();
      setConfirmDel(null);
    },
  });
  // عدم الإسناد (الملاحظة 3): يتيح عمل عرض سعر دون إسناد فنيين.
  const setNoAssignment = useMutation({
    mutationFn: async (args: { projectId: number; noAssignment: boolean }) =>
      await api.setNoAssignment({ token, projectId: args.projectId, noAssignment: args.noAssignment }),
    onMutate: (args) => {
      setNoAssignBusy(args.projectId);
      setNoAssignError("");
    },
    onSuccess: () => invalidate(),
    onError: (e) => setNoAssignError(errMsg(e)),
    onSettled: () => setNoAssignBusy(null),
  });

  return (
    <div className="space-y-6">
      <p className="text-sm text-[var(--dim)]">
        إدارة العملاء (إضافة وتعديل وحذف) من شاشة «العملاء» في القائمة الجانبية.
      </p>
      {/* projects */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">المشاريع</h2>
          <Btn
            variant="gold"
            onClick={() => setProjectModal("new")}
            disabled={!clientsQ.data?.clients.length}
          >
            <Plus size={16} /> مشروع جديد
          </Btn>
        </div>
        {projectsQ.isLoading && <LoadingBox />}
        {projectsQ.isError && <ErrorBox message={errMsg(projectsQ.error)} />}
        {noAssignError && <ErrorBox message={noAssignError} />}
        {projectsQ.data && projectsQ.data.projects.length === 0 && (
          <EmptyState text="لا توجد مشاريع بعد" />
        )}
        <div className="space-y-3">
          {projectsQ.data?.projects.map((p) => {
            const st = PROJECT_STATUS[p.status] ?? PROJECT_STATUS.new;
            return (
              <article
                key={p.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[var(--navy)] dark:text-[var(--gold)]">
                        {p.serial}
                      </span>
                      <span className="font-bold">{p.type}</span>
                      {st && <Badge tone={st.tone}>{st.label}</Badge>}
                      {p.noAssignment && (
                        <Badge tone="bg-violet-200 text-violet-900">بدون إسناد</Badge>
                      )}
                      {p.hasQuotation && (
                        <Badge tone="bg-red-200 text-red-900">مقيّد — له عرض سعر</Badge>
                      )}
                    </div>
                    <div className="mt-1 text-sm text-[var(--dim)]">
                      العميل: {p.clientName}
                      {p.clientPhone && (
                        <>
                          {" — "}
                          <span dir="ltr">{p.clientPhone}</span>
                        </>
                      )}
                    </div>
                    {p.address && (
                      <div className="text-sm text-[var(--dim)]">
                        <MapPin size={13} className="inline" /> {p.address}
                      </div>
                    )}
                    {p.description && <p className="mt-1 text-sm">{p.description}</p>}
                    {p.hasQuotation && (
                      <p className="mt-2 rounded-lg border border-red-300 bg-red-50 p-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
                        {PROJECT_LOCKED_TEXT}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Btn variant="soft" onClick={() => setAssignFor(p)}>
                      <UserPlus size={15} /> إسناد فنيين
                    </Btn>
                    {p.noAssignment ? (
                      <Btn
                        variant="soft"
                        disabled={noAssignBusy === p.id || p.hasQuotation}
                        title={p.hasQuotation ? PROJECT_LOCKED_TEXT : undefined}
                        onClick={() =>
                          setNoAssignment.mutate({ projectId: p.id, noAssignment: false })
                        }
                      >
                        إلغاء عدم الإسناد
                      </Btn>
                    ) : (
                      <Btn
                        variant="soft"
                        disabled={noAssignBusy === p.id || p.hasQuotation}
                        title={p.hasQuotation ? PROJECT_LOCKED_TEXT : undefined}
                        onClick={() =>
                          setNoAssignment.mutate({ projectId: p.id, noAssignment: true })
                        }
                      >
                        عدم الإسناد
                      </Btn>
                    )}
                    <Btn variant="soft" onClick={() => setMediaFor(p)}>
                      <Camera size={15} /> وسائط الموقع
                    </Btn>
                    <Btn
                      variant="soft"
                      onClick={() => setProjectModal(p)}
                      disabled={p.hasQuotation}
                      title={p.hasQuotation ? PROJECT_LOCKED_TEXT : undefined}
                    >
                      تعديل
                    </Btn>
                    <Btn
                      variant="soft"
                      onClick={() => setConfirmDel(p)}
                      ariaLabel="حذف المشروع"
                    >
                      <Trash2 size={15} />
                    </Btn>
                  </div>
                </div>

                {p.assignments.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {p.assignments.map((a) => (
                      <span
                        key={a.id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-alt)] px-3 py-1 text-xs"
                      >
                        {a.technicianName}
                        {a.acceptedAt ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                            معتمدة من الفني ✓ {fmtDateTime(a.acceptedAt)}
                          </span>
                        ) : (
                          <span className="text-[var(--dim)]">بانتظار اعتماد الفني</span>
                        )}
                      </span>
                    ))}
                  </div>
                )}

                {p.status === "inspection_sent" && (
                  <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:bg-amber-950">
                    <div className="mb-1 font-bold">تقرير معاينة الموقع:</div>
                    <p className="mb-3 whitespace-pre-wrap text-sm">{p.siteReport}</p>
                    <div className="flex flex-wrap gap-2">
                      <Btn variant="gold" onClick={() => setMediaFor(p)}>
                        <Camera size={15} /> عرض الصور والفيديو
                      </Btn>
                      <Btn onClick={() => setDecision({ project: p, decision: "accepted" })}>
                        <CheckCircle2 size={15} /> قبول المعاينة
                      </Btn>
                      <Btn
                        variant="danger"
                        onClick={() => setDecision({ project: p, decision: "rejected" })}
                      >
                        <XCircle size={15} /> رفض المعاينة
                      </Btn>
                    </div>
                  </div>
                )}
                {p.status === "inspection_rejected" && p.inspectionReason && (
                  <p className="mt-2 text-sm text-red-700 dark:text-red-300">
                    سبب الرفض: {p.inspectionReason}
                    {p.decidedByName && ` — ${p.decidedByName}`}
                  </p>
                )}
                {p.status === "inspection_accepted" && (
                  <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-300">
                    قُبلت المعاينة{p.decidedByName && ` بواسطة ${p.decidedByName}`} — يمكن
                    الآن إنشاء عرض السعر من شاشة عروض الأسعار.
                  </p>
                )}
                {p.noAssignment && p.status !== "inspection_accepted" && (
                  <p className="mt-2 text-sm text-violet-700 dark:text-violet-300">
                    هذا المشروع بدون إسناد — يمكن إنشاء عرض السعر دون انتظار
                    إسناد فنيين أو قبول معاينة.
                  </p>
                )}
                {(p.status === "inspection_accepted" || p.noAssignment) && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Btn
                      variant="gold"
                      onClick={() => {
                        if (go) go("quotations");
                        else setQuoteHint(p.id);
                      }}
                    >
                      <FileText size={15} /> عمل عرض سعر
                    </Btn>
                    {quoteHint === p.id && !go && (
                      <span className="text-sm text-[var(--dim)]">
                        انتقل إلى شاشة «عروض الأسعار» من القائمة الجانبية واختر
                        المشروع {p.serial}.
                      </span>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {projectModal && (
        <ProjectForm
          row={projectModal === "new" ? null : projectModal}
          clients={clientsQ.data?.clients ?? []}
          onClose={() => setProjectModal(null)}
        />
      )}
      {assignFor && (
        <AssignModal
          project={assignFor}
          technicians={techsQ.data?.technicians ?? []}
          onClose={() => setAssignFor(null)}
        />
      )}
      {mediaFor && (
        <Modal title={`وسائط موقع المشروع ${mediaFor.serial}`} onClose={() => setMediaFor(null)} wide>
          <ProjectMedia projectId={mediaFor.id} canUpload={false} />
        </Modal>
      )}
      {decision && (
        <DecisionModal
          project={decision.project}
          decision={decision.decision}
          onClose={() => setDecision(null)}
        />
      )}
      {confirmDel && (
        <Confirm
          text={`حذف المشروع «${confirmDel.serial}» نهائيًا؟ لا يمكن حذف مشروع تم العمل عليه.`}
          confirmLabel="حذف نهائي"
          onCancel={() => setConfirmDel(null)}
          onConfirm={() => delProject.mutate(confirmDel.id)}
          busy={delProject.isPending}
        />
      )}
    </div>
  );
}

function ClientForm({ row, onClose }: { row: ClientRow | null; onClose: () => void }) {
  const { token } = useSession();
  const qc = useQueryClient();
  // v001.005 (د-15 — البند أولاً): الشاشة أربع خانات فقط + زران؛ بلا
  // حقول متسربة من النسخة القديمة (نوع العميل والبريد وعنوان العميل
  // أُخفيت من النموذج — البيانات القديمة باقية في قاعدة البيانات
  // ولا تُمسح، وتُرسل كما هي عند الحفظ).
  const [name, setName] = useState(row?.name ?? "");
  const [crNumber, setCrNumber] = useState(row?.crNumber ?? "");
  const [taxNumber, setTaxNumber] = useState(row?.taxNumber ?? "");
  // محفوظان كما هما دون عرض (نسخة قديمة) — لا يُعرضان ولا يُعدَّلان هنا.
  const [clientType] = useState<ClientType>(row?.clientType ?? "شركة");
  const [email] = useState(row?.email ?? "");
  // خانات العنوان (تظهر فقط عند «لا يوجد فروع» — بالترتيب المطلوب).
  const [phone, setPhone] = useState(row?.phone ?? "");
  const [city, setCity] = useState(row?.city ?? "");
  const [district, setDistrict] = useState(row?.district ?? "");
  const [street, setStreet] = useState(row?.street ?? "");
  const [buildingNumber, setBuildingNumber] = useState(row?.buildingNumber ?? "");
  const [subNumber, setSubNumber] = useState(row?.subNumber ?? "");
  const [postalCode, setPostalCode] = useState(row?.postalCode ?? "");
  const [locationUrl, setMapUrl] = useState(row?.locationUrl ?? "");
  // اختيار الفروع: true = يوجد فروع، false = لا يوجد فروع، null = لم يختر بعد.
  const [branchChoice, setBranchChoice] = useState<boolean | null>(null);
  const [choiceResolved, setChoiceResolved] = useState(false);
  // عميل جديد حُفظ للتو ويُضاف له فروع (تبقى النافذة مفتوحة بعد الحفظ).
  const [createdRow, setCreatedRow] = useState<ClientRow | null>(null);
  const [error, setError] = useState("");
  const effectiveRow = createdRow ?? row;
  const branchesQ = useQuery({
    queryKey: ["branches", effectiveRow?.id ?? 0],
    queryFn: () => api.listBranches({ token, clientId: effectiveRow!.id }),
    enabled: !!effectiveRow,
  });
  // القيمة الافتراضية للاختيار عند فتح عميل قائم: له فروع ← «يوجد فروع»؛
  // عنوان مسجل بلا فروع ← «لا يوجد فروع»؛ بلا هذا ولا ذاك ← يختار المستخدم.
  useEffect(() => {
    if (!effectiveRow || choiceResolved || branchChoice !== null) return;
    if (branchesQ.data) {
      if (branchesQ.data.branches.length > 0) setBranchChoice(true);
      else if (
        effectiveRow.city ||
        effectiveRow.district ||
        effectiveRow.street ||
        effectiveRow.locationUrl
      )
        setBranchChoice(false);
      setChoiceResolved(true);
    }
  }, [branchesQ.data, effectiveRow, choiceResolved, branchChoice]);
  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        token,
        name: name.trim(),
        clientType,
        phone,
        crNumber,
        taxNumber,
        email,
        city,
        district,
        street,
        buildingNumber,
        subNumber,
        postalCode,
        locationUrl: locationUrl.trim(),
      };
      return effectiveRow
        ? await api.updateClient({ ...payload, id: effectiveRow.id })
        : await api.createClient(payload);
    },
    onSuccess: async (res) => {
      void qc.invalidateQueries();
      if (!effectiveRow && branchChoice === true) {
        // عميل جديد بفروع: ابقَ في النافذة ليُضاف فرعه الأول فوراً.
        const id = (res as { id: number }).id;
        setCreatedRow({
          ...(row as unknown as ClientRow),
          id,
          code: `CL-${String(id).padStart(4, "0")}`,
          name: name.trim(),
          clientType,
          phone,
          crNumber,
          taxNumber,
          email,
          city,
          district,
          street,
          buildingNumber,
          subNumber,
          postalCode,
          locationUrl: locationUrl.trim(),
          address: "",
          openingBalance: 0,
          contractsCount: 0,
          createdAt: new Date().toISOString(),
        });
        setChoiceResolved(false);
        return;
      }
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("اكتب اسم العميل");
      return;
    }
    if (branchChoice === null) {
      setError("اختر أولاً: هل للعميل فروع؟ اضغط «يوجد فروع» أو «لا يوجد فروع».");
      return;
    }
    if (locationUrl.trim() && !/^https?:\/\//i.test(locationUrl.trim())) {
      setError("رابط الموقع يجب أن يبدأ بـ https:// — انسخه من الخريطة كما هو.");
      return;
    }
    save.mutate();
  };
  return (
    <Modal title={effectiveRow ? "تعديل عميل" : "تسجيل عميل جديد"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="اسم العميل *">
          <input {...FIELDS.createClient.name} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className="mb-1 block text-sm font-medium text-[var(--dim)]">رقم العميل *</span>
            <div className="rounded-lg bg-[var(--surface-alt)] px-3 py-2 font-mono font-bold" dir="ltr">
              {effectiveRow ? effectiveRow.code : "يُمنح تلقائياً عند الحفظ"}
            </div>
            <p className="mt-1 text-xs text-[var(--dim)]">يُمنح تلقائياً عند الحفظ — متسلسل تلقائياً ولا يتكرر</p>
          </div>
          <Field label="السجل التجاري">
            <input className={inputCls} value={crNumber} onChange={(e) => setCrNumber(e.target.value)} dir="ltr" />
          </Field>
        </div>
        <Field label="الرقم الضريبي">
          <input {...FIELDS.createClient.taxNumber} className={inputCls} value={taxNumber} onChange={(e) => setTaxNumber(e.target.value)} dir="ltr" />
        </Field>
        <p className="text-xs text-[var(--dim)]">
          الحقول الإجبارية: اسم العميل ورقم العميل (يُمنح تلقائياً ومتسلسلاً).
        </p>
        <div>
          <span className="mb-1 block text-sm font-medium text-[var(--dim)]">فروع العميل *</span>
          <div className="flex gap-2">
            <Btn
              variant={branchChoice === true ? "gold" : "soft"}
              className="flex-1"
              onClick={() => setBranchChoice(true)}
              ariaLabel="العميل له فروع"
            >
              يوجد فروع
            </Btn>
            <Btn
              variant={branchChoice === false ? "gold" : "soft"}
              className="flex-1"
              onClick={() => setBranchChoice(false)}
              ariaLabel="العميل بلا فروع"
            >
              لا يوجد فروع
            </Btn>
          </div>
        </div>
        {branchChoice === false && (
          <div className="space-y-3 rounded-xl border border-[var(--border)] p-3">
            <div className="text-sm font-bold">عنوان العميل</div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="المدينة">
                <input className={inputCls} value={city} onChange={(e) => setCity(e.target.value)} />
              </Field>
              <Field label="الحي">
                <input className={inputCls} value={district} onChange={(e) => setDistrict(e.target.value)} />
              </Field>
              <Field label="الشارع">
                <input className={inputCls} value={street} onChange={(e) => setStreet(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="رقم المبنى">
                <input className={inputCls} value={buildingNumber} onChange={(e) => setBuildingNumber(e.target.value)} dir="ltr" />
              </Field>
              <Field label="الرقم الفرعي">
                <input className={inputCls} value={subNumber} onChange={(e) => setSubNumber(e.target.value)} dir="ltr" />
              </Field>
              <Field label="رمز البريد">
                <input className={inputCls} value={postalCode} onChange={(e) => setPostalCode(e.target.value)} dir="ltr" />
              </Field>
            </div>
            <Field label="رقم جوال العميل (للواتساب وإرسال عروض الأسعار)">
              <input {...FIELDS.createClient.phone} className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" />
            </Field>
            <Field label="رابط موقع العميل (انسخ الرابط من الخريطة والصقه هنا)">
              <input
                className={inputCls}
                value={locationUrl}
                onChange={(e) => setMapUrl(e.target.value)}
                dir="ltr"
                placeholder="https://maps.app.goo.gl/…"
              />
            </Field>
            <MapQr
              url={locationUrl}
              title={`موقع العميل — ${name.trim() || "عميل جديد"}`}
              lines={[
                name.trim(),
                [city, district, street, buildingNumber].filter(Boolean).join("، "),
              ].filter(Boolean)}
            />
          </div>
        )}
        {branchChoice === true && !effectiveRow && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950">
            احفظ العميل أولاً — ستبقى هذه النافذة مفتوحة بعد الحفظ لتضيف
            فروعه فوراً.
          </p>
        )}
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2 pt-1">
          <Btn variant="ghost" onClick={onClose}>إلغاء</Btn>
          <Btn variant="gold" type="submit" disabled={save.isPending}>حفظ</Btn>
        </div>
      </form>
      {/* D-1 (إصلاح 001.004): قسم الفروع خارج <form> العميل تماماً — نموذج
          <form> داخل نموذج <form> غير صالح في HTML: المتصفح يتجاهل وسم
          النموذج الداخلي فيصبح زر «حفظ الفرع» تابعاً لنموذج العميل الخارجي
          فيقدّمه تقديماً أصلياً (native GET) ويعيد تحميل التطبيق بلا إنشاء
          الفرع. هنا BranchForm نموذج مستقل شقيق لنموذج العميل، لا متداخل فيه. */}
      {branchChoice === true && effectiveRow && (
        <>
          <div className="mt-3 space-y-3 rounded-xl border border-[var(--border)] p-3">
            <div className="text-sm font-bold">موقع المقر الرئيسي</div>
            <Field label="رابط موقع المقر الرئيسي (انسخ الرابط من الخريطة والصقه هنا)">
              <input
                className={inputCls}
                value={locationUrl}
                onChange={(e) => setMapUrl(e.target.value)}
                dir="ltr"
                placeholder="https://maps.app.goo.gl/…"
              />
            </Field>
            <MapQr
              url={locationUrl}
              title={`موقع العميل — ${name.trim() || "عميل"}`}
              lines={[
                name.trim(),
                [city, district, street, buildingNumber].filter(Boolean).join("، "),
              ].filter(Boolean)}
            />
          </div>
          <div className="mt-3 rounded-xl border border-[var(--border)] p-3">
            <ClientBranches client={effectiveRow} />
          </div>
        </>
      )}
    </Modal>
  );
}

// ================================================================ فروع العملاء (v001.004 — ق-003)
// الفرع يختلف عن العميل الأب بالعنوان فقط؛ الرقم الضريبي والسجل التجاري
// يُعرضان من العميل الأب للقراءة فقط (وراثة، لا تُخزن على الفرع).
function ClientBranches({ client }: { client: ClientRow }) {
  const { token } = useSession();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["branches", client.id],
    queryFn: () => api.listBranches({ token, clientId: client.id }),
  });
  const branches = q.data?.branches ?? [];
  // v001.005 (د-15 — البند أولاً): قائمة منسدلة للفروع — اختيار فرع
  // يفتح خاناته (اسمه وجواله وعنوانه ورابط موقعه)؛ «فرع جديد» يفتح
  // نموذجاً فارغاً. القائمة نفسها تُظهر عدد الفروع.
  const [selectedId, setSelectedId] = useState<number | "new" | null>(null);
  const [confirmDel, setConfirmDel] = useState<BranchRow | null>(null);
  const [delError, setDelError] = useState("");
  const delBranch = useMutation({
    mutationFn: async (id: number) => await api.deleteBranch({ token, id }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setConfirmDel(null);
      setSelectedId(null);
      setDelError("");
    },
    onError: (e) => {
      setDelError(errMsg(e));
      setConfirmDel(null);
    },
  });
  const selected =
    selectedId === null || selectedId === "new"
      ? null
      : branches.find((b) => b.id === selectedId) ?? null;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold">الفروع ({branches.length})</span>
        <Btn variant="gold" onClick={() => setSelectedId("new")}>
          <Plus size={15} /> اضافه فرع جديد
        </Btn>
      </div>
      <p className="text-xs leading-5 text-[var(--dim)]">
        الرقم الضريبي ({client.taxNumber || "—"}) والسجل التجاري (
        {client.crNumber || "—"}) موروثان من العميل — يُعرضان على كل فرع ولا
        يُخزنان عليه، ولا حقل إدخال لهما على الفرع.
      </p>
      {q.isLoading && <LoadingBox />}
      {q.isError && <ErrorBox message={errMsg(q.error)} />}
      {delError && <ErrorBox message={delError} />}
      {branches.length === 0 && selectedId !== "new" && (
        <p className="text-sm text-[var(--dim)]">
          لا توجد فروع لهذا العميل بعد — اضغط «اضافه فرع جديد».
        </p>
      )}
      <Field label="اختر فرعاً لعرض خاناته وتعديلها">
        <select
          className={inputCls}
          value={selectedId ?? 0}
          onChange={(e) => {
            const v = e.target.value;
            setSelectedId(v === "0" ? null : v === "new" ? "new" : Number(v));
          }}
          aria-label="قائمة الفروع"
        >
          <option value={0}>— اختر فرعاً… —</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
              {b.city ? ` — ${b.city}` : ""}
              {b.phone ? ` — ${b.phone}` : ""}
            </option>
          ))}
          <option value="new">+ فرع جديد…</option>
        </select>
      </Field>
      {selected && (
        <div className="rounded-lg bg-[var(--surface-alt)] px-3 py-2 text-sm">
          <b>{selected.name}</b>
          {selected.address && <span className="text-[var(--dim)]"> — {selected.address}</span>}
          <span className="mr-2">
            <Btn
              variant="soft"
              onClick={() => setConfirmDel(selected)}
              ariaLabel="حذف الفرع"
            >
              <Trash2 size={15} /> حذف الفرع
            </Btn>
          </span>
        </div>
      )}
      {(selected || selectedId === "new") && (
        <BranchForm
          key={selected ? `edit-${selected.id}` : "new"}
          client={client}
          row={selected}
          onClose={() => setSelectedId(null)}
        />
      )}
      {confirmDel && (
        <Confirm
          text={`حذف الفرع «${confirmDel.name}» نهائيًا؟ لا يمكن حذف فرع مرتبط بعروض أسعار أو عقود أو فواتير.`}
          confirmLabel="حذف نهائي"
          onCancel={() => setConfirmDel(null)}
          onConfirm={() => delBranch.mutate(confirmDel.id)}
          busy={delBranch.isPending}
        />
      )}
    </div>
  );
}

// نموذج الفرع — نموذج <form> مستقل يُعرض شقيقاً لنموذج العميل لا داخله
// (انظر تعليق D-1 في ClientForm): لا يُعاد تداخله داخل أي <form> آخر أبداً.
function BranchForm({
  client,
  row,
  onClose,
}: {
  client: ClientRow;
  row: BranchRow | null;
  onClose: () => void;
}) {
  const { token } = useSession();
  const qc = useQueryClient();
  const [name, setName] = useState(row?.name ?? "");
  const [phone, setPhone] = useState(row?.phone ?? "");
  const [city, setCity] = useState(row?.city ?? "");
  const [district, setDistrict] = useState(row?.district ?? "");
  const [street, setStreet] = useState(row?.street ?? "");
  const [buildingNumber, setBuildingNumber] = useState(row?.buildingNumber ?? "");
  const [subNumber, setSubNumber] = useState(row?.subNumber ?? "");
  const [postalCode, setPostalCode] = useState(row?.postalCode ?? "");
  const [locationUrl, setMapUrl] = useState(row?.locationUrl ?? "");
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        token,
        name: name.trim(),
        phone,
        locationUrl: locationUrl.trim(),
        city,
        district,
        street,
        buildingNumber,
        subNumber,
        postalCode,
      };
      return row
        ? await api.updateBranch({ ...payload, id: row.id })
        : await api.createBranch({ ...payload, clientId: client.id });
    },
    onSuccess: () => {
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("اكتب اسم الفرع");
      return;
    }
    if (locationUrl.trim() && !/^https?:\/\//i.test(locationUrl.trim())) {
      setError("رابط الموقع يجب أن يبدأ بـ https:// — انسخه من الخريطة كما هو.");
      return;
    }
    save.mutate();
  };
  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-xl border border-[var(--gold)] bg-[var(--surface)] p-3"
    >
      <div className="text-sm font-bold">{row ? "تعديل فرع" : "فرع جديد"}</div>
      <Field label="اسم الفرع *">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="اكتب اسم الفرع" />
      </Field>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <span className="mb-1 block text-xs text-[var(--dim)]">الرقم الضريبي (من العميل — للقراءة فقط)</span>
          <div className="rounded-lg bg-[var(--surface-alt)] px-3 py-2" dir="ltr">{client.taxNumber || "—"}</div>
        </div>
        <div>
          <span className="mb-1 block text-xs text-[var(--dim)]">السجل التجاري (من العميل — للقراءة فقط)</span>
          <div className="rounded-lg bg-[var(--surface-alt)] px-3 py-2" dir="ltr">{client.crNumber || "—"}</div>
        </div>
      </div>
      <Field label="رقم الجوال">
        <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" />
      </Field>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="المدينة">
          <input className={inputCls} value={city} onChange={(e) => setCity(e.target.value)} />
        </Field>
        <Field label="الحي">
          <input className={inputCls} value={district} onChange={(e) => setDistrict(e.target.value)} />
        </Field>
        <Field label="الشارع">
          <input className={inputCls} value={street} onChange={(e) => setStreet(e.target.value)} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="رقم المبنى">
          <input className={inputCls} value={buildingNumber} onChange={(e) => setBuildingNumber(e.target.value)} dir="ltr" />
        </Field>
        <Field label="الرقم الفرعي">
          <input className={inputCls} value={subNumber} onChange={(e) => setSubNumber(e.target.value)} dir="ltr" />
        </Field>
        <Field label="رمز البريد">
          <input className={inputCls} value={postalCode} onChange={(e) => setPostalCode(e.target.value)} dir="ltr" />
        </Field>
      </div>
      <Field label="رابط موقع الفرع (انسخ الرابط من الخريطة والصقه هنا)">
        <input
          className={inputCls}
          value={locationUrl}
          onChange={(e) => setMapUrl(e.target.value)}
          dir="ltr"
          placeholder="https://maps.app.goo.gl/…"
        />
      </Field>
      <MapQr
        url={locationUrl}
        title={`موقع الفرع — ${name.trim() || "فرع جديد"} (${client.name})`}
        lines={[
          name.trim(),
          [city, district, street, buildingNumber].filter(Boolean).join("، "),
        ].filter(Boolean)}
      />
      {error && <ErrorBox message={error} />}
      <div className="flex justify-end gap-2 pt-1">
        <Btn variant="ghost" onClick={onClose}>إلغاء</Btn>
        <Btn variant="gold" type="submit" disabled={save.isPending}>حفظ الفرع</Btn>
      </div>
    </form>
  );
}

function ProjectForm({
  row,
  clients,
  onClose,
}: {
  row: ProjectRow | null;
  clients: ClientRow[];
  onClose: () => void;
}) {
  const { token } = useSession();
  const qc = useQueryClient();
  const [clientId, setClientId] = useState(row?.clientId ?? clients[0]?.id ?? 0);
  // v001.004 (ق-002): خانتي «نوع العمل المطلوب» و«عنوان الموقع» أُخفيتا من
  // النافذة؛ يُرسل type وaddress فارغين ويقبلها الخادم، وعمودا قاعدة
  // البيانات والبيانات القديمة باقية دون حذف.
  const [description, setDescription] = useState(row?.description ?? "");
  const [serial, setSerial] = useState(row?.serial ?? "");
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      if (row) {
        // E-06: عند تعديل مشروع قديم يُحفظ type/address القدمان كما هما —
        // لا يُرسل "" فوقهما أبداً (النافذة لا تعرضهما أصلاً).
        return await api.updateProject({
          token,
          id: row.id,
          type: row.type,
          address: row.address,
          description,
          serial: serial.trim(),
        });
      }
      return await api.createProject({
        token,
        clientId,
        type: "",
        address: "",
        description,
        ...(serial.trim() ? { serial: serial.trim() } : {}),
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!row && !clientId) {
      setError("اختر العميل");
      return;
    }
    save.mutate();
  };
  return (
    <Modal title={row ? `تعديل مشروع ${row.serial}` : "تقديم مشروع جديد"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {!row && (
          <Field label="العميل *">
            <select {...FIELDS.createProject.clientId} className={inputCls} value={clientId} onChange={(e) => setClientId(Number(e.target.value))} aria-label="العميل">
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
        )}
        <Field label="وصف العمل المطلوب">
          <textarea {...FIELDS.createProject.description} className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
        </Field>
        <Field label={row ? "رقم المشروع (فريد — لا يتكرر)" : "رقم المشروع (اختياري — تلقائي إن تُرك فارغًا)"}>
          <input {...FIELDS.createProject.serial} className={inputCls} value={serial} onChange={(e) => setSerial(e.target.value)} dir="ltr" placeholder="P-0001" />
        </Field>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2 pt-1">
          <Btn variant="ghost" onClick={onClose}>إلغاء</Btn>
          <Btn variant="gold" type="submit" disabled={save.isPending}>حفظ</Btn>
        </div>
      </form>
    </Modal>
  );
}

function AssignModal({
  project,
  technicians,
  onClose,
}: {
  project: ProjectRow;
  technicians: { id: number; fullName: string; phone: string; role: string }[];
  onClose: () => void;
}) {
  const { token } = useSession();
  const qc = useQueryClient();
  const already = new Set(project.assignments.map((a) => a.technicianId));
  const [selected, setSelected] = useState<number[]>([]);
  const [error, setError] = useState("");
  const assign = useMutation({
    mutationFn: async () =>
      await api.assignTechnicians({ token, projectId: project.id, technicianIds: selected }),
    onSuccess: () => {
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });
  const remove = useMutation({
    mutationFn: async (assignmentId: number) =>
      await api.removeAssignment({ token, assignmentId }),
    onSuccess: () => void qc.invalidateQueries(),
  });
  const shortNotice =
    "لديك مهمة جديدة في نظام إدارة مشاريع بصمة المشاعر — سجّل دخولك باسم المستخدم الخاص بك لعرض تفاصيل المهمة واعتمادها.";
  return (
    <Modal title={`إسناد فنيين — ${project.serial}`} onClose={onClose}>
      {project.assignments.length > 0 && (
        <div className="mb-4 space-y-2">
          <div className="text-sm font-bold">المسندون حاليًا:</div>
          {project.assignments.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-alt)] px-3 py-2 text-sm">
              <span>
                {a.technicianName}
                {a.acceptedAt && (
                  <span className="mr-2 font-semibold text-emerald-700 dark:text-emerald-300">
                    معتمدة ✓ {fmtDateTime(a.acceptedAt)}
                  </span>
                )}
              </span>
              <span className="flex gap-1">
                {a.technicianPhone && (
                  <a
                    className="rounded-lg bg-emerald-600 px-2 py-1 text-xs font-bold text-white"
                    href={waLink(a.technicianPhone, shortNotice)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    واتساب — إشعار مختصر
                  </a>
                )}
                {!a.acceptedAt && (
                  <button
                    type="button"
                    aria-label="إزالة الإسناد"
                    className="rounded-lg px-2 py-1 text-[var(--danger)]"
                    onClick={() => remove.mutate(a.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-2">
        <div className="text-sm font-bold">اختر الفنيين للإسناد:</div>
        {technicians.filter((t) => !already.has(t.id)).length === 0 && (
          <p className="text-sm text-[var(--dim)]">
            لا يوجد فنيون متاحون — أنشئ حسابات فنيين من شاشة المستخدمين أولًا.
          </p>
        )}
        {technicians
          .filter((t) => !already.has(t.id))
          .map((t) => (
            <label key={t.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={selected.includes(t.id)}
                onChange={(e) =>
                  setSelected((prev) =>
                    e.target.checked ? [...prev, t.id] : prev.filter((x) => x !== t.id),
                  )
                }
              />
              <span className="font-medium">{t.fullName}</span>
              {t.phone && <span className="text-sm text-[var(--dim)]" dir="ltr">{t.phone}</span>}
            </label>
          ))}
      </div>
      {error && <div className="mt-3"><ErrorBox message={error} /></div>}
      <div className="mt-4 flex justify-end gap-2">
        <Btn variant="ghost" onClick={onClose}>إغلاق</Btn>
        <Btn
          variant="gold"
          disabled={selected.length === 0 || assign.isPending}
          onClick={() => assign.mutate()}
        >
          <Send size={15} /> إسناد وإشعار الفنيين
        </Btn>
      </div>
      <p className="mt-3 text-xs leading-5 text-[var(--dim)]">
        يصل الفني إشعار داخل النظام فيه العنوان واسم العميل ورقم جواله والعمل
        المطلوب. رسالة الواتساب مختصرة فقط ولا تحمل أي تفاصيل عن المهمة.
      </p>
    </Modal>
  );
}

function DecisionModal({
  project,
  decision,
  onClose,
}: {
  project: ProjectRow;
  decision: "accepted" | "rejected";
  onClose: () => void;
}) {
  const { token } = useSession();
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () =>
      await api.decideInspection({ token, projectId: project.id, decision, reason }),
    onSuccess: () => {
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });
  return (
    <Modal
      title={decision === "accepted" ? `قبول معاينة ${project.serial}` : `رفض معاينة ${project.serial}`}
      onClose={onClose}
    >
      {decision === "accepted" ? (
        <p className="mb-4 leading-7">
          بقبول المعاينة يبدأ العمل مباشرة: ينتقل المشروع إلى شاشة عروض الأسعار
          لإعداد عرض السعر بالمواد.
        </p>
      ) : (
        <Field label="سبب الرفض (موثق) *">
          <textarea {...FIELDS.decideInspection.reason} className={inputCls} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
      {error && <div className="mt-3"><ErrorBox message={error} /></div>}
      <div className="mt-4 flex justify-end gap-2">
        <Btn variant="ghost" onClick={onClose}>إلغاء</Btn>
        <Btn
          variant={decision === "accepted" ? "gold" : "danger"}
          disabled={save.isPending || (decision === "rejected" && !reason.trim())}
          onClick={() => save.mutate()}
        >
          {decision === "accepted" ? "قبول المعاينة" : "رفض المعاينة"}
        </Btn>
      </div>
    </Modal>
  );
}

// ================================================================ my tasks
export function MyTasks() {
  const { token, user } = useSession();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["my-tasks"],
    queryFn: () => api.listMyTasks({ token }),
  });
  const [mediaFor, setMediaFor] = useState<number | null>(null);
  const [reportFor, setReportFor] = useState<number | null>(null);
  const [report, setReport] = useState("");
  const [error, setError] = useState("");
  const accept = useMutation({
    mutationFn: async (assignmentId: number) =>
      await api.acceptTask({ token, assignmentId }),
    onSuccess: () => void qc.invalidateQueries(),
  });
  const submit = useMutation({
    mutationFn: async (projectId: number) =>
      await api.submitSiteReport({ token, projectId, report: report.trim() }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setReportFor(null);
      setReport("");
    },
    onError: (e) => setError(errMsg(e)),
  });

  // Keep the media modal mounted per project
  useEffect(() => {
    if (mediaFor === null) setReportFor(null);
  }, [mediaFor]);

  if (q.isLoading) return <LoadingBox />;
  if (q.isError) return <ErrorBox message={errMsg(q.error)} />;
  const tasks = q.data?.tasks ?? [];
  // Group by project for technicians: each assignment is a card.
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-bold">مهامي</h2>
      {tasks.length === 0 && <EmptyState text="لا توجد مهام مسندة إليك حاليًا" />}
      {tasks.map((t) => {
        const st = PROJECT_STATUS[t.status] ?? PROJECT_STATUS.new;
        const mine = t.technicianId === user.id;
        return (
          <article
            key={t.assignmentId}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold">{t.serial}</span>
              <span className="font-bold">{t.type}</span>
              {st && <Badge tone={st.tone}>{st.label}</Badge>}
              {t.acceptedAt ? (
                <Badge tone="bg-emerald-200 text-emerald-900">
                  معتمدة من الفني ✓ {fmtDateTime(t.acceptedAt)}
                </Badge>
              ) : (
                <Badge tone="bg-amber-200 text-amber-900">بانتظار اعتماد الفني</Badge>
              )}
            </div>
            <div className="mt-2 space-y-1 text-sm">
              <div>
                العميل: <b>{t.clientName}</b>
                {t.clientPhone && (
                  <>
                    {" — "}
                    <a href={`tel:${t.clientPhone}`} className="text-[var(--navy)] underline dark:text-[var(--gold)]" dir="ltr">
                      {t.clientPhone}
                    </a>
                  </>
                )}
              </div>
              {(t.address || t.clientAddress) && (
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    <MapPin size={13} className="inline" /> {t.address || t.clientAddress}
                  </span>
                  <a
                    className="text-xs font-bold text-[var(--navy)] underline dark:text-[var(--gold)]"
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t.address || t.clientAddress)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    فتح في الخرائط
                  </a>
                </div>
              )}
              {t.description && <div>العمل المطلوب: {t.description}</div>}
              {!mine && <div className="text-[var(--dim)]">الفني: {t.technicianName}</div>}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {mine && !t.acceptedAt && (
                <Btn variant="gold" onClick={() => accept.mutate(t.assignmentId)} disabled={accept.isPending}>
                  <CheckCircle2 size={15} /> اعتماد المهمة
                </Btn>
              )}
              {t.clientPhone && (
                <a href={`tel:${t.clientPhone}`}>
                  <Btn variant="soft">
                    <Phone size={15} /> اتصال بالعميل
                  </Btn>
                </a>
              )}
              <Btn variant="soft" onClick={() => setMediaFor(t.projectId)}>
                <Camera size={15} /> صور وفيديو الموقع ({t.mediaCount})
              </Btn>
              {mine && t.acceptedAt && t.status !== "inspection_sent" && t.status !== "inspection_accepted" && (
                <Btn
                  variant="navy"
                  onClick={() => {
                    setMediaFor(t.projectId);
                    setReportFor(t.projectId);
                    setReport(t.siteReport);
                    setError("");
                  }}
                >
                  <Upload size={15} /> إرسال تقرير المعاينة
                </Btn>
              )}
            </div>
            {t.status === "inspection_sent" && (
              <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">
                تقرير المعاينة مُرسل — بانتظار قرار مدير المشاريع.
              </p>
            )}
            {t.status === "inspection_accepted" && (
              <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-300">
                قُبلت المعاينة — جارٍ إعداد عرض السعر.
              </p>
            )}
          </article>
        );
      })}

      {mediaFor !== null && (
        <Modal title="صور وفيديو الموقع" onClose={() => setMediaFor(null)} wide>
          <ProjectMedia projectId={mediaFor} canUpload />
          {reportFor === mediaFor && (
            <div className="mt-4 border-t border-[var(--border)] pt-4">
              <Field label="تقرير المعاينة (ما تمت مشاهدته في الموقع والمواد المطلوبة)">
                <textarea
                  {...FIELDS.submitSiteReport.report}
                  className={inputCls}
                  rows={4}
                  value={report}
                  onChange={(e) => setReport(e.target.value)}
                  placeholder="مثال: تمت معاينة الموقع، يحتاج تركيب 8 كاميرات وكابلات…"
                />
              </Field>
              {error && <div className="mt-2"><ErrorBox message={error} /></div>}
              <div className="mt-3 flex justify-end gap-2">
                <Btn variant="ghost" onClick={() => setReportFor(null)}>لاحقًا</Btn>
                <Btn
                  variant="gold"
                  disabled={!report.trim() || submit.isPending}
                  onClick={() => submit.mutate(mediaFor)}
                >
                  <Send size={15} /> إرسال التقرير لمدير المشاريع
                </Btn>
              </div>
              <p className="mt-2 text-xs text-[var(--dim)]">
                الإرسال يتطلب رفع صورة واحدة على الأقل من الموقع.
              </p>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}


