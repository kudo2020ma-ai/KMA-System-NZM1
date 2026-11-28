import type { Actions } from "../../server/src/actions";
import { createActionClient } from "@hatch/space-sdk/client";

// نظام 1 على Vercel: الأكشنات على /api/actions مع JWT في Authorization.
// - التوكن يُخزَّن في localStorage عند نجاح login ويُمسح عند 401 أو تسجيل الخروج.
// - login نفسه يعيد 200 مع {ok:false} عند فشل البيانات، فلا يطلق إعادة التحميل.
export const TOKEN_KEY = "nzm1-token";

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
        localStorage.removeItem("nzm1-user");
      } catch {
        // تجاهل
      }
      location.reload();
    }
    return res;
  });
}

export const api = createActionClient<typeof Actions>({
  endpoint: "/api/actions",
  fetch: authFetch as typeof fetch,
});

export type { ApiRequest, ApiResponse } from "@hatch/space-sdk/client";
