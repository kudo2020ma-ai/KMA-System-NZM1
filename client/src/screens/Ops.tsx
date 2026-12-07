import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CalendarDays, CheckCircle2, Eye, FileText, PackageCheck, Plus, Printer, RotateCcw, Trash2, Upload } from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../../server/src/actions";
import { api, type ApiResponse } from "../api";
import { errMsg, fmt, fmtDate, fmtDateTime, useDenied } from "../lib";
import {
Badge,
Btn,
Confirm,
EmptyState,
ErrorBox,
Field,
LetterheadDoc,
LoadingBox,
Modal,
inputCls,
useCan,
usePrint,
useSession,
} from "../ui";
import { useQuotations, type QuotationRow } from "./Quotes";
import {
CONTRACT_TEMPLATE_PLACEHOLDERS,
CONTRACT_TYPES,
ContractPrintDoc,
buildContractDocData,
buildTemplateData,
cropLetterheadHeader,
dataUrlToArrayBuffer,
downloadBlob,
downloadContractDocx,
renderUploadedTemplate,
sanitizeSerialForFilename,
templateErrorMessage,
type ContractDocData,
type ContractTemplateRow,
type HeaderImage,
} from "../contractDoc";
import { convertToHtml } from "mammoth";
import letterheadUrl from "../assets/letterhead.jpg";
import {
  addHijriMonths,
  formatHijriDate,
  formatHijriDisplay,
} from "../../../server/src/visits-schedule";

const FIELDS = actionFields<typeof Actions>();

