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

type StatusFilter = "all" | "due" | "upcoming" | "done";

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
          const due = v.isDue && v.status === "scheduled";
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
                  </div>
                )}
                {v.status === "done" &&
                  (v.quotationId ? (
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
                  ))}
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
