// النظام المدمج — تجميع الأكشنات للـ API بلا خادم.
// يحوّل server/src/actions.ts (TypeScript + Drizzle) إلى api/mrg-actions.js
// (CommonJS يعمل على Node في Vercel). الحزم الخارجية تبقى require في وقت التشغيل
// وتُثبَّت من package.json الجذري: drizzle-orm, zod, @vercel/postgres.
// يُشغَّل من جذر المشروع: bun run server/build.mjs
if (typeof Bun === "undefined" || typeof Bun.build !== "function") {
  throw new Error("server/build.mjs must run under Bun");
}
const result = await Bun.build({
  entrypoints: ["./server/src/actions.ts"],
  outdir: "./api",
  target: "node",
  format: "cjs",
  naming: "mrg-actions.js",
  external: ["drizzle-orm", "drizzle-orm/pg-core", "drizzle-orm/vercel-postgres", "zod", "@vercel/postgres"],
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  throw new Error("server build failed; see logged diagnostics");
}
console.log("server compiled -> api/mrg-actions.js");
