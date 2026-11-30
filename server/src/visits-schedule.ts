// جدولة الزيارات الشهرية — تواريخ هجرية.
// ملف نقي تمامًا (صفر استيرادات إلا من "./contract-serial" — بلا drizzle
// وبلا Node APIs) حتى يمكن اختباره وحدويًا واستخدامه من الخادم والعميل معًا.
//
// التخزين: نص "DD/MM/YYYY" بأرقام غربية (مثال "09/06/1448").
// العرض: أرقام عربية مشرقية + "هـ" (مثال "٠٩/٠٦/١٤٤٨هـ").

import { toArabicIndic } from "./contract-serial";

export interface HijriParts {
  year: number;
  month: number;
  day: number;
}

const HIJRI_YEAR_MIN = 1400;
const HIJRI_YEAR_MAX = 1500;

/** أجزاء التاريخ الهجري (سنة/شهر/يوم) لتاريخ ميلادي معيّن. */
export function hijriParts(date: Date): HijriParts {
  const parts = new Intl.DateTimeFormat("en-u-ca-islamic", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  let year = 0;
  let month = 0;
  let day = 0;
  for (const p of parts) {
    if (p.type === "year") year = parseInt(p.value, 10);
    if (p.type === "month") month = parseInt(p.value, 10);
    if (p.type === "day") day = parseInt(p.value, 10);
  }
  return { year, month, day };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function pad4(n: number): string {
  return String(n).padStart(4, "0");
}

/** يحوّل تاريخًا ميلاديًا إلى نص هجري "DD/MM/YYYY" بأرقام غربية. */
export function formatHijriDate(date: Date): string {
  const p = hijriParts(date);
  return `${pad2(p.day)}/${pad2(p.month)}/${pad4(p.year)}`;
}

/** يحوّل نصًا هجريًا مخزّنًا "DD/MM/YYYY" إلى صيغة العرض "٠٩/٠٦/١٤٤٨هـ". */
export function formatHijriDisplay(hijri: string): string {
  const normalized = normalizeHijriInput(hijri);
  if (!normalized) return hijri;
  return `${toArabicIndic(normalized)}هـ`;
}

const ARABIC_INDIC_RE = /[٠-٩]/g;
const ARABIC_INDIC_MAP: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
};

/**
 * يقبل "DD/MM/YYYY" بأرقام غربية أو عربية مشرقية، ويسمح بفاصل "-"
 * وبيوم/شهر من رقم واحد. يعيد الصيغة المطبّعة "DD/MM/YYYY" بأرقام
 * غربية، أو null إن كان الإدخال غير صالح (يوم 1-30، شهر 1-12، سنة 1400-1500).
 */
export function normalizeHijriInput(s: string): string | null {
  if (typeof s !== "string") return null;
  const western = s
    .trim()
    .replace(ARABIC_INDIC_RE, (d) => ARABIC_INDIC_MAP[d] ?? d);
  const parts = western.split(/[/-]/);
  if (parts.length !== 3) return null;
  const [dStr, mStr, yStr] = parts;
  if (!/^\d{1,2}$/.test(dStr) || !/^\d{1,2}$/.test(mStr) || !/^\d{4}$/.test(yStr)) {
    return null;
  }
  const day = parseInt(dStr, 10);
  const month = parseInt(mStr, 10);
  const year = parseInt(yStr, 10);
  if (day < 1 || day > 30) return null;
  if (month < 1 || month > 12) return null;
  if (year < HIJRI_YEAR_MIN || year > HIJRI_YEAR_MAX) return null;
  return `${pad2(day)}/${pad2(month)}/${pad4(year)}`;
}

function hijriTuple(hijri: string): HijriParts | null {
  const normalized = normalizeHijriInput(hijri);
  if (!normalized) return null;
  const [d, m, y] = normalized.split("/").map((v) => parseInt(v, 10));
  return { year: y, month: m, day: d };
}

function compareHijri(a: HijriParts, b: HijriParts): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

/**
 * يحوّل تاريخًا هجريًا إلى التاريخ الميلادي المقابل (منتصف النهار UTC
 * حتى يبقى اليوم نفسه في أي منطقة زمنية)، ببحث ثنائي على 1970-01-01
 * حتى 2080-12-31. يعيد null إن كان الإدخال غير صالح أو بلا مقابل.
 */
export function parseHijriToGregorian(hijri: string): Date | null {
  const target = hijriTuple(hijri);
  if (!target) return null;
  const DAY_MS = 24 * 60 * 60 * 1000;
  let lo = Date.UTC(1970, 0, 1, 12, 0, 0);
  let hi = Date.UTC(2080, 11, 31, 12, 0, 0);
  while (lo <= hi) {
    const mid = lo + Math.floor((hi - lo) / (2 * DAY_MS)) * DAY_MS;
    const parts = hijriParts(new Date(mid));
    const cmp = compareHijri(parts, target);
    if (cmp === 0) return new Date(mid);
    if (cmp < 0) lo = mid + DAY_MS;
    else hi = mid - DAY_MS;
  }
  return null;
}

/** عدد أيام الشهر الهجري (29 أو 30). */
export function hijriMonthLength(year: number, month: number): number {
  const first = parseHijriToGregorian(`01/${pad2(month)}/${pad4(year)}`);
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const nextFirst = parseHijriToGregorian(
    `01/${pad2(nextMonth)}/${pad4(nextYear)}`,
  );
  if (!first || !nextFirst) return 30;
  return Math.round((nextFirst.getTime() - first.getTime()) / (24 * 60 * 60 * 1000));
}

/**
 * يضيف عددًا من الأشهر الهجرية إلى تاريخ هجري؛ إن كان اليوم 30 والشهر
 * الهدف 29 يومًا يُقصَّر إلى 29. يعيد null للإدخال غير الصالح.
 */
export function addHijriMonths(hijri: string, months: number): string | null {
  const t = hijriTuple(hijri);
  if (!t) return null;
  const total = t.year * 12 + (t.month - 1) + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12 + 1;
  if (year < HIJRI_YEAR_MIN || year > HIJRI_YEAR_MAX) return null;
  const day = Math.min(t.day, hijriMonthLength(year, month));
  return `${pad2(day)}/${pad2(month)}/${pad4(year)}`;
}

export interface VisitDate {
  hijri: string;
  gregorian: string;
}

/**
 * تواريخ زيارات العقد. الزيارة الأولى = تاريخ البداية تمامًا. لعقود
 * الصيانة: زيارة في أول كل شهر هجري تالٍ ما دامت ≤ تاريخ النهاية.
 * لغيرها: الزيارة الأولى فقط. [] إن كان الإدخال غير صالح أو النهاية
 * قبل البداية. حد أقصى 60 زيارة.
 */
export function computeVisitDates(
  startHijri: string,
  endHijri: string,
  contractType: string,
): VisitDate[] {
  const start = hijriTuple(startHijri);
  const end = hijriTuple(endHijri);
  if (!start || !end) return [];
  if (compareHijri(end, start) < 0) return [];
  const out: VisitDate[] = [];
  const push = (hijri: string): boolean => {
    const g = parseHijriToGregorian(hijri);
    if (!g) return false;
    out.push({ hijri, gregorian: g.toISOString().slice(0, 10) });
    return out.length < 60;
  };
  if (!push(normalizeHijriInput(startHijri)!)) return out;
  if (contractType !== "عقود صيانة") return out;
  let year = start.year;
  let month = start.month;
  while (out.length < 60) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    const first: HijriParts = { year, month, day: 1 };
    if (compareHijri(first, end) > 0) break;
    if (!push(`01/${pad2(month)}/${pad4(year)}`)) break;
  }
  return out;
}

/**
 * هل حلّ موعد الزيارة؟ مقارنة بالأيام فقط: مستحقة عندما يكون التاريخ
 * المجدول ≤ اليوم. `today` للاختبار فقط (الافتراضي: الآن).
 */
export function isVisitDue(gregorian: string, today: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(gregorian)) return false;
  const t = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`;
  return gregorian <= t;
}
