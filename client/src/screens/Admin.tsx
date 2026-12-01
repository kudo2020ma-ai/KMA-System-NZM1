import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
Bell,
Download,
Eye,
EyeOff,
KeyRound,
Plus,
ShieldAlert,
Trash2,
Upload,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../../server/src/actions";
import { api, type ApiResponse } from "../api";
import {
ALL_PERMISSION_KEYS,
AUDIT_ACTION_LABELS,
PERMISSION_LABELS,
ROLE_DEFAULT_PERMISSIONS,
ROLE_LABELS,
downloadTextFile,
errMsg,
fmt,
fmtDateTime,
toCsv,
} from "../lib";
import {
Badge,
Btn,
Confirm,
EmptyState,
ErrorBox,
Field,
LetterheadDoc,
LoadingBox,
Modal,
inputCls,
usePrint,
useSession,
} from "../ui";

const FIELDS = actionFields<typeof Actions>();

type UserRow = ApiResponse<typeof api, "listUsers">["users"][number];
type ItemRow = ApiResponse<typeof api, "listItems">["items"][number];

// ================================================================ items
export function Items() {
  const { token } = useSession();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["items"],
    queryFn: () => api.listItems({ token }),
  });
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<ItemRow | "new" | null>(null);
  const [confirmDel, setConfirmDel] = useState<ItemRow | null>(null);
  const [importMsg, setImportMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const del = useMutation({
    mutationFn: async (id: number) => await api.deleteItem({ token, id }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setConfirmDel(null);
    },
  });
  const importMut = useMutation({
    mutationFn: async (rows: {
      code: string;
      name: string;
      unit: string;
      salePrice: number;
      costPrice: number;
      stock: number;
    }[]) => await api.importItems({ token, rows }),
    onSuccess: (r) => {
      void qc.invalidateQueries();
      setImportMsg(`تم الاستيراد: ${r.imported} صنف — مكرر: ${r.duplicates} — مرفوض: ${r.rejected}`);
    },
    onError: (e) => setImportMsg(errMsg(e)),
  });

  const onImportFile = async (file: File) => {
    const text = await file.text();
    const lines = text.replace(/^\ufeff/, "").split(/\r?\n/).filter((l) => l.trim());
    const rows = lines.slice(1).map((line) => {
      const cells = line.split(",").map((c) => c.replace(/^"|"$/g, "").trim());
      return {
        code: cells[0] ?? "",
        name: cells[1] ?? "",
        unit: cells[2] || "حبة",
        salePrice: Number(cells[3]) || 0,
        costPrice: Number(cells[4]) || 0,
        stock: Number(cells[5]) || 0,
      };
    });
    importMut.mutate(rows);
  };

  const exportCsv = () => {
    const rows: string[][] = [
      ["الكود", "الاسم", "الوحدة", "سعر البيع", "سعر التكلفة", "المخزون"],
      ...(q.data?.items ?? []).map((i) => [
        i.code,
        i.name,
        i.unit,
        String(i.salePrice),
        String(i.costPrice),
        String(i.stock),
      ]),
    ];
    downloadTextFile("items.csv", toCsv(rows), "text/csv;charset=utf-8");
  };

  const filtered = (q.data?.items ?? []).filter(
    (i) =>
      i.name.toLowerCase().includes(search.toLowerCase()) ||
      i.code.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">الأصناف والمواد</h2>
        <div className="flex flex-wrap gap-2">
          <Btn variant="soft" onClick={exportCsv}>
            <Download size={15} /> تصدير Excel (CSV)
          </Btn>
          <Btn variant="soft" onClick={() => fileRef.current?.click()}>
            <Upload size={15} /> استيراد CSV
          </Btn>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            aria-label="استيراد الأصناف من ملف CSV"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onImportFile(f);
              e.target.value = "";
            }}
          />
          <Btn variant="gold" onClick={() => setModal("new")}>
            <Plus size={16} /> صنف جديد
          </Btn>
        </div>
      </div>
      <input
        className={inputCls}
        placeholder="بحث بالاسم أو الكود…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        aria-label="بحث الأصناف"
      />
      {importMsg && (
        <div className="rounded-xl border border-[var(--gold)] bg-[var(--gold-soft)] p-3 text-sm">
          {importMsg}
        </div>
      )}
      {q.isLoading && <LoadingBox />}
      {q.isError && <ErrorBox message={errMsg(q.error)} />}
      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] text-right text-[var(--dim)]">
              <th className="p-3">الكود</th>
              <th>الاسم</th>
              <th>الوحدة</th>
              <th>سعر البيع</th>
              <th>سعر التكلفة</th>
              <th>المخزون</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((i) => (
              <tr key={i.id} className="border-b border-[var(--border)]">
                <td className="p-3 font-mono">{i.code}</td>
                <td className="font-medium">{i.name}</td>
                <td>{i.unit}</td>
                <td>{fmt(i.salePrice)}</td>
                <td>{fmt(i.costPrice)}</td>
                <td className={i.stock <= 0 ? "font-bold text-[var(--danger)]" : ""}>{i.stock}</td>
                <td>
                  <div className="flex gap-1">
                    <Btn variant="soft" onClick={() => setModal(i)}>تعديل</Btn>
                    <Btn variant="soft" onClick={() => setConfirmDel(i)} ariaLabel="حذف الصنف">
                      <Trash2 size={15} />
                    </Btn>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-[var(--dim)]">
                  لا توجد أصناف مطابقة
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-[var(--dim)]">
        تنسيق ملف الاستيراد (CSV): الكود، الاسم، الوحدة، سعر البيع، سعر التكلفة،
        المخزون — بسطر عناوين أول. اترك الكود فارغًا ليُولَّد تلقائيًا.
      </p>
      {modal && (
        <ItemForm row={modal === "new" ? null : modal} onClose={() => setModal(null)} />
      )}
      {confirmDel && (
        <Confirm
          text={`حذف الصنف «${confirmDel.name}» نهائيًا؟ لا يمكن حذف صنف له حركات في عروض الأسعار.`}
          confirmLabel="حذف نهائي"
          onCancel={() => setConfirmDel(null)}
          onConfirm={() => del.mutate(confirmDel.id)}
          busy={del.isPending}
        />
      )}
    </div>
  );
}

