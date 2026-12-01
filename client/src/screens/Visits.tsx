import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { api, type ApiResponse } from "../api";
import { errMsg, fmtDateTime, useDenied, type ScreenKey } from "../lib";
import {
  Badge,
  Btn,
  Confirm,
  EmptyState,
  ErrorBox,
  Field,
  LoadingBox,
  Modal,
  inputCls,
  useSession,
} from "../ui";
import { formatHijriDisplay } from "../../../server/src/visits-schedule";
import { CONTRACT_TYPES } from "../contractDoc";

type VisitRow = ApiResponse<typeof api, "listVisits">["visits"][number];

const VISIT_STATUS: Record<string, { label: string; tone: string }> = {
  scheduled: { label: "مجدولة", tone: "bg-slate-200 text-slate-800" },
  notified_secretariat: { label: "أُشعرت السكرتارية", tone: "bg-sky-200 text-sky-900" },
  notified_pm: { label: "أُشعرت إدارة المشاريع", tone: "bg-indigo-200 text-indigo-900" },
  assigned: { label: "مسندة", tone: "bg-amber-200 text-amber-900" },
  accepted: { label: "معتمدة من الفني", tone: "bg-emerald-200 text-emerald-900" },
  rejected: { label: "مرفوضة", tone: "bg-red-200 text-red-900" },
  done: { label: "منتهية", tone: "bg-emerald-300 text-emerald-950" },
};

type StatusFilter = "all" | "due" | "upcoming" | "done" | "surveys";

// ------------------------------------------------- استبيان الزيارة الميدانية (note 8 — v001.003)
// 19 بندًا بترتيب ثابت يطابق عقد الخادم (server/src/actions.ts: VISIT_SURVEY_ITEMS).
type SurveyChoice = "installation" | "maintenance" | "ok" | "note";

const SURVEY_CHOICES: { key: SurveyChoice; label: string }[] = [
  { key: "installation", label: "تركيب" },
  { key: "maintenance", label: "صيانة" },
  { key: "ok", label: "سليم" },
  { key: "note", label: "ملاحظة" },
];

const SURVEY_CHOICE_LABELS: Record<string, string> = {
  installation: "تركيب",
  maintenance: "صيانة",
  ok: "سليم",
  note: "ملاحظة",
};

const SURVEY_CHOICE_TONES: Record<string, string> = {
  installation: "bg-sky-200 text-sky-900",
  maintenance: "bg-amber-200 text-amber-900",
  ok: "bg-emerald-200 text-emerald-900",
  note: "bg-red-200 text-red-900",
};

const SURVEY_GROUPS: {
  key: "fire" | "safety";
  heading: string;
  items: { key: string; label: string }[];
}[] = [
  {
    key: "fire",
    heading: "نظام الإطفاء",
    items: [
      { key: "fire_boxes", label: "صناديق الحريق مع التمديد" },
      { key: "auto_sprinkler", label: "الرش الآلي مع التمديد" },
      { key: "dry_network", label: "الشبكة الجافة مع التمديد" },
      { key: "wet_network", label: "الشبكة الرطبة مع التمديد" },
      { key: "kitchen_suppression", label: "نظام إطفاء خاص بالمطابخ رش آلي" },
      { key: "electrical_rooms", label: "نظام إطفاء خاص بغرف الكهرباء أتوماتيك" },
      { key: "jockey_pump", label: "مضخة جوكي + ديزل + كهرباء" },
      { key: "lightning_rod", label: "مانع الصواعق" },
      { key: "gas_leak", label: "مانع شرب الغاز" },
    ],
  },
  {
    key: "safety",
    heading: "وسائل السلامة",
    items: [
      { key: "early_warning", label: "نظام الإنذار المبكر بكامل المبنى" },
      { key: "emergency_lights", label: "كشافات طوارئ" },
      { key: "generator", label: "مولد كهربائي" },
      { key: "pressure_points", label: "مواضع ضغط" },
      { key: "suction_points", label: "مواضع شفط" },
      { key: "emergency_doors", label: "أبواب طوارئ مطابقة للمواصفات" },
      { key: "alarm_exits", label: "مخارج إنذار" },
      { key: "fire_exits", label: "مخارج الحريق" },
      { key: "emergency_stairs", label: "سلم الطوارئ" },
      { key: "fire_extinguishers", label: "طفايات حريق (فحص كل ستة أشهر)" },
    ],
  },
];

