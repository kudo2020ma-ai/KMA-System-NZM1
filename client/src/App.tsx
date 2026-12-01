import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { setFailureNoticeText } from "@hatch/space-sdk/client";
import {
Bell,
Briefcase,
CalendarCheck,
ClipboardList,
ContactRound,
Eye,
EyeOff,
FileCheck2,
FileSignature,
FileText,
FolderKanban,
Handshake,
Landmark,
LayoutDashboard,
LogOut,
Menu,
Package,
PackageCheck,
RotateCcw,
ScrollText,
Settings as SettingsIcon,
ShieldCheck,
Users as UsersIcon,
Wallet,
X,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import {
APP_VERSION,
DeniedCtx,
PERMISSION_DENIED_BADGE,
PERMISSION_LABELS,
ROLE_LABELS,
errMsg,
useDeniedState,
type ScreenKey,
type Session,
} from "./lib";
import { ErrorBox, PrintHost, SessionCtx, inputCls } from "./ui";
import { Clients, Dashboard, MyTasks, Projects, Reps } from "./screens/Core";
import { Approval, Quotations } from "./screens/Quotes";
import { Contracts, Disbursement, Returns } from "./screens/Ops";
import { Visits } from "./screens/Visits";
import { Accounts, FinanceApproval, Reports } from "./screens/Finance";
import { Audit, HR, Items, Notifications, Settings, Users } from "./screens/Admin";

const FIELDS = actionFields<typeof Actions>();

setFailureNoticeText((error) => {
  const msg = error instanceof Error ? error.message : "";
  if (/[\u0600-\u06FF]/.test(msg)) return msg;
  return "حدث خطأ — تحقق من الاتصال بالخادم وحاول مرة أخرى";
});

const TOKEN_KEY = "mshry-projects-token";

const NAV: { key: ScreenKey; icon: React.ReactNode }[] = [
  { key: "dashboard", icon: <LayoutDashboard size={19} /> },
  { key: "projects", icon: <FolderKanban size={19} /> },
  { key: "clients", icon: <ContactRound size={19} /> },
  { key: "reps", icon: <Handshake size={19} /> },
  { key: "my_tasks", icon: <ClipboardList size={19} /> },
  { key: "quotations", icon: <FileText size={19} /> },
  { key: "approval", icon: <FileCheck2 size={19} /> },
  { key: "disbursement", icon: <PackageCheck size={19} /> },
  { key: "returns", icon: <RotateCcw size={19} /> },
  { key: "contracts", icon: <FileSignature size={19} /> },
  { key: "visits", icon: <CalendarCheck size={19} /> },
  { key: "finance_approval", icon: <Wallet size={19} /> },
  { key: "accounts", icon: <Landmark size={19} /> },
  { key: "reports", icon: <ScrollText size={19} /> },
  { key: "items", icon: <Package size={19} /> },
  { key: "users", icon: <UsersIcon size={19} /> },
  { key: "hr", icon: <Briefcase size={19} /> },
  { key: "audit", icon: <ShieldCheck size={19} /> },
  { key: "notifications", icon: <Bell size={19} /> },
  { key: "settings", icon: <SettingsIcon size={19} /> },
];

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      setRestoring(false);
      return;
    }
    api
      .me({ token })
      .then((r) => {
        setSession({ token, user: r.user });
      })
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY);
      })
      .finally(() => setRestoring(false));
  }, []);

  const endSession = (msg = "") => {
    localStorage.removeItem(TOKEN_KEY);
    setSession(null);
    setNotice(msg);
  };

  return (
    <PrintHost>
      {restoring ? (
        <div className="flex min-h-screen items-center justify-center bg-[var(--navy)] text-white">
          جارٍ الاتصال بالخادم…
        </div>
      ) : session ? (
        <SessionCtx.Provider value={session}>
          <Shell session={session} setSession={setSession} onEnd={endSession} />
        </SessionCtx.Provider>
      ) : (
        <Login
          notice={notice}
          onLogin={(s) => {
            localStorage.setItem(TOKEN_KEY, s.token);
            setSession(s);
            setNotice("");
          }}
        />
      )}
    </PrintHost>
  );
}

