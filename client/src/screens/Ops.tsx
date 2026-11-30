import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileText, PackageCheck, Plus, Printer, RotateCcw, Trash2, Upload } from "lucide-react";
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
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">صرف المواد</h2>
      <p className="text-sm text-[var(--dim)]">
        الصرف للعروض المعمّدة من المدير العام فقط. عند اكتمال صرف جميع البنود
        يصل إشعار للاعتماد المالي لتسجيل المديونية على العميل.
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
                <span className="font-mono font-bold">{row.serial}</span> — {row.clientName} — مشروع {row.projectSerial}
                <div className="mt-1 text-sm text-[var(--dim)]">
                  تقدم الصرف: {doneQty} من {totalQty}
                </div>
              </div>
              {complete ? (
                <Badge tone="bg-emerald-200 text-emerald-900">
                  اكتمل الصرف — جاهز للاعتماد المالي ✓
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

  if (q.isLoading) return <LoadingBox />;
  if (q.isError) return <ErrorBox message={errMsg(q.error)} />;
  const list = (q.data?.quotations ?? []).filter(
    (x) => x.status === "financially_approved",
  );
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">مرتجع المواد</h2>
      <p className="text-sm text-[var(--dim)]">
        المرتجع للعروض المعتمدة ماليًا فقط — تُخصم قيمته من مديونية العميل
        ويعود الصنف إلى رصيد المخزون، ويظهر في العرض كصافٍ بعد المرتجع.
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
const CONTRACT_STATUS: Record<string, { label: string; tone: string }> = {
  prepared: { label: "قيد التجهيز", tone: "bg-amber-200 text-amber-900" },
  signed: { label: "موقّع", tone: "bg-emerald-200 text-emerald-900" },
  cancelled: { label: "ملغي", tone: "bg-zinc-300 text-zinc-800" },
};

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
  const [type, setType] = useState<string>("عقود صيانة");
  const [title, setTitle] = useState("");
  const [templateId, setTemplateId] = useState(0);
  const [templateTouched, setTemplateTouched] = useState(false);
  const [startDateHijri, setStartDateHijri] = useState("");
  const [endDateHijri, setEndDateHijri] = useState("");
  const [datesTouched, setDatesTouched] = useState(false);
  const [error, setError] = useState("");
  const [docError, setDocError] = useState("");
  const [docBusy, setDocBusy] = useState(false);
  const [cardBusy, setCardBusy] = useState<number | null>(null);
  const [createdSerial, setCreatedSerial] = useState("");
  const updateStatus = useMutation({
    mutationFn: async (args: { id: number; status: "prepared" | "signed" | "cancelled" }) =>
      await api.updateContractStatus({ token, ...args }),
    onSuccess: () => void qc.invalidateQueries(),
  });
  const create = useMutation({
    mutationFn: async () =>
      await api.createContract({
        token,
        quotationId,
        repId,
        type: type as (typeof CONTRACT_TYPES)[number],
        title: title.trim(),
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
      setTitle("");
      setTemplateId(0);
      setTemplateTouched(false);
      setStartDateHijri("");
      setEndDateHijri("");
      setDatesTouched(false);
    },
    onError: (e) => setError(errMsg(e)),
  });

  const eligible = (quotesQ.data?.quotations ?? []).filter(
    (x) => x.status === "gm_approved" || x.status === "financially_approved",
  );
  const selectedQuote = eligible.find((x) => x.id === quotationId);
  const selectedRep = repsQ.data?.reps.find((r) => r.id === repId);
  const defaultTemplate =
    templatesQ.data?.templates.find((t) => t.isDefault) ?? null;
  const selectedTemplate =
    templatesQ.data?.templates.find((t) => t.id === templateId) ?? null;

  // الاختيار الافتراضي لقالب العقد: القالب الافتراضي إن وُجد، وإلا المدمج.
  useEffect(() => {
    if (createOpen && !templateTouched && defaultTemplate) {
      setTemplateId(defaultTemplate.id);
    }
  }, [createOpen, templateTouched, defaultTemplate]);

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
    setTitle("");
    setTemplateId(0);
    setTemplateTouched(false);
    setStartDateHijri("");
    setEndDateHijri("");
    setDatesTouched(false);
    setError("");
    setDocError("");
    setCreateOpen(true);
  };

  const buildDocData = (): ContractDocData | null => {
    if (!selectedQuote || !selectedRep) return null;
    const client = clientsQ.data?.clients.find(
      (c) => c.id === selectedQuote.clientId,
    );
    return buildContractDocData({
      serial: selectedRep.nextSerial,
      type,
      title: title.trim(),
      clientName: selectedQuote.clientName,
      clientTaxNumber: client?.taxNumber || undefined,
      clientAddress: client?.address || undefined,
      projectSerial: selectedQuote.projectSerial,
      durationMonths:
        selectedQuote.maintenanceMonths > 0
          ? selectedQuote.maintenanceMonths
          : null,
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

  // الطباعة: القالب المرفوع يُعرض عبر mammoth، وعند فشله يُعرض المدمج.
  const printFor = async (
    data: ContractDocData,
    template: ContractTemplateRow | null,
    repName: string,
    repLetter: string,
    quotationSerial: string,
  ) => {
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
        print(
          `عقد ${data.serial}`,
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
          />,
        );
        return;
      } catch {
        print(
          `عقد ${data.serial}`,
          <LetterheadDoc>
            <ContractPrintDoc
              data={data}
              notice="تعذّر عرض القالب المرفوع للطباعة — يُعرض التخطيط المدمج بدلًا منه."
            />
          </LetterheadDoc>,
        );
        return;
      }
    }
    print(
      `عقد ${data.serial}`,
      <LetterheadDoc>
        <ContractPrintDoc data={data} />
      </LetterheadDoc>,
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
        selectedTemplate,
        selectedRep.name,
        selectedRep.letter,
        selectedQuote.serial,
      );
    } catch (e) {
      setDocError(selectedTemplate ? templateErrorMessage(e) : errMsg(e));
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
        selectedTemplate,
        selectedRep.name,
        selectedRep.letter,
        selectedQuote.serial,
      );
    } catch (e) {
      setDocError(selectedTemplate ? templateErrorMessage(e) : errMsg(e));
    } finally {
      setDocBusy(false);
    }
  };

  const handleCardWord = async (c: ContractRow) => {
    setDocError("");
    setCardBusy(c.id);
    try {
      const data = buildContractDocData({
        serial: c.serial,
        type: c.type,
        title: c.title,
        clientName: c.clientName,
        projectSerial: c.projectSerial || undefined,
        durationMonths: null,
      });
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
      const data = buildContractDocData({
        serial: c.serial,
        type: c.type,
        title: c.title,
        clientName: c.clientName,
        projectSerial: c.projectSerial || undefined,
        durationMonths: null,
      });
      await printFor(data, defaultTemplate, c.repName, c.repLetter, c.quotationSerial);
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
      <div className="space-y-2">
        {q.data?.contracts.map((c) => {
          const st = CONTRACT_STATUS[c.status] ?? CONTRACT_STATUS.prepared;
          return (
            <div key={c.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold">{c.serial}</span>
                  <span className="font-bold">{c.type}</span>
                  {st && <Badge tone={st.tone}>{st.label}</Badge>}
                  {c.autoCreated && (
                    <Badge tone="bg-[var(--gold-soft)] text-[#7a5c00]">أُنشئ تلقائيًا عند التعميد</Badge>
                  )}
                </div>
                <div className="mt-0.5 text-sm text-[var(--dim)]">
                  {c.title} — العميل: {c.clientName}
                  {c.quotationSerial && ` — عرض ${c.quotationSerial}`}
                  {c.projectSerial && ` — مشروع ${c.projectSerial}`}
                  {c.repName && ` — المندوب: ${c.repName}`}
                </div>
                {(c.startDateHijri || c.endDateHijri) && (
                  <div className="mt-0.5 text-sm">
                    من{" "}
                    {c.startDateHijri
                      ? formatHijriDisplay(c.startDateHijri)
                      : "—"}{" "}
                    إلى{" "}
                    {c.endDateHijri
                      ? formatHijriDisplay(c.endDateHijri)
                      : "—"}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Btn variant="soft" disabled={cardBusy === c.id} onClick={() => void handleCardWord(c)}>
                  <FileText size={14} /> Word
                </Btn>
                <Btn variant="soft" disabled={cardBusy === c.id} onClick={() => void handleCardPrint(c)}>
                  <Printer size={14} /> طباعة / PDF
                </Btn>
                <select
                  {...FIELDS.updateContractStatus.status}
                  className={`${inputCls} w-auto`}
                  value={c.status}
                  aria-label={`حالة العقد ${c.serial}`}
                  onChange={(e) =>
                    updateStatus.mutate({
                      id: c.id,
                      status: e.target.value as "prepared" | "signed" | "cancelled",
                    })
                  }
                >
                  <option value="prepared">قيد التجهيز</option>
                  <option value="signed">موقّع</option>
                  <option value="cancelled">ملغي</option>
                </select>
              </div>
              </div>
              <ContractDatesEditor contract={c} />
            </div>
          );
        })}
      </div>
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
            <Field label="قالب العقد">
              <select className={inputCls} value={templateId} onChange={(e) => { setTemplateId(Number(e.target.value)); setTemplateTouched(true); }} aria-label="قالب العقد">
                <option value={0}>القالب المدمج (عقد الصيانة الورقي)</option>
                {templatesQ.data?.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} — {t.contractType || "كل الأنواع"}
                    {t.isDefault ? " — افتراضي" : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="عنوان العقد *">
              <input {...FIELDS.createContract.title} className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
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
              <Btn variant="soft" disabled={!quotationId || !repId || !title.trim() || docBusy} onClick={() => void handleWord()}>
                <FileText size={15} /> عقد Word
              </Btn>
              <Btn variant="soft" disabled={!quotationId || !repId || !title.trim() || docBusy} onClick={() => void handlePrint()}>
                <Printer size={15} /> طباعة / PDF
              </Btn>
              <Btn
                variant="gold"
                disabled={!quotationId || !repId || !title.trim() || create.isPending}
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
function ContractDatesEditor({ contract }: { contract: ContractRow }) {
  const { token } = useSession();
  const qc = useQueryClient();
  const denied = useDenied();
  const [open, setOpen] = useState(false);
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
    },
    onError: (e) => {
      setError(errMsg(e));
      denied.report(e);
    },
  });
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
            <Btn variant="ghost" onClick={() => setOpen(false)}>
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
          </div>
        ))}
      </div>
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
