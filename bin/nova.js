#!/usr/bin/env node
// Nova's tiny dev server. Zero dependencies (node:http only).
//
//   nova dev [dir] [--port 3000] [--entry app.js] [--no-reload]
//
// - serves `dir` (default: current directory) as static files
// - serves a generated index.html when the folder has none (so you only
//   write JS): an import map makes `import ... from "nova"` work
// - falls back to index.html for unknown paths (client-side routing)
// - live reload through Server-Sent Events when a file changes

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(here, "../src");

const args = process.argv.slice(2);
const cmd = args[0];
if (cmd !== "dev" && cmd !== "build") {
  console.log("Usage:\n  nova dev   [dir] [--port 3000] [--entry app.js] [--no-reload]\n  nova build [dir] [--out dist] [--base /] [--entry app.js] [--no-minify] [--no-404]");
  process.exit(cmd ? 1 : 0);
}
const flag = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const positional = args.slice(1).filter((a, i, all) => !a.startsWith("--") && !(all[i - 1] || "").startsWith("--") );
const root = path.resolve(positional[0] || ".");
const port = Number(flag("port", process.env.PORT || 3000));
const entry = flag("entry", "app.js");
const reload = !args.includes("--no-reload");

if (cmd === "build") {
  const { build } = await import("../src/build/bundler.js");
  try {
    build({ root, out: flag("out", "dist"), base: flag("base", "/"), entry: args.includes("--entry") ? flag("entry") : undefined, minify: !args.includes("--no-minify"), spaFallback: !args.includes("--no-404") });
  } catch (e) {
    console.error(`nova build failed: ${e.message}`);
    process.exit(1);
  }
  process.exit(0);
}

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8", ".map": "application/json", ".wasm": "application/wasm",
};

const reloadScript = reload ? `<script>new EventSource("/__nova_reload").onmessage=()=>location.reload()</script>` : "";
const importMap = `<script type="importmap">{"imports":{"nova":"/__nova/index.js","nova/router":"/__nova/router.js","nova/store":"/__nova/store.js"}}</script>`;
const generatedIndex = () => `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nova app</title>${importMap}</head>
<body style="margin:0"><div id="app"></div><script type="module" src="/${entry}"></script>${reloadScript}</body></html>`;

function injectDev(html) {
  let out = html;
  if (!/type=["']importmap["']/.test(out)) out = out.replace(/<head([^>]*)>/i, (m) => `${m}${importMap}`);
  return reload ? out.replace(/<\/body>/i, `${reloadScript}</body>`) : out;
}

const clients = new Set();
let timer = null;
function watch(dir) {
  try {
    fs.watch(dir, { recursive: true }, () => {
      clearTimeout(timer);
      timer = setTimeout(() => { for (const c of clients) c.write("data: reload\n\n"); }, 50);
    });
  } catch { /* recursive watch is unavailable on some platforms; live reload is best-effort */ }
}
if (reload) { watch(root); watch(srcDir); }

const safeJoin = (base, rel) => {
  const p = path.normalize(path.join(base, decodeURIComponent(rel)));
  return p.startsWith(base) ? p : null;
};

function sendFile(res, file) {
  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext] || "application/octet-stream";
  if (ext === ".html") {
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
    res.end(injectDev(fs.readFileSync(file, "utf8")));
    return;
  }
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
  fs.createReadStream(file).pipe(res);
}

http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const pathname = url.pathname;

  if (pathname === "/__nova_reload") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    res.write("\n");
    clients.add(res);
    req.on("close", () => clients.delete(res));
    return;
  }

  if (pathname.startsWith("/__nova/")) {
    const file = safeJoin(srcDir, pathname.slice("/__nova/".length));
    if (file && fs.existsSync(file) && fs.statSync(file).isFile()) return sendFile(res, file);
    res.writeHead(404); return res.end("Not found");
  }

  let file = safeJoin(root, pathname === "/" ? "index.html" : pathname);
  if (file && fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (file && fs.existsSync(file) && fs.statSync(file).isFile()) return sendFile(res, file);

  // Unknown path: asset-looking requests 404, everything else is an app route.
  if (path.extname(pathname)) { res.writeHead(404); return res.end("Not found"); }
  const index = path.join(root, "index.html");
  res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "no-store" });
  res.end(fs.existsSync(index) ? injectDev(fs.readFileSync(index, "utf8")) : generatedIndex());
}).listen(port, () => {
  console.log(`Nova dev server: http://localhost:${port}  (serving ${root})`);
});
