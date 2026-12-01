// قوالب عقود Word (.docx) التي يرفعها صاحب النظام.
// ملف نقي تمامًا (صفر استيرادات — بلا drizzle وبلا Node APIs) حتى يمكن
// اختباره وحدويًا واستخدامه من الخادم والعميل معًا.
// التخزين: الملف نفسه كـ data URL في عمود file_data (نفس نمط uploadSiteMedia).

/** أسماء الحقول التي تُملأ من بيانات العقد عند توليد مستند Word. */
export const CONTRACT_TEMPLATE_PLACEHOLDERS: string[] = [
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
  "client_cr_number",
  "client_phone",
  "client_city",
  "client_district",
  "client_street",
  "contract_end_date_hijri",
  "company_name",
  "company_phone",
  "company_cr",
];

/** الحد الأقصى لحجم قالب مرفوع: 5 ميغابايت بعد فك base64. */
export const TEMPLATE_MAX_BYTES = 5 * 1024 * 1024;

export const TEMPLATE_DOCX_PREFIX =
  "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,";

/**
 * يتحقق من قالب مرفوع قبل حفظه؛ يعيد رسالة خطأ عربية أو null إن كان صالحًا.
 * - اسم الملف يجب أن ينتهي بـ .docx (غير حساس لحالة الأحرف).
 * - بيانات الملف يجب أن تبدأ ببادئة data URL الخاصة بـ .docx.
 * - الحجم المقدّر بعد فك base64 (طول السلسلة × 3/4 بعد إزالة البادئة)
 *   يجب ألا يتجاوز TEMPLATE_MAX_BYTES.
 */
export function validateTemplateUpload(input: {
  fileName: string;
  fileData: string;
}): string | null {
  if (!input.fileName.toLowerCase().endsWith(".docx")) {
    return "ملف القالب يجب أن يكون بصيغة Word (.docx)";
  }
  if (!input.fileData.startsWith(TEMPLATE_DOCX_PREFIX)) {
    return "بيانات الملف غير صالحة — يجب أن تكون ملف Word (.docx)";
  }
  const base64Length = input.fileData.length - TEMPLATE_DOCX_PREFIX.length;
  const estimatedBytes = (base64Length * 3) / 4;
  if (estimatedBytes > TEMPLATE_MAX_BYTES) {
    return "حجم القالب يتجاوز الحد الأقصى المسموح (5 ميغابايت)";
  }
  return null;
}
