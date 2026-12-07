import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
CheckCircle2,
ChevronDown,
FileText,
Plus,
Printer,
Search,
Send,
Trash2,
XCircle,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../../server/src/actions";
import { api, type ApiResponse } from "../api";
import {
QUOTATION_KIND,
QUOTATION_STATUS,
errMsg,
fmt,
fmtDate,
useDenied,
waLink,
} from "../lib";
import { LocationQr } from "../qr";
import {
Badge,
Btn,
Confirm,
EmptyState,
ErrorBox,
Field,
ItemNameInput,
ItemPickerModal,
LetterheadDoc,
LoadingBox,
Modal,
inputCls,
useCan,
usePrint,
useSession,
type CatalogItem,
} from "../ui";

const FIELDS = actionFields<typeof Actions>();

export type QuotationRow = ApiResponse<typeof api, "listQuotations">["quotations"][number];
type Settings = ApiResponse<typeof api, "getSettings">;

export function useQuotations() {
  const { token } = useSession();
  return useQuery({
    queryKey: ["quotations"],
    queryFn: () => api.listQuotations({ token }),
  });
}

export function useSettings() {
  const { token } = useSession();
  return useQuery({
    queryKey: ["settings"],
    queryFn: () => api.getSettings({ token }),
  });
}

// ================================================================ print doc
export function QuotationPrintDoc({
  q,
  settings,
}: {
  q: QuotationRow;
  settings: Settings;
}) {
  return (
    <LetterheadDoc>
      <div dir="rtl" style={{ fontFamily: "'IBM Plex Sans Arabic', sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: "#0b2447", margin: 0 }}>
            {q.kind === "preliminary" ? "عرض سعر مبدئي" : "عرض سعر"} رقم {q.serial} — مراجعة {q.revision}
          </h2>
          <div style={{ fontSize: 13, color: "#444" }}>
            التاريخ: {fmtDate(q.createdAt)}
          </div>
        </div>
        {q.kind === "preliminary" && (
          <div style={{ marginTop: 6, fontSize: 13, fontWeight: 700, color: "#92400e" }}>
            عرض سعر مبدئي — تقديري غير ملزم ولا يُعدّ فاتورة ضريبية
          </div>
        )}
        <div style={{ height: 3, background: "#c9a227", margin: "10px 0 16px" }} />
        <table style={{ width: "100%", fontSize: 14, marginBottom: 14 }}>
          <tbody>
            <tr>
              <td style={{ padding: "3px 0", width: "50%" }}>
                <b>العميل:</b> {q.clientName}
                {q.branchName ? ` — فرع: ${q.branchName}` : ""}
              </td>
              <td style={{ padding: "3px 0" }}>
                <b>الجوال:</b> <span dir="ltr">{q.clientPhone}</span>
              </td>
            </tr>
            <tr>
              <td style={{ padding: "3px 0" }}>
                <b>المشروع:</b> {q.projectSerial}
                {q.projectType ? ` — ${q.projectType}` : ""}
              </td>
              <td style={{ padding: "3px 0" }}>
                <b>الرقم الضريبي للشركة:</b> {settings.taxNumber || "—"}
              </td>
            </tr>
            <tr>
              <td style={{ padding: "3px 0" }}>
                <b>الرقم الضريبي للعميل:</b> {q.clientTaxNumber || "—"}
              </td>
              <td style={{ padding: "3px 0" }}>
                <b>السجل التجاري للعميل:</b> {q.clientCrNumber || "—"}
              </td>
            </tr>
            {q.branchAddress && (
              <tr>
                <td style={{ padding: "3px 0" }} colSpan={2}>
                  <b>عنوان الفرع:</b> {q.branchAddress}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead>
            <tr style={{ background: "#0b2447", color: "#fff" }}>
              <th style={{ padding: "7px 6px", textAlign: "right", width: "6%" }}>م</th>
              <th style={{ padding: "7px 6px", textAlign: "right", width: "44%" }}>بيان الأعمال</th>
              <th style={{ padding: "7px 6px", textAlign: "center", width: "12%" }}>الوحدة</th>
              <th style={{ padding: "7px 6px", textAlign: "center", width: "10%" }}>الكمية</th>
              <th style={{ padding: "7px 6px", textAlign: "center", width: "14%" }}>السعر الإفرادي</th>
              <th style={{ padding: "7px 6px", textAlign: "center", width: "14%" }}>الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            {q.items.map((i, idx) => (
              <tr key={i.id} style={{ borderBottom: "1px solid #d7dfea" }}>
                <td style={{ padding: "6px" }}>{idx + 1}</td>
                <td style={{ padding: "6px" }}>{i.name}</td>
                <td style={{ padding: "6px", textAlign: "center" }}>{i.unit || "—"}</td>
                <td style={{ padding: "6px", textAlign: "center" }}>{i.qty}</td>
                <td style={{ padding: "6px", textAlign: "center" }}>{fmt(i.unitPrice)}</td>
                <td style={{ padding: "6px", textAlign: "center" }}>{fmt(i.qty * i.unitPrice)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
          <table style={{ width: "46%", fontSize: 14, borderCollapse: "collapse" }}>
            <tbody>
              <tr>
                <td style={{ padding: "4px 6px" }}>الإجمالي قبل الضريبة</td>
                <td style={{ padding: "4px 6px", textAlign: "left" }}>{fmt(q.subtotal)}</td>
              </tr>
              {q.maintenanceIncluded && (
                <tr>
                  <td style={{ padding: "4px 6px" }}>
                    عقد صيانة {q.maintenanceType} ({q.maintenanceMonths} شهر)
                  </td>
                  <td style={{ padding: "4px 6px", textAlign: "left" }}>{fmt(q.maintenanceAmount)}</td>
                </tr>
              )}
              <tr>
                <td style={{ padding: "4px 6px" }}>ضريبة القيمة المضافة ({q.taxRate}%)</td>
                <td style={{ padding: "4px 6px", textAlign: "left" }}>{fmt(q.taxAmount)}</td>
              </tr>
              {q.returnsValue > 0 && (
                <tr>
                  <td style={{ padding: "4px 6px" }}>مرتجع مواد</td>
                  <td style={{ padding: "4px 6px", textAlign: "left" }}>- {fmt(q.returnsValue)}</td>
                </tr>
              )}
              <tr style={{ background: "#0b2447", color: "#fff", fontWeight: 700 }}>
                <td style={{ padding: "7px 6px" }}>
                  الإجمالي المستحق{q.kind === "preliminary" ? " (تقديري)" : ""}
                </td>
                <td style={{ padding: "7px 6px", textAlign: "left" }}>
                  {fmt(q.netTotal)} {settings.currency}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p style={{ marginTop: 26, fontSize: 13, color: "#444" }}>
          نشكركم على ثقتكم بشركة بصمة المشاعر المتطورة، ونتطلع لخدمتكم.
        </p>
      </div>
    </LetterheadDoc>
  );
}

// ================================================================ quotations screen
export function Quotations() {
  const { token } = useSession();
  const canQuotes = useCan("quotations");
  const print = usePrint();
  const q = useQuotations();
  const settingsQ = useSettings();
  const projectsQ = useQuery({
    queryKey: ["projects"],
    queryFn: () => api.listProjects({ token }),
  });
  const [editor, setEditor] = useState<
    | { mode: "create"; projectId: number; kind: "assigned" | "preliminary" }
    | { mode: "edit"; row: QuotationRow }
    | null
  >(null);
  const [kindMenu, setKindMenu] = useState(false);
  const [reviseFor, setReviseFor] = useState<QuotationRow | null>(null);
  const [newProjectId, setNewProjectId] = useState(0);
  const [kindFilter, setKindFilter] = useState<"all" | "assigned" | "preliminary">("all");
  const [clientReply, setClientReply] = useState<QuotationRow | null>(null);
  const [confirmDel, setConfirmDel] = useState<QuotationRow | null>(null);
  const qc = useQueryClient();
  const send = useMutation({
    mutationFn: async (id: number) => await api.sendQuotation({ token, id }),
    onSuccess: () => void qc.invalidateQueries(),
  });
  const revise = useMutation({
    mutationFn: async (id: number) => await api.createQuotationRevision({ token, id }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setReviseFor(null);
    },
  });
  const del = useMutation({
    mutationFn: async (id: number) => await api.deleteQuotation({ token, id }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setConfirmDel(null);
    },
  });

  const acceptedProjects = (projectsQ.data?.projects ?? []).filter(
    (p) => p.status === "inspection_accepted" || p.noAssignment === true,
  );
  // د-25 (قرار صاحب النظام 2026-12-07): «قبل المعاينة» معناها عرض
  // السعر — المشروع الذي قَبِل عرض السعر لا يُعمل له إلا عرض مسند
  // واحد. فالقائمة تحجب المشروع عن الإنشاء فقط عند وجود عرض مسند
  // حي له (غير مستبدل بمراجعة)؛ أما المبدئي — حياً كان أو مقبولاً —
  // فلا يحجب المسند الوحيد، ويبقى المشروع في القائمة لإنشائه.
  const liveAssignedByProject = new Map(
    (q.data?.quotations ?? [])
      .filter((x) => x.supersededBy === null && (x.kind ?? "assigned") === "assigned")
      .map((x) => [x.projectId, x]),
  );
  const livePreliminaryByProject = new Map(
    (q.data?.quotations ?? [])
      .filter((x) => x.supersededBy === null && (x.kind ?? "assigned") === "preliminary")
      .map((x) => [x.projectId, x]),
  );
  const creatableProjects = acceptedProjects.filter(
    (p) => !liveAssignedByProject.has(p.id),
  );
  const blockedProjects = acceptedProjects.filter((p) =>
    liveAssignedByProject.has(p.id),
  );
  const settings = settingsQ.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">عروض الأسعار</h2>
        <div className="flex items-center gap-2">
          <select
            className={`${inputCls} w-auto`}
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as "all" | "assigned" | "preliminary")}
            aria-label="فلتر نوع عرض السعر"
          >
            <option value="all">كل العروض</option>
            <option value="assigned">عروض كاملة (مسندة)</option>
            <option value="preliminary">عروض مبدئية</option>
          </select>
        </div>
        {canQuotes && (
          <div className="flex items-center gap-2">
            <select
              {...FIELDS.createQuotation.projectId}
              className={`${inputCls} w-auto`}
              value={newProjectId}
              onChange={(e) => setNewProjectId(Number(e.target.value))}
              aria-label="اختر مشروعًا مقبولة معاينته"
            >
              <option value={0}>اختر مشروعًا قُبلت معاينته…</option>
              {creatableProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.serial} — {p.clientName}
                  {p.type ? ` (${p.type})` : ""}
                </option>
              ))}
            </select>
            <div className="relative">
              <Btn
                variant="gold"
                disabled={!newProjectId}
                className="whitespace-nowrap"
                onClick={() => setKindMenu((v) => !v)}
                ariaLabel="خيارات عرض سعر جديد"
              >
                <Plus size={16} /> عرض سعر جديد <ChevronDown size={15} />
              </Btn>
              {kindMenu && (
                <div className="absolute left-0 z-20 mt-1 w-64 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-lg">
                  <button
                    type="button"
                    className="block w-full px-4 py-2.5 text-right text-sm hover:bg-[var(--surface-alt)]"
                    onClick={() => {
                      setKindMenu(false);
                      setEditor({ mode: "create", projectId: newProjectId, kind: "assigned" });
                    }}
                  >
                    <span className="block font-bold">عمل عرض سعر وإسناده للفنيين</span>
                    <span className="block text-xs text-[var(--dim)]">عرض كامل — يمر بدورة الاعتماد والفاتورة والقيود</span>
                  </button>
                  <button
                    type="button"
                    className="block w-full border-t border-[var(--border)] px-4 py-2.5 text-right text-sm hover:bg-[var(--surface-alt)] disabled:opacity-50"
                    disabled={livePreliminaryByProject.has(newProjectId)}
                    title={
                      livePreliminaryByProject.has(newProjectId)
                        ? "يوجد عرض سعر مبدئي واحد لهذا المشروع — استخدم المراجعة لإعادة التسعير"
                        : undefined
                    }
                    onClick={() => {
                      setKindMenu(false);
                      setEditor({ mode: "create", projectId: newProjectId, kind: "preliminary" });
                    }}
                  >
                    <span className="block font-bold">عمل عرض سعر مبدئي</span>
                    <span className="block text-xs text-[var(--dim)]">
                      {livePreliminaryByProject.has(newProjectId)
                        ? "يوجد عرض سعر مبدئي واحد لهذا المشروع — استخدم المراجعة لإعادة التسعير"
                        : "تقديري غير ملزم — لا يتحول إلى فاتورة ولا ينشئ قيودًا؛ وبعد قبول العميل يُعمَّد في شاشة التعميد ليبدأ صرف المواد"}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {blockedProjects.length > 0 && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950">
          المشروع الذي قَبِل عرض السعر لا يُعمل له إلا عرض مسند واحد —
          هذه المشاريع لها عرض مسند بالفعل ولا تقبل عرضاً آخر:{" "}
          {blockedProjects
            .map(
              (p) =>
                `${p.serial} (العرض ${liveAssignedByProject.get(p.id)?.serial ?? ""})`,
            )
            .join("، ")}
          . لإصدار نسخة جديدة استخدم «إصدار مراجعة جديدة» من العرض الحالي.
        </p>
      )}

      {q.isLoading && <LoadingBox />}
      {q.isError && <ErrorBox message={errMsg(q.error)} />}
      {q.data && q.data.quotations.length === 0 && (
        <EmptyState text="لا توجد عروض أسعار بعد — تُنشأ بعد قبول معاينة الموقع" />
      )}
      <div className="space-y-3">
        {q.data?.quotations
          .filter((row) => kindFilter === "all" || (row.kind ?? "assigned") === kindFilter)
          .map((row) => {
          const st = QUOTATION_STATUS[row.status] ?? QUOTATION_STATUS.draft;
          return (
            <article
              key={row.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold">{row.serial}</span>
                    <Badge tone="bg-[var(--gold-soft)] text-[#7a5c00]">مراجعة {row.revision}</Badge>
                    {(() => {
                      const k = QUOTATION_KIND[row.kind ?? "assigned"] ?? QUOTATION_KIND.assigned;
                      return <Badge tone={k.tone}>{k.label}</Badge>;
                    })()}
                    {row.supersededBy !== null && (
                      <Badge tone="bg-zinc-300 text-zinc-800">استُبدلت بمراجعة أحدث</Badge>
                    )}
                    {st && <Badge tone={st.tone}>{st.label}</Badge>}
                  </div>
                  <div className="mt-1 text-sm text-[var(--dim)]">
                    {row.clientName}
                    {row.branchName ? ` — فرع: ${row.branchName}` : ""} — مشروع {row.projectSerial}
                    {row.projectType ? ` (${row.projectType})` : ""} —{" "}
                    {fmtDate(row.createdAt)}
                  </div>
                  <div className="mt-1 text-sm">
                    الإجمالي: <b>{fmt(row.total)}</b>
                    {row.returnsValue > 0 && (
                      <>
                        {" "}— مرتجع: {fmt(row.returnsValue)} — الصافي:{" "}
                        <b>{fmt(row.netTotal)}</b>
                      </>
                    )}
                    {row.maintenanceIncluded &&
                      ` — يشمل عقد صيانة ${row.maintenanceType} (${fmt(row.maintenanceAmount)})`}
                  </div>
                  {row.status === "client_rejected" && row.clientNote && (
                    <div className="text-sm text-red-700 dark:text-red-300">
                      ملاحظة العميل: {row.clientNote}
                    </div>
                  )}
                  {row.status === "gm_rejected" && row.gmReason && (
                    <div className="text-sm text-red-700 dark:text-red-300">
                      سبب رفض التعميد: {row.gmReason}
                    </div>
                  )}
                  {(row.branchLocationUrl || row.clientLocationUrl) && (
                    <div className="mt-2">
                      <LocationQr
                        url={row.branchLocationUrl || row.clientLocationUrl}
                        label={
                          row.branchName
                            ? `موقع الفرع — ${row.branchName}`
                            : `موقع العميل — ${row.clientName}`
                        }
                        sub={row.branchAddress}
                        size={72}
                      />
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {settings && (
                    <Btn
                      variant="soft"
                      onClick={() =>
                        print(`عرض سعر ${row.serial}`, <QuotationPrintDoc q={row} settings={settings} />)
                      }
                    >
                      <Printer size={15} /> طباعة
                    </Btn>
                  )}
                  {row.clientPhone && row.status !== "draft" && (
                    <a
                      href={waLink(
                        row.clientPhone,
                        `السلام عليكم، مرفق عرض السعر رقم ${row.serial} من شركة بصمة المشاعر المتطورة بإجمالي ${fmt(row.total)} ${settings?.currency ?? "ر.س"}. بانتظار ردكم بالقبول أو الرفض.`,
                      )}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Btn variant="soft">واتساب العميل</Btn>
                    </a>
                  )}
                  {canQuotes && row.status === "draft" && (
                    <>
                      <Btn variant="soft" onClick={() => setEditor({ mode: "edit", row })}>
                        تعديل
                      </Btn>
                      <Btn variant="gold" onClick={() => send.mutate(row.id)} disabled={send.isPending}>
                        <Send size={15} /> ارسل للعميل
                      </Btn>
                      <Btn
                        variant="soft"
                        disabled
                        title="يُسجَّل رد العميل بعد إرسال العرض إليه"
                      >
                        تسجيل رد العميل
                      </Btn>
                      <Btn
                        variant="soft"
                        onClick={() => setConfirmDel(row)}
                        ariaLabel="حذف عرض السعر"
                      >
                        <Trash2 size={15} />
                      </Btn>
                    </>
                  )}
                  {canQuotes && row.status === "sent" && (
                    <>
                      <Btn variant="soft" disabled title="أُرسل هذا العرض للعميل">
                        <Send size={15} /> أُرسل للعميل
                      </Btn>
                      <Btn variant="gold" onClick={() => setClientReply(row)}>
                        تسجيل رد العميل
                      </Btn>
                    </>
                  )}
                  {canQuotes &&
                    row.supersededBy === null &&
                    row.status !== "gm_approved" &&
                    row.status !== "financially_approved" && (
                      <Btn
                        variant="soft"
                        onClick={() => setReviseFor(row)}
                        disabled={revise.isPending}
                      >
                        إصدار مراجعة جديدة
                      </Btn>
                    )}
                </div>
              </div>
              {row.items.length > 0 && (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead>
                      <tr className="border-b border-[var(--border)] text-right text-[var(--dim)]">
                        <th className="py-1">المادة</th>
                        <th>الوحدة</th>
                        <th>الكمية</th>
                        <th>السعر</th>
                        <th>الإجمالي</th>
                        <th>منصرف / مرتجع</th>
                      </tr>
                    </thead>
                    <tbody>
                      {row.items.map((i) => (
                        <tr key={i.id} className="border-b border-[var(--border)]">
                          <td className="py-1.5 font-medium">{i.name}</td>
                          <td>{i.unit || "—"}</td>
                          <td>{i.qty}</td>
                          <td>{fmt(i.unitPrice)}</td>
                          <td>{fmt(i.qty * i.unitPrice)}</td>
                          <td>
                            {i.disbursed} / {i.returned}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {editor && settings && (
        <QuotationEditor
          mode={editor.mode}
          projectId={editor.mode === "create" ? editor.projectId : editor.row.projectId}
          clientId={
            editor.mode === "create"
              ? (acceptedProjects.find((p) => p.id === editor.projectId)?.clientId ?? 0)
              : editor.row.clientId
          }
          kind={editor.mode === "create" ? editor.kind : (editor.row.kind ?? "assigned")}
          row={editor.mode === "edit" ? editor.row : null}
          taxRate={settings.taxRate}
          onClose={() => setEditor(null)}
        />
      )}
      {clientReply && (
        <ClientReplyModal row={clientReply} onClose={() => setClientReply(null)} />
      )}
      {confirmDel && (
        <Confirm
          text={`حذف عرض السعر «${confirmDel.serial}» نهائيًا؟ الحذف ممكن للمسودات فقط.`}
          confirmLabel="حذف نهائي"
          onCancel={() => setConfirmDel(null)}
          onConfirm={() => del.mutate(confirmDel.id)}
          busy={del.isPending}
        />
      )}
      {reviseFor && (
        <Confirm
          text={`إصدار مراجعة جديدة من عرض السعر «${reviseFor.serial}»؟ ستفتح مراجعة جديدة فارغة تماماً — بلا بنود ولا مبالغ — وتُدخل البيانات يدوياً. المراجعة الحالية تُستبدل بها ولا تُحذف.`}
          confirmLabel="إصدار مراجعة فارغة"
          onCancel={() => setReviseFor(null)}
          onConfirm={() => revise.mutate(reviseFor.id)}
          busy={revise.isPending}
        />
      )}
    </div>
  );
}

// ================================================================ editor
type LineDraft = {
  itemId: number | null;
  name: string;
  unit: string;
  qty: string;
  unitPrice: string;
};

function QuotationEditor({
  mode,
  projectId,
  clientId,
  kind,
  row,
  taxRate,
  onClose,
}: {
  mode: "create" | "edit";
  projectId: number;
  clientId: number;
  kind: string;
  row: QuotationRow | null;
  taxRate: number;
  onClose: () => void;
}) {
  const { token } = useSession();
  const qc = useQueryClient();
  const itemsQ = useQuery({
    queryKey: ["items"],
    queryFn: () => api.listItems({ token }),
  });
  const branchesQ = useQuery({
    queryKey: ["branches", clientId],
    queryFn: () => api.listBranches({ token, clientId }),
    enabled: clientId > 0,
  });
  const [branchId, setBranchId] = useState<number | null>(row?.branchId ?? null);
  const catalog: CatalogItem[] = itemsQ.data?.items ?? [];
  const [lines, setLines] = useState<LineDraft[]>(
    row
      ? row.items.map((i) => ({
          itemId: i.itemId,
          name: i.name,
          unit: i.unit,
          qty: String(i.qty),
          unitPrice: String(i.unitPrice),
        }))
      : [{ itemId: null, name: "", unit: "حبة", qty: "1", unitPrice: "0" }],
  );
  const [maintenanceIncluded, setMaintenanceIncluded] = useState(row?.maintenanceIncluded ?? false);
  const [maintenanceType, setMaintenanceType] = useState(row?.maintenanceType ?? "");
  const [maintenanceAmount, setMaintenanceAmount] = useState(String(row?.maintenanceAmount ?? 0));
  const [maintenanceMonths, setMaintenanceMonths] = useState(String(row?.maintenanceMonths ?? 12));
  const [activeLine, setActiveLine] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F9") {
        e.preventDefault();
        setPickerOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const subtotal = useMemo(
    () =>
      lines.reduce(
        (s, l) => s + (Number(l.qty) || 0) * (Number(l.unitPrice) || 0),
        0,
      ),
    [lines],
  );
  const mAmount = maintenanceIncluded ? Number(maintenanceAmount) || 0 : 0;
  const tax = (subtotal + mAmount) * (taxRate / 100);
  const total = subtotal + mAmount + tax;

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        token,
        branchId,
        items: lines.map((l) => ({
          itemId: l.itemId,
          name: l.name.trim(),
          unit: l.unit,
          qty: Number(l.qty) || 0,
          unitPrice: Number(l.unitPrice) || 0,
        })),
        maintenanceIncluded,
        maintenanceType,
        maintenanceAmount: mAmount,
        maintenanceMonths: Number(maintenanceMonths) || 0,
      };
      return mode === "edit" && row
        ? await api.updateQuotation({ ...payload, id: row.id })
        : await api.createQuotation({
            ...payload,
            projectId,
            kind: kind === "preliminary" ? "preliminary" : "assigned",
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
    if (lines.some((l) => !l.name.trim() || !(Number(l.qty) > 0))) {
      setError("كل بند يحتاج اسم مادة وكمية أكبر من صفر");
      return;
    }
    save.mutate();
  };

  const setLine = (idx: number, patch: Partial<LineDraft>) =>
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));

  const pickItem = (item: CatalogItem) => {
    setLine(activeLine, {
      itemId: item.id,
      name: item.name,
      unit: item.unit,
      unitPrice: String(item.salePrice),
    });
    setPickerOpen(false);
  };

  return (
    <Modal
      title={
        mode === "edit"
          ? `تعديل عرض السعر ${row?.serial}`
          : kind === "preliminary"
            ? "عرض سعر مبدئي جديد"
            : "عرض سعر جديد"
      }
      onClose={onClose}
      wide
    >
      <form onSubmit={submit} className="space-y-4">
        {kind === "preliminary" && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950">
            <b>عرض سعر مبدئي</b> — تقديري غير ملزم، لا يتحول إلى فاتورة ولا
            ينشئ قيودًا يومية ولا عقدًا؛ وبعد قبول العميل يُعمَّد في شاشة
            التعميد ليبدأ صرف المواد.
          </div>
        )}
        <Field label="الفرع (اختياري — بدونه يُستخدم عنوان العميل)">
          <select
            className={inputCls}
            value={branchId ?? 0}
            onChange={(e) => setBranchId(Number(e.target.value) || null)}
            aria-label="الفرع"
          >
            <option value={0}>— عنوان العميل —</option>
            {(branchesQ.data?.branches ?? []).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
                {b.address ? ` — ${b.address}` : b.city ? ` — ${b.city}` : ""}
              </option>
            ))}
          </select>
        </Field>
        <div className="space-y-2">
          {lines.map((l, idx) => (
            <div
              key={idx}
              className="grid grid-cols-12 items-end gap-2 rounded-xl border border-[var(--border)] p-2"
              onFocus={() => setActiveLine(idx)}
            >
              <div className="col-span-12 sm:col-span-5">
                <span className="mb-1 block text-xs text-[var(--dim)]">
                  المادة (اكتب للبحث — أو F9 لقائمة الأصناف)
                </span>
                <ItemNameInput
                  value={l.name}
                  items={catalog}
                  onChange={(v) => setLine(idx, { name: v, itemId: null })}
                  onPick={(item) => {
                    setActiveLine(idx);
                    pickItem(item);
                  }}
                />
              </div>
              <div className="col-span-4 sm:col-span-2">
                <span className="mb-1 block text-xs text-[var(--dim)]">الوحدة</span>
                <input {...FIELDS.createQuotation.items.unit} className={inputCls} value={l.unit} onChange={(e) => setLine(idx, { unit: e.target.value })} aria-label="الوحدة" />
              </div>
              <div className="col-span-4 sm:col-span-2">
                <span className="mb-1 block text-xs text-[var(--dim)]">الكمية</span>
                <input {...FIELDS.createQuotation.items.qty} className={inputCls} type="number" value={l.qty} onChange={(e) => setLine(idx, { qty: e.target.value })} aria-label="الكمية" dir="ltr" />
              </div>
              <div className="col-span-4 sm:col-span-2">
                <span className="mb-1 block text-xs text-[var(--dim)]">السعر</span>
                <input {...FIELDS.createQuotation.items.unitPrice} className={inputCls} type="number" value={l.unitPrice} onChange={(e) => setLine(idx, { unitPrice: e.target.value })} aria-label="السعر" dir="ltr" />
              </div>
              <div className="col-span-12 flex items-center justify-between sm:col-span-1 sm:justify-end">
                <span className="text-sm font-bold sm:hidden">
                  {fmt((Number(l.qty) || 0) * (Number(l.unitPrice) || 0))}
                </span>
                <button
                  type="button"
                  aria-label="حذف البند"
                  className="rounded-lg p-2 text-[var(--danger)] hover:bg-[var(--surface-alt)]"
                  onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                  disabled={lines.length === 1}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Btn
            variant="soft"
            onClick={() =>
              setLines((prev) => [...prev, { itemId: null, name: "", unit: "حبة", qty: "1", unitPrice: "0" }])
            }
          >
            <Plus size={15} /> إضافة بند
          </Btn>
          <Btn variant="soft" onClick={() => setPickerOpen(true)}>
            <Search size={15} /> بحث الأصناف (F9)
          </Btn>
        </div>

        <div className="rounded-xl bg-[var(--surface-alt)] p-3">
          <label className="flex cursor-pointer items-center gap-2 font-medium">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={maintenanceIncluded}
              onChange={(e) => setMaintenanceIncluded(e.target.checked)}
            />
            يشمل عقد صيانة
          </label>
          {maintenanceIncluded && (
            <div className="mt-3 grid grid-cols-3 gap-3">
              <Field label="نوع الصيانة">
                <input {...FIELDS.createQuotation.maintenanceType} className={inputCls} value={maintenanceType} onChange={(e) => setMaintenanceType(e.target.value)} placeholder="وقائية / شاملة" />
              </Field>
              <Field label="مبلغ العقد">
                <input {...FIELDS.createQuotation.maintenanceAmount} className={inputCls} type="number" value={maintenanceAmount} onChange={(e) => setMaintenanceAmount(e.target.value)} dir="ltr" />
              </Field>
              <Field label="المدة (شهر)">
                <input {...FIELDS.createQuotation.maintenanceMonths} className={inputCls} type="number" value={maintenanceMonths} onChange={(e) => setMaintenanceMonths(e.target.value)} dir="ltr" />
              </Field>
            </div>
          )}
        </div>

        <div className="space-y-1 rounded-xl border border-[var(--border)] p-3 text-sm">
          <div className="flex justify-between"><span>إجمالي المواد</span><b>{fmt(subtotal)}</b></div>
          {maintenanceIncluded && (
            <div className="flex justify-between"><span>عقد الصيانة</span><b>{fmt(mAmount)}</b></div>
          )}
          <div className="flex justify-between"><span>الضريبة ({taxRate}%)</span><b>{fmt(tax)}</b></div>
          <div className="flex justify-between border-t border-[var(--border)] pt-1 text-base">
            <span className="font-bold">الإجمالي</span><b>{fmt(total)}</b>
          </div>
        </div>

        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2">
          <Btn variant="ghost" onClick={onClose}>إلغاء</Btn>
          <Btn variant="gold" type="submit" disabled={save.isPending}>
            <FileText size={15} /> حفظ عرض السعر
          </Btn>
        </div>
      </form>
      {pickerOpen && (
        <ItemPickerModal items={catalog} onPick={pickItem} onClose={() => setPickerOpen(false)} />
      )}
    </Modal>
  );
}

function ClientReplyModal({ row, onClose }: { row: QuotationRow; onClose: () => void }) {
  const { token } = useSession();
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const decide = useMutation({
    mutationFn: async (decision: "accepted" | "rejected") =>
      await api.clientDecision({ token, id: row.id, decision, note }),
    onSuccess: () => {
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });
  return (
    <Modal title={`رد العميل — عرض ${row.serial}`} onClose={onClose}>
      <p className="mb-3 leading-7">
        العميل {row.clientName} — الإجمالي {fmt(row.total)}. عند القبول تصل
        إشعارات للمدير العام للاعتماد والتعميد الإلكتروني، ولإدارة الحسابات
        لبدء صرف المواد
        {row.kind === "preliminary"
          ? "."
          : "، وللسكرتارية لتجهيز العقود."}
      </p>
      <Field label="ملاحظة العميل (اختياري)">
        <textarea {...FIELDS.clientDecision.note} className={inputCls} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {error && <div className="mt-2"><ErrorBox message={error} /></div>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Btn variant="ghost" onClick={onClose}>إلغاء</Btn>
        <Btn variant="danger" onClick={() => decide.mutate("rejected")} disabled={decide.isPending}>
          <XCircle size={15} /> العميل رفض — يصبح العرض ملغيًا
        </Btn>
        <Btn variant="gold" onClick={() => decide.mutate("accepted")} disabled={decide.isPending}>
          <CheckCircle2 size={15} /> العميل قبل العرض
        </Btn>
      </div>
    </Modal>
  );
}

// ================================================================ GM approval
export function Approval() {
  const { token } = useSession();
  const qc = useQueryClient();
  const denied = useDenied();
  const q = useQuotations();
  const [rejectFor, setRejectFor] = useState<QuotationRow | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  // v001.005 (د-23 — البند ثامناً): رسالة التحويل التلقائي بعد التعميد.
  // ق-013 المراجَع: للمبدئي تحويل لصرف المواد فقط (لا فاتورة ولا عقود).
  const [approvedNotice, setApprovedNotice] = useState<{
    serial: string;
    preliminary: boolean;
  } | null>(null);
  const decide = useMutation({
    mutationFn: async (args: { id: number; decision: "approved" | "rejected"; reason: string }) =>
      await api.gmDecision({ token, id: args.id, decision: args.decision, reason: args.reason }),
    onSuccess: (_d, vars) => {
      void qc.invalidateQueries();
      setRejectFor(null);
      setReason("");
      if (vars.decision === "approved") {
        const row = (q.data?.quotations ?? []).find((x) => x.id === vars.id);
        setApprovedNotice({
          serial: row ? row.serial : String(vars.id),
          preliminary: (row?.kind ?? "assigned") === "preliminary",
        });
      }
    },
    onError: (e) => {
      setError(errMsg(e));
      denied.report(e);
    },
  });
  if (q.isLoading) return <LoadingBox />;
  if (q.isError) return <ErrorBox message={errMsg(q.error)} />;
  const pending = (q.data?.quotations ?? []).filter((x) => x.status === "client_accepted");
  const decided = (q.data?.quotations ?? []).filter(
    (x) => x.status === "gm_approved" || x.status === "gm_rejected" || x.status === "financially_approved",
  );
  return (
    <div className="space-y-5">
      <h2 className="text-lg font-bold">التعميد — اعتماد المدير العام الإلكتروني</h2>
      {error && <ErrorBox message={error} />}
      {approvedNotice && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm dark:bg-emerald-950">
          <b>تم تعميد عرض السعر {approvedNotice.serial}.</b>{" "}
          {approvedNotice.preliminary ? (
            <>
              حُوِّل تلقائياً إلى إدارة الحسابات لبدء صرف المواد — ظهر الآن
              في «قرارات سابقة» أدناه ضمن العروض المعتمدة.
            </>
          ) : (
            <>
              حُوِّل تلقائياً إلى إدارة الحسابات لبدء صرف المواد وتجهيز
              العقود — ظهر الآن في «قرارات سابقة» أدناه ضمن العروض المعتمدة.
            </>
          )}
          <span className="mr-2">
            <Btn variant="ghost" onClick={() => setApprovedNotice(null)}>إغلاق</Btn>
          </span>
        </div>
      )}
      {pending.length === 0 && (
        <EmptyState text="لا توجد عروض بانتظار التعميد — تظهر هنا العروض التي قبلها العملاء" />
      )}
      <div className="space-y-3">
        {pending.map((row) => (
          <article key={row.id} className="rounded-xl border-2 border-[var(--gold)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold">{row.serial}</span>
                  {row.kind === "preliminary" && (
                    <Badge tone="bg-amber-200 text-amber-900">مبدئي</Badge>
                  )}
                </div>
                <div className="mt-1 text-sm text-[var(--dim)]">
                  {row.clientName} — مشروع {row.projectSerial}
                  {row.projectType ? ` (${row.projectType})` : ""}
                </div>
                <div className="mt-1">
                  الإجمالي: <b className="text-lg">{fmt(row.total)}</b>
                  {row.maintenanceIncluded &&
                    ` — يشمل عقد صيانة ${row.maintenanceType} بقيمة ${fmt(row.maintenanceAmount)}`}
                </div>
                <div className="mt-1 text-sm text-[var(--dim)]">
                  البنود: {row.items.map((i) => `${i.name} ×${i.qty}`).join("، ")}
                </div>
                {row.kind === "preliminary" && (
                  <div className="mt-1 text-sm text-amber-700 dark:text-amber-300">
                    <span className="rounded-full bg-amber-200 px-2.5 py-1 text-xs font-bold text-amber-900 dark:bg-amber-900 dark:text-amber-100">
                      مبدئي — يُعمَّد لصرف المواد فقط (بلا عقد وبلا فاتورة)
                    </span>
                    <span className="mr-2">
                      عرض مبدئي مقبول من العميل — يُعمَّد هنا ليبدأ صرف المواد؛ بلا فاتورة وبلا عقد.
                    </span>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Btn
                  variant="danger"
                  onClick={() => {
                    setRejectFor(row);
                    setError("");
                  }}
                >
                  <XCircle size={15} /> رفض
                </Btn>
                <Btn
                  variant="gold"
                  onClick={() => decide.mutate({ id: row.id, decision: "approved", reason: "" })}
                  disabled={decide.isPending}
                >
                  <CheckCircle2 size={15} /> اعتماد وتعميد إلكتروني
                </Btn>
              </div>
            </div>
          </article>
        ))}
      </div>
      {decided.length > 0 && (
        <section>
          <h3 className="mb-2 font-bold text-[var(--dim)]">
            قرارات سابقة — العروض المعتمدة تظهر هنا ببياناتها (العميل،
            الفرع، الإجمالي، الحالة) وتُحوَّل تلقائياً إلى إدارة الحسابات
          </h3>
          <div className="space-y-2">
            {decided.map((row) => {
              const st = QUOTATION_STATUS[row.status];
              const approved =
                row.status === "gm_approved" || row.status === "financially_approved";
              return (
                <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm">
                  <span>
                    <span className="font-mono font-bold">{row.serial}</span> — {row.clientName}
                    {row.branchName ? ` — فرع: ${row.branchName}` : ""} — {fmt(row.total)}
                    {row.kind === "preliminary" && (
                      <span className="mr-2 rounded-full bg-amber-200 px-2 py-0.5 text-xs font-bold text-amber-900">مبدئي</span>
                    )}
                    {approved && (
                      <span className="text-emerald-700 dark:text-emerald-300">
                        {" "}— معتمد، حُوِّل تلقائياً إلى إدارة الحسابات لبدء صرف المواد
                      </span>
                    )}
                  </span>
                  {st && <Badge tone={st.tone}>{st.label}</Badge>}
                </div>
              );
            })}
          </div>
        </section>
      )}
      {rejectFor && (
        <Modal title={`رفض تعميد عرض ${rejectFor.serial}`} onClose={() => setRejectFor(null)}>
          <Field label="سبب الرفض *">
            <textarea {...FIELDS.gmDecision.reason} className={inputCls} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          {error && <div className="mt-2"><ErrorBox message={error} /></div>}
          <div className="mt-4 flex justify-end gap-2">
            <Btn variant="ghost" onClick={() => setRejectFor(null)}>إلغاء</Btn>
            <Btn
              variant="danger"
              disabled={!reason.trim() || decide.isPending}
              onClick={() => decide.mutate({ id: rejectFor.id, decision: "rejected", reason })}
            >
              رفض التعميد
            </Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
