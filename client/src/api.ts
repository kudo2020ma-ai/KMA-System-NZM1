// Typed RPC client. Types come straight from `server/src/actions.ts` — no
// codegen. `createActionClient` returns a proxy that POSTs `{action, args}`
// to `/api/actions` and returns the typed response.
//
// `import type { Actions }` is type-only by design: the client bundle never
// pulls in any server runtime. With `verbatimModuleSyntax: true`, dropping
// `type` is a compile error.

import type { Actions } from "../../server/src/actions";
import { createActionClient } from "@hatch/space-sdk/client";

// النظام المدمج على Vercel: الأكشنات على /api/actions مع JWT في Authorization.
// - التوكن يُخزَّن في localStorage عند نجاح login ويُمسح عند 401 أو تسجيل الخروج.
// - دخول خاطئ يرفضه الخادم برسالة خطأ (بلا 401)، فلا يطلق إعادة التحميل.
// - مفتاح التخزين نفسه المستخدم في App.tsx (mshry-projects-token).
export const TOKEN_KEY = "mshry-projects-token";

function authFetch(input: any, init?: any): Promise<Response> {
  let token: string | null = null;
  try {
    token = localStorage.getItem(TOKEN_KEY);
  } catch {
    token = null;
  }
  const headers: Record<string, string> = { ...(init?.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(input, { ...init, headers }).then((res) => {
    if (res.status === 401) {
      try {
        localStorage.removeItem(TOKEN_KEY);
      } catch {
        // تجاهل
      }
      // أعد التحميل فقط إن كانت هناك جلسة قائمة انتهت (توكن موجود عند الطلب)؛
      // أما بلا توكن (صفحة الدخول) فلا إعادة تحميل إطلاقًا — وإلا دخلت الصفحة
      // في حلقة تحديث لا تنتهي: تحميل ← 401 ← تحديث ← تحميل…
      if (token) location.reload();
    }
    return res;
  });
}

export const api = createActionClient<typeof Actions>({
  endpoint: "/api/actions",
  fetch: authFetch as typeof fetch,
});

export type { ApiRequest, ApiResponse } from "@hatch/space-sdk/client";
