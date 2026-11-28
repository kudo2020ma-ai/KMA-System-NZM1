// النظام المدمج — فحص الصحة: GET /api/health
const lib = require("./_lib");
const { sql } = require("@vercel/postgres");

module.exports = async (req, res) => {
  if (lib.setCors(req, res)) return;
  if (req.method !== "GET") return lib.sendJson(res, 405, { error: "Method not allowed" });
  const out = { ok: true, system: "mrg", time: new Date().toISOString() };
  try {
    const { rows } = await sql`SELECT 1 AS one`;
    out.db = rows.length === 1 ? "postgres" : "unknown";
    const tables = await sql`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name LIKE 'mrg_%'`;
    out.mrg_tables = tables.rows[0].n;
  } catch (e) {
    out.ok = false;
    out.db = "error";
    out.error = String(e && e.message ? e.message : e);
  }
  return lib.sendJson(res, out.ok ? 200 : 500, out);
};
