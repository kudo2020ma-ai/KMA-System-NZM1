import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, PackageCheck, Plus, RotateCcw } from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../../server/src/actions";
import { api } from "../api";
import { errMsg, fmt, fmtDateTime, useDenied } from "../lib";
import {
Badge,
Btn,
EmptyState,
ErrorBox,
Field,
LoadingBox,
Modal,
inputCls,
useSession,
} from "../ui";
import { useQuotations, type QuotationRow } from "./Quotes";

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

export function Contracts() {
  const { token } = useSession();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["contracts"],
    queryFn: () => api.listContracts({ token }),
  });
  const quotesQ = useQuotations();
  const [createOpen, setCreateOpen] = useState(false);
  const [quotationId, setQuotationId] = useState(0);
  const [type, setType] = useState("عقد صيانة");
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const updateStatus = useMutation({
    mutationFn: async (args: { id: number; status: "prepared" | "signed" | "cancelled" }) =>
      await api.updateContractStatus({ token, ...args }),
    onSuccess: () => void qc.invalidateQueries(),
  });
  const create = useMutation({
    mutationFn: async () =>
      await api.createContract({ token, quotationId, type: type.trim(), title: title.trim() }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setCreateOpen(false);
      setError("");
    },
    onError: (e) => setError(errMsg(e)),
  });

  const eligible = (quotesQ.data?.quotations ?? []).filter(
    (x) => x.status === "gm_approved" || x.status === "financially_approved",
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">العقود</h2>
        <Btn variant="gold" onClick={() => setCreateOpen(true)}>
          <Plus size={16} /> تجهيز عقد
        </Btn>
      </div>
      {q.isLoading && <LoadingBox />}
      {q.isError && <ErrorBox message={errMsg(q.error)} />}
      {q.data && q.data.contracts.length === 0 && (
        <EmptyState text="لا توجد عقود بعد — تُنشأ عقود الصيانة تلقائيًا عند تعميد عرض يشمل صيانة" />
      )}
      <div className="space-y-2">
        {q.data?.contracts.map((c) => {
          const st = CONTRACT_STATUS[c.status] ?? CONTRACT_STATUS.prepared;
          return (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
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
                </div>
              </div>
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
              <input {...FIELDS.createContract.type} className={inputCls} value={type} onChange={(e) => setType(e.target.value)} />
            </Field>
            <Field label="عنوان العقد *">
              <input {...FIELDS.createContract.title} className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            {error && <ErrorBox message={error} />}
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setCreateOpen(false)}>إلغاء</Btn>
              <Btn
                variant="gold"
                disabled={!quotationId || !title.trim() || create.isPending}
                onClick={() => create.mutate()}
              >
                إنشاء العقد
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
