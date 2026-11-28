// النظام المدمج — بناء العميل للنشر على Vercel.
// سكربت خاص بهذا المشروع (وليس buildClient الخاص بالمساحة): نفس إعدادات
// Bun.build التي يستخدمها الـ SDK للمساحة، مع نسخ الناتج إلى جذر المشروع
// ليقدّمه Vercel كملفات ثابتة (index.html + assets/).
// يُشغَّل من جذر المشروع: bun run client/build.mjs
// (ماكرو actionFields يقرأ server/src/actions.ts نسبةً إلى مجلد العمل الحالي).
import { cp, readFile, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import tailwindPlugin from "bun-plugin-tailwind";

const ROOT = process.cwd();
const ENTRY = "./client/index.html";
const OUTDIR = "./client/dist";

if (typeof Bun === "undefined" || typeof Bun.build !== "function") {
  throw new Error("client/build.mjs must run under Bun");
}

await rm(OUTDIR, { force: true, recursive: true });

const result = await Bun.build({
  entrypoints: [ENTRY],
  outdir: OUTDIR,
  minify: true,
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    __HATCH_SPACE_PLATFORM_VERSION__: JSON.stringify(31),
  },
  naming: {
    asset: "assets/[name]-[hash].[ext]",
    chunk: "assets/[name]-[hash].[ext]",
    entry: "[name].[ext]",
  },
  plugins: [tailwindPlugin],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  throw new Error("client build failed; see logged diagnostics");
}

// إعادة إضافة بادئة ./assets/ لروابط الأصول المستوردة (كما في بناء الـ SDK).
const assetFiles = result.outputs
  .filter((output) => output.kind === "asset")
  .map((output) => basename(output.path));
for (const output of result.outputs) {
  if (!/\.(js|css|html)$/.test(output.path)) continue;
  let text = await output.text();
  let changed = false;
  for (const name of assetFiles) {
    const bare = `./${name}`;
    if (text.includes(bare)) {
      text = text.split(bare).join(`./assets/${name}`);
      changed = true;
    }
  }
  if (changed) await Bun.write(output.path, text);
}

// نسخ الناتج إلى جذر المشروع ليقدّمه Vercel كملفات ثابتة.
await rm(join(ROOT, "index.html"), { force: true });
await rm(join(ROOT, "assets"), { force: true, recursive: true });
await cp(join(OUTDIR, "index.html"), join(ROOT, "index.html"));
await cp(join(OUTDIR, "assets"), join(ROOT, "assets"), { recursive: true });
console.log("client built -> index.html + assets/");
