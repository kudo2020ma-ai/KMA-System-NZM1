-- نظام 1 — جداول Neon Postgres (قاعدة neondb).
-- تُنفَّذ مرة واحدة (idempotent). كل الجداول مسبوقة بـ nzm1_ ومنفصلة تمامًا
-- عن kma_records وmshry_records — لا تقرأ ولا تكتب فيهما.
-- كلمات المرور مجزأة scrypt في nzm1_users.password_hash (لا نص صريح أبدًا).

CREATE TABLE IF NOT EXISTS nzm1_users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'gm',
  phone TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  rev INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nzm1_clients (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nzm1_projects (
  id SERIAL PRIMARY KEY,
  number TEXT NOT NULL,
  client_id INTEGER,
  client_name TEXT NOT NULL,
  client_phone TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'intake',
  technician_id INTEGER,
  technician_name TEXT NOT NULL DEFAULT '',
  manager_notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nzm1_quotations (
  id SERIAL PRIMARY KEY,
  number TEXT NOT NULL,
  project_id INTEGER,
  client_name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
  vat_rate DOUBLE PRECISION NOT NULL DEFAULT 15,
  vat_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  total DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft',
  revision TEXT NOT NULL DEFAULT 'R1',
  has_maintenance INTEGER NOT NULL DEFAULT 0,
  maintenance_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  gm_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nzm1_quotation_items (
  id SERIAL PRIMARY KEY,
  quotation_id INTEGER NOT NULL,
  description TEXT NOT NULL,
  qty DOUBLE PRECISION NOT NULL DEFAULT 1,
  unit_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  total DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS nzm1_material_issues (
  id SERIAL PRIMARY KEY,
  project_id INTEGER,
  quotation_id INTEGER,
  item_name TEXT NOT NULL,
  ordered_qty DOUBLE PRECISION NOT NULL DEFAULT 0,
  issued_qty DOUBLE PRECISION NOT NULL DEFAULT 0,
  returned_qty DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nzm1_material_returns (
  id SERIAL PRIMARY KEY,
  project_id INTEGER,
  client_name TEXT NOT NULL DEFAULT '',
  item_name TEXT NOT NULL,
  qty DOUBLE PRECISION NOT NULL DEFAULT 0,
  unit_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  total DOUBLE PRECISION NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nzm1_invoices (
  id SERIAL PRIMARY KEY,
  number TEXT NOT NULL,
  project_id INTEGER,
  quotation_id INTEGER,
  client_name TEXT NOT NULL,
  subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
  vat_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  total DOUBLE PRECISION NOT NULL DEFAULT 0,
  paid DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unpaid',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nzm1_payments (
  id SERIAL PRIMARY KEY,
  project_id INTEGER,
  invoice_id INTEGER,
  client_name TEXT NOT NULL DEFAULT '',
  amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'collection',
  method TEXT NOT NULL DEFAULT 'تحويل بنكي',
  notes TEXT NOT NULL DEFAULT '',
  date_str TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nzm1_contracts (
  id SERIAL PRIMARY KEY,
  number TEXT NOT NULL,
  project_id INTEGER,
  client_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT 'عقد صيانة',
  amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nzm1_accounts (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'asset'
);

CREATE TABLE IF NOT EXISTS nzm1_journal (
  id SERIAL PRIMARY KEY,
  date_str TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  account_code TEXT NOT NULL,
  account_name TEXT NOT NULL DEFAULT '',
  debit DOUBLE PRECISION NOT NULL DEFAULT 0,
  credit DOUBLE PRECISION NOT NULL DEFAULT 0,
  project_id INTEGER,
  ref_type TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nzm1_visits (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL,
  technician_name TEXT NOT NULL DEFAULT '',
  findings TEXT NOT NULL DEFAULT '',
  recommendation TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nzm1_notifications (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  target_role TEXT NOT NULL DEFAULT '',
  project_id INTEGER,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nzm1_settings (
  id SERIAL PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  value TEXT NOT NULL DEFAULT ''
);

-- فهارس مساعدة للاستعلامات الشائعة
CREATE INDEX IF NOT EXISTS idx_nzm1_projects_client ON nzm1_projects (client_id);
CREATE INDEX IF NOT EXISTS idx_nzm1_projects_stage ON nzm1_projects (stage);
CREATE INDEX IF NOT EXISTS idx_nzm1_quotations_project ON nzm1_quotations (project_id);
CREATE INDEX IF NOT EXISTS idx_nzm1_quotation_items_q ON nzm1_quotation_items (quotation_id);
CREATE INDEX IF NOT EXISTS idx_nzm1_issues_quotation ON nzm1_material_issues (quotation_id);
CREATE INDEX IF NOT EXISTS idx_nzm1_issues_project ON nzm1_material_issues (project_id);
CREATE INDEX IF NOT EXISTS idx_nzm1_invoices_client ON nzm1_invoices (client_name);
CREATE INDEX IF NOT EXISTS idx_nzm1_journal_account ON nzm1_journal (account_code);
CREATE INDEX IF NOT EXISTS idx_nzm1_payments_invoice ON nzm1_payments (invoice_id);
