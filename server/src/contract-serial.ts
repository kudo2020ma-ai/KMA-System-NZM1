// أرقام العقود الجديدة: س-{حرف المندوب}/{سنة هجرية من رقمين}/{تسلسل لكل مندوب}
// بأرقام عربية مشرقية، مثال: س-س/٤٨/٠١.
// ملف نقي تمامًا (صفر استيرادات — بلا drizzle وبلا Node APIs) حتى يمكن
// اختباره وحدويًا واستخدامه من الخادم والعميل معًا.

const ARABIC_INDIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

/** يحوّل الأرقام الغربية 0-9 إلى أرقام عربية مشرقية ٠-٩. */
export function toArabicIndic(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => ARABIC_INDIC_DIGITS[Number(d)]);
}

/**
 * آخر رقمين من السنة الهجرية الحالية (أرقام غربية "48" — التحويل إلى
 * العربية المشرقية يتم داخل formatContractSerial). عند أي خطأ أو نتيجة
 * غير متوقعة يعيد "48" (السنة الهجرية الحالية 1448).
 */
export function hijriYearYY(d = new Date()): string {
  try {
    const formatted = new Intl.DateTimeFormat("en-u-ca-islamic", {
      year: "numeric",
    }).format(d);
    const digits = formatted.replace(/[^0-9]/g, "");
    if (!/^\d{3,4}$/.test(digits)) return "48";
    const yy = digits.slice(-2);
    return /^\d{2}$/.test(yy) ? yy : "48";
  } catch {
    return "48";
  }
}

/**
 * يبني رقم العقد: س-{letter}/{yy}/{seq} مع تعبئة التسلسل بصفرين
 * (01، 02، … 100 تبقى 100)، وكل الأرقام بالأرقام العربية المشرقية.
 * مثال: formatContractSerial("س", "48", 1) === "س-س/٤٨/٠١".
 * لا يضيف حرف هـ.
 */
export function formatContractSerial(
  letter: string,
  yy: string,
  seq: number,
): string {
  const padded = String(Math.max(0, Math.trunc(seq))).padStart(2, "0");
  return `س-${letter}/${toArabicIndic(yy)}/${toArabicIndic(padded)}`;
}
