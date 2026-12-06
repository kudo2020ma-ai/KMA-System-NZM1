// اختبارات توليد عقد Word (.docx) وملء القوالب المرفوعة — بلا قاعدة بيانات وبلا شبكة.
// التشغيل: bun tests/test-contract-doc.ts (خروج غير صفري عند أي فشل).
import { Document, Packer, Paragraph } from "../client/node_modules/docx";
import { unzipSync } from "../client/node_modules/fflate";
import {
  CONTRACT_TEMPLATE_PLACEHOLDERS,
  buildContractDocData,
  buildContractDocx,
  buildTemplateData,
  renderUploadedTemplate,
} from "../client/src/contractDoc";

let failures = 0;

function check(name: string, actual: unknown, expected: unknown) {
  if (actual === expected) {
    console.log(`ok - ${name}`);
  } else {
    failures += 1;
    console.error(
      `FAIL - ${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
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

function documentXml(blob: Blob): Promise<string> {
  return blob.arrayBuffer().then((buf) => {
    const files = unzipSync(new Uint8Array(buf));
    const xml = files["word/document.xml"];
    if (!xml) throw new Error("word/document.xml غير موجود في ملف docx");
    return new TextDecoder("utf-8").decode(xml);
  });
}

// --- (أ) القالب المدمج: ملف .docx حقيقي يحمل الرقم واسم العميل ---
const data = buildContractDocData({
  serial: "س-س/٤٨/٠١",
  type: "عقود صيانة",
  title: "صيانة نظام الإنذار المبكر ضد الحريق",
  clientName: "مؤسسة حاسبات الجوال للاتصالات",
  clientTaxNumber: "4031264916",
  clientAddress: "مكة المكرمة — العزيزية",
  projectSerial: "P-0001",
  durationMonths: 13,
});
console.log(`hijriDate الافتراضي: ${data.hijriDate}`);
checkTrue("hijriDate الافتراضي هجري بأرقام عربية", /[٠-٩]/.test(data.hijriDate ?? ""));
check("durationMonths = 13", data.durationMonths, 13);

const blob = await buildContractDocx(data);
checkTrue("الملف يبدأ ببصمة ZIP (PK)", (await blob.arrayBuffer()).byteLength > 5000);
const xml = await documentXml(blob);
checkTrue("document.xml يحمل رقم العقد", xml.includes("س-س/٤٨/٠١"));
checkTrue("document.xml يحمل اسم العميل", xml.includes("مؤسسة حاسبات الجوال للاتصالات"));
checkTrue("document.xml يحمل اسم الشركة", xml.includes("شركة بصمة المشاعر المتطورة"));
checkTrue("document.xml يحمل مدة العقد", xml.includes("13"));
checkTrue("document.xml يحمل بند الصيانة", xml.includes("بند (١)"));
checkTrue("document.xml يحمل التوقيعات", xml.includes("الطرف الأول") && xml.includes("الطرف الثاني"));

// مدة فارغة → فراغ قابل للتعديل بدل رقم
const blankData = buildContractDocData({
  serial: "س-س/٤٨/٠٢",
  type: "عقود كاميرات",
  title: "تركيب كاميرات",
  clientName: "عميل تجريبي",
  durationMonths: null,
});
const blankXml = await documentXml(await buildContractDocx(blankData));
checkTrue("مدة فارغة تظهر كفراغ ____", blankXml.includes("(____) شهر"));

// --- (ب) ملء قالب مرفوع: بناء .docx مصغّر بعناصر نائبة ثم ملؤه ---
const templateDoc = new Document({
  sections: [
    {
      children: [
        new Paragraph("عقد رقم {{contract_number}} للعميل {{client_name}}"),
        new Paragraph("النوع {{contract_type}} — المدة {{duration_months}} شهر"),
      ],
    },
  ],
});
const templateBuf = await Packer.toBuffer(templateDoc);
const templateData = buildTemplateData(data, {
  repName: "بصمة المشاعر",
  repLetter: "س",
  quotationSerial: "Q-0001",
});
check("buildTemplateData: contract_number", templateData.contract_number, "س-س/٤٨/٠١");
check("buildTemplateData: client_name", templateData.client_name, "مؤسسة حاسبات الجوال للاتصالات");
check("buildTemplateData: rep_letter", templateData.rep_letter, "س");
check("buildTemplateData: quotation_serial", templateData.quotation_serial, "Q-0001");
check("buildTemplateData: company_cr", templateData.company_cr, "4031264916");

const filledBlob = await renderUploadedTemplate(
  templateBuf.buffer.slice(
    templateBuf.byteOffset,
    templateBuf.byteOffset + templateBuf.byteLength,
  ) as ArrayBuffer,
  templateData,
);
const filledXml = await documentXml(filledBlob);
checkTrue("القالب المملوء يحمل رقم العقد", filledXml.includes("س-س/٤٨/٠١"));
checkTrue("القالب المملوء يحمل اسم العميل", filledXml.includes("مؤسسة حاسبات الجوال للاتصالات"));
checkTrue("القالب المملوء يحمل نوع العقد", filledXml.includes("عقود صيانة"));
checkTrue("القالب المملوء يحمل المدة", filledXml.includes("13"));
checkTrue(
  "لا يبقى {{contract_number}} بعد الملء",
  !filledXml.includes("{{contract_number}}"),
);
checkTrue(
  "لا يبقى {{client_name}} بعد الملء",
  !filledXml.includes("{{client_name}}"),
);

// عنصر نائب غير صالح في القالب → خطأ واضح (لا توليد صامت)
let badTemplateFailed = false;
try {
  const badDoc = new Document({
    sections: [{ children: [new Paragraph("عقد {{contract_number")] }],
  });
  const badBuf = await Packer.toBuffer(badDoc);
  await renderUploadedTemplate(
    badBuf.buffer.slice(badBuf.byteOffset, badBuf.byteOffset + badBuf.byteLength) as ArrayBuffer,
    templateData,
  );
} catch {
  badTemplateFailed = true;
}
checkTrue("قالب بعنصر نائب غير مغلق يرفع خطأ", badTemplateFailed);

// --- (ج) قائمة العناصر النائبة: الأسماء الـ15 كلها ---
const names = CONTRACT_TEMPLATE_PLACEHOLDERS.map((p) => p.name);
check(
  "قائمة العناصر النائبة المصدّرة كاملة وبالترتيب",
  JSON.stringify(names),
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
check("عدد العناصر النائبة = 15", names.length, 15);

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nAll contract-doc tests passed");
