// اختبارات وحدوية نقية لأرقام العقود — بلا قاعدة بيانات وبلا شبكة.
// التشغيل: bun tests/test-contract-serial.ts (خروج غير صفري عند أي فشل).
import {
  formatContractSerial,
  hijriYearYY,
  toArabicIndic,
} from "../server/src/contract-serial";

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

// --- formatContractSerial ---
check(
  'formatContractSerial("س","48",1) === "س-س/٤٨/٠١"',
  formatContractSerial("س", "48", 1),
  "س-س/٤٨/٠١",
);
check(
  'seq 2 → ٠٢',
  formatContractSerial("س", "48", 2),
  "س-س/٤٨/٠٢",
);
check(
  'seq 10 → ١٠',
  formatContractSerial("س", "48", 10),
  "س-س/٤٨/١٠",
);
check(
  'seq 100 → ١٠٠ (لا تعبئة زائدة فوق رقمين)',
  formatContractSerial("س", "48", 100),
  "س-س/٤٨/١٠٠",
);
check(
  'حرف مختلف يعطي رقمًا مختلفًا',
  formatContractSerial("ج", "48", 1),
  "س-ج/٤٨/٠١",
);
checkTrue(
  "أحرف مختلفة تعطي أرقامًا مختلفة",
  formatContractSerial("س", "48", 1) !== formatContractSerial("ج", "48", 1),
);
checkTrue(
  "لا يوجد حرف هـ في الرقم",
  !formatContractSerial("س", "48", 1).includes("هـ"),
);

// --- toArabicIndic ---
check(
  "toArabicIndic يحوّل كل الأرقام",
  toArabicIndic("0123456789"),
  "٠١٢٣٤٥٦٧٨٩",
);
check("toArabicIndic يقبل رقمًا", toArabicIndic(48), "٤٨");
check(
  "toArabicIndic يترك غير الأرقام كما هي",
  toArabicIndic("C-0001"),
  "C-٠٠٠١",
);

// --- hijriYearYY ---
const yy = hijriYearYY();
checkTrue("hijriYearYY() رقمين غربيين", /^[0-9]{2}$/.test(yy));
check(
  'hijriYearYY() للتاريخ الحالي 1448 → "48"',
  yy,
  "48",
);
check(
  'hijriYearYY(new Date("2026-11-30")) === "48" (تاريخ ثابت في 1448)',
  hijriYearYY(new Date("2026-11-30T00:00:00Z")),
  "48",
);
check(
  'hijriYearYY(new Date(NaN)) === "48" (مسار الاحتياط عند الخطأ)',
  hijriYearYY(new Date(NaN)),
  "48",
);

// --- حرف المندوب (نفس التعبير في server/src/actions.ts) ---
const REP_LETTER_RE = /^[\u0621-\u064A]$/;
for (const letter of ["س", "ج", "ب"]) {
  checkTrue(`الحرف "${letter}" مقبول`, REP_LETTER_RE.test(letter));
}
for (const bad of ["", "سس", "A", "1"]) {
  checkTrue(`"${bad}" مرفوض`, !REP_LETTER_RE.test(bad));
}

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nAll contract-serial tests passed");
