import {
createContext,
useCallback,
useContext,
useRef,
useState,
type ReactNode,
} from "react";
import { Printer, Search, X } from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import type { Session } from "./lib";
import letterheadUrl from "./assets/letterhead.jpg";

const FIELDS = actionFields<typeof Actions>();

// ---------------------------------------------------------------- session
export const SessionCtx = createContext<Session | null>(null);

export function useSession(): Session {
  const s = useContext(SessionCtx);
  if (!s) throw new Error("لا توجد جلسة");
  return s;
}

export function useCan(screen: string): boolean {
  const s = useContext(SessionCtx);
  if (!s) return false;
  return s.user.role === "admin" || s.user.permissions.includes(screen);
}

// ---------------------------------------------------------------- print
type PrintState = { title: string; node: ReactNode } | null;
const PrintCtx = createContext<(title: string, node: ReactNode) => void>(
  () => {},
);

export function usePrint() {
  return useContext(PrintCtx);
}

export function PrintHost({ children }: { children: ReactNode }) {
  const [doc, setDoc] = useState<PrintState>(null);
  const open = useCallback((title: string, node: ReactNode) => {
    setDoc({ title, node });
  }, []);
  return (
    <PrintCtx.Provider value={open}>
      {children}
      {doc && (
        <div className="fixed inset-0 z-50 overflow-auto bg-black/60 p-2 sm:p-6">
          <div className="mx-auto max-w-[820px]">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="font-bold text-white">{doc.title}</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      window.print();
                    } catch {
                      /* الطباعة غير متاحة داخل الإطار — المعاينة ظاهرة للتصوير أو الحفظ من المتصفح */
                    }
                  }}
                  className="flex items-center gap-2 rounded-lg bg-[var(--gold)] px-4 font-bold text-[#0b2447]"
                >
                  <Printer size={18} /> طباعة / حفظ PDF
                </button>
                <button
                  type="button"
                  onClick={() => setDoc(null)}
                  className="flex items-center gap-2 rounded-lg bg-white px-4 font-bold text-[#0b2447]"
                >
                  <X size={18} /> إغلاق
                </button>
              </div>
            </div>
            <div id="print-doc" className="shadow-2xl">
              {doc.node}
            </div>
          </div>
        </div>
      )}
    </PrintCtx.Provider>
  );
}

