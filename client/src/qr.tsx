// QR code (باركود الموقع) — v001.005 (بند 1).
// رابط الموقع يُنسخ من الخريطة ويُحوَّل إلى QR يُعرض ويُطبع ويُمسح من
// الفني عند إسناد عرض السعر إليه. التوليد محلي بالكامل (qrcode-generator)
// بلا أي خدمة خارجية؛ يُرسم SVG حاداً قابلاً للطباعة والمسح.
import { useMemo } from "react";
import QRCode from "qrcode-generator";
import { usePrint } from "./ui";

/** يبني مصفوفة وحدات QR من نص؛ يعيد null عندما لا يصلح النص (فارغ/طويل جداً). */
function qrModules(value: string): boolean[][] | null {
  const text = value.trim();
  if (!text) return null;
  try {
    const qr = QRCode(0, "M");
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    const rows: boolean[][] = [];
    for (let r = 0; r < n; r++) {
      const row: boolean[] = [];
      for (let c = 0; c < n; c++) row.push(qr.isDark(r, c));
      rows.push(row);
    }
    return rows;
  } catch {
    return null;
  }
}

/** رمز QR كـ SVG (أسود على أبيض + هامش أبيض) — قابل للطباعة والمسح. */
export function QrCode({ value, size = 120 }: { value: string; size?: number }) {
  const modules = useMemo(() => qrModules(value), [value]);
  if (!modules) return null;
  const n = modules.length;
  const quiet = 2;
  const total = n + quiet * 2;
  const cell = size / total;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="باركود موقع العميل"
      style={{ background: "#fff", display: "block" }}
    >
      <rect width={size} height={size} fill="#fff" />
      {modules.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect
              key={`${r}-${c}`}
              x={(c + quiet) * cell}
              y={(r + quiet) * cell}
              width={cell + 0.5}
              height={cell + 0.5}
              fill="#000"
            />
          ) : null,
        ),
      )}
    </svg>
  );
}

/** عرض باركود الموقع مع رابطه وزر طباعة (يفتح مستند طباعة بالباركود والعنوان). */
export function LocationQr({
  url,
  label,
  sub,
  size = 120,
}: {
  url: string;
  label: string;
  sub?: string;
  size?: number;
}) {
  const print = usePrint();
  if (!url.trim()) return null;
  return (
    <div className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-white p-3 text-[#12233d]">
      <QrCode value={url} size={size} />
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        <div className="font-bold">{label}</div>
        {sub && <div className="text-[var(--dim)]">{sub}</div>}
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="block truncate font-bold text-[var(--navy)] underline"
          dir="ltr"
        >
          فتح الموقع في الخرائط
        </a>
        <button
          type="button"
          className="rounded-lg bg-[var(--gold)] px-3 py-1.5 text-xs font-bold text-[#0b2447]"
          onClick={() =>
            print(`باركود موقع — ${label}`, (
              <div
                className="mx-auto bg-white p-8 text-center text-[#12233d]"
                style={{ maxWidth: "794px" }}
                dir="rtl"
              >
                <h2 className="text-xl font-bold">{label}</h2>
                {sub && <p className="mt-1 text-sm text-slate-600">{sub}</p>}
                <div className="mt-6 flex justify-center">
                  <QrCode value={url} size={260} />
                </div>
                <p className="mt-4 text-sm text-slate-600" dir="ltr">
                  {url}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  امسح الباركود بكاميرا الجوال لفتح الموقع في الخرائط
                </p>
              </div>
            ))
          }
        >
          طباعة الباركود
        </button>
      </div>
    </div>
  );
}
