// بديل محلي خفيف لـ defineAction من @hatch/space-sdk.
// في المساحة يأتي defineAction من الحزمة؛ هنا لا نحتاج إلا أن يمرّر التعريف
// كما هو (request/response/handler) حتى يستخدمه العميل والماكرو.
// يُستخدم فقط داخل server/src/actions.ts.
import type { z } from "zod";

export interface Ctx {
  db: import("drizzle-orm/vercel-postgres").VercelPgDatabase<typeof import("./schema")>;
  user: { id: number; username: string; name: string; role: string } | null;
  invalidateQueries: () => void;
}

export interface ActionDefinition<Req extends z.ZodType = z.ZodType, Res extends z.ZodType = z.ZodType> {
  request: Req;
  response: Res;
  handler: (ctx: Ctx, args: z.infer<Req>) => Promise<z.infer<Res>>;
  description?: string;
  privileged?: unknown;
}

export function defineAction<Req extends z.ZodType, Res extends z.ZodType>(spec: {
  request: Req;
  response: Res;
  handler: (ctx: Ctx, args: z.infer<Req>) => Promise<z.infer<Res>>;
  description?: string;
  privileged?: unknown;
}): ActionDefinition<Req, Res> {
  return spec;
}