function ItemForm({ row, onClose }: { row: ItemRow | null; onClose: () => void }) {
  const { token } = useSession();
  const qc = useQueryClient();
  const [code, setCode] = useState(row?.code ?? "");
  const [name, setName] = useState(row?.name ?? "");
  const [unit, setUnit] = useState(row?.unit ?? "حبة");
  const [salePrice, setSalePrice] = useState(String(row?.salePrice ?? 0));
  const [costPrice, setCostPrice] = useState(String(row?.costPrice ?? 0));
  const [stock, setStock] = useState(String(row?.stock ?? 0));
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        token,
        name: name.trim(),
        unit: unit.trim() || "حبة",
        salePrice: Number(salePrice) || 0,
        costPrice: Number(costPrice) || 0,
        stock: Number(stock) || 0,
      };
      return row
        ? await api.updateItem({ ...payload, id: row.id, code: code.trim() })
        : await api.createItem({ ...payload, ...(code.trim() ? { code: code.trim() } : {}) });
    },
    onSuccess: () => {
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("اكتب اسم الصنف");
      return;
    }
    if (row && !code.trim()) {
      setError("اكتب كود الصنف");
      return;
    }
    save.mutate();
  };
  return (
    <Modal title={row ? `تعديل صنف ${row.code}` : "صنف جديد"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={row ? "الكود (فريد)" : "الكود (اختياري — تلقائي)"}>
            <input {...FIELDS.createItem.code} className={inputCls} value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" placeholder="ITM-0001" />
          </Field>
          <Field label="الوحدة">
            <input {...FIELDS.createItem.unit} className={inputCls} value={unit} onChange={(e) => setUnit(e.target.value)} />
          </Field>
        </div>
        <Field label="اسم الصنف *">
          <input {...FIELDS.createItem.name} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="سعر البيع">
            <input {...FIELDS.createItem.salePrice} className={inputCls} type="number" value={salePrice} onChange={(e) => setSalePrice(e.target.value)} dir="ltr" />
          </Field>
          <Field label="سعر التكلفة">
            <input {...FIELDS.createItem.costPrice} className={inputCls} type="number" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} dir="ltr" />
          </Field>
          <Field label="كمية المخزون">
            <input {...FIELDS.createItem.stock} className={inputCls} type="number" value={stock} onChange={(e) => setStock(e.target.value)} dir="ltr" />
          </Field>
        </div>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2">
          <Btn variant="ghost" onClick={onClose}>إلغاء</Btn>
          <Btn variant="gold" type="submit" disabled={save.isPending}>حفظ</Btn>
        </div>
      </form>
    </Modal>
  );
}

