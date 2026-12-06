// اختبارات وحدوية نقية لجدولة الزيارات الشهرية — بلا قاعدة بيانات وبلا شبكة.
// التشغيل: bun tests/test-visits-schedule.ts (خروج غير صفري عند أي فشل).
import {
  addHijriMonths,
  computeVisitDates,
  formatHijriDate,
  formatHijriDisplay,
  hijriMonthLength,
  hijriParts,
  isVisitDue,
  normalizeHijriInput,
  parseHijriToGregorian,
} from "../server/src/visits-schedule";

let failures = 0;

function check(name: string, actual: unknown, expected: unknown) {
  if (actual === expected) {
    console.log(`ok - ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL - ${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function checkTrue(name: string, value: boolean) {
  if (value) {
    console.log(`ok - ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL - ${name}: expected true, got false`);
  }
}

function checkDeep(name: string, actual: unknown, expected: unknown) {
  check(name, JSON.stringify(actual), JSON.stringify(expected));
}

// --- hijriParts / formatHijriDate (تاريخ ثابت: 2026-11-19 = 09/06/1448) ---
const fixed = new Date(Date.UTC(2026, 10, 19, 12, 0, 0));
checkDeep("hijriParts(2026-11-19) = 1448/06/09", hijriParts(fixed), {
  year: 1448,
  month: 6,
  day: 9,
});
check(
  'formatHijriDate(2026-11-19) === "09/06/1448"',
  formatHijriDate(fixed),
  "09/06/1448",
);
check(
  'formatHijriDisplay("09/06/1448") === "٠٩/٠٦/١٤٤٨هـ"',
  formatHijriDisplay("09/06/1448"),
  "٠٩/٠٦/١٤٤٨هـ",
);

// --- normalizeHijriInput ---
check(
  'normalizeHijriInput("٠٩/٠٦/١٤٤٨") === "09/06/1448" (أرقام عربية مشرقية)',
  normalizeHijriInput("٠٩/٠٦/١٤٤٨"),
  "09/06/1448",
);
check(
  'normalizeHijriInput("9/6/1448") === "09/06/1448" (رقم واحد)',
  normalizeHijriInput("9/6/1448"),
  "09/06/1448",
);
check(
  'normalizeHijriInput("09-06-1448") === "09/06/1448" (فاصل -)',
  normalizeHijriInput("09-06-1448"),
  "09/06/1448",
);
check(
  'normalizeHijriInput(" 09/06/1448 ") يتجاهل الفراغات',
  normalizeHijriInput(" 09/06/1448 "),
  "09/06/1448",
);
for (const bad of [
  "",
  "31/06/1448",
  "00/06/1448",
  "09/13/1448",
  "09/00/1448",
  "09/06/1399",
  "09/06/1501",
  "09/06/144",
  "09/06",
  "09/06/1448/01",
  "ab/06/1448",
]) {
  check(`normalizeHijriInput("${bad}") === null`, normalizeHijriInput(bad), null);
}

// --- parseHijriToGregorian: ذهاب وعودة عبر Intl ---
for (const h of [
  "01/01/1448",
  "09/06/1448",
  "30/09/1448",
  "01/01/1450",
  "15/12/1449",
  "29/02/1448",
]) {
  const g = parseHijriToGregorian(h);
  checkTrue(`parseHijriToGregorian("${h}") يعيد تاريخًا`, g instanceof Date && !Number.isNaN(g.getTime()));
  check(
    `format(parse("${h}")) === "${h}"`,
    g ? formatHijriDate(g) : null,
    h,
  );
}
check(
  'parseHijriToGregorian("09/06/1448") === 2026-11-19',
  parseHijriToGregorian("09/06/1448")?.toISOString().slice(0, 10),
  "2026-11-19",
);
check(
  'parseHijriToGregorian("31/06/1448") === null',
  parseHijriToGregorian("31/06/1448"),
  null,
);
check(
  'parseHijriToGregorian("09/06/1399") === null (خارج النطاق)',
  parseHijriToGregorian("09/06/1399"),
  null,
);

// --- hijriMonthLength ---
check("hijriMonthLength(1448, 1) === 30", hijriMonthLength(1448, 1), 30);
check("hijriMonthLength(1448, 2) === 29", hijriMonthLength(1448, 2), 29);
checkTrue(
  "كل الأشهر 29 أو 30 في 1448",
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].every((m) =>
    [29, 30].includes(hijriMonthLength(1448, m)),
  ),
);

// --- addHijriMonths ---
check(
  'addHijriMonths("30/01/1448", 1) === "29/02/1448" (تقصير 30 → 29)',
  addHijriMonths("30/01/1448", 1),
  "29/02/1448",
);
check(
  'addHijriMonths("30/09/1448", 1) === "29/10/1448" (تقصير آخر)',
  addHijriMonths("30/09/1448", 1),
  "29/10/1448",
);
check(
  'addHijriMonths("09/06/1448", 12) === "09/06/1449"',
  addHijriMonths("09/06/1448", 12),
  "09/06/1449",
);
check(
  'addHijriMonths("15/12/1448", 1) === "15/01/1449" (عبور السنة)',
  addHijriMonths("15/12/1448", 1),
  "15/01/1449",
);
check(
  'addHijriMonths("09/06/1448", 0) === "09/06/1448"',
  addHijriMonths("09/06/1448", 0),
  "09/06/1448",
);
check(
  'addHijriMonths("31/06/1448", 1) === null',
  addHijriMonths("31/06/1448", 1),
  null,
);

// --- computeVisitDates: عقد صيانة 13 شهرًا (09/06/1448 → 09/06/1449) ---
const maintenance = computeVisitDates("09/06/1448", "09/06/1449", "عقود صيانة");
check("عقد صيانة 12 شهرًا يعطي 13 زيارة (الأولى + أول كل شهر)", maintenance.length, 13);
check("الزيارة الأولى = تاريخ البداية تمامًا", maintenance[0]?.hijri, "09/06/1448");
check("الزيارة الثانية = أول الشهر التالي", maintenance[1]?.hijri, "01/07/1448");
check("الزيارة الأخيرة = أول الشهر الأخير", maintenance[12]?.hijri, "01/06/1449");
checkTrue(
  "كل زيارة بعد الأولى في أول الشهر",
  maintenance.slice(1).every((v) => v.hijri.startsWith("01/")),
);
checkTrue(
  "كل التواريخ الهجرية ≤ تاريخ النهاية",
  maintenance.every((v) => {
    const [d, m, y] = v.hijri.split("/").map(Number);
    return y < 1449 || (y === 1449 && (m < 6 || (m === 6 && d <= 9)));
  }),
);
checkTrue(
  "التواريخ الميلادية ذهاب وعودة عبر Intl",
  maintenance.every((v) => {
    const g = parseHijriToGregorian(v.hijri);
    return g !== null && g.toISOString().slice(0, 10) === v.gregorian;
  }),
);
check(
  "أول زيارة ميلاديًا 2026-11-19",
  maintenance[0]?.gregorian,
  "2026-11-19",
);

// --- computeVisitDates: غير الصيانة زيارة واحدة فقط ---
for (const type of ["عقود كاميرات", "عقود نظافة (مشهد)", "عقود مكافحة حشرات"]) {
  const rows = computeVisitDates("09/06/1448", "09/06/1449", type);
  check(`"${type}" يعطي زيارة واحدة فقط`, rows.length, 1);
  check(`"${type}" زيارتها = تاريخ البداية`, rows[0]?.hijri, "09/06/1448");
}

// --- computeVisitDates: مدخلات غير صالحة ---
check("نهاية قبل البداية → []", computeVisitDates("09/06/1449", "09/06/1448", "عقود صيانة").length, 0);
check("بداية غير صالحة → []", computeVisitDates("31/06/1448", "09/06/1449", "عقود صيانة").length, 0);
check("نهاية غير صالحة → []", computeVisitDates("09/06/1448", "99/99/9999", "عقود صيانة").length, 0);
check("بداية = نهاية → زيارة واحدة", computeVisitDates("09/06/1448", "09/06/1448", "عقود صيانة").length, 1);

// --- الحد الأقصى 60 زيارة ---
const capped = computeVisitDates("01/01/1448", "01/01/1455", "عقود صيانة");
check("نطاق 7 سنوات يُقصَّر إلى 60 زيارة", capped.length, 60);

// --- isVisitDue ---
const noon = new Date(2026, 10, 30, 12, 0, 0);
checkTrue('isVisitDue("2026-11-30", 2026-11-30) === true (اليوم نفسه)', isVisitDue("2026-11-30", noon));
checkTrue('isVisitDue("2026-11-29", 2026-11-30) === true (أمس)', isVisitDue("2026-11-29", noon));
checkTrue('isVisitDue("2026-12-01", 2026-11-30) === false (غدًا)', !isVisitDue("2026-12-01", noon));
checkTrue('isVisitDue("bad") === false', !isVisitDue("bad", noon));

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nAll visits-schedule tests passed");
