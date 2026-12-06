// توليد عقد الصيانة الورقي كملف Word قابل للتعديل (.docx) + الطباعة،
// وملء قوالب Word المرفوعة من المستخدم (docxtemplater + pizzip).
// ملاحظة: هذا الملف .tsx لأن ContractPrintDoc مكوّن React (JSX).

import type { ReactNode } from "react";
import {
AlignmentType,
BorderStyle,
Document,
Header,
HeadingLevel,
ImageRun,
Packer,
Paragraph,
Table,
TableCell,
TableRow,
TextRun,
WidthType,
} from "docx";
import Docxtemplater from "docxtemplater";
import PizZip from "pizzip";
// أسماء العناصر النائبة — المصدر الوحيد لها ملف الخادم النقي.
import { CONTRACT_TEMPLATE_PLACEHOLDERS as PLACEHOLDER_NAMES } from "../../server/src/contract-templates";

// ------------------------------------------------------------ الأنواع
export type ContractDocData = {
  serial: string;
  type: string;
  title: string;
  clientName: string;
  // v001.004 (ق-003): اسم الفرع الذي صدر له العقد (اختياري).
  branchName?: string;
  clientTaxNumber?: string;
  clientCrNumber?: string;
  clientPhone?: string;
  clientCity?: string;
  clientDistrict?: string;
  clientStreet?: string;
  clientAddress?: string;
  projectSerial?: string;
  durationMonths?: number | null;
  hijriDate?: string;
  endDateHijri?: string;
};

export type ContractTemplateRow = {
  id: number;
  name: string;
  contractType: string;
  fileName: string;
  isDefault: boolean;
  createdAt: string;
};

export const CONTRACT_TYPES = [
  "عقود صيانة",
  "عقود كاميرات",
  "عقود نظافة (مشهد)",
  "عقود مكافحة حشرات",
  "عقود أخرى",
] as const;

export const COMPANY_NAME = "شركة بصمة المشاعر المتطورة";
export const COMPANY_PHONE = "0549362705";
export const COMPANY_CR = "4031264916";

// ------------------------------------------------------------ العناصر النائبة
// الأسماء من ملف الخادم النقي server/src/contract-templates.ts (المصدر
// الوحيد)؛ الأوصاف العربية محلية لعرضها في قسم قوالب العقود فقط.
const PLACEHOLDER_LABELS: Record<string, string> = {
  contract_number: "رقم العقد",
  client_name: "اسم العميل",
  contract_type: "نوع العقد",
  contract_title: "عنوان العقد",
  contract_date_hijri: "تاريخ العقد هجريًا",
  duration_months: "مدة العقد بالأشهر",
  rep_name: "اسم المندوب",
  rep_letter: "حرف المندوب",
  project_serial: "رقم المشروع",
  quotation_serial: "رقم عرض السعر",
  client_tax_number: "الرقم الضريبي للعميل",
  client_cr_number: "السجل التجاري للعميل",
  client_phone: "جوال العميل",
  client_city: "مدينة العميل",
  client_district: "حي العميل",
  client_street: "شارع العميل",
  contract_end_date_hijri: "تاريخ انتهاء العقد هجريًا",
  client_address: "عنوان العميل",
  company_name: "اسم الشركة",
  company_phone: "هاتف الشركة",
  company_cr: "السجل التجاري للشركة",
};

export const CONTRACT_TEMPLATE_PLACEHOLDERS: { name: string; label: string }[] =
  PLACEHOLDER_NAMES.map((name) => ({
    name,
    label: PLACEHOLDER_LABELS[name] ?? name,
  }));

