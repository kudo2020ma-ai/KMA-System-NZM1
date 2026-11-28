// النظام المدمج — خادم اختبار محلي يحاكي Vercel.
// يقدّم الملفات الثابتة من الجذر ويوجّه /api/* إلى معالجات api/*.js.
// للاختبار فقط — لا يُنشر.
// الاستخدام: node local-server.js  (المنفذ: MRG_TEST_PORT أو 8932)
// أو: const { createServer } = require("./local-server"); (لاختبار داخل العملية)
const http = require("http");
const fs = require("fs");
const path = require("path");
const actionsHandler = require("./api/actions");
const healthHandler = require("./api/health");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};

function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/api/actions") return actionsHandler(req, res);
      if (url.pathname === "/api/health") return healthHandler(req, res);
      const file = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.replace(/^\//, ""));
      const full = path.join(__dirname, file);
      if (!full.startsWith(__dirname) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.statusCode = 404;
        res.end("not found");
        return;
      }
      res.setHeader("Content-Type", MIME[path.extname(full)] || "application/octet-stream");
      fs.createReadStream(full).pipe(res);
    } catch (e) {
      res.statusCode = 500;
      res.end("server error");
    }
  });
}

if (require.main === module) {
  const PORT = Number(process.env.MRG_TEST_PORT || 8932);
  createServer().listen(PORT, "127.0.0.1", () => {
    console.log(`mrg local test server on http://127.0.0.1:${PORT}`);
  });
}

module.exports = { createServer };
