# MIGRATION-001004 — ما تغيّر في المخطط ولماذا

الإصدار: **001.004** (من 001.003) — نظام إدارة المشاريع المدمج.
الملف: `schema.sql` (كتلة v001.004 في نهاية الملف) + المرآة في `server/src/schema.ts`
ووظائف `ensureBranchesSchema` / `ensureQuotationKindSchema` في `server/src/actions.ts`
(لترقية قواعد 001.003 القائمة idempotently عند أول استدعاء).

**المبدأ: إضافية فقط (additive) وidempotent** — لا حذف أعمدة ولا تغيير بيانات قائمة.
كل `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` وكل `CREATE TABLE/INDEX IF NOT EXISTS`.

---

## 1) جدول جديد: `mrg_client_branches` — فروع العملاء (التعديل 3)

```sql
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
CREATE UNIQUE INDEX IF NOT EXISTS idx_mrg_client_branches_client_name
  ON mrg_client_branches (client_id, name);
```

**لماذا:**
- فرع واحد لعميل = اسم + عنوان فقط. الرقم الضريبي والسجل التجاري **لا يُخزنان
  على الفرع أبداً** — يُعرضان من العميل الأب (ق-003)؛ لذلك لا عمودي
  `tax_number`/`cr_number` في الجدول، و`listBranches` يرجعهما من الأب.
- `ON DELETE CASCADE`: حذف العميل (إن سُمح به أصلاً — انظر §5) يحذف فروعه.
- `UNIQUE(client_id, name)` (من مراجعة الفريق المحاسبي E-07): بلا اسمين
  متماثلين لعميل واحد، وإلا التبست المطبوعات والتقارير (فرعان «مطعم» لنفس
  العميل). نفس الاسم لعميلين مختلفين مسموح.

## 2) `mrg_quotations.kind` + قيد CHECK — العرض المبدئي (التعديل 1)

```sql
ALTER TABLE mrg_quotations ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'assigned';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mrg_quotations_kind_check') THEN
    ALTER TABLE mrg_quotations ADD CONSTRAINT mrg_quotations_kind_check
      CHECK (kind IN ('assigned', 'preliminary'));
  END IF;
END $$;
ALTER TABLE mrg_quotations ADD COLUMN IF NOT EXISTS branch_id INTEGER;
```

**لماذا:**
- `kind`: `'assigned'` = عرض يُسند للفنيين (الافتراضي)، `'preliminary'` = عرض
  مبدئي تقديري لا يتحول لفاتورة ولا ينشئ قيوداً. الافتراضي `'assigned'`
  يعني أن **كل العروض القديمة تُعامل assigned تلقائياً** بلا ترحيل بيانات.
- قيد `CHECK` (E-07/§8 من مراجعة الفريق المحاسبي): القيمتان الوحيدتان
  المسموحتان على مستوى قاعدة البيانات، لا على مستوى الكود فقط.
- `branch_id` (NULL = عنوان العميل الأب): الفرع الذي صدر له العرض.
  لا FK صريح — التحقق في الخادم (`getBranchForClient`: الفرع موجود وينتمي
  لعميل المشروع/العرض)، لأن الفروع قد تُحذف ولا نريد قيداً يمنع عمليات
  النظام؛ حماية الحذف تتم في `deleteBranch` (يرفض الفرع المرتبط بأي مستند).

## 3) `mrg_contracts.branch_id` — الفرع على العقد (التعديل 3)

```sql
ALTER TABLE mrg_contracts ADD COLUMN IF NOT EXISTS branch_id INTEGER;
```

أعمدة `city/district/street/cr_number` موجودة أصلاً على العقود (v001.003)؛
عند إنشاء عقد بفرع تُملأ المدينة/الحي/الشارع من الفرع إن كانت فارغة في
النموذج (لقطة عنوان وقت إنشاء العقد).

## 4) الفرع على الفاتورة + لقطة عنوان (E-07)

```sql
ALTER TABLE mrg_invoices ADD COLUMN IF NOT EXISTS branch_id INTEGER;
ALTER TABLE mrg_invoices ADD COLUMN IF NOT EXISTS branch_name TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_invoices ADD COLUMN IF NOT EXISTS branch_address TEXT NOT NULL DEFAULT '';
```