/** A4 page on the official letterhead; content starts below the printed header. */
export function LetterheadDoc({ children }: { children: ReactNode }) {
  return (
    <div
      className="relative mx-auto w-full bg-white text-[#12233d]"
      style={{
        maxWidth: "794px",
        minHeight: "1123px",
        backgroundImage: `url(${letterheadUrl})`,
        backgroundSize: "100% 100%",
        backgroundRepeat: "no-repeat",
      }}
    >
      <div style={{ padding: "170px 56px 130px 70px" }}>{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------- basics
export function Btn({
  children,
  onClick,
  variant = "navy",
  disabled,
  type = "button",
  className = "",
  ariaLabel,
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "navy" | "gold" | "ghost" | "danger" | "soft";
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
  ariaLabel?: string;
  title?: string;
}) {
  const styles: Record<string, string> = {
    navy: "bg-[var(--navy)] text-white hover:bg-[var(--navy-2)]",
    gold: "bg-[var(--gold)] text-[#0b2447] font-bold hover:brightness-110",
    ghost: "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-alt)]",
    danger: "bg-[var(--danger)] text-white hover:brightness-110",
    soft: "bg-[var(--surface-alt)] text-[var(--text)] hover:brightness-95",
  };
  return (
    <button
      type={type}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-medium text-[var(--dim)]">{label}</span>
      {children}
    </label>
  );
}

export const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[var(--text)] outline-none focus:border-[var(--gold)]";

export function Badge({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>
      {children}
    </span>
  );
}

export function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center text-[var(--dim)]">
      {text}
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-red-800 dark:bg-red-950 dark:text-red-200">
      {message}
    </div>
  );
}

export function LoadingBox() {
  return (
    <div className="p-8 text-center text-[var(--dim)]">جارٍ التحميل من الخادم…</div>
  );
}

export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
      <div
        className={`max-h-[92vh] w-full overflow-auto rounded-t-2xl bg-[var(--surface)] p-4 shadow-2xl sm:rounded-2xl sm:p-6 ${
          wide ? "sm:max-w-3xl" : "sm:max-w-lg"
        }`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold">{title}</h3>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="rounded-lg p-1 hover:bg-[var(--surface-alt)]"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Confirm({
  text,
  confirmLabel = "تأكيد",
  onCancel,
  onConfirm,
  busy,
}: {
  text: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
  busy?: boolean;
}) {
  return (
    <Modal title="تأكيد" onClose={onCancel}>
      <p className="mb-5 leading-7">{text}</p>
      <div className="flex justify-end gap-2">
        <Btn variant="ghost" onClick={onCancel}>
          إلغاء
        </Btn>
        <Btn variant="danger" onClick={onConfirm} disabled={busy}>
          {confirmLabel}
        </Btn>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- item picker (F9)
export type CatalogItem = {
  id: number;
  code: string;
  name: string;
  unit: string;
  salePrice: number;
  costPrice: number;
  stock: number;
};

export function ItemPickerModal({
  items,
  onPick,
  onClose,
}: {
  items: CatalogItem[];
  onPick: (item: CatalogItem) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const filtered = items.filter(
    (i) =>
      i.name.toLowerCase().includes(q.toLowerCase()) ||
      i.code.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <Modal title="بحث الأصناف (F9)" onClose={onClose} wide>
      <div className="relative mb-3">
        <Search size={18} className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
        <input
          autoFocus
          className={`${inputCls} pr-9`}
          placeholder="ابحث بالاسم أو الكود…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="بحث الأصناف"
        />
      </div>
      <div className="max-h-[50vh] overflow-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] text-right text-[var(--dim)]">
              <th className="py-2">الكود</th>
              <th>الاسم</th>
              <th>الوحدة</th>
              <th>سعر البيع</th>
              <th>المخزون</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((i) => (
              <tr
                key={i.id}
                className="cursor-pointer border-b border-[var(--border)] hover:bg-[var(--surface-alt)]"
                onClick={() => onPick(i)}
              >
                <td className="py-2 font-mono">{i.code}</td>
                <td className="font-medium">{i.name}</td>
                <td>{i.unit}</td>
                <td>{i.salePrice.toLocaleString("en-US")}</td>
                <td>{i.stock}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-[var(--dim)]">
                  لا توجد أصناف مطابقة
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

/** Item name input with autocomplete suggestions from the catalog. */
export function ItemNameInput({
  value,
  items,
  onChange,
  onPick,
  placeholder,
}: {
  value: string;
  items: CatalogItem[];
  onChange: (v: string) => void;
  onPick: (item: CatalogItem) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestions = value.trim()
    ? items
        .filter(
          (i) =>
            i.name.toLowerCase().includes(value.toLowerCase()) ||
            i.code.toLowerCase().includes(value.toLowerCase()),
        )
        .slice(0, 8)
    : [];
  return (
    <div className="relative">
      <input
        {...FIELDS.createQuotation.items.name}
        className={inputCls}
        value={value}
        placeholder={placeholder ?? "اسم المادة — اكتب للبحث أو F9"}
        aria-label="اسم المادة"
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setOpen(false), 150);
        }}
      />
      {open && suggestions.length > 0 && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-xl">
          {suggestions.map((i) => (
            <button
              key={i.id}
              type="button"
              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-right text-sm hover:bg-[var(--surface-alt)]"
              onMouseDown={(e) => {
                e.preventDefault();
                if (blurTimer.current) clearTimeout(blurTimer.current);
                onPick(i);
                setOpen(false);
              }}
            >
              <span>
                <span className="font-medium">{i.name}</span>{" "}
                <span className="font-mono text-xs text-[var(--dim)]">{i.code}</span>
              </span>
              <span className="text-xs text-[var(--dim)]">
                مخزون {i.stock} — {i.salePrice.toLocaleString("en-US")}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

import { fileToBase64 as sdkFileToBase64 } from "@hatch/space-sdk/client";

export async function fileToBase64(file: File): Promise<string> {
  const r = await sdkFileToBase64(file);
  return r.dataBase64;
}

export { api };