// ------------------------------------------------------------ بناء البيانات
export function buildContractDocData(input: {
  serial: string;
  type: string;
  title: string;
  clientName: string;
  branchName?: string;
  clientTaxNumber?: string;
  clientCrNumber?: string;
  clientPhone?: string;
  clientCity?: string;
  clientDistrict?: string;
  clientStreet?: string;
  clientAddress?: string;
  projectSerial?: string;
  durationMonths?: number | null;
  hijriDate?: string;
  endDateHijri?: string;
}): ContractDocData {
  return {
    serial: input.serial,
    type: input.type,
    title: input.title,
    clientName: input.clientName,
    branchName: input.branchName,
    clientTaxNumber: input.clientTaxNumber,
    clientCrNumber: input.clientCrNumber,
    clientPhone: input.clientPhone,
    clientCity: input.clientCity,
    clientDistrict: input.clientDistrict,
    clientStreet: input.clientStreet,
    clientAddress: input.clientAddress,
    projectSerial: input.projectSerial,
    durationMonths: input.durationMonths ?? null,
    hijriDate:
      input.hijriDate ??
      new Date().toLocaleDateString("ar-SA-u-ca-islamic", {
        day: "numeric",
        month: "numeric",
        year: "numeric",
      }),
    endDateHijri: input.endDateHijri,
  };
}

/** بيانات ملء القالب المرفوع من ContractDocData + بيانات العرض/المندوب. */
export function buildTemplateData(
  data: ContractDocData,
  extra?: { repName?: string; repLetter?: string; quotationSerial?: string },
): Record<string, string> {
  return {
    contract_number: data.serial,
    client_name: data.clientName,
    contract_type: data.type,
    contract_title: data.title,
    contract_date_hijri: data.hijriDate ?? "",
    duration_months:
      data.durationMonths != null ? String(data.durationMonths) : "",
    rep_name: extra?.repName ?? "",
    rep_letter: extra?.repLetter ?? "",
    project_serial: data.projectSerial ?? "",
    quotation_serial: extra?.quotationSerial ?? "",
    client_tax_number: data.clientTaxNumber ?? "",
    client_cr_number: data.clientCrNumber ?? "",
    client_phone: data.clientPhone ?? "",
    client_city: data.clientCity ?? "",
    client_district: data.clientDistrict ?? "",
    client_street: data.clientStreet ?? "",
    contract_end_date_hijri: data.endDateHijri ?? "",
    client_address: data.clientAddress ?? "",
    company_name: COMPANY_NAME,
    company_phone: COMPANY_PHONE,
    company_cr: COMPANY_CR,
  };
}