// ================================================================ users
export function Users() {
  const { token, user } = useSession();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["users"],
    queryFn: () => api.listUsers({ token }),
  });
  const [modal, setModal] = useState<UserRow | "new" | null>(null);
  const [pwFor, setPwFor] = useState<UserRow | null>(null);
  const [confirmDel, setConfirmDel] = useState<UserRow | null>(null);
  const del = useMutation({
    mutationFn: async (id: number) => await api.deleteUser({ token, id }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setConfirmDel(null);
    },
  });
  const isAdmin = user.role === "admin";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">المستخدمون والصلاحيات</h2>
        <Btn variant="gold" onClick={() => setModal("new")}>
          <Plus size={16} /> مستخدم جديد
        </Btn>
      </div>
      <p className="text-sm text-[var(--dim)]">
        اسم المستخدم فريد ولا يتكرر، وكلمات المرور محفوظة مشفرة في الخادم.
        أي تعديل على مستخدم يُنهي جلساته فورًا ويعيد تسجيل دخوله بالبيانات
        الجديدة — من أي جهاز.
      </p>
      {q.isLoading && <LoadingBox />}
      {q.isError && <ErrorBox message={errMsg(q.error)} />}
      <div className="space-y-2">
        {q.data?.users.map((u) => {
          const isSystemAdmin = u.username === "1";
          return (
            <div
              key={u.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{u.fullName}</span>
                  <span className="font-mono text-sm text-[var(--dim)]" dir="ltr">{u.username}</span>
                  <Badge tone="bg-[var(--navy)] text-white">{ROLE_LABELS[u.role] ?? u.role}</Badge>
                  {!u.active && <Badge tone="bg-red-200 text-red-900">موقوف</Badge>}
                  {isSystemAdmin && (
                    <Badge tone="bg-[var(--gold-soft)] text-[#7a5c00]">محمي — كل الصلاحيات {ALL_PERMISSION_KEYS.length}/{ALL_PERMISSION_KEYS.length}</Badge>
                  )}
                </div>
                <div className="mt-0.5 text-sm text-[var(--dim)]">
                  {u.permissions.length} شاشة
                  {u.phone && (
                    <>
                      {" — "}
                      <span dir="ltr">{u.phone}</span>
                    </>
                  )}
                </div>
              </div>
              <div className="flex gap-1.5">
                {isSystemAdmin ? (
                  isAdmin && (
                    <Btn variant="soft" onClick={() => setPwFor(u)}>
                      <KeyRound size={15} /> تغيير كلمة المرور
                    </Btn>
                  )
                ) : (
                  <>
                    <Btn variant="soft" onClick={() => setModal(u)}>تعديل</Btn>
                    {isAdmin && (
                      <Btn variant="soft" onClick={() => setConfirmDel(u)} ariaLabel="حذف المستخدم">
                        <Trash2 size={15} />
                      </Btn>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {!isAdmin && (
        <p className="text-xs text-[var(--dim)]">
          ملاحظة: حذف المستخدمين وتعيين دور مدير النظام ومنح صلاحية التقارير
          الرقابية من صلاحية مدير النظام فقط.
        </p>
      )}
      {modal && (
        <UserForm
          row={modal === "new" ? null : modal}
          callerIsAdmin={isAdmin}
          onClose={() => setModal(null)}
        />
      )}
      {pwFor && <AdminPasswordForm user={pwFor} onClose={() => setPwFor(null)} />}
      {confirmDel && (
        <Confirm
          text={`حذف المستخدم «${confirmDel.fullName}» (${confirmDel.username}) نهائيًا من قاعدة البيانات المشتركة؟ لن يعود من أي جهاز.`}
          confirmLabel="حذف نهائي"
          onCancel={() => setConfirmDel(null)}
          onConfirm={() => del.mutate(confirmDel.id)}
          busy={del.isPending}
        />
      )}
    </div>
  );
}

function UserForm({
  row,
  callerIsAdmin,
  onClose,
}: {
  row: UserRow | null;
  callerIsAdmin: boolean;
  onClose: () => void;
}) {
  const { token } = useSession();
  const qc = useQueryClient();
  const [username, setUsername] = useState(row?.username ?? "");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [fullName, setFullName] = useState(row?.fullName ?? "");
  const [role, setRole] = useState<string>(row?.role ?? "gm");
  const [phone, setPhone] = useState(row?.phone ?? "");
  const [active, setActive] = useState(row?.active ?? true);
  const [permissions, setPermissions] = useState<string[]>(
    row?.permissions ?? ROLE_DEFAULT_PERMISSIONS["gm"] ?? [],
  );
  const [error, setError] = useState("");

  const changeRole = (r: string) => {
    setRole(r);
    setPermissions(ROLE_DEFAULT_PERMISSIONS[r] ?? []);
  };
  const togglePerm = (key: string) =>
    setPermissions((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key],
    );

  const save = useMutation({
    mutationFn: async () => {
      const perms = permissions.filter((p) =>
        ALL_PERMISSION_KEYS.includes(p),
      ) as typeof permissions;
      if (row) {
        return await api.updateUser({
          token,
          id: row.id,
          fullName: fullName.trim(),
          role: role as UserRow["role"],
          phone,
          permissions: perms as never,
          active,
          ...(password ? { password } : {}),
        });
      }
      return await api.createUser({
        token,
        username: username.trim(),
        password,
        fullName: fullName.trim(),
        role: role as UserRow["role"],
        phone,
        permissions: perms as never,
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!row && !username.trim()) {
      setError("اكتب اسم المستخدم");
      return;
    }
    if (!row && !password) {
      setError("اكتب كلمة المرور");
      return;
    }
    if (!fullName.trim()) {
      setError("اكتب الاسم الكامل");
      return;
    }
    save.mutate();
  };

  return (
    <Modal title={row ? `تعديل مستخدم — ${row.username}` : "مستخدم جديد"} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          {!row && (
            <Field label="اسم المستخدم (فريد — لا يتكرر) *">
              <input {...FIELDS.createUser.username} className={inputCls} value={username} onChange={(e) => setUsername(e.target.value)} dir="ltr" />
            </Field>
          )}
          <Field label={row ? "كلمة مرور جديدة (اتركها فارغة للإبقاء)" : "كلمة المرور *"}>
            <div className="relative">
              <input
                {...FIELDS.createUser.password}
                className={`${inputCls} pl-10`}
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                dir="ltr"
                autoComplete="new-password"
              />
              <button
                type="button"
                aria-label={showPw ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--dim)]"
                onClick={() => setShowPw((v) => !v)}
              >
                {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الاسم الكامل *">
            <input {...FIELDS.createUser.fullName} className={inputCls} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <Field label="رقم الجوال">
            <input {...FIELDS.createUser.phone} className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الدور">
            <select {...FIELDS.createUser.role} className={inputCls} value={role} onChange={(e) => changeRole(e.target.value)} aria-label="الدور">
              {Object.entries(ROLE_LABELS).map(([k, v]) => (
                <option key={k} value={k} disabled={k === "admin" && !callerIsAdmin}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          {row && (
            <Field label="الحالة">
              <select {...FIELDS.updateUser.active} className={inputCls} value={active ? "1" : "0"} onChange={(e) => setActive(e.target.value === "1")} aria-label="حالة الحساب">
                <option value="1">مفعّل</option>
                <option value="0">موقوف</option>
              </select>
            </Field>
          )}
        </div>
        <div>
          <div className="mb-2 text-sm font-medium text-[var(--dim)]">
            صلاحيات الشاشات ({permissions.length} من {ALL_PERMISSION_KEYS.length}) — تُفرض في الخادم أيضًا
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {ALL_PERMISSION_KEYS.map((key) => {
              const locked = key === "audit" && !callerIsAdmin && !row?.permissions.includes("audit");
              return (
                <label
                  key={key}
                  className={`flex items-center gap-2 rounded-lg border border-[var(--border)] px-2.5 py-2 text-sm ${locked ? "opacity-50" : "cursor-pointer"}`}
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={permissions.includes(key)}
                    disabled={locked}
                    onChange={() => togglePerm(key)}
                  />
                  {PERMISSION_LABELS[key]}
                </label>
              );
            })}
          </div>
          {!callerIsAdmin && (
            <p className="mt-1 text-xs text-[var(--dim)]">
              صلاحية التقارير الرقابية يمنحها مدير النظام فقط.
            </p>
          )}
        </div>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2">
          <Btn variant="ghost" onClick={onClose}>إلغاء</Btn>
          <Btn variant="gold" type="submit" disabled={save.isPending}>حفظ</Btn>
        </div>
      </form>
    </Modal>
  );
}

function AdminPasswordForm({ user, onClose }: { user: UserRow; onClose: () => void }) {
  const { token } = useSession();
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const save = useMutation({
    mutationFn: async () =>
      await api.updateUser({
        token,
        id: user.id,
        fullName: user.fullName,
        role: "admin",
        phone: user.phone,
        permissions: user.permissions as never,
        active: true,
        password,
      }),
    onSuccess: () => setDone(true),
    onError: (e) => setError(errMsg(e)),
  });
  return (
    <Modal title="تغيير كلمة مرور مدير النظام" onClose={onClose}>
      {done ? (
        <div className="space-y-4">
          <p className="leading-7">
            تم تغيير كلمة المرور. أُنهيت جميع جلسات مدير النظام — سجّل الدخول
            من جديد بكلمة المرور الجديدة.
          </p>
          <div className="flex justify-end">
            <Btn variant="gold" onClick={() => window.location.reload()}>تسجيل الدخول من جديد</Btn>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <Field label="كلمة المرور الجديدة *">
            <div className="relative">
              <input
                {...FIELDS.updateUser.password}
                className={`${inputCls} pl-10`}
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                dir="ltr"
                autoComplete="new-password"
              />
              <button
                type="button"
                aria-label={showPw ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--dim)]"
                onClick={() => setShowPw((v) => !v)}
              >
                {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </Field>
          {error && <ErrorBox message={error} />}
          <div className="flex justify-end gap-2">
            <Btn variant="ghost" onClick={onClose}>إلغاء</Btn>
            <Btn variant="gold" disabled={!password || save.isPending} onClick={() => save.mutate()}>
              تغيير كلمة المرور
            </Btn>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ================================================================ HR
type EmployeeRow = ApiResponse<typeof api, "listEmployees">["employees"][number];

export function HR() {
  const { token } = useSession();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["employees"],
    queryFn: () => api.listEmployees({ token }),
  });
  const [empModal, setEmpModal] = useState<EmployeeRow | "new" | null>(null);
  const [leaveFor, setLeaveFor] = useState<EmployeeRow | null>(null);
  const [confirmDel, setConfirmDel] = useState<EmployeeRow | null>(null);
  const delEmp = useMutation({
    mutationFn: async (id: number) => await api.deleteEmployee({ token, id }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setConfirmDel(null);
    },
  });
  const delLeave = useMutation({
    mutationFn: async (id: number) => await api.deleteLeave({ token, id }),
    onSuccess: () => void qc.invalidateQueries(),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">الموظفون والإجازات</h2>
        <Btn variant="gold" onClick={() => setEmpModal("new")}>
          <Plus size={16} /> موظف جديد
        </Btn>
      </div>
      {q.isLoading && <LoadingBox />}
      {q.isError && <ErrorBox message={errMsg(q.error)} />}
      {q.data && q.data.employees.length === 0 && (
        <EmptyState text="لا يوجد موظفون مسجلون بعد" />
      )}
      <div className="space-y-3">
        {q.data?.employees.map((e) => (
          <div key={e.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-bold">{e.name}</span>
                {e.job && <span className="text-[var(--dim)]"> — {e.job}</span>}
                {e.phone && (
                  <span className="text-sm text-[var(--dim)]" dir="ltr"> {e.phone}</span>
                )}
              </div>
              <div className="flex gap-1.5">
                <Btn variant="soft" onClick={() => setLeaveFor(e)}>إجازة جديدة</Btn>
                <Btn variant="soft" onClick={() => setEmpModal(e)}>تعديل</Btn>
                <Btn variant="soft" onClick={() => setConfirmDel(e)} ariaLabel="حذف الموظف">
                  <Trash2 size={15} />
                </Btn>
              </div>
            </div>
            {e.leaves.length > 0 && (
              <ul className="mt-2 space-y-1 text-sm">
                {e.leaves.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--surface-alt)] px-3 py-1.5">
                    <span>
                      إجازة {l.type}: من {l.fromDate} إلى {l.toDate}
                      {l.note && ` — ${l.note}`}
                    </span>
                    <button type="button" aria-label="حذف الإجازة" className="text-[var(--danger)]" onClick={() => delLeave.mutate(l.id)}>
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      {empModal && (
        <EmployeeForm row={empModal === "new" ? null : empModal} onClose={() => setEmpModal(null)} />
      )}
      {leaveFor && <LeaveForm employee={leaveFor} onClose={() => setLeaveFor(null)} />}
      {confirmDel && (
        <Confirm
          text={`حذف الموظف «${confirmDel.name}» وسجل إجازاته نهائيًا؟`}
          confirmLabel="حذف نهائي"
          onCancel={() => setConfirmDel(null)}
          onConfirm={() => delEmp.mutate(confirmDel.id)}
          busy={delEmp.isPending}
        />
      )}
    </div>
  );
}

function EmployeeForm({ row, onClose }: { row: EmployeeRow | null; onClose: () => void }) {
  const { token } = useSession();
  const qc = useQueryClient();
  const [name, setName] = useState(row?.name ?? "");
  const [job, setJob] = useState(row?.job ?? "");
  const [phone, setPhone] = useState(row?.phone ?? "");
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const payload = { token, name: name.trim(), job, phone };
      return row
        ? await api.updateEmployee({ ...payload, id: row.id })
        : await api.createEmployee(payload);
    },
    onSuccess: () => {
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });
  return (
    <Modal title={row ? "تعديل موظف" : "موظف جديد"} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) {
            setError("اكتب اسم الموظف");
            return;
          }
          save.mutate();
        }}
        className="space-y-3"
      >
        <Field label="الاسم *">
          <input {...FIELDS.createEmployee.name} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الوظيفة">
            <input {...FIELDS.createEmployee.job} className={inputCls} value={job} onChange={(e) => setJob(e.target.value)} />
          </Field>
          <Field label="الجوال">
            <input {...FIELDS.createEmployee.phone} className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" />
          </Field>
        </div>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2">
          <Btn variant="ghost" onClick={onClose}>إلغاء</Btn>
          <Btn variant="gold" type="submit" disabled={save.isPending}>حفظ</Btn>
        </div>
      </form>
    </Modal>
  );
}

function LeaveForm({ employee, onClose }: { employee: EmployeeRow; onClose: () => void }) {
  const { token } = useSession();
  const qc = useQueryClient();
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [type, setType] = useState("سنوية");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () =>
      await api.createLeave({ token, employeeId: employee.id, fromDate, toDate, type, note }),
    onSuccess: () => {
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(errMsg(e)),
  });
  return (
    <Modal title={`إجازة جديدة — ${employee.name}`} onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="من تاريخ *">
            <input {...FIELDS.createLeave.fromDate} className={inputCls} type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} dir="ltr" />
          </Field>
          <Field label="إلى تاريخ *">
            <input {...FIELDS.createLeave.toDate} className={inputCls} type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} dir="ltr" />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="نوع الإجازة">
            <select {...FIELDS.createLeave.type} className={inputCls} value={type} onChange={(e) => setType(e.target.value)} aria-label="نوع الإجازة">
              <option value="سنوية">سنوية</option>
              <option value="مرضية">مرضية</option>
              <option value="طارئة">طارئة</option>
              <option value="بدون راتب">بدون راتب</option>
            </select>
          </Field>
          <Field label="ملاحظة">
            <input {...FIELDS.createLeave.note} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2">
          <Btn variant="ghost" onClick={onClose}>إلغاء</Btn>
          <Btn variant="gold" disabled={!fromDate || !toDate || save.isPending} onClick={() => save.mutate()}>
            تسجيل الإجازة
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

// ================================================================ audit
export function Audit() {
  const { token } = useSession();
  const print = usePrint();
  const settingsQ = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.getSettings({ token }),
  });
  const [userId, setUserId] = useState(0);
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const q = useQuery({
    queryKey: ["audit", userId, action, from, to, search],
    queryFn: () =>
      api.listAudit({
        token,
        ...(userId ? { userId } : {}),
        ...(action ? { action } : {}),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
        limit: 500,
      }),
  });

  const exportCsv = () => {
    if (!q.data) return;
    const rows: string[][] = [
      ["التاريخ والوقت", "المستخدم", "اسم الدخول", "العملية", "التفاصيل"],
      ...q.data.entries.map((e) => [
        fmtDateTime(e.createdAt),
        e.userName,
        e.username,
        AUDIT_ACTION_LABELS[e.action] ?? e.action,
        e.details,
      ]),
    ];
    downloadTextFile("audit-report.csv", toCsv(rows), "text/csv;charset=utf-8");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">التقارير الرقابية</h2>
        <div className="flex gap-2">
          <Btn variant="soft" onClick={exportCsv} disabled={!q.data}>
            <Download size={15} /> Excel (CSV)
          </Btn>
          {q.data && settingsQ.data && (
            <Btn
              variant="soft"
              onClick={() =>
                print("التقرير الرقابي", <AuditPrintDoc entries={q.data.entries} />)
              }
            >
              طباعة / PDF
            </Btn>
          )}
        </div>
      </div>
      <p className="flex items-start gap-2 text-sm text-[var(--dim)]">
        <ShieldAlert size={16} className="mt-0.5 shrink-0" />
        كل عمليات أي مستخدم بالتاريخ والوقت — من الدخول إلى الخروج. هذا السجل
        لا يُحذف ولا يدخل في النسخ الاحتياطية.
      </p>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <select {...FIELDS.listAudit.userId} className={inputCls} value={userId} onChange={(e) => setUserId(Number(e.target.value))} aria-label="تصفية بالمستخدم">
          <option value={0}>كل المستخدمين</option>
          {q.data?.users.map((u) => (
            <option key={u.id} value={u.id}>{u.fullName} ({u.username})</option>
          ))}
        </select>
        <select {...FIELDS.listAudit.action} className={inputCls} value={action} onChange={(e) => setAction(e.target.value)} aria-label="تصفية بالعملية">
          <option value="">كل العمليات</option>
          {Object.entries(AUDIT_ACTION_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <input {...FIELDS.listAudit.from} className={inputCls} type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="من تاريخ" dir="ltr" />
        <input {...FIELDS.listAudit.to} className={inputCls} type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="إلى تاريخ" dir="ltr" />
        <input {...FIELDS.listAudit.search} className={`${inputCls} col-span-2 lg:col-span-1`} placeholder="بحث في التفاصيل…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="بحث" />
      </div>
      {q.isLoading && <LoadingBox />}
      {q.isError && <ErrorBox message={errMsg(q.error)} />}
      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full min-w-[680px] text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] text-right text-[var(--dim)]">
              <th className="p-3">التاريخ والوقت</th>
              <th>المستخدم</th>
              <th>العملية</th>
              <th>التفاصيل</th>
            </tr>
          </thead>
          <tbody>
            {q.data?.entries.map((e) => (
              <tr key={e.id} className="border-b border-[var(--border)]">
                <td className="p-3 whitespace-nowrap">{fmtDateTime(e.createdAt)}</td>
                <td className="font-medium">
                  {e.userName}
                  <span className="block text-xs font-normal text-[var(--dim)]" dir="ltr">{e.username}</span>
                </td>
                <td>{AUDIT_ACTION_LABELS[e.action] ?? e.action}</td>
                <td className="text-[var(--dim)]">{e.details}</td>
              </tr>
            ))}
            {q.data?.entries.length === 0 && (
              <tr><td colSpan={4} className="p-6 text-center text-[var(--dim)]">لا توجد سجلات مطابقة</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AuditPrintDoc({
  entries,
}: {
  entries: ApiResponse<typeof api, "listAudit">["entries"];
}) {
  const th: React.CSSProperties = { padding: "6px", textAlign: "right" };
  const td: React.CSSProperties = { padding: "5px 6px", borderBottom: "1px solid #d7dfea", fontSize: 12.5 };
  return (
    <LetterheadDoc>
      <div dir="rtl" style={{ fontFamily: "'IBM Plex Sans Arabic', sans-serif" }}>
        <h2 style={{ fontSize: 20, fontWeight: 700, color: "#0b2447", margin: 0 }}>التقرير الرقابي — سجل العمليات</h2>
        <div style={{ height: 3, background: "#c9a227", margin: "10px 0 14px" }} />
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ background: "#0b2447", color: "#fff" }}>
              <th style={th}>التاريخ والوقت</th>
              <th style={th}>المستخدم</th>
              <th style={th}>العملية</th>
              <th style={th}>التفاصيل</th>
            </tr>
          </thead>
          <tbody>
            {entries.slice(0, 60).map((e) => (
              <tr key={e.id}>
                <td style={td}>{fmtDateTime(e.createdAt)}</td>
                <td style={td}>{e.userName}</td>
                <td style={td}>{AUDIT_ACTION_LABELS[e.action] ?? e.action}</td>
                <td style={td}>{e.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </LetterheadDoc>
  );
}

// ================================================================ notifications
export function Notifications() {
  const { token } = useSession();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.listNotifications({ token }),
  });
  const markAll = useMutation({
    mutationFn: async () => await api.markAllNotificationsRead({ token }),
    onSuccess: () => void qc.invalidateQueries(),
  });
  const markOne = useMutation({
    mutationFn: async (id: number) => await api.markNotificationRead({ token, id }),
    onSuccess: () => void qc.invalidateQueries(),
  });
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">الإشعارات</h2>
        <Btn variant="soft" onClick={() => markAll.mutate()} disabled={markAll.isPending}>
          <Bell size={15} /> تعليم الكل كمقروء
        </Btn>
      </div>
      {q.isLoading && <LoadingBox />}
      {q.isError && <ErrorBox message={errMsg(q.error)} />}
      {q.data && q.data.notifications.length === 0 && (
        <EmptyState text="لا توجد إشعارات" />
      )}
      {q.data?.notifications.map((n) => (
        <button
          key={n.id}
          type="button"
          onClick={() => !n.read && markOne.mutate(n.id)}
          className={`block w-full rounded-xl border p-4 text-right ${
            n.read
              ? "border-[var(--border)] bg-[var(--surface)]"
              : "border-[var(--gold)] bg-[var(--gold-soft)]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">{n.title}</span>
            <span className="text-xs text-[var(--dim)]">{fmtDateTime(n.createdAt)}</span>
          </div>
          {n.body && <p className="mt-1 text-sm leading-6">{n.body}</p>}
        </button>
      ))}
    </div>
  );
}

// ================================================================ settings
export function Settings({ onSessionEnd }: { onSessionEnd: () => void }) {
  const { token } = useSession();
  const qc = useQueryClient();
  const settingsQ = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.getSettings({ token }),
  });
  const [code, setCode] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [codeError, setCodeError] = useState("");
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [saveMsg, setSaveMsg] = useState("");
  const [newCode, setNewCode] = useState("");
  const [currentCode, setCurrentCode] = useState("");
  const [codeMsg, setCodeMsg] = useState("");
  const [restoreMsg, setRestoreMsg] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  const [resetCode, setResetCode] = useState("");
  const [resetError, setResetError] = useState("");
  const restoreRef = useRef<HTMLInputElement>(null);

  const verify = useMutation({
    mutationFn: async () => await api.verifySetupCode({ token, code }),
    onSuccess: (r) => {
      if (r.valid) {
        setUnlocked(true);
        setCodeError("");
        if (settingsQ.data) {
          const s = settingsQ.data;
          setForm({
            companyName: s.companyName,
            ownerName: s.ownerName,
            ownerPhone: s.ownerPhone,
            taxNumber: s.taxNumber,
            crNumber: s.crNumber,
            city: s.city,
            district: s.district,
            street: s.street,
            building: s.building,
            postalCode: s.postalCode,
            subNumber: s.subNumber,
            currency: s.currency,
            taxRate: String(s.taxRate),
            openingBank: String(s.openingBank),
            openingCash: String(s.openingCash),
          });
        }
      } else {
        setCodeError("رمز تهيئة النظام غير صحيح");
      }
    },
    onError: (e) => setCodeError(errMsg(e)),
  });

  const save = useMutation({
    mutationFn: async () => {
      const f = form ?? {};
      return await api.updateSettings({
        token,
        code,
        companyName: f.companyName ?? "",
        ownerName: f.ownerName ?? "",
        ownerPhone: f.ownerPhone ?? "",
        taxNumber: f.taxNumber ?? "",
        crNumber: f.crNumber ?? "",
        city: f.city ?? "",
        district: f.district ?? "",
        street: f.street ?? "",
        building: f.building ?? "",
        postalCode: f.postalCode ?? "",
        subNumber: f.subNumber ?? "",
        currency: f.currency || "ر.س",
        taxRate: Number(f.taxRate) || 0,
        openingBank: Number(f.openingBank) || 0,
        openingCash: Number(f.openingCash) || 0,
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries();
      setSaveMsg("تم حفظ بيانات تهيئة النظام");
    },
    onError: (e) => setSaveMsg(errMsg(e)),
  });

  const changeCode = useMutation({
    mutationFn: async () =>
      await api.changeSetupCode({ token, currentCode, newCode }),
    onSuccess: () => {
      setCodeMsg("تم تغيير رمز التهيئة — استخدم الرمز الجديد من الآن");
      setCurrentCode("");
      setNewCode("");
      setCode(currentCode ? newCode : code);
    },
    onError: (e) => setCodeMsg(errMsg(e)),
  });

  const backup = useMutation({
    mutationFn: async () => await api.backupData({ token }),
    onSuccess: (r) => {
      downloadTextFile(
        `mshry-backup-${new Date().toISOString().slice(0, 10)}.json`,
        r.json,
        "application/json;charset=utf-8",
      );
    },
  });

  const restore = useMutation({
    mutationFn: async (json: string) =>
      await api.restoreData({ token, code, json }),
    onSuccess: () => {
      void qc.invalidateQueries();
      setRestoreMsg("تمت استعادة النسخة الاحتياطية — أعد تحميل الصفحة لرؤية البيانات");
    },
    onError: (e) => setRestoreMsg(errMsg(e)),
  });

  const reset = useMutation({
    mutationFn: async () => await api.resetSystem({ token, code: resetCode }),
    onSuccess: () => {
      setResetOpen(false);
      onSessionEnd();
    },
    onError: (e) => setResetError(errMsg(e)),
  });

  const set = (k: string, v: string) =>
    setForm((prev) => ({ ...(prev ?? {}), [k]: v }));

  const textField = (
    key: string,
    label: string,
    fieldProps: Record<string, unknown>,
    ltr = false,
  ) => (
    <Field label={label}>
      <input
        {...fieldProps}
        className={inputCls}
        value={form?.[key] ?? ""}
        onChange={(e) => set(key, e.target.value)}
        dir={ltr ? "ltr" : undefined}
        aria-label={label}
      />
    </Field>
  );

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-bold">الإعدادات</h2>

      {!unlocked ? (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h3 className="mb-2 font-bold">تهيئة النظام</h3>
          <p className="mb-4 text-sm leading-6 text-[var(--dim)]">
            بيانات الشركة والمالك والعنوان الوطني والأرصدة الافتتاحية محمية
            برمز تهيئة النظام (الافتراضي 1805 — غيّره بعد أول دخول).
          </p>
          <div className="flex max-w-md gap-2">
            <input
              {...FIELDS.verifySetupCode.code}
              className={inputCls}
              type="password"
              placeholder="رمز تهيئة النظام"
              aria-label="رمز تهيئة النظام"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              dir="ltr"
            />
            <Btn variant="gold" onClick={() => verify.mutate()} disabled={!code || verify.isPending}>
              فتح التهيئة
            </Btn>
          </div>
          {codeError && <div className="mt-3"><ErrorBox message={codeError} /></div>}
        </section>
      ) : (
        <section className="rounded-2xl border border-[var(--gold)] bg-[var(--surface)] p-5">
          <h3 className="mb-4 font-bold">تهيئة النظام — بيانات الشركة</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {textField("companyName", "اسم الشركة", FIELDS.updateSettings.companyName)}
            {textField("ownerName", "اسم المالك", FIELDS.updateSettings.ownerName)}
            {textField("ownerPhone", "جوال المالك", FIELDS.updateSettings.ownerPhone, true)}
            {textField("taxNumber", "الرقم الضريبي", FIELDS.updateSettings.taxNumber, true)}
            {textField("crNumber", "السجل التجاري", FIELDS.updateSettings.crNumber, true)}
            {textField("city", "المدينة", FIELDS.updateSettings.city)}
            {textField("district", "الحي", FIELDS.updateSettings.district)}
            {textField("street", "اسم الشارع", FIELDS.updateSettings.street)}
            {textField("building", "رقم المبنى", FIELDS.updateSettings.building, true)}
            {textField("postalCode", "الرمز البريدي", FIELDS.updateSettings.postalCode, true)}
            {textField("subNumber", "الرقم الفرعي", FIELDS.updateSettings.subNumber, true)}
            {textField("currency", "العملة", FIELDS.updateSettings.currency)}
            {textField("taxRate", "نسبة الضريبة %", FIELDS.updateSettings.taxRate, true)}
            {textField("openingBank", "رصيد البنك الافتتاحي", FIELDS.updateSettings.openingBank, true)}
            {textField("openingCash", "رصيد الخزنة الافتتاحي", FIELDS.updateSettings.openingCash, true)}
          </div>
          {saveMsg && <p className="mt-3 text-sm font-medium">{saveMsg}</p>}
          <div className="mt-4 flex gap-2">
            <Btn variant="gold" onClick={() => save.mutate()} disabled={save.isPending}>
              حفظ التهيئة
            </Btn>
            <Btn variant="ghost" onClick={() => setUnlocked(false)}>قفل</Btn>
          </div>

          <div className="mt-6 border-t border-[var(--border)] pt-4">
            <h4 className="mb-2 font-bold">تغيير رمز تهيئة النظام</h4>
            <div className="flex max-w-lg flex-wrap gap-2">
              <input {...FIELDS.changeSetupCode.currentCode} className={inputCls} type="password" placeholder="الرمز الحالي" aria-label="الرمز الحالي" value={currentCode} onChange={(e) => setCurrentCode(e.target.value)} dir="ltr" />
              <input {...FIELDS.changeSetupCode.newCode} className={inputCls} type="password" placeholder="الرمز الجديد (4 أرقام فأكثر)" aria-label="الرمز الجديد" value={newCode} onChange={(e) => setNewCode(e.target.value)} dir="ltr" />
              <Btn
                variant="soft"
                disabled={newCode.trim().length < 4 || !currentCode || changeCode.isPending}
                onClick={() => changeCode.mutate()}
              >
                تغيير الرمز
              </Btn>
            </div>
            {codeMsg && <p className="mt-2 text-sm">{codeMsg}</p>}
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <h3 className="mb-2 font-bold">النسخة الاحتياطية والاستعادة</h3>
        <p className="mb-4 text-sm text-[var(--dim)]">
          النسخة تشمل كل بيانات النظام عدا سجل الرقابة (يبقى محفوظًا عند
          الاستعادة). الاستعادة تتطلب رمز التهيئة وتستبدل البيانات الحالية.
        </p>
        <div className="flex flex-wrap gap-2">
          <Btn variant="soft" onClick={() => backup.mutate()} disabled={backup.isPending}>
            <Download size={15} /> تنزيل نسخة احتياطية (JSON)
          </Btn>
          <Btn
            variant="soft"
            disabled={!unlocked}
            onClick={() => restoreRef.current?.click()}
          >
            <Upload size={15} /> استعادة من ملف
          </Btn>
          <input
            ref={restoreRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            aria-label="ملف النسخة الاحتياطية"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                void f.text().then((t) => restore.mutate(t));
              }
              e.target.value = "";
            }}
          />
        </div>
        {!unlocked && (
          <p className="mt-2 text-xs text-[var(--dim)]">افتح تهيئة النظام بالرمز أولًا لتفعيل الاستعادة.</p>
        )}
        {restoreMsg && <p className="mt-3 text-sm font-medium">{restoreMsg}</p>}
      </section>

      <section className="rounded-2xl border border-red-300 bg-red-50 p-5 dark:bg-red-950">
        <h3 className="mb-2 font-bold text-red-800 dark:text-red-200">تصفير النظام</h3>
        <p className="mb-4 text-sm leading-6 text-red-700 dark:text-red-300">
          حذف نهائي لكل البيانات والحسابات من قاعدة البيانات المشتركة — من كل
          الأجهزة دفعة واحدة. تبقى بيانات الشركة ورمز التهيئة، ويعود الدخول
          إلى مدير النظام 1/1 فقط. لا يمكن التراجع.
        </p>
        <Btn variant="danger" onClick={() => { setResetOpen(true); setResetError(""); setResetCode(""); }}>
          تصفير النظام
        </Btn>
      </section>

      {resetOpen && (
        <Modal title="تأكيد تصفير النظام" onClose={() => setResetOpen(false)}>
          <p className="mb-4 leading-7">
            سيتم مسح جميع العملاء والمشاريع والعروض والحسابات والسجلات نهائيًا.
            أدخل رمز تهيئة النظام للتأكيد.
          </p>
          <Field label="رمز تهيئة النظام *">
            <input
              {...FIELDS.resetSystem.code}
              className={inputCls}
              type="password"
              value={resetCode}
              onChange={(e) => setResetCode(e.target.value)}
              dir="ltr"
            />
          </Field>
          {resetError && <div className="mt-3"><ErrorBox message={resetError} /></div>}
          <div className="mt-4 flex justify-end gap-2">
            <Btn variant="ghost" onClick={() => setResetOpen(false)}>إلغاء</Btn>
            <Btn variant="danger" disabled={!resetCode || reset.isPending} onClick={() => reset.mutate()}>
              تصفير نهائي
            </Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