**لماذا:** الفاتورة مستند ضريبي صادر — تعديل الفرع لاحقاً (تغيير شارع مثلاً)
**لا يجوز** أن يغيّر فاتورة صادرة. لذلك `approveFinancial` يلتقط
`branchName` + `branchAddress` (نص عنوان كامل مُنسّق) من الفرع وقت الإصدار
ويخزنهما على الفاتورة. المطبوعة تعرض دائماً: اسم العميل الأب + رقمه الضريبي
وسجله التجاري + اسم الفرع وعنوانه (من اللقطة).

## 5) إصلاح مكتشف أثناء اختبار 001.004 — نوع العقد التلقائي

```sql
ALTER TABLE mrg_contracts ALTER COLUMN type SET DEFAULT 'عقود صيانة';
```
(وتوحيد القيمة الافتراضية نفسها في `schema.sql` سطر 150 وفي
`server/src/schema.ts` وفي `gmDecision`.)

**السبب:** العقد التلقائي عند تعميد عرض يشمل صيانة كان يُنشأ بنوع
`'عقد صيانة'` (مفرد)، بينما `computeVisitDates` (في `server/src/visits-schedule.ts`)
يقارن بـ`'عقود صيانة'` (جمع — مفردات `createContract`) — فكانت تُولَّد
**زيارة واحدة فقط** بدل 13 زيارة لعقد 12 شهراً. هذا خطأ سابق من v001.003
وليس من تعديلات 001.004، لكن سيناريو الفريق المحاسبي (ب-3) كشفه، وقاعدة
صاحب النظام الملزمة (أصلح أي مشكلة تُكتشف ولا تتركها «غير حاجبة») تقضي
بإصلاحه. لا يمس أي بيانات قائمة: القيمة الافتراضية لا تُستخدم إلا عند
إدراج بلا نوع، وكل الإدراجات تمرر النوع صراحةً؛ العقد التلقائي نفسه صار
يُنشأ بـ`'عقود صيانة'`.

## 6) ما لم يتغيّر — المشاريع (ق-002)

**لا تغيير في مخطط `mrg_projects`**: عمودا `type` و`address` يبقيان
والبيانات القديمة محفوظة. الإخفاء من واجهة نافذة المشروع فقط، والخادم
يقبل `type: ""` (كان zod `min(1)` — صار `.max(120).default("")`).
عند تعديل مشروع قديم يُحفَظ نوعه وعنوانه القديمين ولا يُرسَل `""` فوقهما
(E-06).

## 7) فهارس

```sql
CREATE INDEX IF NOT EXISTS idx_mrg_quotations_branch ON mrg_quotations (branch_id);
CREATE INDEX IF NOT EXISTS idx_mrg_contracts_branch ON mrg_contracts (branch_id);
CREATE INDEX IF NOT EXISTS idx_mrg_invoices_branch ON mrg_invoices (branch_id);
```

## 8) ما لم يُضف

- **لا صلاحيات جديدة**: إضافة فرع تستخدم صلاحية إدارة العملاء الحالية
  (`projects`/`clients`)؛ التحويل يستخدم صلاحية عروض الأسعار الحالية.
  الصلاحيات الـ22 كما هي، تُضبط من داخل النظام فقط.
- **لا جداول إسناد جديدة**: الإسناد للفنيين عبر آلية إسناد المشروع القائمة.
- **لا تغيير في الترقيم**: عدّاد واحد `Q-000x` للعروض (مبدئي وكامل)،
  `UNIQUE` على الرقم؛ التحويل يبقي الرقم نفسه.

## التحقق من الهجرة

- نُفذت `schema.sql` كاملة عبر `psql -f` على قاعدة محلية فارغة (قاعدة
  الاختبار `mrg_test_001004`) — نجحت من أول مرة.
- ملاحظة تقنية: كتلة `DO $$ ... $$` في الهجرة تحتوي فواصل منقوطة داخلها،
  لذلك لا يجوز تشغيل `schema.sql` بمقسّم `split(";")` ساذج؛ سكربت الاختبار
  يستخدم `psql -f`.
- `ensureBranchesSchema` / `ensureQuotationKindSchema` في الخادم تطبّقان
  التغييرات نفسها على قاعدة 001.003 قائمة (إنشاء الجدول + الأعمدة +
  الفهرس الفريد + أعمدة الفاتورة + قيد CHECK) — كلها `IF NOT EXISTS`.
