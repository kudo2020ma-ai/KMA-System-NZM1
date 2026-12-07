-- النظام المدمج — جداول Neon Postgres (قاعدة neondb).
-- تُنفَّذ مرة واحدة (idempotent). كل الجداول مسبوقة بـ mrg_ ومنفصلة تمامًا
-- عن kma_records وmshry_records وnzm1_* — لا تقرأ ولا تكتب فيها.
-- كلمات المرور مجزأة scrypt في mrg_users.password_hash (لا نص صريح أبدًا)،
-- والصيغة scrypt:<salt hex>:<hash hex> كما في المساحة المدمجة.
-- جدولا sessions وentries محذوفان (انظر server/src/schema.ts):
--   sessions استُبدل بـ JWT + عمود rev؛ وentries أسقطته المساحة في 0002
--   ولم يُستخدم في أي أكشن.

CREATE TABLE IF NOT EXISTS mrg_users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  permissions TEXT NOT NULL DEFAULT '[]',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  rev INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_clients (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  client_type TEXT NOT NULL DEFAULT 'شركة',
  phone TEXT NOT NULL DEFAULT '',
  cr_number TEXT NOT NULL DEFAULT '',
  tax_number TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  street TEXT NOT NULL DEFAULT '',
  building_number TEXT NOT NULL DEFAULT '',
  sub_number TEXT NOT NULL DEFAULT '',
  postal_code TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  opening_balance DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_projects (
  id SERIAL PRIMARY KEY,
  serial TEXT NOT NULL UNIQUE,
  client_id INTEGER NOT NULL,
  type TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  site_report TEXT NOT NULL DEFAULT '',
  inspection_reason TEXT NOT NULL DEFAULT '',
  decided_by_name TEXT NOT NULL DEFAULT '',
  decided_at TIMESTAMPTZ,
  created_by INTEGER NOT NULL DEFAULT 0,
  no_assignment BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_assignments (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL,
  technician_id INTEGER NOT NULL,
  accepted_at TIMESTAMPTZ,
  accepted_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_site_media (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL,
  blob_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL DEFAULT '',
  uploaded_by INTEGER NOT NULL DEFAULT 0,
  uploaded_by_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_items (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'حبة',
  sale_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  cost_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  stock DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_quotations (
  id SERIAL PRIMARY KEY,
  serial TEXT NOT NULL UNIQUE,
  revision TEXT NOT NULL DEFAULT 'R1',
  superseded_by INTEGER,
  project_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  tax_rate DOUBLE PRECISION NOT NULL DEFAULT 15,
  subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
  maintenance_included BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_type TEXT NOT NULL DEFAULT '',
  maintenance_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  maintenance_months INTEGER NOT NULL DEFAULT 0,
  tax_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  total DOUBLE PRECISION NOT NULL DEFAULT 0,
  client_note TEXT NOT NULL DEFAULT '',
  gm_reason TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_quotation_items (
  id SERIAL PRIMARY KEY,
  quotation_id INTEGER NOT NULL,
  item_id INTEGER,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  qty DOUBLE PRECISION NOT NULL DEFAULT 0,
  unit_price DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS mrg_disbursements (
  id SERIAL PRIMARY KEY,
  quotation_id INTEGER NOT NULL,
  quotation_item_id INTEGER NOT NULL,
  qty DOUBLE PRECISION NOT NULL,
  created_by INTEGER NOT NULL DEFAULT 0,
  created_by_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_material_returns (
  id SERIAL PRIMARY KEY,
  quotation_id INTEGER NOT NULL,
  quotation_item_id INTEGER NOT NULL,
  qty DOUBLE PRECISION NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL DEFAULT 0,
  created_by_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_contracts (
  id SERIAL PRIMARY KEY,
  serial TEXT NOT NULL UNIQUE,
  quotation_id INTEGER,
  project_id INTEGER,
  rep_id INTEGER,
  type TEXT NOT NULL DEFAULT 'عقود صيانة',
  title TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  street TEXT NOT NULL DEFAULT '',
  cr_number TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'prepared',
  auto_created BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_payments (
  id SERIAL PRIMARY KEY,
  client_id INTEGER NOT NULL,
  quotation_id INTEGER,
  invoice_id INTEGER,
  amount DOUBLE PRECISION NOT NULL,
  kind TEXT NOT NULL DEFAULT 'settlement',
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL DEFAULT 0,
  created_by_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_finance_entries (
  id SERIAL PRIMARY KEY,
  kind TEXT NOT NULL,
  account TEXT NOT NULL DEFAULT 'bank',
  amount DOUBLE PRECISION NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  entry_date TEXT NOT NULL,
  created_by INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_employees (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  job TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_leaves (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'سنوية',
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_audit_log (
  id SERIAL PRIMARY KEY,
  user_id INTEGER,
  username TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_settings (
  id INTEGER PRIMARY KEY,
  company_name TEXT NOT NULL DEFAULT 'شركة بصمة المشاعر المتطورة',
  owner_name TEXT NOT NULL DEFAULT '',
  owner_phone TEXT NOT NULL DEFAULT '',
  tax_number TEXT NOT NULL DEFAULT '',
  cr_number TEXT NOT NULL DEFAULT '4031264916',
  city TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  street TEXT NOT NULL DEFAULT '',
  building TEXT NOT NULL DEFAULT '',
  postal_code TEXT NOT NULL DEFAULT '',
  sub_number TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'ر.س',
  tax_rate DOUBLE PRECISION NOT NULL DEFAULT 15,
  setup_code_hash TEXT NOT NULL DEFAULT '',
  opening_bank DOUBLE PRECISION NOT NULL DEFAULT 0,
  opening_cash DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS mrg_counters (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS mrg_accounts (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'asset',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_journal_entries (
  id SERIAL PRIMARY KEY,
  entry_date TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  account_code TEXT NOT NULL,
  account_name TEXT NOT NULL DEFAULT '',
  debit DOUBLE PRECISION NOT NULL DEFAULT 0,
  credit DOUBLE PRECISION NOT NULL DEFAULT 0,
  ref_type TEXT NOT NULL DEFAULT '',
  ref_id INTEGER,
  created_by INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mrg_invoices (
  id SERIAL PRIMARY KEY,
  serial TEXT NOT NULL UNIQUE,
  quotation_id INTEGER NOT NULL UNIQUE,
  project_id INTEGER NOT NULL,
  client_id INTEGER NOT NULL,
  subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
  maintenance_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  tax_rate DOUBLE PRECISION NOT NULL DEFAULT 15,
  tax_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  total DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- فهارس مساعدة للاستعلامات الشائعة
CREATE INDEX IF NOT EXISTS idx_mrg_projects_client ON mrg_projects (client_id);
CREATE INDEX IF NOT EXISTS idx_mrg_projects_status ON mrg_projects (status);
CREATE INDEX IF NOT EXISTS idx_mrg_assignments_project ON mrg_assignments (project_id);
CREATE INDEX IF NOT EXISTS idx_mrg_assignments_tech ON mrg_assignments (technician_id);
CREATE INDEX IF NOT EXISTS idx_mrg_quotations_project ON mrg_quotations (project_id);
CREATE INDEX IF NOT EXISTS idx_mrg_quotation_items_q ON mrg_quotation_items (quotation_id);
CREATE INDEX IF NOT EXISTS idx_mrg_disbursements_q ON mrg_disbursements (quotation_id);
CREATE INDEX IF NOT EXISTS idx_mrg_returns_q ON mrg_material_returns (quotation_id);
CREATE INDEX IF NOT EXISTS idx_mrg_invoices_client ON mrg_invoices (client_id);
CREATE INDEX IF NOT EXISTS idx_mrg_journal_account ON mrg_journal_entries (account_code);
CREATE INDEX IF NOT EXISTS idx_mrg_payments_invoice ON mrg_payments (invoice_id);
CREATE INDEX IF NOT EXISTS idx_mrg_notifications_user ON mrg_notifications (user_id);
CREATE INDEX IF NOT EXISTS idx_mrg_contracts_rep ON mrg_contracts (rep_id);

-- المناديب (حرف المندوب يحدد رقم العقد: س-{الحرف}/{سنة هجرية}/{تسلسل})
CREATE TABLE IF NOT EXISTS mrg_reps (
  id SERIAL PRIMARY KEY,
  letter TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  mobile TEXT NOT NULL DEFAULT '',
  national_id TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  street TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- قوالب عقود Word (.docx) يرفعها صاحب النظام؛ الملف نفسه كـ data URL
CREATE TABLE IF NOT EXISTS mrg_contract_templates (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  contract_type TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL DEFAULT '',
  file_data TEXT NOT NULL DEFAULT '',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- تواريخ العقد بالهجري (تحدد الزيارات الشهرية)
ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS start_date_hijri TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS end_date_hijri TEXT NOT NULL DEFAULT '';

-- v001.003 (ملاحظات التعديلات 2/3/4): أعمدة جديدة لقواعد موجودة — idempotent.
ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS client_type TEXT NOT NULL DEFAULT 'شركة';
ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS cr_number TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS district TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS street TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS building_number TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS sub_number TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS postal_code TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS district TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS street TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS cr_number TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_projects ADD COLUMN IF NOT EXISTS no_assignment BOOLEAN NOT NULL DEFAULT FALSE;

-- الزيارات الشهرية: زيارة مجدولة لكل عقد (scheduled → notified_secretariat
-- → notified_pm → assigned → accepted → done، مع rejected عند رفض الفني)
CREATE TABLE IF NOT EXISTS mrg_visits (
  id SERIAL PRIMARY KEY,
  contract_id INTEGER NOT NULL,
  visit_no INTEGER NOT NULL,
  scheduled_date_hijri TEXT NOT NULL,
  scheduled_date_gregorian DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  technician_id INTEGER,
  assignment_id INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  quotation_id INTEGER,
  notified_secretariat_at TIMESTAMPTZ,
  notified_pm_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrg_visits_contract ON mrg_visits (contract_id);
CREATE INDEX IF NOT EXISTS idx_mrg_visits_due ON mrg_visits (scheduled_date_gregorian);

-- استبيان الزيارة الميدانية (ملاحظة 8 — v001.003): 19 بندًا يعبّئها الفني
-- بعد اعتماد مهمة الزيارة، وتراجعها إدارة المشاريع. لا حذف للاستبيانات.
CREATE TABLE IF NOT EXISTS mrg_visit_surveys (
  id SERIAL PRIMARY KEY,
  visit_id INTEGER NOT NULL UNIQUE,
  contract_id INTEGER NOT NULL,
  technician_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by INTEGER,
  review_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrg_visit_surveys_visit ON mrg_visit_surveys (visit_id);
CREATE INDEX IF NOT EXISTS idx_mrg_visit_surveys_contract ON mrg_visit_surveys (contract_id);

CREATE TABLE IF NOT EXISTS mrg_visit_survey_items (
  id SERIAL PRIMARY KEY,
  survey_id INTEGER NOT NULL,
  item_key TEXT NOT NULL,
  item_label TEXT NOT NULL,
  item_group TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  choice TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrg_visit_survey_items_survey ON mrg_visit_survey_items (survey_id);

CREATE TABLE IF NOT EXISTS mrg_visit_survey_media (
  id SERIAL PRIMARY KEY,
  survey_id INTEGER NOT NULL,
  blob_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL DEFAULT '',
  uploaded_by INTEGER NOT NULL DEFAULT 0,
  uploaded_by_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrg_visit_survey_media_survey ON mrg_visit_survey_media (survey_id);

-- ============================================================ v001.004
-- (1) عروض الأسعار: نوع العرض + الفرع.
--   kind: 'assigned' (عرض يُسند للفنيين — الافتراضي، وكل العروض القديمة
--   تُعامل assigned) | 'preliminary' (عرض مبدئي: لا يتحول لفاتورة ولا
--   ينشئ قيودًا يومية؛ التحويل لعرض كامل يغيّر النوع مع بقاء الرقم).
--   branch_id: الفرع الذي صدر له العرض (NULL = عنوان العميل الأب).
-- (2) المشاريع: لا تغيير في المخطط — عمودا type وaddress يبقيان
--   والبيانات القديمة محفوظة؛ الإخفاء من واجهة النافذة فقط (ق-002).
-- (3) فروع العملاء: جدول جديد؛ الرقم الضريبي والسجل التجاري لا
--   يُخزنان على الفرع — يُعرضان من العميل الأب فقط (ق-003).
-- إضافية فقط — idempotent، لا تحذف ولا تغيّر أي بيانات قائمة.
CREATE TABLE IF NOT EXISTS mrg_client_branches (
  id SERIAL PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES mrg_clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  street TEXT NOT NULL DEFAULT '',
  building_number TEXT NOT NULL DEFAULT '',
  sub_number TEXT NOT NULL DEFAULT '',
  postal_code TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrg_client_branches_client ON mrg_client_branches (client_id);
-- E-07: بلا اسمين متماثلين لعميل واحد (وإلا التبست المطبوعات).
CREATE UNIQUE INDEX IF NOT EXISTS idx_mrg_client_branches_client_name ON mrg_client_branches (client_id, name);

ALTER TABLE mrg_quotations ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'assigned';
-- E-02/§8: قيد نوع صريح — القيمتان الوحيدتان المسموحتان.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mrg_quotations_kind_check') THEN
    ALTER TABLE mrg_quotations ADD CONSTRAINT mrg_quotations_kind_check CHECK (kind IN ('assigned', 'preliminary'));
  END IF;
END $$;
ALTER TABLE mrg_quotations ADD COLUMN IF NOT EXISTS branch_id INTEGER;
ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS branch_id INTEGER;
-- E-07: الفرع على الفاتورة + لقطة عنوان وقت الإصدار (تعديل الفرع لاحقاً
-- لا يغيّر فاتورة صادرة — مستند ضريبي).
ALTER TABLE mrg_invoices ADD COLUMN IF NOT EXISTS branch_id INTEGER;
ALTER TABLE mrg_invoices ADD COLUMN IF NOT EXISTS branch_name TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_invoices ADD COLUMN IF NOT EXISTS branch_address TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_mrg_quotations_branch ON mrg_quotations (branch_id);
CREATE INDEX IF NOT EXISTS idx_mrg_contracts_branch ON mrg_contracts (branch_id);
CREATE INDEX IF NOT EXISTS idx_mrg_invoices_branch ON mrg_invoices (branch_id);
-- إصلاح مكتشف أثناء اختبار 001.004 (ب-3): العقد التلقائي عند التعميد
-- كان يُنشأ بنوع 'عقد صيانة' (مفرد) بينما computeVisitDates يقارن
-- بـ'عقود صيانة' — فكانت تُولَّد زيارة واحدة فقط بدل 13. توحيد القيمة
-- الافتراضية مع مفردات نوع العقد في createContract.
ALTER TABLE mrg_contracts ALTER COLUMN type SET DEFAULT 'عقود صيانة';

-- ============================================================ v001.005
-- (1) العملاء والفروع: رابط الموقع من الخريطة (باركود) على العميل
--   والفرع + جوال الفرع. حقول تشغيلية بحتة — لا تُنسخ إلى أي مستند
--   صادر ولا أثر مالي لها؛ لقطة عنوان الفرع على الفاتورة (v001.004)
--   تبقى كما هي ولا تمسّها إعادة هيكلة شاشة العملاء.
-- (6) المراجعات الفارغة: لا تغيير مخطط — المراجعة تُنشأ بلا بنود
--   وبإجمالي صفر (انظر createQuotationRevision).
-- (7) قفل المشروع + العرض الواحد: لا عمود قفل جديد — القفل مُشتق
--   من وجود أي عرض سعر للمشروع (انظر assertProjectEditable في
--   server/src/actions.ts)؛ وعمود origin يميّز عرض المشروع الوحيد
--   عن عرض الزيارة التشغيلي المستثنى من حارس العرض الواحد.
-- (9) إلغاء التحويل: لا تغيير مخطط — أكشن التحويل إلى عرض سعر كامل
--   صار حارس رفض دائم (انظر server/src/actions.ts).
-- إضافية فقط — idempotent، لا تحذف ولا تغيّر أي بيانات قائمة.
ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS location_url TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_client_branches ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_client_branches ADD COLUMN IF NOT EXISTS location_url TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_quotations ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'project';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mrg_quotations_origin_check') THEN
    ALTER TABLE mrg_quotations ADD CONSTRAINT mrg_quotations_origin_check CHECK (origin IN ('project', 'visit'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_mrg_quotations_project_origin ON mrg_quotations (project_id, origin);