// ------------------------------------------------------------ أدوات صغيرة
export function sanitizeSerialForFilename(serial: string): string {
  return serial.replace(/[/\\?%*:|"<>]/g, "-");
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** يحوّل data URL كاملًا إلى ArrayBuffer (لملفات القوالب المرفوعة). */
export function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer {
  const comma = dataUrl.indexOf(",");
  const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/**
 * يقصّ الشريط العلوي من صورة الترويسة (أعلى 12% — اسم الشركة والسجل
 * التجاري) ليُستخدم كصورة ترويسة في ملف Word. يعمل في المتصفح فقط؛
 * يعيد null عند أي فشل فيُستخدم الترويس النصي بدلًا منه.
 */
export async function cropLetterheadHeader(
  imageBytes: ArrayBuffer,
): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  try {
    if (typeof document === "undefined" || typeof createImageBitmap === "undefined")
      return null;
    const blob = new Blob([imageBytes], { type: "image/jpeg" });
    const bmp = await createImageBitmap(blob);
    const cropH = Math.max(1, Math.round(bmp.height * 0.12));
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = cropH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0, bmp.width, cropH, 0, 0, bmp.width, cropH);
    bmp.close();
    const out: Blob | null = await new Promise((res) =>
      canvas.toBlob(res, "image/png"),
    );
    if (!out) return null;
    return {
      data: new Uint8Array(await out.arrayBuffer()),
      width: bmp.width,
      height: cropH,
    };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ ملء قالب مرفوع
/**
 * يملأ قالب .docx مرفوعًا ببيانات العقد (docxtemplater + pizzip).
 * ملاحظة: العناصر النائبة في القوالب بصيغة {{name}} لذا تُضبط المحددات
 * صراحةً على {{ }} — المحددات الافتراضية لـ docxtemplater مفردة { }.
 */
export async function renderUploadedTemplate(
  templateBuffer: ArrayBuffer | Uint8Array,
  data: Record<string, string>,
): Promise<Blob> {
  const zip = new PizZip(templateBuffer as never);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: "{{", end: "}}" },
  });
  doc.render(data);
  return doc.getZip().generate({ type: "blob" });
}

/** رسالة عربية مقروءة لأخطاء ملء القالب (docxtemplater). */
export function templateErrorMessage(e: unknown): string {
  const raw =
    e instanceof Error
      ? e.message
      : typeof e === "string"
        ? e
        : "خطأ غير معروف";
  // تفاصيل docxtemplater تأتي في properties.errors
  const props = (e as { properties?: { errors?: { message?: string }[] } })
    ?.properties;
  const detail =
    props?.errors?.map((x) => x.message).filter(Boolean).join("؛ ") || raw;
  let hint = "";
  if (/not closed|unclosed/i.test(detail))
    hint = " — يوجد عنصر نائب غير مغلق في القالب (تأكد من {{ }}).";
  else if (/duplicate/i.test(detail))
    hint = " — يوجد عنصر نائب مكرر أو متداخل في القالب.";
  else if (/not valid|invalid/i.test(detail))
    hint = " — يوجد عنصر نائب غير صالح في القالب.";
  return `تعذّر ملء القالب المرفوع: ${detail}${hint}`;
}

// ------------------------------------------------------------ نص العقد
function contractHeading(type: string): string {
  // «عقود صيانة» ← «عقد صيانة» وهكذا.
  return type.replace(/^عقود/, "عقد");
}

function contractSubject(data: ContractDocData): string {
  if (data.type === "عقود صيانة") return "نظام الإنذار المبكر ضد الحريق";
  return data.title || "________";
}

const FONT = "Traditional Arabic";
const NAVY = "0B2447";
const DARK_RED = "8B0000";

type RunOpts = { bold?: boolean; size?: number; color?: string };

function run(text: string, opts?: RunOpts): TextRun {
  return new TextRun({
    text,
    font: FONT,
    bold: opts?.bold ?? false,
    size: opts?.size ?? 24,
    color: opts?.color,
  });
}

function p(
  text: string,
  opts?: RunOpts & { align?: AlignmentType; after?: number; heading?: boolean },
): Paragraph {
  return new Paragraph({
    alignment: opts?.align ?? AlignmentType.RIGHT,
    bidirectional: true,
    heading: opts?.heading ? HeadingLevel.TITLE : undefined,
    spacing: { after: opts?.after ?? 140 },
    children: [run(text, opts)],
  });
}

export type HeaderImage = {
  data: Uint8Array | ArrayBuffer;
  width: number;
  height: number;
};

/** يبني ملف .docx قابلًا للتعديل من نص العقد الورقي حرفيًا. */
export async function buildContractDocx(
  data: ContractDocData,
  headerImage?: HeaderImage | null,
): Promise<Blob> {
  const subject = contractSubject(data);
  const duration =
    data.durationMonths != null ? String(data.durationMonths) : "____";
  // «سجل رقم» هو السجل التجاري للعميل؛ الرقم الضريبي احتياط عند غيابه.
  const crNumber = data.clientCrNumber ?? data.clientTaxNumber;
  const tax = crNumber
    ? ` — سجل رقم (${crNumber})`
    : " — سجل رقم (________)";
  const address = data.clientAddress
    ? `العنوان: ${data.clientAddress}`
    : "العنوان: مكة المكرمة — ____________________";
  const hijri = data.hijriDate ?? "";
  const endHijri = data.endDateHijri ?? "____/____/____";

  const header = headerImage
    ? new Header({
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new ImageRun({
                type: "png",
                data: headerImage.data,
                transformation: {
                  width: 650,
                  height: Math.max(
                    1,
                    Math.round((650 * headerImage.height) / headerImage.width),
                  ),
                },
              }),
            ],
          }),
        ],
      })
    : new Header({
        children: [
          p(COMPANY_NAME, {
            bold: true,
            size: 32,
            color: NAVY,
            align: AlignmentType.CENTER,
            after: 40,
          }),
          p("Bassmat Al-Masha'er Advanced Company", {
            size: 20,
            color: NAVY,
            align: AlignmentType.CENTER,
            after: 40,
          }),
          p(`س.ت: ${COMPANY_CR}`, {
            size: 22,
            color: DARK_RED,
            align: AlignmentType.CENTER,
            after: 40,
          }),
        ],
      });

  const sigTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
    },
    rows: [
      new TableRow({
        children: [
          // الخلية الأولى تظهر يسارًا في جدول LTR — نضع فيها الطرف الثاني
          // ليبقى الطرف الأول يمينًا كما في العقد الورقي.
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [
              p("الطرف الثاني", { bold: true }),
              p(data.clientName),
              ...(data.branchName ? [p(`فرع: ${data.branchName}`)] : []),
              p("التوقيع: ____________"),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [
              p("الطرف الأول", { bold: true }),
              p(COMPANY_NAME),
              p("التوقيع: ____________"),
            ],
          }),
        ],
      }),
    ],
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 }, // A4
            margin: {
              top: 1440,
              bottom: 1440,
              left: 1440,
              right: 1440,
              header: 720,
              footer: 720,
            },
          },
        },
        headers: { default: header },
        children: [
          p(contractHeading(data.type), {
            bold: true,
            size: 36,
            color: NAVY,
            align: AlignmentType.CENTER,
            heading: true,
            after: 60,
          }),
          p(subject, {
            bold: true,
            size: 28,
            align: AlignmentType.CENTER,
            after: 200,
          }),
          p(`رقم العقد: ${data.serial}`, { bold: true, after: 200 }),
          p(
            `انه بتاريخ: ${hijri} بعون الله تعالى حرر هذا العقد بين كل من:`,
            { after: 140 },
          ),
          p(
            `الطرف الأول: ${COMPANY_NAME} — تليفون رقم: ${COMPANY_PHONE} - ترخيص رقم (10035807)`,
            { after: 140 },
          ),
          p(`الطرف الثاني: ${data.clientName}${data.branchName ? ` — فرع: ${data.branchName}` : ""}${tax}`, { after: 60 }),
          p(address, { after: 200 }),
          p(
            `لما كان الطرف الثاني لديه ${subject} ويرغب في عمل صيانة دورية للنظام المذكور أعلاه، ولما كان الطرف الأول إحدى الشركات المتخصصة في مجال الأمن والسلامة والمراقبة الأمنية، اتفق الطرفان بما يلي:`,
            { after: 200 },
          ),
          p(
            "بند (١): يقوم الطرف الأول بتنفيذ أعمال الصيانة للأجهزة المركبة في المبنى وبياناتها كالتالي:",
            { bold: true, after: 140 },
          ),
          p("١- كل أدوات السلامة بشهادة انتهاء الاعمال", { after: 60 }),
          p("٢- بند أعمال الصيانة التي يقوم بها الطرف الأول:", { after: 60 }),
          p(
            "١- عمل زيارات رسمية شهرية للصيانة الدورية للأجهزة وإصلاح أي عيوب قد تظهر بها مع عمل تجربة لتشغيل النظام بالكامل كل خلال فترة العقد.",
            { after: 60 },
          ),
          p(
            "٢- تلبية طلبات الأعطال المفاجئة خلال ٢٤ ساعة على الأكثر من الإبلاغ عنها والحضور الفوري في حالة الطوارئ وأثناء زيارات الدفاع المدني ويتم التواصل على الأرقام الموجودة أسفل العقد.",
            { after: 60 },
          ),
          p(
            "٣- لا يشمل العقد أي تمديدات إضافية أو تغيير قطع الغيار التالفة وفي حال وجود ذلك يتم ارفاق فاتورة تسدد في حينها وفي حال تدخل طرف ثالث في أعمال الصيانة يعتبر العقد لاغي.",
            { after: 60 },
          ),
          p(
            "٤- لا تشمل الأعمال الميكانيكية والكهربائية في حالة وجود عطل ميكانيكي وكهربائي يتم ارفاق فاتورة بقيمة الاصلاح وقطع الغيار.",
            { after: 200 },
          ),
          p(
            `بند (٢): فترة سريان العقد لمدة (${duration}) شهر اعتبارا من ${hijri} وحتى ${endHijri}هـ والإخلال بأحد البنود يعتبر العقد لاغي.`,
            { bold: true, after: 200 },
          ),
          p(
            "بند (٣): حرر هذا العقد من نسختين أصليتين واستلم كل طرف نسخة أصلية بعد التوقيع عليها.",
            { bold: true, after: 300 },
          ),
          p("والله ولي التوفيق", {
            bold: true,
            align: AlignmentType.CENTER,
            after: 300,
          }),
          sigTable,
          p(
            "مكة المكرمة - العزيزية - شارع عبدالله خياط - بجوار مطعم العمدة تلفاكس: 012/5124905 - جوال: 0555645215 / 0500927151",
            { size: 20, color: NAVY, align: AlignmentType.CENTER, after: 40 },
          ),
          p(
            "Makkah - Al-Aziziyah - Abdullah Khayat Street - Next to Restaurant Omdah Telefax: 012 / 5124905 Mob.: 0555645215 / 0500927151",
            { size: 18, color: NAVY, align: AlignmentType.CENTER, after: 0 },
          ),
        ],
      },
    ],
  });
  return Packer.toBlob(doc);
}