// ================================================================ login
function Login({
  onLogin,
  notice,
}: {
  onLogin: (s: Session) => void;
  notice: string;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!username.trim() || !password) {
      setError("أدخل اسم المستخدم وكلمة المرور");
      return;
    }
    setBusy(true);
    try {
      const r = await api.login({ username: username.trim(), password });
      onLogin({ token: r.token, user: r.user });
    } catch (err) {
      const msg = errMsg(err);
      setError(
        /[\u0600-\u06FF]/.test(msg)
          ? msg
          : "تعذّر الاتصال بالخادم — تحقق من الإنترنت وحاول مرة أخرى. لا تُحفظ أي بيانات محليًا خارج الخادم.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--navy)] p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center text-white">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--gold)] text-[#0b2447]">
            <FolderKanban size={34} />
          </div>
          <h1 className="text-2xl font-bold">نظام إدارة المشاريع</h1>
          <p className="mt-1 text-slate-300">شركة بصمة المشاعر المتطورة</p>
        </div>
        <form
          onSubmit={submit}
          className="space-y-4 rounded-2xl bg-[var(--surface)] p-6 shadow-2xl"
        >
          {notice && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              {notice}
            </div>
          )}
          <div>
            <label className="mb-1 block text-sm font-medium" htmlFor="login-username">
              اسم المستخدم
            </label>
            <input
              id="login-username"
              {...FIELDS.login.username}
              className={inputCls}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              dir="ltr"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium" htmlFor="login-password">
              كلمة المرور
            </label>
            <div className="relative">
              <input
                id="login-password"
                {...FIELDS.login.password}
                className={`${inputCls} pl-11`}
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                dir="ltr"
              />
              <button
                type="button"
                aria-label={showPw ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                className="absolute left-2 top-1/2 -translate-y-1/2 p-1 text-[var(--dim)]"
                onClick={() => setShowPw((v) => !v)}
              >
                {showPw ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
          </div>
          {error && <ErrorBox message={error} />}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[var(--gold)] py-2.5 text-base font-bold text-[#0b2447] transition hover:brightness-110 disabled:opacity-60"
          >
            {busy ? "جارٍ التحقق من الخادم…" : "تسجيل الدخول"}
          </button>
          <p className="text-center text-xs leading-5 text-[var(--dim)]">
            الدخول من أي جهاز بنفس اسم المستخدم وكلمة المرور — كل البيانات في
            قاعدة بيانات مشتركة واحدة على الخادم.
          </p>
        </form>
      </div>
    </div>
  );
}

// ================================================================ shell
function Shell({
  session,
  setSession,
  onEnd,
}: {
  session: Session;
  setSession: (s: Session) => void;
  onEnd: (msg?: string) => void;
}) {
  const { user } = session;
  const qc = useQueryClient();
  const allowed = useMemo(
    () =>
      NAV.filter(
        (n) => user.role === "admin" || user.permissions.includes(n.key),
      ),
    [user],
  );
  const [screen, setScreen] = useState<ScreenKey>(
    (allowed[0]?.key ?? "notifications") as ScreenKey,
  );
  const [drawer, setDrawer] = useState(false);
  const deniedState = useDeniedState();

  // Keep the session honest: re-validate periodically; a revoked session
  // (user edited / deactivated) ends immediately with a clear message.
  const meQ = useQuery({
    queryKey: ["me", session.token],
    queryFn: () => api.me({ token: session.token }),
    // إصلاح حلقة التحديث: لا يعمل هذا الاستعلام إلا بعد تسجيل الدخول
    // (Shell لا يُعرض أصلًا إلا بجلسة قائمة — وهذا القيد صريح احتياطًا).
    enabled: !!session.token,
    refetchInterval: 45000,
    retry: false,
  });
  useEffect(() => {
    if (meQ.data) {
      setSession({ token: session.token, user: meQ.data.user });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meQ.data]);
  useEffect(() => {
    if (meQ.isError && errMsg(meQ.error).includes("انتهت الجلسة")) {
      onEnd("انتهت الجلسة — قد يكون حسابك عُدّل أو أُوقف من مدير النظام. سجّل الدخول من جديد.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meQ.isError]);

  const settingsQ = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.getSettings({ token: session.token }),
    // إصلاح حلقة التحديث: لا يعمل إلا بعد تسجيل الدخول (enabled: !!session).
    enabled: !!session.token,
  });

  const unread = meQ.data?.unread ?? 0;

  const logout = async () => {
    try {
      await api.logout({ token: session.token });
    } catch {
      /* الجلسة منتهية أصلًا */
    }
    void qc.clear();
    onEnd();
  };

  const go = (s: ScreenKey) => {
    setScreen(s);
    setDrawer(false);
    deniedState.clear();
  };

  const navList = (onNavigate: () => void) => (
    <nav className="space-y-1">
      {allowed.map((n) => (
        <button
          key={n.key}
          type="button"
          onClick={() => {
            go(n.key);
            onNavigate();
          }}
          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-right text-sm font-medium transition ${
            screen === n.key
              ? "bg-[var(--gold)] font-bold text-[#0b2447]"
              : "text-slate-200 hover:bg-[var(--navy-2)]"
          }`}
        >
          {n.icon}
          <span className="flex-1">{PERMISSION_LABELS[n.key]}</span>
          {n.key === "notifications" && unread > 0 && (
            <span className="rounded-full bg-red-500 px-2 py-0.5 text-xs font-bold text-white">
              {unread}
            </span>
          )}
        </button>
      ))}
    </nav>
  );

  return (
    <DeniedCtx.Provider value={deniedState}>
    <div className="flex min-h-screen">
      {/* desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-[var(--navy)] p-4 lg:flex">
        <div className="mb-1 px-1 text-lg font-bold text-white">
          {settingsQ.data?.companyName ?? "شركة بصمة المشاعر المتطورة"}
        </div>
        <div className="mb-5 border-b border-[var(--gold)] px-1 pb-3 text-xs text-slate-300">
          نظام إدارة المشاريع
        </div>
        <div className="flex-1 overflow-auto">{navList(() => {})}</div>
        <div className="mt-4 border-t border-white/15 pt-3">
          <div className="px-1 text-sm font-bold text-white">{user.fullName}</div>
          <div className="px-1 text-xs text-slate-300">
            {ROLE_LABELS[user.role] ?? user.role} — <span dir="ltr">{user.username}</span>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-3 flex w-full items-center gap-2 rounded-lg bg-white/10 px-3 py-2.5 text-sm font-medium text-white hover:bg-white/20"
          >
            <LogOut size={17} /> تسجيل الخروج
          </button>
          <div className="mt-3 px-1 text-[11px] text-slate-400">الإصدار {APP_VERSION}</div>
        </div>
      </aside>

      {/* mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setDrawer(false)} />
          <aside className="relative flex w-72 flex-col bg-[var(--navy)] p-4">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-bold text-white">
                {settingsQ.data?.companyName ?? "بصمة المشاعر"}
              </span>
              <button
                type="button"
                aria-label="إغلاق القائمة"
                className="p-1 text-white"
                onClick={() => setDrawer(false)}
              >
                <X size={22} />
              </button>
            </div>
            <div className="flex-1 overflow-auto">{navList(() => setDrawer(false))}</div>
            <div className="mt-4 border-t border-white/15 pt-3">
              <div className="text-sm font-bold text-white">{user.fullName}</div>
              <div className="text-xs text-slate-300">
                {ROLE_LABELS[user.role] ?? user.role}
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                className="mt-3 flex w-full items-center gap-2 rounded-lg bg-white/10 px-3 py-2.5 text-sm font-medium text-white"
              >
                <LogOut size={17} /> تسجيل الخروج
              </button>
              <div className="mt-3 text-[11px] text-slate-400">الإصدار {APP_VERSION}</div>
            </div>
          </aside>
        </div>
      )}

      {/* main */}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b-2 border-[var(--gold)] bg-[var(--navy)] px-4 py-3 text-white lg:hidden">
          <button
            type="button"
            aria-label="فتح القائمة"
            className="p-1"
            onClick={() => setDrawer(true)}
          >
            <Menu size={24} />
          </button>
          <div className="flex-1">
            <div className="font-bold leading-5">
              {PERMISSION_LABELS[screen] ?? "نظام إدارة المشاريع"}
            </div>
            <div className="text-xs text-slate-300">
              {user.fullName} — {ROLE_LABELS[user.role] ?? user.role}
            </div>
          </div>
          {unread > 0 && (
            <button
              type="button"
              aria-label="الإشعارات"
              className="relative p-1"
              onClick={() => go("notifications")}
            >
              <Bell size={22} />
              <span className="absolute -left-1 -top-1 rounded-full bg-red-500 px-1.5 text-[11px] font-bold">
                {unread}
              </span>
            </button>
          )}
        </header>
        <header className="sticky top-0 z-30 hidden items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-6 py-3 lg:flex">
          <h1 className="text-xl font-bold">{PERMISSION_LABELS[screen]}</h1>
          {deniedState.denied ? (
            <span className="rounded-lg bg-[var(--gold)] px-3 py-1.5 text-sm font-bold text-[#0b2447]">
              {PERMISSION_DENIED_BADGE}
            </span>
          ) : (
            <span className="text-sm text-[var(--dim)]">
              قاعدة بيانات مشتركة — تُحفظ كل عملية في الخادم فورًا
            </span>
          )}
        </header>
        {deniedState.denied && (
          <div className="bg-[var(--gold)] px-4 py-2 text-sm font-bold text-[#0b2447] lg:hidden">
            {PERMISSION_DENIED_BADGE}
          </div>
        )}
        <main className="w-full p-4 sm:p-6">
          {screen === "dashboard" && <Dashboard go={go} />}
          {screen === "projects" && <Projects go={go} />}
          {screen === "clients" && <Clients />}
          {screen === "reps" && <Reps />}
          {screen === "my_tasks" && <MyTasks />}
          {screen === "quotations" && <Quotations />}
          {screen === "approval" && <Approval />}
          {screen === "disbursement" && <Disbursement />}
          {screen === "returns" && <Returns />}
          {screen === "contracts" && <Contracts />}
          {screen === "visits" && <Visits go={go} />}
          {screen === "finance_approval" && <FinanceApproval />}
          {screen === "accounts" && <Accounts />}
          {screen === "reports" && <Reports />}
          {screen === "items" && <Items />}
          {screen === "users" && <Users />}
          {screen === "hr" && <HR />}
          {screen === "audit" && <Audit />}
          {screen === "notifications" && <Notifications />}
          {screen === "settings" && <Settings onSessionEnd={() => onEnd()} />}
        </main>
      </div>
    </div>
    </DeniedCtx.Provider>
  );
}
