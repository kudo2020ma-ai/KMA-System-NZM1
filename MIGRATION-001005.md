# MIGRATION-001005 (مدموج) — ما تغيّر في المخطط ولماذا

الإصدار: **001.005** (من 001.004) — نظام إدارة المشاريع المدمج.
الملف: `schema.sql` (كتلة v001.005 في نهاية الملف) + المرآة في `server/src/schema.ts`
ووظائف `ensureClientsSchema` / `ensureBranchesSchema` / `ensureQuotationOriginSchema`
في `server/src/actions.ts` (لترقية قواعد 001.004 القائمة idempotently عند أول استدعاء).

**المبدأ: إضافية فقط (additive) وidempotent** — لا حذف أعمدة ولا تغيير بيانات قائمة.
كل `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`.

## التسميات القانونية (ق-م07 — حسم تعارض بين الفرق)

| الحقل | الاسم المعتمد | من أين | المرفوض |
|---|---|---|---|
| رابط موقع العميل | `location_url` | A + B | `map_url` (C) |
| رابط موقع الفرع | `location_url` | A + B | `map_url` (C) |
| جوال الفرع | `phone` | B + C (واتساقاً مع `clients.phone`) | `mobile` (A) |
| مصدر العرض | `origin` | B | — (A وC بلا عمود) |

كود C أُعيدت تسمية `mapUrl` → `locationUrl` فيه، وكود A أُعيدت تسمية جوال
الفرع `mobile` → `phone` فيه؛ والاختبارات حُدّثت تبعاً لذلك.

## 1) `mrg_clients.location_url` + `mrg_client_branches.phone` / `location_url` — بند 1

```sql
ALTER TABLE mrg_clients ADD COLUMN IF NOT EXISTS location_url TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_client_branches ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
ALTER TABLE mrg_client_branches ADD COLUMN IF NOT EXISTS location_url TEXT NOT NULL DEFAULT '';
```

- رابط الموقع يُنسخ من الخريطة ويُحفظ (الرابط نفسه فقط)؛ منه يُولَّد QR/الباركود
  لحظياً في المتصفح (انظر `client/src/qr.tsx`) ويُطبع، ويُستخدم عند إسناد عرض
  السعر للفني (يظهر في مهمة الفني).
- **لا يُخزَّن أي QR كصورة أبداً** — لا عمود صورة/QR على العميل أو الفرع
  (مثبَت بفحص `information_schema` في مجموعة الدمج).
- السجل التجاري والرقم الضريبي **لا يُخزنان على الفرع أبداً** — لا عمودي
  `tax_number`/`cr_number` في جدول الفروع؛ يُعرضان من العميل الأب فقط.

## 2) `mrg_quotations.origin` + قيد CHECK — بند 7 (ق-010 من B)

```sql
ALTER TABLE mrg_quotations ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'project';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mrg_quotations_origin_check') THEN
    ALTER TABLE mrg_quotations ADD CONSTRAINT mrg_quotations_origin_check CHECK (origin IN ('project', 'visit'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_mrg_quotations_project_origin ON mrg_quotations (project_id, origin);
```

- يميّز عرض المشروع الوحيد (`origin='project'`، يخضع لحارس العرض الواحد
  ق-م01) عن عرض الزيارة التشغيلي (`origin='visit'`، مستثنى من الحارس —
  عمل لاحق على عقد قائم).
- الافتراضي `'project'` يعني أن **كل العروض القديمة تُعامل عروض مشاريع**
  بلا ترحيل بيانات.

## 3) المراجعات الفارغة — بند 6 (ق-م02): لا تغيير مخطط

المراجعة تُنشأ بلا بنود وبإجمالي صفر عبر `createQuotationRevision` فقط؛
ترث النوع والفرع والمصدر والمشروع من الأصل. الأصل يبقى كما هو ويُشار إليه
مستبدَلاً (`superseded_by`) فقط.

## 4) قفل المشروع — بند 7 (ق-م06): لا عمود قفل جديد

القفل **مُشتق** من وجود أي عرض سعر للمشروع — فلا يمكن أن يُنسى مفتوحاً ولا
أن يُفتح بأثر رجعي. لا عمود حالة يُزامَن ولا ترحيل.

## 5) إلغاء التحويل — بند 9 (ق-م03): لا تغيير مخطط

أكشن التحويل **حُذف نهائياً** من الخادم ومن موزّع الصلاحيات ومن الواجهة
(صفر ظهور للمعرّف في المصدر والحزمتين المبنيتين). لا حذف لأعمدة.

## 6) ما لم يتغيّر

- **لا صلاحيات جديدة**: الصلاحيات الـ22 كما هي، تُضبط من داخل النظام فقط.
- **لا تغيير في الترقيم**: عدّاد واحد `Q-000x` للعروض (مبدئي وكامل
  ومراجعات)، `UNIQUE` على الرقم؛ المراجعة برقم جديد. رقم العميل `CL-xxxx`
  مشتق من المعرّف كما في v001.004 (ق-م05).
- **لا جداول جديدة** ولا فهارس إلا `idx_mrg_quotations_project_origin`.
- **لا تغيير في القيود اليومية**: القيد الوحيد في خط السير هو قيد الفاتورة
  عند الاعتماد المالي (ثم قيود السداد/المرتجع القائمة)؛ صرف المواد بلا قيد
  قيمة (ق-014 من B، P-01 محفوظ).
- **الضريبة 15%** كما هي.

## التحقق من الهجرة

- نُفذت `schema.sql` كاملة عبر `psql -f` على قواعد محلية فارغة معزولة
  جديدة (`mrg_test_001005_merge_*`) — نجحت من أول مرة في كل مجموعة.
- `ensureClientsSchema` / `ensureBranchesSchema` / `ensureQuotationOriginSchema`
  تطبّق التغييرات نفسها على قاعدة 001.004 قائمة — كلها `IF NOT EXISTS`.
- تحقق `information_schema`: لا عمودي `tax_number`/`cr_number` على
  `mrg_client_branches`؛ لا عمود `mobile` عليها (الاسم القانوني `phone`)؛
  عدد جداول `mrg_*` = 29.