export async function downloadContractDocx(
  data: ContractDocData,
  headerImage?: HeaderImage | null,
): Promise<void> {
  const blob = await buildContractDocx(data, headerImage);
  downloadBlob(blob, `عقد-${sanitizeSerialForFilename(data.serial)}.docx`);
}

// ------------------------------------------------------------ مكوّن الطباعة
// نفس نص العقد كـ HTML نظيف RTL لمعاينة الطباعة (يُغلَّف بـ LetterheadDoc).
export function ContractPrintDoc({
  data,
  notice,
}: {
  data: ContractDocData;
  notice?: string;
}): ReactNode {
  const subject = contractSubject(data);
  const duration =
    data.durationMonths != null ? String(data.durationMonths) : "____";
  const crNumber = data.clientCrNumber ?? data.clientTaxNumber;
  const tax = crNumber
    ? ` — سجل رقم (${crNumber})`
    : " — سجل رقم (________)";
  const address = data.clientAddress
    ? `العنوان: ${data.clientAddress}`
    : "العنوان: مكة المكرمة — ____________________";
  const hijri = data.hijriDate ?? "";
  const endHijri = data.endDateHijri ?? "____/____/____";
  const body: React.CSSProperties = {
    fontFamily: "'IBM Plex Sans Arabic', sans-serif",
    fontSize: 15,
    lineHeight: 2,
    color: "#12233d",
  };
  return (
    <div dir="rtl" style={body}>
      {notice && (
        <div
          style={{
            marginBottom: 16,
            padding: "8px 12px",
            border: "1px solid #d9a441",
            background: "#fdf6e3",
            borderRadius: 8,
            fontSize: 13,
            lineHeight: 1.8,
          }}
        >
          {notice}
        </div>
      )}
      <h2
        style={{
          textAlign: "center",
          fontSize: 22,
          fontWeight: 700,
          color: "#0b2447",
          margin: 0,
        }}
      >
        {contractHeading(data.type)}
      </h2>
      <div style={{ textAlign: "center", fontWeight: 700, fontSize: 17 }}>
        {subject}
      </div>
      <div style={{ height: 3, background: "#c9a227", margin: "10px 0 18px" }} />
      <p style={{ fontWeight: 700 }}>رقم العقد: {data.serial}</p>
      <p>
        انه بتاريخ: {hijri} بعون الله تعالى حرر هذا العقد بين كل من:
      </p>
      <p>
        الطرف الأول: {COMPANY_NAME} — تليفون رقم: {COMPANY_PHONE} - ترخيص رقم
        (10035807)
      </p>
      <p>
        الطرف الثاني: {data.clientName}
        {data.branchName ? ` — فرع: ${data.branchName}` : ""}
        {tax}
      </p>
      <p>{address}</p>
      <p>
        لما كان الطرف الثاني لديه {subject} ويرغب في عمل صيانة دورية للنظام
        المذكور أعلاه، ولما كان الطرف الأول إحدى الشركات المتخصصة في مجال الأمن
        والسلامة والمراقبة الأمنية، اتفق الطرفان بما يلي:
      </p>
      <p style={{ fontWeight: 700 }}>
        بند (١): يقوم الطرف الأول بتنفيذ أعمال الصيانة للأجهزة المركبة في
        المبنى وبياناتها كالتالي:
      </p>
      <p>١- كل أدوات السلامة بشهادة انتهاء الاعمال</p>
      <p>٢- بند أعمال الصيانة التي يقوم بها الطرف الأول:</p>
      <p>
        ١- عمل زيارات رسمية شهرية للصيانة الدورية للأجهزة وإصلاح أي عيوب قد
        تظهر بها مع عمل تجربة لتشغيل النظام بالكامل كل خلال فترة العقد.
      </p>
      <p>
        ٢- تلبية طلبات الأعطال المفاجئة خلال ٢٤ ساعة على الأكثر من الإبلاغ عنها
        والحضور الفوري في حالة الطوارئ وأثناء زيارات الدفاع المدني ويتم
        التواصل على الأرقام الموجودة أسفل العقد.
      </p>
      <p>
        ٣- لا يشمل العقد أي تمديدات إضافية أو تغيير قطع الغيار التالفة وفي حال
        وجود ذلك يتم ارفاق فاتورة تسدد في حينها وفي حال تدخل طرف ثالث في أعمال
        الصيانة يعتبر العقد لاغي.
      </p>
      <p>
        ٤- لا تشمل الأعمال الميكانيكية والكهربائية في حالة وجود عطل ميكانيكي
        وكهربائي يتم ارفاق فاتورة بقيمة الاصلاح وقطع الغيار.
      </p>
      <p style={{ fontWeight: 700 }}>
        بند (٢): فترة سريان العقد لمدة ({duration}) شهر اعتبارا من {hijri}{" "}
        وحتى {endHijri}هـ والإخلال بأحد البنود يعتبر العقد لاغي.
      </p>
      <p style={{ fontWeight: 700 }}>
        بند (٣): حرر هذا العقد من نسختين أصليتين واستلم كل طرف نسخة أصلية بعد
        التوقيع عليها.
      </p>
      <p style={{ textAlign: "center", fontWeight: 700 }}>والله ولي التوفيق</p>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginTop: 48,
          fontSize: 14,
        }}
      >
        <div style={{ textAlign: "center" }}>
          <div style={{ fontWeight: 700 }}>الطرف الأول</div>
          <div>{COMPANY_NAME}</div>
          <div>التوقيع: ____________</div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontWeight: 700 }}>الطرف الثاني</div>
          <div>{data.clientName}</div>
          {data.branchName && <div>فرع: {data.branchName}</div>}
          <div>التوقيع: ____________</div>
        </div>
      </div>
      <div
        style={{
          marginTop: 48,
          textAlign: "center",
          fontSize: 12,
          color: "#0b2447",
        }}
      >
        <div>
          مكة المكرمة - العزيزية - شارع عبدالله خياط - بجوار مطعم العمدة
          تلفاكس: 012/5124905 - جوال: 0555645215 / 0500927151
        </div>
        <div dir="ltr">
          Makkah - Al-Aziziyah - Abdullah Khayat Street - Next to Restaurant
          Omdah Telefax: 012 / 5124905 Mob.: 0555645215 / 0500927151
        </div>
      </div>
    </div>
  );
}