// ================================================================ disbursement
export function Disbursement() {
  const { token } = useSession();
  const qc = useQueryClient();
  const denied = useDenied();
  const q = useQuotations();
  const [qtyByLine, setQtyByLine] = useState<Record<number, string>>({});
  const [openDetail, setOpenDetail] = useState<number | null>(null);
  const [error, setError] = useState("");
  const disburse = useMutation({
    mutationFn: async (args: { quotationId: number; quotationItemId: number; qty: number }) =>
      await api.disburse({ token, ...args }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setError("");
    },
    onError: (e) => {
      setError(errMsg(e));
      denied.report(e);
    },
  });

  if (q.isLoading) return <LoadingBox />;
  if (q.isError) return <ErrorBox message={errMsg(q.error)} />;
  const list = (q.data?.quotations ?? []).filter((x) => x.status === "gm_approved");
  // D-1 (v001.005، إصلاح صياغة فقط): المبدئي لا يصل للاعتماد المالي أبداً
  // (الخادم يكتم إشعاره عمداً — ق-ر03/D-REV-1، وعدّاد «بانتظار الاعتماد
  // المالي» في لوحة المتابعة مسندٌ فقط)، فلا يجوز أن يعد رأس الشاشة
  // أو شارتها بما لن يحدث. الصياغة مشروطة بالنوع.
  const hasAssigned = list.some((x) => x.kind !== "preliminary");
  const hasPreliminary = list.some((x) => x.kind === "preliminary");
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">صرف المواد</h2>
      <p className="text-sm text-[var(--dim)]">
        الصرف للعروض المعمّدة من المدير العام فقط.{" "}
        {hasAssigned && (
          <>
            عند اكتمال صرف جميع بنود العرض المسند يصل إشعار للاعتماد المالي
            لتسجيل المديونية على العميل.
          </>
        )}
        {hasAssigned && hasPreliminary && " "}
        {hasPreliminary && (
          <>العرض المبدئي يُصرف فقط — بلا اعتماد مالي وبلا فاتورة.</>
        )}
      </p>
      {error && <ErrorBox message={error} />}
      {list.length === 0 && (
        <EmptyState text="لا توجد عروض معمّدة بانتظار صرف المواد" />
      )}
      {list.map((row) => {
        const totalQty = row.items.reduce((s, i) => s + i.qty, 0);
        const doneQty = row.items.reduce((s, i) => s + i.disbursed, 0);
        const complete = totalQty > 0 && doneQty >= totalQty;
        return (
          <article key={row.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono font-bold">{row.serial}</span>
                {row.kind === "preliminary" && (
                  <span className="mr-2 rounded-full bg-amber-200 px-2 py-0.5 text-xs font-bold text-amber-900">مبدئي</span>
                )}
                {" "}— {row.clientName} — مشروع {row.projectSerial}
                <div className="mt-1 text-sm text-[var(--dim)]">
                  تقدم الصرف: {doneQty} من {totalQty}
                </div>
              </div>
              {complete ? (
                <Badge tone="bg-emerald-200 text-emerald-900">
                  {row.kind === "preliminary"
                    ? "اكتمل الصرف — بلا اعتماد مالي (عرض مبدئي) ✓"
                    : "اكتمل الصرف — جاهز للاعتماد المالي ✓"}
                </Badge>
              ) : (
                <Badge tone="bg-amber-200 text-amber-900">صرف جزئي</Badge>
              )}
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface-alt)]">
              <div
                className="h-full bg-[var(--gold)]"
                style={{ width: `${totalQty ? (doneQty / totalQty) * 100 : 0}%` }}
              />
            </div>
            <div className="mt-3 space-y-2">
              {row.items.map((i) => {
                const remaining = i.qty - i.disbursed;
                return (
                  <div key={i.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--surface-alt)] px-3 py-2 text-sm">
                    <span className="min-w-40 flex-1 font-medium">{i.name}</span>
                    <span>المطلوب {i.qty} — منصرف {i.disbursed} — متبقي {remaining}</span>
                    {remaining > 0 && (
                      <>
                        <input
                          {...FIELDS.disburse.qty}
                          className={`${inputCls} w-24`}
                          type="number"
                          dir="ltr"
                          aria-label={`كمية صرف ${i.name}`}
                          value={qtyByLine[i.id] ?? String(remaining)}
                          onChange={(e) =>
                            setQtyByLine((prev) => ({ ...prev, [i.id]: e.target.value }))
                          }
                        />
                        <Btn
                          variant="gold"
                          disabled={disburse.isPending}
                          onClick={() =>
                            disburse.mutate({
                              quotationId: row.id,
                              quotationItemId: i.id,
                              qty: Number(qtyByLine[i.id] ?? remaining) || 0,
                            })
                          }
                        >
                          <PackageCheck size={15} /> صرف
                        </Btn>
                      </>
                    )}
                    {remaining <= 0 && (
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 size={15} className="inline" /> مكتمل
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="mt-3">
              <Btn variant="soft" onClick={() => setOpenDetail(openDetail === row.id ? null : row.id)}>
                {openDetail === row.id ? "إخفاء سجل الصرف" : "سجل الصرف"}
              </Btn>
              {openDetail === row.id && <DisbursementHistory quotationId={row.id} />}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function DisbursementHistory({ quotationId }: { quotationId: number }) {
  const { token } = useSession();
  const q = useQuery({
    queryKey: ["quotation-detail", quotationId],
    queryFn: () => api.getQuotationDetail({ token, id: quotationId }),
  });
  if (q.isLoading) return <LoadingBox />;
  if (!q.data || q.data.disbursements.length === 0)
    return <p className="mt-2 text-sm text-[var(--dim)]">لا توجد عمليات صرف بعد</p>;
  return (
    <ul className="mt-2 space-y-1 text-sm">
      {q.data.disbursements.map((d) => (
        <li key={d.id} className="flex flex-wrap justify-between gap-2 border-b border-[var(--border)] py-1.5">
          <span>{d.itemName} — كمية {d.qty}</span>
          <span className="text-[var(--dim)]">
            {d.createdByName} — {fmtDateTime(d.createdAt)}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ================================================================ returns
export function Returns() {
  const { token } = useSession();
  const qc = useQueryClient();
  const q = useQuotations();
  const [form, setForm] = useState<{
    quotation: QuotationRow;
    itemId: number;
  } | null>(null);
  const [qty, setQty] = useState("1");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  // R02 (ق-ر09): نموذج مرتجع الكمية للمبدئي المعمَّد — حالة مستقلة عن
  // نموذج مرتجع القيمة للمسند، بصياغته الخاصة.
  const [prelimForm, setPrelimForm] = useState<{
    quotation: QuotationRow;
    itemId: number;
  } | null>(null);
  const [prelimQty, setPrelimQty] = useState("1");
  const [prelimNote, setPrelimNote] = useState("");
  const [prelimError, setPrelimError] = useState("");
  const create = useMutation({
    mutationFn: async () =>
      await api.createReturn({
        token,
        quotationId: form?.quotation.id ?? 0,
        quotationItemId: form?.itemId ?? 0,
        qty: Number(qty) || 0,
        note,
      }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setForm(null);
      setError("");
    },
    onError: (e) => setError(errMsg(e)),
  });
  // R02 (ق-ر09): مرتجع كمية للمبدئي المعمَّد (بلا قيد قيمة وبلا فاتورة).
  // الدمج: الاستدعاء المكتوب نوعياً api.createPreliminaryReturn (تنفيذ
  // الفريق البرمجي A — الإجراء في Actions) بدل جسر (api as any) في نسخة C.
  const createPrelim = useMutation({
    mutationFn: async () =>
      await api.createPreliminaryReturn({
        token,
        quotationId: prelimForm?.quotation.id ?? 0,
        quotationItemId: prelimForm?.itemId ?? 0,
        qty: Number(prelimQty) || 0,
        note: prelimNote,
      }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setPrelimForm(null);
      setPrelimError("");
    },
    onError: (e) => setPrelimError(errMsg(e)),
  });

  if (q.isLoading) return <LoadingBox />;
  if (q.isError) return <ErrorBox message={errMsg(q.error)} />;
  const list = (q.data?.quotations ?? []).filter(
    (x) => x.status === "financially_approved",
  );
  // R02 (ق-ر09): المبدئي المعمَّد (gm_approved) يظهر هنا لمرتجع الكمية؛
  // المسند المعتمد ماليًا يبقى في القائمة أعلاه لمرتجع القيمة.
  const prelimList = (q.data?.quotations ?? []).filter(
    (x) => x.status === "gm_approved" && x.kind === "preliminary",
  );
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">مرتجع المواد</h2>
      <p className="text-sm text-[var(--dim)]">
        للعرض المسند المعتمد ماليًا: تُخصم قيمة المرتجع من مديونية العميل
        ويعود الصنف إلى رصيد المخزون، ويظهر في العرض كصافٍ بعد المرتجع.
        وللعرض المبدئي المعمَّد: مرتجع كمية فقط — يعيد المخزون بلا قيد
        قيمة وبلا فاتورة.
      </p>
      {list.length === 0 && (
        <EmptyState text="لا توجد عروض معتمدة ماليًا يمكن إرجاع مواد منها" />
      )}
      {list.map((row) => (
        <article key={row.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono font-bold">{row.serial}</span> — {row.clientName}
              <div className="text-sm text-[var(--dim)]">
                الإجمالي {fmt(row.total)}
                {row.returnsValue > 0 &&
                  ` — مرتجع ${fmt(row.returnsValue)} — الصافي ${fmt(row.netTotal)}`}
              </div>
            </div>
          </div>
          <div className="mt-3 space-y-2">
            {row.items.map((i) => {
              const returnable = i.disbursed - i.returned;
              return (
                <div key={i.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--surface-alt)] px-3 py-2 text-sm">
                  <span className="min-w-40 flex-1 font-medium">{i.name}</span>
                  <span>منصرف {i.disbursed} — مرتجع {i.returned} — قابل للإرجاع {returnable}</span>
                  {returnable > 0 && (
                    <Btn
                      variant="soft"
                      onClick={() => {
                        setForm({ quotation: row, itemId: i.id });
                        setQty("1");
                        setNote("");
                        setError("");
                      }}
                    >
                      <RotateCcw size={15} /> إرجاع
                    </Btn>
                  )}
                </div>
              );
            })}
          </div>
          <ReturnHistory quotationId={row.id} />
        </article>
      ))}
      {/* R02 (ق-ر09): مرتجع كمية للمبدئي المعمَّد — بلا قيد قيمة وبلا فاتورة */}
      <h3 className="pt-2 text-base font-bold">مرتجع كمية (بلا قيد قيمة)</h3>
      <p className="text-sm text-[var(--dim)]">
        للعرض المبدئي المعمَّد — يعيد المخزون فقط، بلا قيد قيمة وبلا فاتورة.
      </p>
      {prelimList.length === 0 && (
        <EmptyState text="لا توجد عروض مبدئية معمَّدة يمكن إرجاع مواد منها" />
      )}
      {prelimList.map((row) => (
        <article key={row.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono font-bold">{row.serial}</span>
              <span className="mr-2 rounded-full bg-amber-200 px-2 py-0.5 text-xs font-bold text-amber-900">مبدئي</span>
              {" "}— {row.clientName}
            </div>
          </div>
          <div className="mt-3 space-y-2">
            {row.items.map((i) => {
              const returnable = i.disbursed - i.returned;
              return (
                <div key={i.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--surface-alt)] px-3 py-2 text-sm">
                  <span className="min-w-40 flex-1 font-medium">{i.name}</span>
                  <span>منصرف {i.disbursed} — مرتجع {i.returned} — قابل للإرجاع {returnable}</span>
                  {returnable > 0 && (
                    <Btn
                      variant="soft"
                      onClick={() => {
                        setPrelimForm({ quotation: row, itemId: i.id });
                        setPrelimQty("1");
                        setPrelimNote("");
                        setPrelimError("");
                      }}
                    >
                      <RotateCcw size={15} /> إرجاع
                    </Btn>
                  )}
                </div>
              );
            })}
          </div>
          <ReturnHistory quotationId={row.id} />
        </article>
      ))}
      {prelimForm && (
        <Modal title={`مرتجع كمية (بلا قيد قيمة) — عرض ${prelimForm.quotation.serial}`} onClose={() => setPrelimForm(null)}>
          <div className="space-y-3">
            <p className="text-sm text-[var(--dim)]">
              يعيد المخزون فقط — بلا قيد قيمة وبلا فاتورة.
            </p>
            <Field label="الكمية المرجعة">
              <input {...FIELDS.createPreliminaryReturn.qty} className={inputCls} type="number" value={prelimQty} onChange={(e) => setPrelimQty(e.target.value)} dir="ltr" />
            </Field>
            <Field label="ملاحظة">
              <input {...FIELDS.createPreliminaryReturn.note} className={inputCls} value={prelimNote} onChange={(e) => setPrelimNote(e.target.value)} />
            </Field>
            {prelimError && <ErrorBox message={prelimError} />}
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setPrelimForm(null)}>إلغاء</Btn>
              <Btn variant="gold" onClick={() => createPrelim.mutate()} disabled={createPrelim.isPending}>
                تسجيل مرتجع الكمية
              </Btn>
            </div>
          </div>
        </Modal>
      )}
      {form && (
        <Modal title={`إرجاع مادة — عرض ${form.quotation.serial}`} onClose={() => setForm(null)}>
          <div className="space-y-3">
            <Field label="الكمية المرجعة">
              <input {...FIELDS.createReturn.qty} className={inputCls} type="number" value={qty} onChange={(e) => setQty(e.target.value)} dir="ltr" />
            </Field>
            <Field label="ملاحظة">
              <input {...FIELDS.createReturn.note} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {error && <ErrorBox message={error} />}
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setForm(null)}>إلغاء</Btn>
              <Btn variant="gold" onClick={() => create.mutate()} disabled={create.isPending}>
                تسجيل المرتجع
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ReturnHistory({ quotationId }: { quotationId: number }) {
  const { token } = useSession();
  const q = useQuery({
    queryKey: ["quotation-detail", quotationId],
    queryFn: () => api.getQuotationDetail({ token, id: quotationId }),
  });
  if (!q.data || q.data.returns.length === 0) return null;
  return (
    <ul className="mt-3 space-y-1 border-t border-[var(--border)] pt-2 text-sm">
      {q.data.returns.map((r) => (
        <li key={r.id} className="flex flex-wrap justify-between gap-2 py-1">
          <span>
            مرتجع: {r.itemName} — كمية {r.qty}
            {r.note && ` — ${r.note}`}
          </span>
          <span className="text-[var(--dim)]">
            {r.createdByName} — {fmtDateTime(r.createdAt)}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ================================================================ contracts
export const CONTRACT_STATUSES = [
  "ساري",
  "قارب على الانتهاء",
  "لم يبدأ",
  "منتهي",
  "ملغي",
] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

const CONTRACT_STATUS: Record<string, { label: string; tone: string }> = {
  "ساري": { label: "ساري", tone: "bg-emerald-200 text-emerald-900" },
  "قارب على الانتهاء": { label: "قارب على الانتهاء", tone: "bg-amber-200 text-amber-900" },
  "لم يبدأ": { label: "لم يبدأ", tone: "bg-slate-200 text-slate-800" },
  "منتهي": { label: "منتهي", tone: "bg-zinc-300 text-zinc-800" },
  "ملغي": { label: "ملغي", tone: "bg-red-200 text-red-900" },
  // قيم قديمة (قبل 001.003) — تُعرض بقيمتها العربية الجديدة.
  prepared: { label: "لم يبدأ", tone: "bg-slate-200 text-slate-800" },
  signed: { label: "ساري", tone: "bg-emerald-200 text-emerald-900" },
  cancelled: { label: "ملغي", tone: "bg-red-200 text-red-900" },
};

/** يوحّد حالة العقد (قديمة أو جديدة) إلى إحدى القيم العربية الخمس. */
function normalizeContractStatus(status: string): ContractStatus {
  const label = CONTRACT_STATUS[status]?.label;
  return (CONTRACT_STATUSES as readonly string[]).includes(label ?? "")
    ? (label as ContractStatus)
    : "لم يبدأ";
}

type ContractRow = ApiResponse<typeof api, "listContracts">["contracts"][number];

// صورة ترويسة العقد المدمج: تُقصّ مرة واحدة وتُحفظ في الذاكرة، وعند أي
// فشل يُستخدم الترويس النصي داخل buildContractDocx.
let letterheadHeaderCache: HeaderImage | null | undefined;
async function loadLetterheadHeader(): Promise<HeaderImage | null> {
  if (letterheadHeaderCache !== undefined) return letterheadHeaderCache;
  try {
    const res = await fetch(letterheadUrl);
    const buf = await res.arrayBuffer();
    letterheadHeaderCache = await cropLetterheadHeader(buf);
  } catch {
    letterheadHeaderCache = null;
  }
  return letterheadHeaderCache;
}

export function Contracts() {
  const { token } = useSession();
  const qc = useQueryClient();
  const print = usePrint();
  const q = useQuery({
    queryKey: ["contracts"],
    queryFn: () => api.listContracts({ token }),
  });
  const quotesQ = useQuotations();
  const repsQ = useQuery({
    queryKey: ["reps"],
    queryFn: () => api.listReps({ token }),
  });
  const templatesQ = useQuery({
    queryKey: ["templates"],
    queryFn: () => api.listTemplates({ token }),
    retry: false,
  });
  const clientsQ = useQuery({
    queryKey: ["clients"],
    queryFn: () => api.listClients({ token }),
    retry: false,
  });
  const [createOpen, setCreateOpen] = useState(false);
  const [quotationId, setQuotationId] = useState(0);
  const [repId, setRepId] = useState(0);
  const [branchId, setBranchId] = useState(0);
  const [type, setType] = useState<string>("عقود صيانة");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [street, setStreet] = useState("");
  const [crNumber, setCrNumber] = useState("");
  const [startDateHijri, setStartDateHijri] = useState("");
  const [endDateHijri, setEndDateHijri] = useState("");
  const [datesTouched, setDatesTouched] = useState(false);
  const [error, setError] = useState("");
  const [docError, setDocError] = useState("");
  const [docBusy, setDocBusy] = useState(false);
  const [cardBusy, setCardBusy] = useState<number | null>(null);
  const [createdSerial, setCreatedSerial] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [preview, setPreview] = useState<{ contract: ContractRow; node: ReactNode } | null>(null);
  const [datesFor, setDatesFor] = useState<ContractRow | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<ContractRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ContractRow | null>(null);
  const updateStatus = useMutation({
    mutationFn: async (args: { id: number; status: ContractStatus }) =>
      await api.updateContractStatus({ token, ...args }),
    onSuccess: () => void qc.invalidateQueries(),
    onError: (e) => setDocError(errMsg(e)),
  });
  const deleteContract = useMutation({
    mutationFn: async (id: number) => await api.deleteContract({ token, id }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setConfirmDelete(null);
      setDocError("");
    },
    onError: (e) => {
      // الخادم يمنع حذف عقد أُنجز عليه عمل — تُعرض رسالته كما هي.
      setDocError(errMsg(e));
      setConfirmDelete(null);
    },
  });
  const create = useMutation({
    mutationFn: async () =>
      await api.createContract({
        token,
        quotationId,
        repId,
        type: type as (typeof CONTRACT_TYPES)[number],
        city: city.trim(),
        district: district.trim(),
        street: street.trim(),
        crNumber: crNumber.trim(),
        branchId: branchId || null,
        ...(startDateHijri.trim()
          ? { startDateHijri: startDateHijri.trim() }
          : {}),
        ...(endDateHijri.trim()
          ? { endDateHijri: endDateHijri.trim() }
          : {}),
      }),
    onSuccess: (r) => {
      void qc.invalidateQueries();
      setCreatedSerial(r.serial);
      setCreateOpen(false);
      setError("");
      setQuotationId(0);
      setRepId(0);
      setBranchId(0);
      setCity("");
      setDistrict("");
      setStreet("");
      setCrNumber("");
      setStartDateHijri("");
      setEndDateHijri("");
      setDatesTouched(false);
    },
    onError: (e) => setError(errMsg(e)),
  });

  // ق-013 المراجَع (2026-12-07): العقد من العرض المسند فقط — المبدئي
  // المعمَّد يُصرف له ولا يُجهَّز منه عقد (حارس prepareContract باقٍ)،
  // فلا يظهر في قائمة «عرض السعر المعمّد» هنا.
  const eligible = (quotesQ.data?.quotations ?? []).filter(
    (x) => (x.status === "gm_approved" || x.status === "financially_approved") && x.kind !== "preliminary",
  );
  const selectedQuote = eligible.find((x) => x.id === quotationId);
  const selectedRep = repsQ.data?.reps.find((r) => r.id === repId);
  // v001.004 (ق-003): فروع عميل العرض المختار — اختيار الفرع يملأ حقول
  // العنوان من الفرع (ويمكن تعديلها بعدها)؛ وبدونه يُستخدم عنوان العميل.
  const branchesQ = useQuery({
    queryKey: ["branches", selectedQuote?.clientId ?? 0],
    queryFn: () => api.listBranches({ token, clientId: selectedQuote?.clientId ?? 0 }),
    enabled: !!selectedQuote?.clientId,
  });
  const selectedBranch = branchesQ.data?.branches.find((b) => b.id === branchId);
  const defaultTemplate =
    templatesQ.data?.templates.find((t) => t.isDefault) ?? null;

  // تواريخ العقد الافتراضية (هجري): البدء اليوم، والانتهاء بعد مدة الصيانة
  // في العرض المختار (أو 12 شهرًا) — وتُعاد حسابها عند تغيير العرض ما لم
  // يكن المستخدم قد كتب تواريخه بنفسه.
  useEffect(() => {
    if (!createOpen || datesTouched) return;
    const start = formatHijriDate(new Date());
    const months =
      selectedQuote && selectedQuote.maintenanceMonths > 0
        ? selectedQuote.maintenanceMonths
        : 12;
    setStartDateHijri(start);
    setEndDateHijri(addHijriMonths(start, months) ?? start);
  }, [createOpen, datesTouched, selectedQuote]);

  const openCreate = () => {
    setQuotationId(0);
    setRepId(0);
    setBranchId(0);
    setCity("");
    setDistrict("");
    setStreet("");
    setCrNumber("");
    setStartDateHijri("");
    setEndDateHijri("");
    setDatesTouched(false);
    setError("");
    setDocError("");
    setCreateOpen(true);
  };

  // عنوان العقد يُركَّب من المدينة/الحي/الشارع (الخادم يركّب العنوان
  // النهائي بنفس الأجزاء عند الإنشاء) — يُستخدم لمعاينة/طباعة العقد
  // قبل إنشائه فقط، ولا يُرسل كحقل title.
  const formTitle = [city.trim(), district.trim(), street.trim()]
    .filter(Boolean)
    .join(" — ");

  const buildDocData = (): ContractDocData | null => {
    if (!selectedQuote || !selectedRep) return null;
    const client = clientsQ.data?.clients.find(
      (c) => c.id === selectedQuote.clientId,
    );
    return buildContractDocData({
      serial: selectedRep.nextSerial,
      type,
      title: formTitle,
      clientName: selectedQuote.clientName,
      branchName: selectedBranch?.name || undefined,
      clientTaxNumber: client?.taxNumber || undefined,
      clientCrNumber: crNumber.trim() || undefined,
      clientPhone: client?.phone || undefined,
      clientCity: city.trim() || undefined,
      clientDistrict: district.trim() || undefined,
      clientStreet: street.trim() || undefined,
      clientAddress: formTitle || client?.address || undefined,
      projectSerial: selectedQuote.projectSerial,
      durationMonths:
        selectedQuote.maintenanceMonths > 0
          ? selectedQuote.maintenanceMonths
          : null,
      hijriDate: startDateHijri.trim() || undefined,
      endDateHijri: endDateHijri.trim() || undefined,
    });
  };

  // بيانات مستند عقد قائم — من صف القائمة (يحمل المدينة/الحي/الشارع
  // والسجل التجاري) مع الرجوع لصف العميل للرقم الضريبي والجوال.
  const docDataForContract = (c: ContractRow): ContractDocData => {
    const quote = quotesQ.data?.quotations.find((x) => x.id === c.quotationId);
    const client = quote
      ? clientsQ.data?.clients.find((cl) => cl.id === quote.clientId)
      : clientsQ.data?.clients.find((cl) => cl.name === c.clientName);
    const address = [c.city, c.district, c.street]
      .filter(Boolean)
      .join(" — ");
    return buildContractDocData({
      serial: c.serial,
      type: c.type,
      title: c.title,
      clientName: c.clientName,
      branchName: c.branchName || undefined,
      clientTaxNumber: client?.taxNumber || undefined,
      clientCrNumber: c.crNumber || undefined,
      clientPhone: client?.phone || undefined,
      clientCity: c.city || undefined,
      clientDistrict: c.district || undefined,
      clientStreet: c.street || undefined,
      clientAddress: address || client?.address || undefined,
      projectSerial: c.projectSerial || undefined,
      durationMonths:
        quote && quote.maintenanceMonths > 0 ? quote.maintenanceMonths : null,
      hijriDate: c.startDateHijri || undefined,
      endDateHijri: c.endDateHijri || undefined,
    });
  };

  // توليد Word: قالب مرفوع يُملأ بـ docxtemplater، والمدمج بـ docx.
  const wordFor = async (
    data: ContractDocData,
    template: ContractTemplateRow | null,
    repName: string,
    repLetter: string,
    quotationSerial: string,
  ) => {
    if (template) {
      const t = await api.getTemplate({ token, id: template.id });
      const buf = dataUrlToArrayBuffer(t.fileData);
      const blob = await renderUploadedTemplate(
        buf,
        buildTemplateData(data, { repName, repLetter, quotationSerial }),
      );
      downloadBlob(blob, `عقد-${sanitizeSerialForFilename(data.serial)}.docx`);
    } else {
      const header = await loadLetterheadHeader();
      await downloadContractDocx(data, header);
    }
  };

  // عقدة عرض مستند العقد — تُستخدم للطباعة وللمعاينة داخل نافذة منبثقة.
  // القالب المرفوع يُعرض عبر mammoth، وعند فشله يُعرض المدمج مع تنبيه.
  const contractDocNode = async (
    data: ContractDocData,
    template: ContractTemplateRow | null,
    repName: string,
    repLetter: string,
    quotationSerial: string,
  ): Promise<ReactNode> => {
    if (template) {
      try {
        const t = await api.getTemplate({ token, id: template.id });
        const buf = dataUrlToArrayBuffer(t.fileData);
        const blob = await renderUploadedTemplate(
          buf,
          buildTemplateData(data, { repName, repLetter, quotationSerial }),
        );
        const filled = await blob.arrayBuffer();
        const { value: html } = await convertToHtml({ arrayBuffer: filled });
        return (
          <div
            dir="rtl"
            style={{
              background: "#fff",
              color: "#12233d",
              padding: "48px 56px",
              fontFamily: "'IBM Plex Sans Arabic', sans-serif",
              fontSize: 15,
              lineHeight: 2,
              maxWidth: 794,
              margin: "0 auto",
            }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      } catch {
        return (
          <LetterheadDoc>
            <ContractPrintDoc
              data={data}
              notice="تعذّر عرض القالب المرفوع للطباعة — يُعرض التخطيط المدمج بدلًا منه."
            />
          </LetterheadDoc>
        );
      }
    }
    return (
      <LetterheadDoc>
        <ContractPrintDoc data={data} />
      </LetterheadDoc>
    );
  };

  // الطباعة: نفس عقدة المعاينة تُرسل إلى الطابعة.
  const printFor = async (
    data: ContractDocData,
    template: ContractTemplateRow | null,
    repName: string,
    repLetter: string,
    quotationSerial: string,
  ) => {
    print(
      `عقد ${data.serial}`,
      await contractDocNode(data, template, repName, repLetter, quotationSerial),
    );
  };

  const handleWord = async () => {
    const data = buildDocData();
    if (!data || !selectedRep || !selectedQuote) return;
    setDocError("");
    setDocBusy(true);
    try {
      await wordFor(
        data,
        defaultTemplate,
        selectedRep.name,
        selectedRep.letter,
        selectedQuote.serial,
      );
    } catch (e) {
      setDocError(defaultTemplate ? templateErrorMessage(e) : errMsg(e));
    } finally {
      setDocBusy(false);
    }
  };

  const handlePrint = async () => {
    const data = buildDocData();
    if (!data || !selectedRep || !selectedQuote) return;
    setDocError("");
    setDocBusy(true);
    try {
      await printFor(
        data,
        defaultTemplate,
        selectedRep.name,
        selectedRep.letter,
        selectedQuote.serial,
      );
    } catch (e) {
      setDocError(defaultTemplate ? templateErrorMessage(e) : errMsg(e));
    } finally {
      setDocBusy(false);
    }
  };

  const handleCardWord = async (c: ContractRow) => {
    setDocError("");
    setCardBusy(c.id);
    try {
      const data = docDataForContract(c);
      await wordFor(data, defaultTemplate, c.repName, c.repLetter, c.quotationSerial);
    } catch (e) {
      setDocError(defaultTemplate ? templateErrorMessage(e) : errMsg(e));
    } finally {
      setCardBusy(null);
    }
  };

  const handleCardPrint = async (c: ContractRow) => {
    setDocError("");
    setCardBusy(c.id);
    try {
      const data = docDataForContract(c);
      await printFor(data, defaultTemplate, c.repName, c.repLetter, c.quotationSerial);
    } catch (e) {
      setDocError(defaultTemplate ? templateErrorMessage(e) : errMsg(e));
    } finally {
      setCardBusy(null);
    }
  };

  const handlePreview = async (c: ContractRow) => {
    setDocError("");
    setCardBusy(c.id);
    try {
      const data = docDataForContract(c);
      const node = await contractDocNode(
        data,
        defaultTemplate,
        c.repName,
        c.repLetter,
        c.quotationSerial,
      );
      setPreview({ contract: c, node });
    } catch (e) {
      setDocError(defaultTemplate ? templateErrorMessage(e) : errMsg(e));
    } finally {
      setCardBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">العقود</h2>
        <Btn variant="gold" onClick={openCreate}>
          <Plus size={16} /> تجهيز عقد
        </Btn>
      </div>
      {createdSerial && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm font-bold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
          تم إنشاء العقد {createdSerial} — يظهر الآن في القائمة.
        </div>
      )}
      {q.isLoading && <LoadingBox />}
      {q.isError && <ErrorBox message={errMsg(q.error)} />}
      {docError && <ErrorBox message={docError} />}
      {q.data && q.data.contracts.length === 0 && (
        <EmptyState text="لا توجد عقود بعد — تُنشأ عقود الصيانة تلقائيًا عند تعميد عرض يشمل صيانة" />
      )}
      {q.data && q.data.contracts.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${inputCls} min-w-52 flex-1`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث برقم العقد أو اسم العميل أو النوع…"
              aria-label="بحث في العقود"
            />
            <select
              className={`${inputCls} w-auto`}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="تصفية حسب الحالة"
            >
              <option value="">كل الحالات</option>
              {CONTRACT_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          {(() => {
            const query = search.trim().toLowerCase();
            const filtered = q.data.contracts.filter((c) => {
              if (statusFilter && normalizeContractStatus(c.status) !== statusFilter)
                return false;
              if (!query) return true;
              return (
                c.serial.toLowerCase().includes(query) ||
                c.clientName.toLowerCase().includes(query) ||
                c.type.toLowerCase().includes(query)
              );
            });
            if (filtered.length === 0)
              return <EmptyState text="لا توجد عقود مطابقة للبحث أو التصفية" />;
            return (
              <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                <table className="w-full min-w-[880px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-alt)] text-start">
                      <th className="px-3 py-2.5 font-bold">رقم العقد</th>
                      <th className="px-3 py-2.5 font-bold">العميل</th>
                      <th className="px-3 py-2.5 font-bold">النوع</th>
                      <th className="px-3 py-2.5 font-bold">البداية</th>
                      <th className="px-3 py-2.5 font-bold">النهاية</th>
                      <th className="px-3 py-2.5 font-bold">الزيارات</th>
                      <th className="px-3 py-2.5 font-bold">الحالة</th>
                      <th className="px-3 py-2.5 font-bold">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((c) => {
                      const status = normalizeContractStatus(c.status);
                      const st = CONTRACT_STATUS[status];
                      return (
                        <tr key={c.id} className="border-b border-[var(--border)] align-top last:border-b-0">
                          <td className="px-3 py-2.5">
                            <span className="font-mono font-bold">{c.serial}</span>
                            {c.autoCreated && (
                              <div className="text-[11px] text-[var(--dim)]">أُنشئ تلقائيًا</div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-medium">
                            {c.clientName}
                            {c.branchName ? (
                              <div className="text-xs font-normal text-[var(--dim)]">
                                فرع: {c.branchName}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-3 py-2.5">{c.type}</td>
                          <td className="whitespace-nowrap px-3 py-2.5" dir="ltr">
                            {c.startDateHijri ? formatHijriDisplay(c.startDateHijri) : "—"}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5" dir="ltr">
                            {c.endDateHijri ? formatHijriDisplay(c.endDateHijri) : "—"}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            {c.visitsDone ?? 0} / {c.visitsTotal ?? 0}
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              {...FIELDS.updateContractStatus.status}
                              className={`${inputCls} w-auto rounded-full px-2 py-1 text-xs font-bold ${st?.tone ?? ""}`}
                              value={status}
                              aria-label={`حالة العقد ${c.serial}`}
                              disabled={updateStatus.isPending}
                              onChange={(e) =>
                                updateStatus.mutate({
                                  id: c.id,
                                  status: e.target.value as ContractStatus,
                                })
                              }
                            >
                              {CONTRACT_STATUSES.map((s) => (
                                <option key={s} value={s}>{s}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap gap-1">
                              <Btn variant="soft" className="px-2 py-1 text-xs" disabled={cardBusy === c.id} onClick={() => void handlePreview(c)}>
                                <Eye size={13} /> معاينة
                              </Btn>
                              <Btn variant="soft" className="px-2 py-1 text-xs" disabled={cardBusy === c.id} onClick={() => void handleCardPrint(c)}>
                                <Printer size={13} /> طباعة
                              </Btn>
                              <Btn variant="soft" className="px-2 py-1 text-xs" disabled={cardBusy === c.id} onClick={() => void handleCardWord(c)}>
                                <FileText size={13} /> Word
                              </Btn>
                              <Btn variant="soft" className="px-2 py-1 text-xs" onClick={() => setDatesFor(c)}>
                                <CalendarDays size={13} /> تعديل التواريخ
                              </Btn>
                              {status !== "ملغي" && (
                                <Btn variant="soft" className="px-2 py-1 text-xs" onClick={() => setConfirmCancel(c)}>
                                  <Ban size={13} /> إلغاء العقد
                                </Btn>
                              )}
                              <Btn variant="ghost" className="px-2 py-1 text-xs" onClick={() => setConfirmDelete(c)} ariaLabel={`حذف العقد ${c.serial}`}>
                                <Trash2 size={13} /> حذف
                              </Btn>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </>
      )}
      {datesFor && (
        <Modal title={`تعديل تواريخ العقد ${datesFor.serial}`} onClose={() => setDatesFor(null)}>
          <ContractDatesEditor contract={datesFor} autoOpen onClose={() => setDatesFor(null)} />
        </Modal>
      )}
      {preview && (
        <Modal title={`معاينة العقد ${preview.contract.serial} — ${preview.contract.clientName}`} onClose={() => setPreview(null)} wide>
          <div className="mb-3 flex flex-wrap gap-2">
            <Btn variant="soft" disabled={cardBusy === preview.contract.id} onClick={() => void handleCardPrint(preview.contract)}>
              <Printer size={15} /> طباعة
            </Btn>
            <Btn variant="soft" disabled={cardBusy === preview.contract.id} onClick={() => void handleCardWord(preview.contract)}>
              <FileText size={15} /> Word
            </Btn>
          </div>
          <div className="overflow-auto rounded-xl border border-[var(--border)] bg-white">
            {preview.node}
          </div>
        </Modal>
      )}
      {confirmCancel && (
        <Confirm
          text={`إلغاء العقد ${confirmCancel.serial} (${confirmCancel.clientName})؟ ستتغير حالته إلى «ملغي».`}
          confirmLabel="إلغاء العقد"
          onCancel={() => setConfirmCancel(null)}
          onConfirm={() => {
            updateStatus.mutate({ id: confirmCancel.id, status: "ملغي" });
            setConfirmCancel(null);
          }}
          busy={updateStatus.isPending}
        />
      )}
      {confirmDelete && (
        <Confirm
          text={`حذف العقد ${confirmDelete.serial} (${confirmDelete.clientName}) نهائيًا؟ لا يمكن حذف عقد أُنجز عليه عمل.`}
          confirmLabel="حذف نهائي"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => deleteContract.mutate(confirmDelete.id)}
          busy={deleteContract.isPending}
        />
      )}
      {createOpen && (
        <Modal title="تجهيز عقد جديد" onClose={() => setCreateOpen(false)}>
          <div className="space-y-3">
            <Field label="عرض السعر المعمّد *">
              <select {...FIELDS.createContract.quotationId} className={inputCls} value={quotationId} onChange={(e) => setQuotationId(Number(e.target.value))} aria-label="عرض السعر">
                <option value={0}>اختر عرضًا معمّدًا…</option>
                {eligible.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.serial} — {x.clientName} — {fmt(x.total)}
                  </option>
                ))}
              </select>
            </Field>
            <p className="text-xs text-[var(--dim)]">العروض المبدئية المعمّدة لا تظهر هنا — لا يُجهَّز عقد من عرض مبدئي؛ العقد من العرض المسند الوحيد للمشروع.</p>
            {selectedQuote && (
              <Field label="الفرع (اختياري — بدونه يُستخدم عنوان العميل)">
                <select
                  className={inputCls}
                  value={branchId}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setBranchId(id);
                    const b = branchesQ.data?.branches.find((x) => x.id === id);
                    if (b) {
                      if (b.city) setCity(b.city);
                      if (b.district) setDistrict(b.district);
                      if (b.street) setStreet(b.street);
                    }
                  }}
                  aria-label="الفرع"
                >
                  <option value={0}>— عنوان العميل —</option>
                  {(branchesQ.data?.branches ?? []).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                      {b.address ? ` — ${b.address}` : ""}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="نوع العقد">
              <select {...FIELDS.createContract.type} className={inputCls} value={type} onChange={(e) => setType(e.target.value)} aria-label="نوع العقد">
                {CONTRACT_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="المندوب *">
              <select {...FIELDS.createContract.repId} className={inputCls} value={repId} onChange={(e) => setRepId(Number(e.target.value))} aria-label="المندوب">
                <option value={0}>اختر المندوب…</option>
                {repsQ.data?.reps.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} — حرف {r.letter} — العقد التالي {r.nextSerial}
                  </option>
                ))}
              </select>
            </Field>
            {selectedRep && (
              <div className="rounded-lg border border-[var(--gold)] bg-[var(--gold-soft)] px-3 py-2 text-sm font-bold">
                رقم العقد الجديد: <span className="font-mono">{selectedRep.nextSerial}</span>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="المدينة *">
                <input className={inputCls} value={city} onChange={(e) => setCity(e.target.value)} placeholder="مكة المكرمة" />
              </Field>
              <Field label="الحي">
                <input className={inputCls} value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="العزيزية" />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="الشارع">
                <input className={inputCls} value={street} onChange={(e) => setStreet(e.target.value)} placeholder="شارع عبدالله خياط" />
              </Field>
              <Field label="السجل التجاري">
                <input className={inputCls} value={crNumber} onChange={(e) => setCrNumber(e.target.value)} placeholder="رقم السجل التجاري للعميل" dir="ltr" />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="تاريخ بدء العقد (هجري)">
                <input
                  className={inputCls}
                  value={startDateHijri}
                  onChange={(e) => {
                    setStartDateHijri(e.target.value);
                    setDatesTouched(true);
                  }}
                  placeholder="٠٩/٠٦/١٤٤٨"
                  dir="ltr"
                />
              </Field>
              <Field label="تاريخ انتهاء العقد (هجري)">
                <input
                  className={inputCls}
                  value={endDateHijri}
                  onChange={(e) => {
                    setEndDateHijri(e.target.value);
                    setDatesTouched(true);
                  }}
                  placeholder="٠٩/٠٦/١٤٤٨"
                  dir="ltr"
                />
              </Field>
            </div>
            <p className="text-xs text-[var(--dim)]">
              تُحسب الزيارات الشهرية من تاريخي البدء والانتهاء: الزيارة الأولى
              بتاريخ البدء، ثم زيارة في بداية كل شهر هجري حتى تاريخ الانتهاء.
            </p>
            {error && <ErrorBox message={error} />}
            {docError && <ErrorBox message={docError} />}
            <div className="flex flex-wrap justify-end gap-2">
              <Btn variant="ghost" onClick={() => setCreateOpen(false)}>إلغاء</Btn>
              <Btn variant="soft" disabled={!quotationId || !repId || !city.trim() || docBusy} onClick={() => void handleWord()}>
                <FileText size={15} /> عقد Word
              </Btn>
              <Btn variant="soft" disabled={!quotationId || !repId || !city.trim() || docBusy} onClick={() => void handlePrint()}>
                <Printer size={15} /> طباعة / PDF
              </Btn>
              <Btn
                variant="gold"
                disabled={!quotationId || !repId || !city.trim() || create.isPending}
                onClick={() => create.mutate()}
              >
                إنشاء العقد
              </Btn>
            </div>
          </div>
        </Modal>
      )}
      <details open className="rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <summary className="cursor-pointer p-4 text-base font-bold">
          قوالب العقود
        </summary>
        <div className="border-t border-[var(--border)] p-4">
          <ContractTemplates />
        </div>
      </details>
    </div>
  );
}

// ================================================================ contract dates (تعديل تواريخ عقد)
// يُفتح من جدول العقود داخل نافذة منبثقة (autoOpen) أو مضمّنًا بزر
// (الوضع الافتراضي). حفظ التواريخ يعيد توليد الزيارات المجدولة.
function ContractDatesEditor({
  contract,
  autoOpen,
  onClose,
}: {
  contract: ContractRow;
  autoOpen?: boolean;
  onClose?: () => void;
}) {
  const { token } = useSession();
  const qc = useQueryClient();
  const denied = useDenied();
  const [open, setOpen] = useState(!!autoOpen);
  const [start, setStart] = useState(contract.startDateHijri ?? "");
  const [end, setEnd] = useState(contract.endDateHijri ?? "");
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () =>
      await api.updateContractDates({
        token,
        contractId: contract.id,
        startDateHijri: start.trim(),
        endDateHijri: end.trim(),
      }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setOpen(false);
      setError("");
      onClose?.();
    },
    onError: (e) => {
      setError(errMsg(e));
      denied.report(e);
    },
  });
  const close = () => {
    setOpen(false);
    onClose?.();
  };
  return (
    <div className="mt-2">
      {!open ? (
        <Btn
          variant="soft"
          onClick={() => {
            setStart(contract.startDateHijri ?? "");
            setEnd(contract.endDateHijri ?? "");
            setError("");
            setOpen(true);
          }}
        >
          تعديل التواريخ
        </Btn>
      ) : (
        <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-alt)] p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="تاريخ بدء العقد (هجري)">
              <input
                className={inputCls}
                value={start}
                onChange={(e) => setStart(e.target.value)}
                placeholder="٠٩/٠٦/١٤٤٨"
                dir="ltr"
              />
            </Field>
            <Field label="تاريخ انتهاء العقد (هجري)">
              <input
                className={inputCls}
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                placeholder="٠٩/٠٦/١٤٤٨"
                dir="ltr"
              />
            </Field>
          </div>
          <p className="text-xs text-[var(--dim)]">
            إعادة توليد الزيارات المجدولة فقط — الزيارات التي بدأ العمل عليها
            تبقى كما هي.
          </p>
          {error && <ErrorBox message={error} />}
          <div className="flex justify-end gap-2">
            <Btn variant="ghost" onClick={close}>
              إلغاء
            </Btn>
            <Btn
              variant="gold"
              disabled={!start.trim() || !end.trim() || save.isPending}
              onClick={() => save.mutate()}
            >
              حفظ التواريخ
            </Btn>
          </div>
        </div>
      )}
    </div>
  );
}

// ================================================================ contract templates
function ContractTemplates() {
  const { token } = useSession();
  const qc = useQueryClient();
  // تعديل قوالب العقود (رفع / تعيين افتراضي / حذف) يتطلب صلاحية
  // «تعديل قالب العقد»؛ العرض وقائمة القوالب متاحان للجميع.
  const canEditTemplates = useCan("contract_template_edit");
  const templatesQ = useQuery({
    queryKey: ["templates"],
    queryFn: () => api.listTemplates({ token }),
    retry: false,
  });
  const [name, setName] = useState("");
  const [contractType, setContractType] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [confirmDel, setConfirmDel] = useState<ContractTemplateRow | null>(null);
  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("اختر ملف قالب .docx أولًا");
      const fileData = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("تعذّرت قراءة الملف"));
        reader.readAsDataURL(file);
      });
      return await api.uploadTemplate({
        token,
        name: name.trim() || file.name.replace(/\.docx$/i, ""),
        contractType: contractType as "" | (typeof CONTRACT_TYPES)[number],
        fileName: file.name,
        fileData,
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["templates"] });
      setFile(null);
      setName("");
      setContractType("");
      setError("");
    },
    onError: (e) => setError(errMsg(e)),
  });
  const setDefault = useMutation({
    mutationFn: async (id: number) => await api.setDefaultTemplate({ token, id }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["templates"] }),
    onError: (e) => setError(errMsg(e)),
  });
  const del = useMutation({
    mutationFn: async (id: number) => await api.deleteTemplate({ token, id }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["templates"] });
      setConfirmDel(null);
      setError("");
    },
    onError: (e) => {
      setError(errMsg(e));
      setConfirmDel(null);
    },
  });

  const onFile = (f: File | null) => {
    setFile(f);
    if (f && !name.trim()) setName(f.name.replace(/\.docx$/i, ""));
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--dim)]">
        ارفع قالب Word جاهز (.docx) ليستخدمه النظام في توليد العقود بدلًا من
        القالب المدمج — ضع العناصر النائبة في القالب وسيملؤها النظام تلقائيًا
        من بيانات العقد.
      </p>
      {!canEditTemplates && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          تعديل قوالب العقود (الرفع والتعيين كافتراضي والحذف) يتطلب صلاحية
          «تعديل قالب العقد» — القائمة أدناه للعرض فقط.
        </p>
      )}
      {templatesQ.isError && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          قوالب العقود غير متاحة حاليًا — قد يكون تحديث الخادم لم يكتمل بعد.
          حاول لاحقًا.
        </div>
      )}
      {templatesQ.isLoading && <LoadingBox />}
      {templatesQ.data && templatesQ.data.templates.length === 0 && (
        <EmptyState text="لا توجد قوالب مرفوعة بعد — يُستخدم القالب المدمج (عقد الصيانة الورقي) افتراضيًا" />
      )}
      <div className="space-y-2">
        {templatesQ.data?.templates.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] px-4 py-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold">{t.name}</span>
                {t.isDefault && (
                  <Badge tone="bg-[var(--gold-soft)] text-[#7a5c00]">افتراضي</Badge>
                )}
              </div>
              <div className="mt-0.5 text-sm text-[var(--dim)]">
                {t.contractType || "كل الأنواع"} — {t.fileName} — رُفع{" "}
                {fmtDate(t.createdAt)}
              </div>
            </div>
            {canEditTemplates && (
              <div className="flex gap-1.5">
                {!t.isDefault && (
                  <Btn variant="soft" disabled={setDefault.isPending} onClick={() => setDefault.mutate(t.id)}>
                    تعيين افتراضي
                  </Btn>
                )}
                <Btn variant="soft" onClick={() => setConfirmDel(t)} ariaLabel="حذف القالب">
                  <Trash2 size={15} />
                </Btn>
              </div>
            )}
          </div>
        ))}
      </div>
      {canEditTemplates && (
        <div className="space-y-3 rounded-xl border border-[var(--border)] p-4">
          <h3 className="font-bold">رفع قالب جديد</h3>
        <Field label="ملف القالب (.docx) *">
          <input
            type="file"
            accept=".docx"
            className={inputCls}
            onChange={(e) => onFile(e.target.files?.[0] ?? null)}
            aria-label="ملف القالب"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="اسم القالب">
            <input
              className={inputCls}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="اسم الملف دون الامتداد"
            />
          </Field>
          <Field label="نوع العقد المرتبط">
            <select className={inputCls} value={contractType} onChange={(e) => setContractType(e.target.value)} aria-label="نوع العقد المرتبط">
              <option value="">كل الأنواع</option>
              {CONTRACT_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </Field>
        </div>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end">
          <Btn variant="gold" disabled={!file || upload.isPending} onClick={() => upload.mutate()}>
            <Upload size={15} /> رفع القالب
          </Btn>
        </div>
        </div>
      )}
      <div className="rounded-xl bg-[var(--surface-alt)] p-3 text-xs leading-6">
        <div className="mb-1 font-bold">العناصر النائبة المدعومة في القوالب:</div>
        <div className="grid gap-x-4 sm:grid-cols-2">
          {CONTRACT_TEMPLATE_PLACEHOLDERS.map((ph) => (
            <div key={ph.name}>
              <span className="font-mono font-bold" dir="ltr">{`{{${ph.name}}}`}</span>
              {" — "}
              {ph.label}
            </div>
          ))}
        </div>
      </div>
      {confirmDel && (
        <Confirm
          text={`حذف القالب «${confirmDel.name}» نهائيًا؟ لن يعود متاحًا لتوليد العقود.`}
          confirmLabel="حذف نهائي"
          onCancel={() => setConfirmDel(null)}
          onConfirm={() => del.mutate(confirmDel.id)}
          busy={del.isPending}
        />
      )}
    </div>
  );
}
