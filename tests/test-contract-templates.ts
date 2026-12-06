// اختبارات وحدوية نقية للتحقق من رفع قوالب العقود — بلا قاعدة بيانات وبلا شبكة.
// التشغيل: bun tests/test-contract-templates.ts (خروج غير صفري عند أي فشل).
import {
  CONTRACT_TEMPLATE_PLACEHOLDERS,
  TEMPLATE_MAX_BYTES,
  validateTemplateUpload,
} from "../server/src/contract-templates";

const DOCX_PREFIX =
  "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,";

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

const smallDocx = DOCX_PREFIX + "UEsDBBQAAAAIA";

// --- اسم ملف .docx صالح يُقبل ---
check(
  "ملف .docx صالح يُقبل",
  validateTemplateUpload({ fileName: "عقد-صيانة.docx", fileData: smallDocx }),
  null,
);
check(
  "امتداد .DOCX بأحرف كبيرة يُقبل",
  validateTemplateUpload({ fileName: "template.DOCX", fileData: smallDocx }),
  null,
);

// --- امتدادات أخرى تُرفض ---
checkTrue(
  "ملف .pdf يُرفض",
  validateTemplateUpload({ fileName: "عقد.pdf", fileData: smallDocx }) !== null,
);
checkTrue(
  "ملف .txt يُرفض",
  validateTemplateUpload({ fileName: "عقد.txt", fileData: smallDocx }) !== null,
);
checkTrue(
  "ملف بلا امتداد يُرفض",
  validateTemplateUpload({ fileName: "عقد", fileData: smallDocx }) !== null,
);

// --- بادئة fileData خاطئة تُرفض ---
checkTrue(
  "بادئة data URL خاطئة تُرفض",
  validateTemplateUpload({
    fileName: "عقد.docx",
    fileData: "data:application/pdf;base64,JVBERi0xLjQ=",
  }) !== null,
);
checkTrue(
  "fileData بلا بادئة تُرفض",
  validateTemplateUpload({ fileName: "عقد.docx", fileData: "UEsDBBQAAAAIA" }) !== null,
);

// --- حجم أكبر من 5MB يُرفض ---
const overLimit = DOCX_PREFIX + "A".repeat(7_000_000); // ≈ 5.25MB بعد فك base64
checkTrue(
  "حجم أكبر من 5MB يُرفض",
  validateTemplateUpload({ fileName: "كبير.docx", fileData: overLimit }) !== null,
);
const underLimit = DOCX_PREFIX + "A".repeat(1_000_000); // ≈ 0.75MB
check(
  "حجم أقل من 5MB يُقبل",
  validateTemplateUpload({ fileName: "صغير.docx", fileData: underLimit }),
  null,
);
check("TEMPLATE_MAX_BYTES = 5MB", TEMPLATE_MAX_BYTES, 5 * 1024 * 1024);

// --- قائمة العناصر النائبة: الأسماء الـ15 كلها بالترتيب ---
check(
  "قائمة العناصر النائبة كاملة وبالترتيب",
  JSON.stringify(CONTRACT_TEMPLATE_PLACEHOLDERS),
  JSON.stringify([
    "contract_number",
    "client_name",
    "contract_type",
    "contract_title",
    "contract_date_hijri",
    "duration_months",
    "rep_name",
    "rep_letter",
    "project_serial",
    "quotation_serial",
    "client_tax_number",
    "client_address",
    "company_name",
    "company_phone",
    "company_cr",
  ]),
);

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nAll contract-template tests passed");
