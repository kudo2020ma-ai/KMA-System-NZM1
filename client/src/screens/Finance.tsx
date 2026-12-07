import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
Bar,
BarChart,
CartesianGrid,
Cell,
Legend,
Pie,
PieChart,
ResponsiveContainer,
Tooltip,
XAxis,
YAxis,
} from "recharts";
import {
CheckCircle2,
Download,
FileText,
Plus,
Printer,
Scale,
Trash2,
Wallet,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../../server/src/actions";
import { api, type ApiResponse } from "../api";
import {
downloadTextFile,
errMsg,
fmt,
fmtDate,
fmtDateTime,
toCsv,
todayStr,
useDenied,
} from "../lib";
import {
Badge,
Btn,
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
import { useQuotations, useSettings } from "./Quotes";

const FIELDS = actionFields<typeof Actions>();

type Settings = ApiResponse<typeof api, "getSettings">;

// ================================================================ financial approval & debts
export function FinanceApproval() {
  const { token } = useSession();
  const qc = useQueryClient();
  const print = usePrint();
  const denied = useDenied();
  const quotesQ = useQuotations();
  const settingsQ = useSettings();
  const invoicesQ = useQuery({
    queryKey: ["invoices"],
    queryFn: () => api.listInvoices({ token }),
  });
  const clientsQ = useQuery({
    queryKey: ["clients"],
    queryFn: () => api.listClients({ token }),
  });
  const trialQ = useQuery({
    queryKey: ["trial-balance"],
    queryFn: () => api.getTrialBalance({ token }),
    retry: false,
  });
  const paymentsQ = useQuery({
    queryKey: ["payments"],
    queryFn: () => api.listPayments({ token }),
  });
  const [payFor, setPayFor] = useState<{ clientId: number; clientName: string } | null>(null);
  const [amount, setAmount] = useState("");
  const [kind, setKind] = useState<"advance" | "settlement">("settlement");
  const [payAccount, setPayAccount] = useState<"bank" | "cash">("bank");
  const [payQuotationId, setPayQuotationId] = useState(0);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [lastPayment, setLastPayment] = useState<{
    clientName: string;
    amount: number;
    kind: string;
    date: string;
  } | null>(null);

  const approve = useMutation({
    mutationFn: async (quotationId: number) =>
      await api.approveFinancial({ token, quotationId }),
    onSuccess: () => void qc.invalidateQueries(),
    onError: (e) => denied.report(e),
  });
  const pay = useMutation({
    mutationFn: async () =>
      await api.recordPayment({
        token,
        clientId: payFor?.clientId ?? 0,
        quotationId: payQuotationId || null,
        amount: Number(amount) || 0,
        kind,
        account: payAccount,
        note,
      }),
    onSuccess: () => {
      if (payFor) {
        setLastPayment({
          clientName: payFor.clientName,
          amount: Number(amount) || 0,
          kind: kind === "advance" ? "دفعة مقدمة" : "سداد",
          date: new Date().toISOString(),
        });
      }
      void qc.invalidateQueries();
      setPayFor(null);
      setAmount("");
      setNote("");
      setPayQuotationId(0);
      setError("");
    },
    onError: (e) => {
      setError(errMsg(e));
      denied.report(e);
    },
  });
  const delPayment = useMutation({
    mutationFn: async (id: number) => await api.deletePayment({ token, id }),
    onSuccess: () => void qc.invalidateQueries(),
  });

  // ق-ر02/ق-دمج-ر06 (اتحاد A+C): المبدئي المعمَّد يُصرف له فقط — لا
  // اعتماد مالي ولا فاتورة له، فلا يظهر في قائمة بانتظار الاعتماد
  // المالي (الخادم يرفضه أصلاً).
  const pending = (quotesQ.data?.quotations ?? []).filter((x) => x.status === "gm_approved" && x.kind !== "preliminary");
  const balances = new Map(
    (trialQ.data?.rows ?? []).map((r) => [r.clientId, r.balance]),
  );

  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-3 text-lg font-bold">الاعتماد المالي — بانتظار اكتمال الصرف</h2>
        <p className="mb-3 text-sm text-[var(--dim)]">
          العروض المبدئية المعمّدة لا تظهر هنا — لا تُعتمد مالياً ولا تُصدر لها فاتورة؛ الفاتورة من العرض المسند الوحيد للمشروع.
        </p>
        {pending.length === 0 && (
          <EmptyState text="لا توجد عروض بانتظار الاعتماد المالي" />
        )}
        <div className="space-y-3">
          {pending.map((row) => {
            const totalQty = row.items.reduce((s, i) => s + i.qty, 0);
            const doneQty = row.items.reduce((s, i) => s + i.disbursed, 0);
            const complete = totalQty > 0 && doneQty >= totalQty;
            return (
              <article key={row.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold">{row.serial}</span> — {row.clientName}
                    <div className="text-sm text-[var(--dim)]">
                      الإجمالي {fmt(row.total)} — صرف المواد: {doneQty} من {totalQty}
                    </div>
                  </div>
                  {complete ? (
                    <Btn
                      variant="gold"
                      onClick={() => approve.mutate(row.id)}
                      disabled={approve.isPending}
                    >
                      <CheckCircle2 size={15} /> اعتماد مالي وتسجيل المديونية
                    </Btn>
                  ) : (
                    <Badge tone="bg-amber-200 text-amber-900">
                      لم يكتمل صرف المواد بعد — الاعتماد بعده فقط
                    </Badge>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-bold">مديونيات العملاء والدفعات</h2>
        {clientsQ.isLoading && <LoadingBox />}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {clientsQ.data?.clients.map((c) => (
            <div key={c.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="font-bold">{c.name}</div>
              <div className="mt-1 text-sm text-[var(--dim)]">
                الرصيد المستحق:{" "}
                <b className="text-base text-[var(--text)]">
                  {trialQ.data ? fmt(balances.get(c.id) ?? 0) : "…"}
                </b>
              </div>
              <div className="mt-2">
                <Btn
                  variant="gold"
                  onClick={() => {
                    setPayFor({ clientId: c.id, clientName: c.name });
                    setPayQuotationId(0);
                    setError("");
                  }}
                >
                  <Wallet size={15} /> تسجيل دفعة
                </Btn>
              </div>
            </div>
          ))}
        </div>
        {lastPayment && settingsQ.data && (
          <div className="mt-3">
            <Btn
              variant="soft"
              onClick={() =>
                print(
                  "سند قبض",
                  <ReceiptDoc payment={lastPayment} settings={settingsQ.data} />,
                )
              }
            >
              <Printer size={15} /> طباعة سند قبض آخر دفعة ({lastPayment.clientName} — {fmt(lastPayment.amount)})
            </Btn>
          </div>
        )}
        {paymentsQ.data && paymentsQ.data.payments.length > 0 && (
          <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-right text-[var(--dim)]">
                  <th className="p-3">العميل</th>
                  <th>النوع</th>
                  <th>المبلغ</th>
                  <th>الفاتورة / العرض</th>
                  <th>التاريخ</th>
                  <th>سجّلها</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {paymentsQ.data.payments.map((p) => (
                  <tr key={p.id} className="border-b border-[var(--border)]">
                    <td className="p-3 font-medium">{p.clientName}</td>
                    <td>{p.kind === "advance" ? "دفعة مقدمة" : "سداد"}</td>
                    <td>{fmt(p.amount)}</td>
                    <td>{p.invoiceSerial || p.quotationSerial || "—"}</td>
                    <td>{fmtDateTime(p.createdAt)}</td>
                    <td>{p.createdByName}</td>
                    <td>
                      <button
                        type="button"
                        aria-label="حذف الدفعة"
                        className="p-1 text-[var(--danger)]"
                        onClick={() => delPayment.mutate(p.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-bold">الفواتير الرسمية</h2>
        {invoicesQ.isLoading && <LoadingBox />}
        {invoicesQ.data && invoicesQ.data.invoices.length === 0 && (
          <EmptyState text="لا توجد فواتير بعد — تُصدر الفاتورة تلقائيًا عند الاعتماد المالي" />
        )}
        <div className="space-y-3">
          {invoicesQ.data?.invoices.map((inv) => (
            <article key={inv.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold">{inv.serial}</span>
                    <Badge
                      tone={
                        inv.status === "paid"
                          ? "bg-emerald-200 text-emerald-900"
                          : inv.status === "partial"
                            ? "bg-amber-200 text-amber-900"
                            : "bg-red-200 text-red-900"
                      }
                    >
                      {inv.status === "paid" ? "مسددة" : inv.status === "partial" ? "مسددة جزئيًا" : "غير مسددة"}
                    </Badge>
                  </div>
                  <div className="mt-1 text-sm text-[var(--dim)]">
                    {inv.clientName} — مشروع {inv.projectSerial}
                    {inv.projectType ? ` (${inv.projectType})` : ""} — عرض {inv.quotationSerial} {inv.revision} — {fmtDate(inv.createdAt)}
                  </div>
                  <div className="mt-1 text-sm">
                    الإجمالي: <b>{fmt(inv.total)}</b> — مدفوع: {fmt(inv.paid)} — متبقي:{" "}
                    <b>{fmt(inv.remaining)}</b>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {settingsQ.data && (
                    <Btn
                      variant="soft"
                      onClick={() =>
                        print(`فاتورة ${inv.serial}`, <InvoicePrintDoc inv={inv} settings={settingsQ.data} />)
                      }
                    >
                      <Printer size={15} /> طباعة الفاتورة
                    </Btn>
                  )}
                  {inv.remaining > 0 && (
                    <Btn
                      variant="gold"
                      onClick={() => {
                        setPayFor({ clientId: inv.clientId, clientName: inv.clientName });
                        setPayQuotationId(inv.quotationId);
                        setAmount(String(inv.remaining));
                        setKind("settlement");
                        setError("");
                      }}
                    >
                      <Wallet size={15} /> تسجيل دفعة على الفاتورة
                    </Btn>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {payFor && (
        <Modal title={`تسجيل دفعة — ${payFor.clientName}`} onClose={() => setPayFor(null)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="المبلغ *">
                <input {...FIELDS.recordPayment.amount} className={inputCls} type="number" value={amount} onChange={(e) => setAmount(e.target.value)} dir="ltr" />
              </Field>
              <Field label="نوع الدفعة">
                <select {...FIELDS.recordPayment.kind} className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as "advance" | "settlement")} aria-label="نوع الدفعة">
                  <option value="settlement">سداد</option>
                  <option value="advance">دفعة مقدمة</option>
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ربط بعرض سعر معتمد (وفاتورته)">
                <select {...FIELDS.recordPayment.quotationId} className={inputCls} value={payQuotationId} onChange={(e) => setPayQuotationId(Number(e.target.value))} aria-label="عرض السعر المرتبط">
                  <option value={0}>بدون ربط — دفعة عامة على العميل</option>
                  {(quotesQ.data?.quotations ?? [])
                    .filter((x) => x.status === "financially_approved" && x.clientId === payFor.clientId)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.serial} {x.revision} — {fmt(x.netTotal)}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="حساب القبض">
                <select {...FIELDS.recordPayment.account} className={inputCls} value={payAccount} onChange={(e) => setPayAccount(e.target.value as "bank" | "cash")} aria-label="حساب القبض">
                  <option value="bank">البنك</option>
                  <option value="cash">الصندوق</option>
                </select>
              </Field>
            </div>
            <Field label="ملاحظة">
              <input {...FIELDS.recordPayment.note} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {error && <ErrorBox message={error} />}
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setPayFor(null)}>إلغاء</Btn>
              <Btn variant="gold" disabled={!(Number(amount) > 0) || pay.isPending} onClick={() => pay.mutate()}>
                تسجيل الدفعة
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ReceiptDoc({
  payment,
  settings,
}: {
  payment: { clientName: string; amount: number; kind: string; date: string };
  settings: Settings;
}) {
  return (
    <LetterheadDoc>
      <div dir="rtl" style={{ fontFamily: "'IBM Plex Sans Arabic', sans-serif" }}>
        <h2 style={{ fontSize: 22, fontWeight: 700, color: "#0b2447", margin: 0 }}>سند قبض</h2>
        <div style={{ height: 3, background: "#c9a227", margin: "10px 0 18px" }} />
        <table style={{ width: "100%", fontSize: 15 }}>
          <tbody>
            <tr><td style={{ padding: "6px 0", width: "35%" }}><b>التاريخ:</b></td><td>{fmtDate(payment.date)}</td></tr>
            <tr><td style={{ padding: "6px 0" }}><b>استلمنا من:</b></td><td>{payment.clientName}</td></tr>
            <tr><td style={{ padding: "6px 0" }}><b>المبلغ:</b></td><td>{fmt(payment.amount)} {settings.currency}</td></tr>
            <tr><td style={{ padding: "6px 0" }}><b>وذلك عن:</b></td><td>{payment.kind}</td></tr>
          </tbody>
        </table>
        <div style={{ marginTop: 60, display: "flex", justifyContent: "space-between", fontSize: 14 }}>
          <span>المستلم: ____________________</span>
          <span>التوقيع: ____________________</span>
        </div>
      </div>
    </LetterheadDoc>
  );
}

// ================================================================ invoice print
type InvoiceRow = ApiResponse<typeof api, "listInvoices">["invoices"][number];

export function InvoicePrintDoc({ inv, settings }: { inv: InvoiceRow; settings: Settings }) {
  return (
    <LetterheadDoc>
      <div dir="rtl" style={{ fontFamily: "'IBM Plex Sans Arabic', sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: "#0b2447", margin: 0 }}>
            فاتورة ضريبية {inv.serial}
          </h2>
          <div style={{ fontSize: 13, color: "#444" }}>التاريخ: {fmtDate(inv.createdAt)}</div>
        </div>
        <div style={{ height: 3, background: "#c9a227", margin: "10px 0 16px" }} />
        <table style={{ width: "100%", fontSize: 14, marginBottom: 14 }}>
          <tbody>
            <tr>
              <td style={{ padding: "3px 0", width: "50%" }}>
                <b>العميل:</b> {inv.clientName}
              </td>
              <td style={{ padding: "3px 0" }}>
                <b>الجوال:</b> <span dir="ltr">{inv.clientPhone}</span>
              </td>
            </tr>
            <tr>
              <td style={{ padding: "3px 0" }}>
                <b>المشروع:</b> {inv.projectSerial}
                {inv.projectType ? ` — ${inv.projectType}` : ""}
              </td>
              <td style={{ padding: "3px 0" }}>
                <b>عرض السعر:</b> {inv.quotationSerial} — مراجعة {inv.revision}
              </td>
            </tr>
            <tr>
              <td style={{ padding: "3px 0" }}>
                <b>الرقم الضريبي للعميل:</b> {inv.clientTaxNumber || "—"}
              </td>
              <td style={{ padding: "3px 0" }}>
                <b>السجل التجاري للعميل:</b> {inv.clientCrNumber || "—"}
              </td>
            </tr>
            {inv.branchName && (
              <tr>
                <td style={{ padding: "3px 0" }}>
                  <b>الفرع:</b> {inv.branchName}
                </td>
                <td style={{ padding: "3px 0" }}>
                  <b>عنوان الفرع:</b> {inv.branchAddress || "—"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead>
            <tr style={{ background: "#0b2447", color: "#fff" }}>
              <th style={{ padding: "7px 6px", textAlign: "right", width: "6%" }}>م</th>
              <th style={{ padding: "7px 6px", textAlign: "right", width: "44%" }}>البيان</th>
              <th style={{ padding: "7px 6px", textAlign: "center", width: "12%" }}>الوحدة</th>
              <th style={{ padding: "7px 6px", textAlign: "center", width: "10%" }}>الكمية</th>
              <th style={{ padding: "7px 6px", textAlign: "center", width: "14%" }}>السعر الإفرادي</th>
              <th style={{ padding: "7px 6px", textAlign: "center", width: "14%" }}>الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            {inv.items.map((i, idx) => (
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
                <td style={{ padding: "4px 6px", textAlign: "left" }}>{fmt(inv.subtotal)}</td>
              </tr>
              {inv.maintenanceAmount > 0 && (
                <tr>
                  <td style={{ padding: "4px 6px" }}>عقد صيانة</td>
                  <td style={{ padding: "4px 6px", textAlign: "left" }}>{fmt(inv.maintenanceAmount)}</td>
                </tr>
              )}
              <tr>
                <td style={{ padding: "4px 6px" }}>ضريبة القيمة المضافة ({inv.taxRate}%)</td>
                <td style={{ padding: "4px 6px", textAlign: "left" }}>{fmt(inv.taxAmount)}</td>
              </tr>
              <tr style={{ background: "#0b2447", color: "#fff", fontWeight: 700 }}>
                <td style={{ padding: "7px 6px" }}>الإجمالي المستحق</td>
                <td style={{ padding: "7px 6px", textAlign: "left" }}>
                  {fmt(inv.total)} {settings.currency}
                </td>
              </tr>
              <tr>
                <td style={{ padding: "4px 6px" }}>المدفوع</td>
                <td style={{ padding: "4px 6px", textAlign: "left" }}>{fmt(inv.paid)}</td>
              </tr>
              <tr>
                <td style={{ padding: "4px 6px" }}>المتبقي</td>
                <td style={{ padding: "4px 6px", textAlign: "left" }}>{fmt(inv.remaining)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p style={{ marginTop: 26, fontSize: 13, color: "#444" }}>
          {settings.companyName} — س.ت {settings.crNumber}
          {settings.taxNumber && ` — الرقم الضريبي: ${settings.taxNumber}`}
        </p>
      </div>
    </LetterheadDoc>
  );
}

// ================================================================ accounts dashboard
const PIE_COLORS = ["#0b2447", "#c9a227", "#2e6da4", "#7a9e43", "#a4442e", "#5b6b82"];

export function Accounts() {
  const { token } = useSession();
  const qc = useQueryClient();
  const summaryQ = useQuery({
    queryKey: ["accounts-summary"],
    queryFn: () => api.getAccountsSummary({ token }),
  });
  const entriesQ = useQuery({
    queryKey: ["finance-entries"],
    queryFn: () => api.listFinanceEntries({ token }),
  });
  const [formOpen, setFormOpen] = useState(false);
  const [kind, setKind] = useState<"income" | "expense">("expense");
  const [account, setAccount] = useState<"bank" | "cash">("bank");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [entryDate, setEntryDate] = useState(todayStr());
  const [error, setError] = useState("");
  const create = useMutation({
    mutationFn: async () =>
      await api.createFinanceEntry({
        token,
        kind,
        account,
        amount: Number(amount) || 0,
        description: description.trim(),
        entryDate,
      }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setFormOpen(false);
      setAmount("");
      setDescription("");
      setError("");
    },
    onError: (e) => setError(errMsg(e)),
  });
  const del = useMutation({
    mutationFn: async (id: number) => await api.deleteFinanceEntry({ token, id }),
    onSuccess: () => void qc.invalidateQueries(),
  });

  const s = summaryQ.data;
  const monthLabels = useMemo(
    () =>
      (s?.monthly ?? []).map((m) => {
        const [y = "", mo = ""] = m.month.split("-");
        return { ...m, label: `${mo}/${y}` };
      }),
    [s],
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">إدارة الحسابات</h2>
        <Btn variant="gold" onClick={() => setFormOpen(true)}>
          <Plus size={16} /> إيراد / مصروف
        </Btn>
      </div>
      {summaryQ.isLoading && <LoadingBox />}
      {summaryQ.isError && <ErrorBox message={errMsg(summaryQ.error)} />}
      {s && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <MoneyCard label="رصيد البنك" value={s.bankBalance} />
            <MoneyCard label="رصيد الخزنة (يشمل التحصيلات)" value={s.cashBalance} />
            <MoneyCard label="إجمالي الإيرادات" value={s.totalIncome} />
            <MoneyCard label="إجمالي المصروفات" value={s.totalExpense} />
            <MoneyCard label="صافي الربح" value={s.netProfit} highlight />
            <MoneyCard label="تحصيلات العملاء" value={s.collections} />
            <MoneyCard label="مديونيات العملاء المستحقة" value={s.totalDebts} />
          </div>
          <div className="grid gap-4 lg:grid-cols-5">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 lg:col-span-3">
              <h3 className="mb-3 font-bold">الأداء المالي الشهري</h3>
              <div dir="ltr" style={{ height: 260 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthLabels}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="label" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="income" name="الإيرادات" fill="#c9a227" />
                    <Bar dataKey="expense" name="المصروفات" fill="#0b2447" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 lg:col-span-2">
              <h3 className="mb-3 font-bold">توزيع المصروفات</h3>
              {s.expenseBreakdown.length === 0 ? (
                <EmptyState text="لا توجد مصروفات مسجلة" />
              ) : (
                <div dir="ltr" style={{ height: 260 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={s.expenseBreakdown} dataKey="value" nameKey="name" outerRadius={85} label>
                        {s.expenseBreakdown.map((_, i) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <LedgerSection />

      <section>
        <h3 className="mb-2 font-bold">أحدث الحركات المالية</h3>
        {entriesQ.isLoading && <LoadingBox />}
        <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-right text-[var(--dim)]">
                <th className="p-3">التاريخ</th>
                <th>النوع</th>
                <th>الحساب</th>
                <th>البيان</th>
                <th>المبلغ</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {entriesQ.data?.entries.map((e) => (
                <tr key={e.id} className="border-b border-[var(--border)]">
                  <td className="p-3">{e.entryDate}</td>
                  <td>
                    <Badge tone={e.kind === "income" ? "bg-emerald-200 text-emerald-900" : "bg-red-200 text-red-900"}>
                      {e.kind === "income" ? "إيراد" : "مصروف"}
                    </Badge>
                  </td>
                  <td>{e.account === "bank" ? "البنك" : "الخزنة"}</td>
                  <td className="font-medium">{e.description}</td>
                  <td>{fmt(e.amount)}</td>
                  <td>
                    <button type="button" aria-label="حذف الحركة" className="p-1 text-[var(--danger)]" onClick={() => del.mutate(e.id)}>
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
              {entriesQ.data?.entries.length === 0 && (
                <tr><td colSpan={6} className="p-6 text-center text-[var(--dim)]">لا توجد حركات مالية بعد</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {formOpen && (
        <Modal title="تسجيل حركة مالية" onClose={() => setFormOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="النوع">
                <select {...FIELDS.createFinanceEntry.kind} className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as "income" | "expense")} aria-label="نوع الحركة">
                  <option value="expense">مصروف</option>
                  <option value="income">إيراد</option>
                </select>
              </Field>
              <Field label="الحساب">
                <select {...FIELDS.createFinanceEntry.account} className={inputCls} value={account} onChange={(e) => setAccount(e.target.value as "bank" | "cash")} aria-label="الحساب">
                  <option value="bank">البنك</option>
                  <option value="cash">الخزنة</option>
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="المبلغ *">
                <input {...FIELDS.createFinanceEntry.amount} className={inputCls} type="number" value={amount} onChange={(e) => setAmount(e.target.value)} dir="ltr" />
              </Field>
              <Field label="التاريخ">
                <input {...FIELDS.createFinanceEntry.entryDate} className={inputCls} type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} dir="ltr" />
              </Field>
            </div>
            <Field label="البيان *">
              <input {...FIELDS.createFinanceEntry.description} className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            {error && <ErrorBox message={error} />}
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setFormOpen(false)}>إلغاء</Btn>
              <Btn variant="gold" disabled={!(Number(amount) > 0) || !description.trim() || create.isPending} onClick={() => create.mutate()}>
                حفظ الحركة
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function MoneyCard({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div
      className={`rounded-2xl border p-4 ${
        highlight
          ? "border-[var(--gold)] bg-[var(--navy)] text-white"
          : "border-[var(--border)] bg-[var(--surface)]"
      }`}
    >
      <div className={`text-sm ${highlight ? "text-slate-300" : "text-[var(--dim)]"}`}>{label}</div>
      <div className="mt-1 text-xl font-bold">{fmt(value)}</div>
    </div>
  );
}

// ================================================================ ledger (chart of accounts + journal)
const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  asset: "أصول",
  liability: "التزامات",
  equity: "حقوق ملكية",
  revenue: "إيرادات",
  expense: "مصروفات",
};

const JOURNAL_REF_LABELS: Record<string, string> = {
  invoice: "فاتورة",
  payment: "سند قبض",
  payment_reversal: "عكس قيد",
  return: "مرتجع مواد",
  manual: "قيد يدوي",
};

type LedgerData = ApiResponse<typeof api, "getLedger">;

export function LedgerSection() {
  const { token } = useSession();
  const qc = useQueryClient();
  const print = usePrint();
  const settingsQ = useSettings();
  const ledgerQ = useQuery({
    queryKey: ["ledger"],
    queryFn: () => api.getLedger({ token }),
  });
  const [formOpen, setFormOpen] = useState(false);
  const [debitCode, setDebitCode] = useState("31301");
  const [creditCode, setCreditCode] = useState("12201001");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [entryDate, setEntryDate] = useState(todayStr());
  const [error, setError] = useState("");
  const create = useMutation({
    mutationFn: async () =>
      await api.createJournalEntry({
        token,
        debitCode,
        creditCode,
        amount: Number(amount) || 0,
        description: description.trim(),
        entryDate,
      }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setFormOpen(false);
      setAmount("");
      setDescription("");
      setError("");
    },
    onError: (e) => setError(errMsg(e)),
  });

  const d = ledgerQ.data;
  const settings = settingsQ.data;
  const exportCsv = () => {
    if (!d) return;
    const rows: string[][] = [
      ["الكود", "الحساب", "النوع", "مدين", "دائن", "الرصيد (مدين - دائن)"],
      ...d.accounts.map((a) => [
        a.code,
        a.name,
        ACCOUNT_TYPE_LABELS[a.type] ?? a.type,
        String(a.debit),
        String(a.credit),
        String(a.balance),
      ]),
      ["الإجمالي", "", "", String(d.totalDebit), String(d.totalCredit), ""],
    ];
    downloadTextFile("ledger-trial-balance.csv", toCsv(rows), "text/csv;charset=utf-8");
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-bold">
          <Scale size={18} className="text-[var(--gold)]" />
          دليل الحسابات وميزان المراجعة العام
        </h3>
        <div className="flex flex-wrap gap-2">
          <Btn variant="soft" onClick={exportCsv} disabled={!d}>
            <Download size={15} /> Excel (CSV)
          </Btn>
          {d && settings && (
            <Btn
              variant="soft"
              onClick={() => print("ميزان المراجعة العام", <LedgerPrintDoc data={d} settings={settings} />)}
            >
              <Printer size={15} /> طباعة / PDF
            </Btn>
          )}
          <Btn variant="gold" onClick={() => setFormOpen(true)}>
            <Plus size={16} /> قيد يومية يدوي
          </Btn>
        </div>
      </div>
      {ledgerQ.isLoading && <LoadingBox />}
      {ledgerQ.isError && <ErrorBox message={errMsg(ledgerQ.error)} />}
      {d && (
        <>
          <div
            className={`rounded-xl border p-3 text-center font-bold ${
              d.balanced
                ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                : "border-red-300 bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200"
            }`}
          >
            {d.balanced
              ? `ميزان المراجعة متوازن ✓ — إجمالي المدين ${fmt(d.totalDebit)} = إجمالي الدائن ${fmt(d.totalCredit)}`
              : `تنبيه: الميزان غير متوازن — مدين ${fmt(d.totalDebit)} / دائن ${fmt(d.totalCredit)}`}
          </div>
          <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full min-w-[620px] text-sm">
              <thead>
                <tr className="border-b-2 border-[var(--gold)] bg-[var(--navy)] text-right text-white">
                  <th className="p-3">الكود</th>
                  <th>الحساب</th>
                  <th>النوع</th>
                  <th>مدين</th>
                  <th>دائن</th>
                  <th>الرصيد</th>
                </tr>
              </thead>
              <tbody>
                {d.accounts.map((a) => (
                  <tr key={a.code} className="border-b border-[var(--border)]">
                    <td className="p-3 font-mono" dir="ltr">{a.code}</td>
                    <td className="font-medium">{a.name}</td>
                    <td>{ACCOUNT_TYPE_LABELS[a.type] ?? a.type}</td>
                    <td>{a.debit ? fmt(a.debit) : "—"}</td>
                    <td>{a.credit ? fmt(a.credit) : "—"}</td>
                    <td className="font-bold">{a.balance ? fmt(a.balance) : "—"}</td>
                  </tr>
                ))}
                <tr className="bg-[var(--surface-alt)] font-bold">
                  <td className="p-3" colSpan={3}>الإجمالي</td>
                  <td>{fmt(d.totalDebit)}</td>
                  <td>{fmt(d.totalCredit)}</td>
                  <td>{d.balanced ? "متوازن ✓" : "غير متوازن"}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <h4 className="flex items-center gap-2 font-bold">
            <FileText size={16} className="text-[var(--gold)]" /> أحدث قيود اليومية
          </h4>
          {d.journal.length === 0 && (
            <EmptyState text="لا توجد قيود بعد — تُرحَّل القيود تلقائيًا عند إصدار الفواتير وتسجيل الدفعات والمرتجعات" />
          )}
          {d.journal.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <table className="w-full min-w-[680px] text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-right text-[var(--dim)]">
                    <th className="p-3">التاريخ</th>
                    <th>البيان</th>
                    <th>الحساب</th>
                    <th>مدين</th>
                    <th>دائن</th>
                    <th>المصدر</th>
                  </tr>
                </thead>
                <tbody>
                  {d.journal.map((j) => (
                    <tr key={j.id} className="border-b border-[var(--border)]">
                      <td className="p-3 whitespace-nowrap">{j.entryDate}</td>
                      <td className="font-medium">{j.description}</td>
                      <td>
                        <span className="font-mono" dir="ltr">{j.accountCode}</span> {j.accountName}
                      </td>
                      <td>{j.debit ? fmt(j.debit) : "—"}</td>
                      <td>{j.credit ? fmt(j.credit) : "—"}</td>
                      <td>{JOURNAL_REF_LABELS[j.refType] ?? j.refType}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {formOpen && (
        <Modal title="قيد يومية يدوي" onClose={() => setFormOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="الحساب المدين *">
                <select {...FIELDS.createJournalEntry.debitCode} className={inputCls} value={debitCode} onChange={(e) => setDebitCode(e.target.value)} aria-label="الحساب المدين">
                  {(d?.accounts ?? []).map((a) => (
                    <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="الحساب الدائن *">
                <select {...FIELDS.createJournalEntry.creditCode} className={inputCls} value={creditCode} onChange={(e) => setCreditCode(e.target.value)} aria-label="الحساب الدائن">
                  {(d?.accounts ?? []).map((a) => (
                    <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="المبلغ *">
                <input {...FIELDS.createJournalEntry.amount} className={inputCls} type="number" value={amount} onChange={(e) => setAmount(e.target.value)} dir="ltr" />
              </Field>
              <Field label="التاريخ">
                <input {...FIELDS.createJournalEntry.entryDate} className={inputCls} type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} dir="ltr" />
              </Field>
            </div>
            <Field label="البيان *">
              <input {...FIELDS.createJournalEntry.description} className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            {error && <ErrorBox message={error} />}
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setFormOpen(false)}>إلغاء</Btn>
              <Btn
                variant="gold"
                disabled={!(Number(amount) > 0) || !description.trim() || debitCode === creditCode || create.isPending}
                onClick={() => create.mutate()}
              >
                ترحيل القيد
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

function LedgerPrintDoc({ data, settings }: { data: LedgerData; settings: Settings }) {
  const th: React.CSSProperties = { padding: "7px 6px", textAlign: "right" };
  const td: React.CSSProperties = { padding: "6px", borderBottom: "1px solid #d7dfea" };
  return (
    <LetterheadDoc>
      <div dir="rtl" style={{ fontFamily: "'IBM Plex Sans Arabic', sans-serif" }}>
        <h2 style={{ fontSize: 21, fontWeight: 700, color: "#0b2447", margin: 0 }}>
          ميزان المراجعة العام — دليل الحسابات
        </h2>
        <div style={{ height: 3, background: "#c9a227", margin: "10px 0 16px" }} />
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead>
            <tr style={{ background: "#0b2447", color: "#fff" }}>
              <th style={th}>الكود</th>
              <th style={th}>الحساب</th>
              <th style={th}>النوع</th>
              <th style={th}>مدين</th>
              <th style={th}>دائن</th>
              <th style={th}>الرصيد</th>
            </tr>
          </thead>
          <tbody>
            {data.accounts.map((a) => (
              <tr key={a.code}>
                <td style={td}>{a.code}</td>
                <td style={td}>{a.name}</td>
                <td style={td}>{ACCOUNT_TYPE_LABELS[a.type] ?? a.type}</td>
                <td style={td}>{a.debit ? fmt(a.debit) : "—"}</td>
                <td style={td}>{a.credit ? fmt(a.credit) : "—"}</td>
                <td style={{ ...td, fontWeight: 700 }}>{a.balance ? fmt(a.balance) : "—"}</td>
              </tr>
            ))}
            <tr style={{ background: "#eef2f8", fontWeight: 700 }}>
              <td style={td} colSpan={3}>الإجمالي</td>
              <td style={td}>{fmt(data.totalDebit)}</td>
              <td style={td}>{fmt(data.totalCredit)}</td>
              <td style={td}>{data.balanced ? "متوازن ✓" : "غير متوازن"}</td>
            </tr>
          </tbody>
        </table>
        <p style={{ marginTop: 16, fontSize: 12.5, color: "#444" }}>
          {settings.companyName} — س.ت {settings.crNumber} — جميع المبالغ بـ{settings.currency}.
        </p>
      </div>
    </LetterheadDoc>
  );
}

// ================================================================ reports
export function Reports() {
  const { token } = useSession();
  const print = usePrint();
  const settingsQ = useSettings();
  const trialQ = useQuery({
    queryKey: ["trial-balance"],
    queryFn: () => api.getTrialBalance({ token }),
  });
  const [statementClient, setStatementClient] = useState<number | null>(null);
  const statementQ = useQuery({
    queryKey: ["statement", statementClient],
    queryFn: () => api.getClientStatement({ token, clientId: statementClient ?? 0 }),
    enabled: statementClient !== null,
  });

  const exportTrialCsv = () => {
    if (!trialQ.data) return;
    const rows: string[][] = [
      ["العميل", "رصيد افتتاحي", "مديونيات معتمدة", "مرتجعات", "دفعات", "الرصيد"],
      ...trialQ.data.rows.map((r) => [
        r.clientName,
        String(r.opening),
        String(r.debts),
        String(r.returns),
        String(r.payments),
        String(r.balance),
      ]),
      ["الإجمالي", String(trialQ.data.totals.opening), String(trialQ.data.totals.debts), String(trialQ.data.totals.returns), String(trialQ.data.totals.payments), String(trialQ.data.totals.balance)],
    ];
    downloadTextFile("trial-balance.csv", toCsv(rows), "text/csv;charset=utf-8");
  };

  const settings = settingsQ.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">ميزان مراجعة حسابات العملاء</h2>
        <div className="flex gap-2">
          <Btn variant="soft" onClick={exportTrialCsv} disabled={!trialQ.data}>
            <Download size={15} /> Excel (CSV)
          </Btn>
          {trialQ.data && settings && (
            <Btn
              variant="soft"
              onClick={() =>
                print("ميزان مراجعة العملاء", <TrialPrintDoc data={trialQ.data} settings={settings} />)
              }
            >
              <Printer size={15} /> طباعة / PDF
            </Btn>
          )}
        </div>
      </div>
      <p className="text-sm text-[var(--dim)]">
        اضغط على اسم أي عميل لعرض كشفه التحليلي (الرصيد الافتتاحي، العروض
        المعتمدة ماليًا، المرتجعات، الدفعات، والرصيد الجاري).
      </p>
      {trialQ.isLoading && <LoadingBox />}
      {trialQ.isError && <ErrorBox message={errMsg(trialQ.error)} />}
      {trialQ.data && (
        <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b-2 border-[var(--gold)] bg-[var(--navy)] text-right text-white">
                <th className="p-3">العميل</th>
                <th>رصيد افتتاحي</th>
                <th>مديونيات معتمدة</th>
                <th>مرتجعات</th>
                <th>دفعات</th>
                <th>الرصيد المستحق</th>
              </tr>
            </thead>
            <tbody>
              {trialQ.data.rows.map((r) => (
                <tr key={r.clientId} className="border-b border-[var(--border)]">
                  <td className="p-3">
                    <button
                      type="button"
                      className="font-bold text-[var(--navy)] underline decoration-[var(--gold)] decoration-2 underline-offset-4 dark:text-[var(--gold)]"
                      onClick={() => setStatementClient(r.clientId)}
                    >
                      {r.clientName}
                    </button>
                  </td>
                  <td>{fmt(r.opening)}</td>
                  <td>{fmt(r.debts)}</td>
                  <td>{fmt(r.returns)}</td>
                  <td>{fmt(r.payments)}</td>
                  <td className="font-bold">{fmt(r.balance)}</td>
                </tr>
              ))}
              <tr className="bg-[var(--surface-alt)] font-bold">
                <td className="p-3">الإجمالي الكلي</td>
                <td>{fmt(trialQ.data.totals.opening)}</td>
                <td>{fmt(trialQ.data.totals.debts)}</td>
                <td>{fmt(trialQ.data.totals.returns)}</td>
                <td>{fmt(trialQ.data.totals.payments)}</td>
                <td>{fmt(trialQ.data.totals.balance)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {statementClient !== null && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          {statementQ.isLoading && <LoadingBox />}
          {statementQ.isError && <ErrorBox message={errMsg(statementQ.error)} />}
          {statementQ.data && (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold">
                  الكشف التحليلي — {statementQ.data.client.name}
                </h3>
                <div className="flex gap-2">
                  {settings && (
                    <Btn
                      variant="soft"
                      onClick={() =>
                        print(
                          `كشف حساب ${statementQ.data.client.name}`,
                          <StatementPrintDoc data={statementQ.data} settings={settings} />,
                        )
                      }
                    >
                      <Printer size={15} /> طباعة الكشف
                    </Btn>
                  )}
                  <Btn variant="ghost" onClick={() => setStatementClient(null)}>إغلاق</Btn>
                </div>
              </div>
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
                    {statementQ.data.lines.map((l, i) => (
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
                      <td>{fmt(statementQ.data.totalDebit)}</td>
                      <td>{fmt(statementQ.data.totalCredit)}</td>
                      <td>{fmt(statementQ.data.closingBalance)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

type TrialData = ApiResponse<typeof api, "getTrialBalance">;
type StatementData = ApiResponse<typeof api, "getClientStatement">;

function TrialPrintDoc({ data, settings }: { data: TrialData; settings: Settings }) {
  const th: React.CSSProperties = { padding: "7px 6px", textAlign: "right" };
  const td: React.CSSProperties = { padding: "6px", borderBottom: "1px solid #d7dfea" };
  return (
    <LetterheadDoc>
      <div dir="rtl" style={{ fontFamily: "'IBM Plex Sans Arabic', sans-serif" }}>
        <h2 style={{ fontSize: 21, fontWeight: 700, color: "#0b2447", margin: 0 }}>
          ميزان مراجعة حسابات العملاء
        </h2>
        <div style={{ height: 3, background: "#c9a227", margin: "10px 0 16px" }} />
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead>
            <tr style={{ background: "#0b2447", color: "#fff" }}>
              <th style={th}>العميل</th>
              <th style={th}>افتتاحي</th>
              <th style={th}>مديونيات</th>
              <th style={th}>مرتجعات</th>
              <th style={th}>دفعات</th>
              <th style={th}>الرصيد</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.clientId}>
                <td style={td}>{r.clientName}</td>
                <td style={td}>{fmt(r.opening)}</td>
                <td style={td}>{fmt(r.debts)}</td>
                <td style={td}>{fmt(r.returns)}</td>
                <td style={td}>{fmt(r.payments)}</td>
                <td style={{ ...td, fontWeight: 700 }}>{fmt(r.balance)}</td>
              </tr>
            ))}
            <tr style={{ background: "#eef2f8", fontWeight: 700 }}>
              <td style={td}>الإجمالي الكلي</td>
              <td style={td}>{fmt(data.totals.opening)}</td>
              <td style={td}>{fmt(data.totals.debts)}</td>
              <td style={td}>{fmt(data.totals.returns)}</td>
              <td style={td}>{fmt(data.totals.payments)}</td>
              <td style={td}>{fmt(data.totals.balance)}</td>
            </tr>
          </tbody>
        </table>
        <p style={{ marginTop: 16, fontSize: 12.5, color: "#444" }}>
          {settings.companyName} — س.ت {settings.crNumber} — جميع المبالغ بـ{settings.currency}.
        </p>
      </div>
    </LetterheadDoc>
  );
}

function StatementPrintDoc({ data, settings }: { data: StatementData; settings: Settings }) {
  const th: React.CSSProperties = { padding: "7px 6px", textAlign: "right" };
  const td: React.CSSProperties = { padding: "6px", borderBottom: "1px solid #d7dfea" };
  return (
    <LetterheadDoc>
      <div dir="rtl" style={{ fontFamily: "'IBM Plex Sans Arabic', sans-serif" }}>
        <h2 style={{ fontSize: 21, fontWeight: 700, color: "#0b2447", margin: 0 }}>
          كشف حساب عميل
        </h2>
        <div style={{ height: 3, background: "#c9a227", margin: "10px 0 14px" }} />
        <p style={{ fontSize: 14, margin: "0 0 12px" }}>
          <b>العميل:</b> {data.client.name}
          {data.client.phone && (
            <>
              {" — "}
              <b>الجوال:</b> <span dir="ltr">{data.client.phone}</span>
            </>
          )}
        </p>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead>
            <tr style={{ background: "#0b2447", color: "#fff" }}>
              <th style={th}>التاريخ</th>
              <th style={th}>البيان</th>
              <th style={th}>مدين</th>
              <th style={th}>دائن</th>
              <th style={th}>الرصيد</th>
            </tr>
          </thead>
          <tbody>
            {data.lines.map((l, i) => (
              <tr key={i}>
                <td style={td}>{fmtDate(l.date)}</td>
                <td style={td}>{l.description}</td>
                <td style={td}>{l.debit ? fmt(l.debit) : "—"}</td>
                <td style={td}>{l.credit ? fmt(l.credit) : "—"}</td>
                <td style={{ ...td, fontWeight: 700 }}>{fmt(l.balance)}</td>
              </tr>
            ))}
            <tr style={{ background: "#eef2f8", fontWeight: 700 }}>
              <td style={td} colSpan={2}>الإجمالي / الرصيد الختامي</td>
              <td style={td}>{fmt(data.totalDebit)}</td>
              <td style={td}>{fmt(data.totalCredit)}</td>
              <td style={td}>{fmt(data.closingBalance)}</td>
            </tr>
          </tbody>
        </table>
        <p style={{ marginTop: 16, fontSize: 12.5, color: "#444" }}>
          {settings.companyName} — جميع المبالغ بـ{settings.currency}.
        </p>
      </div>
    </LetterheadDoc>
  );
}