const SURVEY_ALL_ITEMS = SURVEY_GROUPS.flatMap((g) => g.items);

/** يقرأ ملفًا إلى base64 مجردة من بادئة data:…;base64, */
function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      const comma = text.indexOf(",");
      resolve(comma >= 0 ? text.slice(comma + 1) : text);
    };
    reader.onerror = () => reject(new Error("تعذّر قراءة الملف المرفق"));
    reader.readAsDataURL(file);
  });
}

export function Visits({ go }: { go: (s: ScreenKey) => void }) {
  const { token, user } = useSession();
  const qc = useQueryClient();
  const denied = useDenied();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [error, setError] = useState("");
  const [confirmDel, setConfirmDel] = useState<VisitRow | null>(null);
  const [assignTech, setAssignTech] = useState<Record<number, number>>({});
  const [rejectReason, setRejectReason] = useState<Record<number, string>>({});
  const [showReject, setShowReject] = useState<Record<number, boolean>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  // حالة استبيان الزيارة — لكل زيارة على حدة.
  const [showSurveyForm, setShowSurveyForm] = useState<Record<number, boolean>>({});
  const [surveyChoices, setSurveyChoices] = useState<
    Record<number, Partial<Record<string, SurveyChoice>>>
  >({});
  const [surveyNotes, setSurveyNotes] = useState<
    Record<number, Record<string, string>>
  >({});
  const [surveyFiles, setSurveyFiles] = useState<Record<number, File[]>>({});
  const [surveySent, setSurveySent] = useState<Record<number, boolean>>({});
  const [viewSurveyVisit, setViewSurveyVisit] = useState<VisitRow | null>(null);

  const visitsQ = useQuery({
    queryKey: ["visits"],
    queryFn: () => api.listVisits({ token }),
  });
  // قائمة الفنيين تُطلب فقط لمن يمكنه الإسناد (مدير النظام / مدير المشاريع)
  // حتى لا يرفض الخادم الطلب لبقية الأدوار.
  const canAssign = user.role === "admin" || user.role === "projects_manager";
  const techsQ = useQuery({
    queryKey: ["technicians"],
    queryFn: () => api.listTechnicians({ token }),
    enabled: canAssign,
  });

  const invalidate = () => void qc.invalidateQueries();
  const onError = (e: unknown) => {
    setError(errMsg(e));
    denied.report(e);
  };
  // يحق لمدير النظام / مدير المشاريع / المدير العام مراجعة استبيان مُرسَل
  // لم يُراجَع بعد.
  const canReviewSurveyFor = (v: VisitRow) =>
    (user.role === "admin" ||
      user.role === "projects_manager" ||
      user.role === "gm") &&
    v.surveyStatus === "submitted";

  const notifySecretariat = useMutation({
    mutationFn: async (visitId: number) =>
      await api.notifySecretariat({ token, visitId }),
    onSuccess: () => {
      invalidate();
      setError("");
    },
    onError,
  });
  const notifyPm = useMutation({
    mutationFn: async (visitId: number) =>
      await api.notifyProjectsManagement({ token, visitId }),
    onSuccess: () => {
      invalidate();
      setError("");
    },
    onError,
  });
  const assign = useMutation({
    mutationFn: async (args: { visitId: number; technicianId: number }) =>
      await api.assignVisitTechnician({ token, ...args }),
    onSuccess: () => {
      invalidate();
      setError("");
    },
    onError,
  });
  const accept = useMutation({
    mutationFn: async (visitId: number) =>
      await api.acceptVisitTask({ token, visitId }),
    onSuccess: () => {
      invalidate();
      setError("");
    },
    onError,
  });
  const reject = useMutation({
    mutationFn: async (args: { visitId: number; reason?: string }) =>
      await api.rejectVisitTask({ token, ...args }),
    onSuccess: () => {
      invalidate();
      setError("");
      setShowReject({});
    },
    onError,
  });
  const recordNotes = useMutation({
    mutationFn: async (args: { visitId: number; notes: string }) =>
      await api.recordVisitNotes({ token, ...args }),
    onSuccess: () => {
      invalidate();
      setError("");
    },
    onError,
  });
  const createQuotation = useMutation({
    mutationFn: async (visitId: number) =>
      await api.createQuotationFromVisit({ token, visitId }),
    onSuccess: () => {
      invalidate();
      setError("");
      go("quotations");
    },
    onError,
  });
  const submitSurvey = useMutation({
    mutationFn: async (visitId: number) => {
      const choices = surveyChoices[visitId] ?? {};
      const notesMap = surveyNotes[visitId] ?? {};
      const items = SURVEY_ALL_ITEMS.map((it) => ({
        itemKey: it.key,
        choice: choices[it.key] as SurveyChoice,
        note:
          choices[it.key] === "note" ? (notesMap[it.key] ?? "").trim() : "",
      }));
      const files = surveyFiles[visitId] ?? [];
      const media = await Promise.all(
        files.map(async (f) => ({
          kind: (f.type.startsWith("video/") ? "video" : "photo") as
            | "video"
            | "photo",
          fileName: f.name,
          mimeType: f.type,
          dataBase64: await readFileAsBase64(f),
        })),
      );
      return await api.submitVisitSurvey({ token, visitId, items, media });
    },
    onSuccess: (_data, visitId) => {
      invalidate();
      setError("");
      setSurveySent((prev) => ({ ...prev, [visitId]: true }));
      setShowSurveyForm((prev) => ({ ...prev, [visitId]: false }));
    },
    onError,
  });
  const delVisit = useMutation({
    mutationFn: async (id: number) => await api.deleteVisit({ token, visitId: id }),
    onSuccess: () => {
      invalidate();
      setConfirmDel(null);
      setError("");
    },
    onError: (e) => {
      setError(errMsg(e));
      denied.report(e);
      setConfirmDel(null);
    },
  });

  if (visitsQ.isLoading) return <LoadingBox />;
  if (visitsQ.isError) return <ErrorBox message={errMsg(visitsQ.error)} />;

  const all = visitsQ.data?.visits ?? [];
  const filtered = all.filter((v) => {
    if (statusFilter === "due" && !v.isDue) return false;
    if (statusFilter === "upcoming" && !(v.status === "scheduled" && !v.isDue))
      return false;
    if (statusFilter === "done" && v.status !== "done") return false;
    if (statusFilter === "surveys" && !v.hasSurvey) return false;
    if (typeFilter && v.contractType !== typeFilter) return false;
    return true;
  });
  const dueCount = all.filter((v) => v.isDue).length;

  const filterBtn = (key: StatusFilter, label: string) => (
    <button
      key={key}
      type="button"
      onClick={() => setStatusFilter(key)}
      className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
        statusFilter === key
          ? "bg-[var(--navy)] font-bold text-white"
          : "bg-[var(--surface-alt)] text-[var(--text)] hover:brightness-95"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">الزيارات الشهرية</h2>
        {dueCount > 0 && (
          <Badge tone="bg-amber-200 text-amber-900">
            {dueCount} زيارة مستحقة
          </Badge>
        )}
      </div>
      <p className="text-sm text-[var(--dim)]">
        تُنشأ الزيارات تلقائيًا عند تجهيز أي عقد: الزيارة الأولى بتاريخ اعتماد
        العقد، ثم زيارة في بداية كل شهر هجري طوال مدة العقد.
      </p>
      {error && <ErrorBox message={error} />}
      <div className="flex flex-wrap items-center gap-2">
        {filterBtn("all", "الكل")}
        {filterBtn("due", "مستحقة")}
        {filterBtn("upcoming", "قادمة")}
        {filterBtn("done", "مكتملة")}
        {filterBtn("surveys", "الاستبيانات")}
        <select
          className={`${inputCls} w-auto`}
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          aria-label="نوع العقد"
        >
          <option value="">كل أنواع العقود</option>
          {CONTRACT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
      {all.length === 0 && (
        <EmptyState text="لا توجد زيارات بعد — تُنشأ الزيارات تلقائيًا عند تجهيز أي عقد" />
      )}
      {all.length > 0 && filtered.length === 0 && (
        <EmptyState text="لا توجد زيارات مطابقة للتصفية الحالية" />
      )}
      <div className="space-y-3">
        {filtered.map((v) => {
          const st =
            VISIT_STATUS[v.status] ?? {
              label: "مجدولة",
              tone: "bg-slate-200 text-slate-800",
            };
          const techId = assignTech[v.id] ?? 0;
          const isMine = v.technicianId === user.id;
          const canNotifyPm =
            user.role === "admin" || user.role === "secretariat";
          const canQuote =
            user.role === "admin" || user.role === "projects_manager";
          const canViewSurvey =
            isMine ||
            user.role === "admin" ||
            user.role === "projects_manager" ||
            user.role === "gm";
          const due = v.isDue && v.status === "scheduled";
          // حالة الاستبيان لهذه الزيارة (للتحقق من اكتمال النموذج قبل الإرسال).
          const sChoices = surveyChoices[v.id] ?? {};
          const sNotes = surveyNotes[v.id] ?? {};
          const sFiles = surveyFiles[v.id] ?? [];
          const surveyComplete = SURVEY_ALL_ITEMS.every((it) => {
            const c = sChoices[it.key];
            if (!c) return false;
            if (c === "note" && !(sNotes[it.key] ?? "").trim()) return false;
            return true;
          });
          return (
            <article
              key={v.id}
              className={`rounded-xl border bg-[var(--surface)] p-4 ${
                due
                  ? "border-amber-400 bg-amber-50 dark:bg-amber-950/40"
                  : "border-[var(--border)]"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold">{v.contractSerial}</span>
                    <span className="font-bold">{v.contractType}</span>
                    <Badge tone={st.tone}>{st.label}</Badge>
                    {due && (
                      <Badge tone="bg-amber-300 text-amber-950">مستحقة الآن</Badge>
                    )}
                  </div>
                  <div className="mt-1 text-sm text-[var(--dim)]">
                    زيارة رقم {v.visitNo} — العميل: {v.clientName}
                    {v.projectSerial && ` — مشروع ${v.projectSerial}`}
                  </div>
                  <div className="mt-0.5 text-sm">
                    موعد الزيارة:{" "}
                    <span className="font-bold">
                      {formatHijriDisplay(v.scheduledDateHijri)}
                    </span>
                  </div>
                  {v.technicianName && (
                    <div className="mt-0.5 text-sm text-[var(--dim)]">
                      الفني: {v.technicianName}
                    </div>
                  )}
                  {v.acceptedAt && (
                    <div className="mt-1">
                      <Badge tone="bg-emerald-200 text-emerald-900">
                        معتمدة من الفني ✓ — {fmtDateTime(v.acceptedAt)}
                      </Badge>
                    </div>
                  )}
                  {v.hasSurvey && (
                    <div className="mt-1">
                      <Badge
                        tone={
                          v.surveyStatus === "reviewed"
                            ? "bg-emerald-200 text-emerald-900"
                            : "bg-amber-200 text-amber-900"
                        }
                      >
                        {v.surveyStatus === "reviewed"
                          ? "استبيان مُراجَع"
                          : "استبيان مُرسل — بانتظار المراجعة"}
                      </Badge>
                    </div>
                  )}
                  {v.notes && (
                    <div className="mt-1 text-sm">
                      <span className="font-medium">الملاحظات: </span>
                      {v.notes}
                    </div>
                  )}
                  {v.quotationSerial && (
                    <div className="mt-1 text-sm font-medium text-emerald-700 dark:text-emerald-300">
                      عرض السعر {v.quotationSerial}
                    </div>
                  )}
                </div>
                <div className="flex gap-1">
                  {v.status === "scheduled" && (
                    <Btn
                      variant="soft"
                      onClick={() => setConfirmDel(v)}
                      ariaLabel="حذف الزيارة"
                    >
                      <Trash2 size={15} />
                    </Btn>
                  )}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {surveySent[v.id] && (
                  <div className="w-full rounded-lg bg-emerald-100 px-3 py-2 text-sm font-medium text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                    تم إرسال الاستبيان إلى إدارة المشاريع بنجاح ✓
                  </div>
                )}
                {v.status === "scheduled" && v.isDue && (
                  <Btn
                    variant="gold"
                    disabled={notifySecretariat.isPending}
                    onClick={() => notifySecretariat.mutate(v.id)}
                  >
                    إشعار السكرتارية
                  </Btn>
                )}
                {v.status === "notified_secretariat" && canNotifyPm && (
                  <Btn
                    variant="gold"
                    disabled={notifyPm.isPending}
                    onClick={() => notifyPm.mutate(v.id)}
                  >
                    إشعار إدارة المشاريع
                  </Btn>
                )}
                {(v.status === "notified_pm" || v.status === "rejected") &&
                  canAssign && (
                    <>
                      <select
                        className={`${inputCls} w-auto`}
                        value={techId}
                        onChange={(e) =>
                          setAssignTech((prev) => ({
                            ...prev,
                            [v.id]: Number(e.target.value),
                          }))
                        }
                        aria-label="الفني المسند إليه الزيارة"
                      >
                        <option value={0}>اختر الفني…</option>
                        {techsQ.data?.technicians.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.fullName}
                          </option>
                        ))}
                      </select>
                      <Btn
                        variant="gold"
                        disabled={!(techId > 0) || assign.isPending}
                        onClick={() =>
                          assign.mutate({
                            visitId: v.id,
                            technicianId: techId,
                          })
                        }
                      >
                        إسناد للفني
                      </Btn>
                    </>
                  )}
                {v.status === "assigned" && isMine && (
                  <>
                    <Btn
                      variant="gold"
                      disabled={accept.isPending}
                      onClick={() => accept.mutate(v.id)}
                    >
                      اعتماد المهمة
                    </Btn>
                    <Btn
                      variant="ghost"
                      onClick={() =>
                        setShowReject((prev) => ({
                          ...prev,
                          [v.id]: !prev[v.id],
                        }))
                      }
                    >
                      رفض
                    </Btn>
                  </>
                )}
                {v.status === "assigned" && !isMine && v.technicianName && (
                  <span className="text-sm text-[var(--dim)]">
                    بانتظار اعتماد الفني {v.technicianName}
                  </span>
                )}
                {v.status === "accepted" && isMine && (
                  <div className="w-full space-y-2">
                    <Field label="ملاحظات الزيارة">
                      <textarea
                        className={inputCls}
                        rows={2}
                        value={notes[v.id] ?? ""}
                        onChange={(e) =>
                          setNotes((prev) => ({
                            ...prev,
                            [v.id]: e.target.value,
                          }))
                        }
                        placeholder="اكتب ملاحظات الزيارة…"
                      />
                    </Field>
                    <Btn
                      variant="gold"
                      disabled={
                        !(notes[v.id] ?? "").trim() || recordNotes.isPending
                      }
                      onClick={() =>
                        recordNotes.mutate({
                          visitId: v.id,
                          notes: (notes[v.id] ?? "").trim(),
                        })
                      }
                    >
                      تسجيل الملاحظات وإنهاء الزيارة
                    </Btn>
                    {!surveySent[v.id] && !v.hasSurvey && (
                      <Btn
                        variant="soft"
                        onClick={() =>
                          setShowSurveyForm((prev) => ({
                            ...prev,
                            [v.id]: !prev[v.id],
                          }))
                        }
                      >
                        {showSurveyForm[v.id]
                          ? "إخفاء الاستبيان"
                          : "تعبئة استبيان الزيارة"}
                      </Btn>
                    )}
                  </div>
                )}
                {v.status === "accepted" &&
                  isMine &&
                  showSurveyForm[v.id] &&
                  !surveySent[v.id] &&
                  !v.hasSurvey && (
                    <div className="w-full space-y-4 rounded-lg border border-[var(--border)] bg-[var(--surface-alt)] p-3">
                      {SURVEY_GROUPS.map((g) => (
                        <div key={g.key} className="space-y-2">
                          <h4 className="font-bold">{g.heading}</h4>
                          {g.items.map((it) => (
                            <div
                              key={it.key}
                              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-medium">
                                  {it.label}
                                </span>
                                <div className="flex flex-wrap gap-3">
                                  {SURVEY_CHOICES.map((c) => (
                                    <label
                                      key={c.key}
                                      className="flex cursor-pointer items-center gap-1 text-sm"
                                    >
                                      <input
                                        type="radio"
                                        name={`survey-${v.id}-${it.key}`}
                                        checked={sChoices[it.key] === c.key}
                                        onChange={() =>
                                          setSurveyChoices((prev) => ({
                                            ...prev,
                                            [v.id]: {
                                              ...(prev[v.id] ?? {}),
                                              [it.key]: c.key,
                                            },
                                          }))
                                        }
                                      />
                                      {c.label}
                                    </label>
                                  ))}
                                </div>
                              </div>
                              {sChoices[it.key] === "note" && (
                                <textarea
                                  className={`${inputCls} mt-2`}
                                  rows={2}
                                  value={sNotes[it.key] ?? ""}
                                  onChange={(e) =>
                                    setSurveyNotes((prev) => ({
                                      ...prev,
                                      [v.id]: {
                                        ...(prev[v.id] ?? {}),
                                        [it.key]: e.target.value,
                                      },
                                    }))
                                  }
                                  placeholder="اكتب الملاحظة…"
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      ))}
                      <Field label="صور / فيديو من الموقع (اختياري — حد أقصى 10 ملفات)">
                        <input
                          type="file"
                          accept="image/*,video/*"
                          multiple
                          className={inputCls}
                          onChange={(e) => {
                            const picked = Array.from(e.target.files ?? []);
                            if (picked.length === 0) return;
                            setSurveyFiles((prev) => ({
                              ...prev,
                              [v.id]: [...(prev[v.id] ?? []), ...picked].slice(
                                0,
                                10,
                              ),
                            }));
                            e.target.value = "";
                          }}
                        />
                      </Field>
                      {sFiles.length > 0 && (
                        <div className="space-y-1">
                          {sFiles.map((f, i) => (
                            <div
                              key={`${f.name}-${i}`}
                              className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-sm"
                            >
                              <span className="truncate">{f.name}</span>
                              <Btn
                                variant="ghost"
                                ariaLabel={`إزالة ${f.name}`}
                                onClick={() =>
                                  setSurveyFiles((prev) => ({
                                    ...prev,
                                    [v.id]: (prev[v.id] ?? []).filter(
                                      (_f, j) => j !== i,
                                    ),
                                  }))
                                }
                              >
                                إزالة
                              </Btn>
                            </div>
                          ))}
                        </div>
                      )}
                      <Btn
                        variant="gold"
                        disabled={!surveyComplete || submitSurvey.isPending}
                        onClick={() => submitSurvey.mutate(v.id)}
                      >
                        إرسال الاستبيان لإدارة المشاريع
                      </Btn>
                    </div>
                  )}
                {v.status === "done" && (
                  <>
                    {v.quotationId ? (
                      <span className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
                        تم إنشاء عرض السعر {v.quotationSerial}
                      </span>
                    ) : (
                      canQuote && (
                        <Btn
                          variant="gold"
                          disabled={createQuotation.isPending}
                          onClick={() => createQuotation.mutate(v.id)}
                        >
                          عمل عرض سعر
                        </Btn>
                      )
                    )}
                    {v.hasSurvey && canViewSurvey && (
                      <Btn
                        variant="soft"
                        onClick={() => setViewSurveyVisit(v)}
                      >
                        عرض الاستبيان
                      </Btn>
                    )}
                  </>
                )}
              </div>

              {showReject[v.id] && v.status === "assigned" && isMine && (
                <div className="mt-3 space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-alt)] p-3">
                  <Field label="سبب الرفض (اختياري)">
                    <input
                      className={inputCls}
                      value={rejectReason[v.id] ?? ""}
                      onChange={(e) =>
                        setRejectReason((prev) => ({
                          ...prev,
                          [v.id]: e.target.value,
                        }))
                      }
                      placeholder="اكتب سبب رفض المهمة…"
                    />
                  </Field>
                  <div className="flex justify-end gap-2">
                    <Btn
                      variant="ghost"
                      onClick={() =>
                        setShowReject((prev) => ({ ...prev, [v.id]: false }))
                      }
                    >
                      إلغاء
                    </Btn>
                    <Btn
                      variant="danger"
                      disabled={reject.isPending}
                      onClick={() =>
                        reject.mutate({
                          visitId: v.id,
                          reason: (rejectReason[v.id] ?? "").trim() || undefined,
                        })
                      }
                    >
                      تأكيد الرفض
                    </Btn>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
      {viewSurveyVisit && (
        <SurveyViewer
          visit={viewSurveyVisit}
          canReview={canReviewSurveyFor(viewSurveyVisit)}
          onClose={() => setViewSurveyVisit(null)}
        />
      )}
      {confirmDel && (
        <Confirm
          text={`حذف الزيارة رقم ${confirmDel.visitNo} للعقد ${confirmDel.contractSerial} نهائيًا؟`}
          confirmLabel="حذف نهائي"
          onCancel={() => setConfirmDel(null)}
          onConfirm={() => delVisit.mutate(confirmDel.id)}
          busy={delVisit.isPending}
        />
      )}
    </div>
  );
}

// ------------------------------------------------- عرض استبيان زيارة (قراءة فقط + مراجعة)
function SurveyViewer({
  visit,
  canReview,
  onClose,
}: {
  visit: VisitRow;
  canReview: boolean;
  onClose: () => void;
}) {
  const { token } = useSession();
  const qc = useQueryClient();
  const denied = useDenied();
  const [reviewNote, setReviewNote] = useState("");
  const [error, setError] = useState("");

  const surveyQ = useQuery({
    queryKey: ["visitSurvey", visit.id],
    queryFn: () => api.getVisitSurvey({ token, visitId: visit.id }),
  });

  const review = useMutation({
    mutationFn: async (surveyId: number) =>
      await api.reviewVisitSurvey({
        token,
        surveyId,
        reviewNote: reviewNote.trim(),
      }),
    onSuccess: () => {
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => {
      setError(errMsg(e));
      denied.report(e);
    },
  });

  const survey = surveyQ.data?.survey;
  const items = surveyQ.data?.items ?? [];
  const media = surveyQ.data?.media ?? [];

  return (
    <Modal
      title={`استبيان الزيارة — ${visit.contractSerial}`}
      onClose={onClose}
      wide
    >
      {surveyQ.isLoading && <LoadingBox />}
      {surveyQ.isError && <ErrorBox message={errMsg(surveyQ.error)} />}
      {error && <ErrorBox message={error} />}
      {survey && (
        <div className="space-y-4">
          <div className="space-y-1 text-sm">
            <div>
              العميل: <span className="font-bold">{survey.clientName}</span>
              {" — "}زيارة رقم {survey.visitNo}
            </div>
            <div>
              الفني: <span className="font-bold">{survey.technicianName}</span>
              {" — "}أُرسل {fmtDateTime(survey.submittedAt)}
            </div>
            <div>
              <Badge
                tone={
                  survey.status === "reviewed"
                    ? "bg-emerald-200 text-emerald-900"
                    : "bg-amber-200 text-amber-900"
                }
              >
                {survey.status === "reviewed"
                  ? "مُراجَع"
                  : "مُرسَل — بانتظار المراجعة"}
              </Badge>
            </div>
            {survey.status === "reviewed" && (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-alt)] p-2">
                <span className="font-medium">ملاحظة المراجعة: </span>
                {survey.reviewNote || "—"}
                {survey.reviewedByName && (
                  <div className="mt-0.5 text-[var(--dim)]">
                    راجعه {survey.reviewedByName}
                    {survey.reviewedAt && ` — ${fmtDateTime(survey.reviewedAt)}`}
                  </div>
                )}
              </div>
            )}
          </div>

          {SURVEY_GROUPS.map((g) => {
            const groupItems = items.filter((i) => i.itemGroup === g.key);
            if (groupItems.length === 0) return null;
            return (
              <div key={g.key} className="space-y-2">
                <h4 className="font-bold">{g.heading}</h4>
                {groupItems.map((i) => (
                  <div
                    key={i.itemKey}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-alt)] p-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium">{i.itemLabel}</span>
                      <Badge
                        tone={
                          SURVEY_CHOICE_TONES[i.choice] ??
                          "bg-slate-200 text-slate-800"
                        }
                      >
                        {SURVEY_CHOICE_LABELS[i.choice] ?? i.choice}
                      </Badge>
                    </div>
                    {i.note && (
                      <div className="mt-1 text-sm">
                        <span className="font-medium">الملاحظة: </span>
                        {i.note}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })}

          {media.length > 0 && (
            <div className="space-y-2">
              <h4 className="font-bold">الوسائط المرفقة</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                {media.map((m) => (
                  <div
                    key={m.id}
                    className="space-y-1 rounded-lg border border-[var(--border)] p-2"
                  >
                    {m.kind === "video" ? (
                      <video
                        controls
                        src={m.url}
                        className="max-h-64 w-full rounded-lg bg-black"
                      />
                    ) : (
                      <img
                        src={m.url}
                        alt={m.fileName}
                        className="max-h-64 w-full rounded-lg object-contain"
                      />
                    )}
                    <a
                      href={m.url}
                      download={m.fileName || undefined}
                      target="_blank"
                      rel="noreferrer"
                      className="block truncate text-sm text-[var(--navy)] underline dark:text-sky-300"
                    >
                      {m.fileName || (m.kind === "video" ? "فيديو" : "صورة")}
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          {canReview && survey.status === "submitted" && (
            <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-alt)] p-3">
              <Field label="ملاحظة المراجعة (اختياري)">
                <textarea
                  className={inputCls}
                  rows={2}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="اكتب ملاحظة المراجعة…"
                />
              </Field>
              <div className="flex justify-end">
                <Btn
                  variant="gold"
                  disabled={review.isPending}
                  onClick={() => review.mutate(survey.id)}
                >
                  تمت المراجعة
                </Btn>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
