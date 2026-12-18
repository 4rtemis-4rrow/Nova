import { test, run, assert, fresh, delay, dom } from "./helper.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const { tokenize, minify } = await import("../src/build/tokens.js");
const { build } = await import("../src/build/bundler.js");
const here = path.dirname(fileURLToPath(import.meta.url));
const nova = path.resolve(here, "..");

const run1 = (code) => vm.runInNewContext(code, {});
const mk = (files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nova-build-"));
  for (const [f, c] of Object.entries(files)) { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); }
  return dir;
};

// Executes a built app inside the fake DOM, honouring dynamically injected <script> chunks.
async function runBuilt(result) {
  const scripts = [];
  const head = document.head;
  const origAppend = head.appendChild.bind(head);
  // chunks are loaded by injecting <script src>; emulate the browser fetching them from dist/assets
  head.appendChild = (node) => {
    const src = node.localName === "script" ? node.getAttribute("src") : null;
    if (src) {
      scripts.push(src);
      setTimeout(() => { vm.runInThisContext(fs.readFileSync(path.join(result.out, "assets", path.basename(src)), "utf8")); node.onload && node.onload(); }, 1);
    }
    return origAppend(node);
  };
  globalThis.self = globalThis;
  delete globalThis.__novaMods;
  vm.runInThisContext(fs.readFileSync(path.join(result.out, "assets", result.main), "utf8"));
  return { scripts };
}

// ----------------------------------------------------------- tokenizer
test("tokenizer: regex vs division, templates with nested ${}, strings with comment markers", () => {
  const src = 'const a = 4 / 2 / 1; const r = /ab+c\\/[/]/gi.test("x // y"); const t = `a${`b${1 / 2}`}c // not a comment`; // real comment\nx = a /* c */ / 2;';
  const toks = tokenize(src);
  assert.deepStrictEqual(toks.filter((t) => t.type === "regex").map((t) => t.value), ["/ab+c\\/[/]/gi"]);
  assert.strictEqual(toks.filter((t) => t.type === "tpl").length, 1);
  assert.strictEqual(toks.filter((t) => t.type === "comment").length, 2);
  assert.strictEqual(toks.map((t) => t.value).join(""), src, "lossless");
});

test("minify: preserves behaviour (ASI, +/- spacing, regex after return, keyword spacing)", () => {
  const src = `
    // comment
    function f(a, b) {
      /* block */
      let x = a + +b;
      let y = a - -b;
      const re = /[/]\\d+/;
      if (a) return /x/.test("x")
      return x + y + (re.test("1") ? 1 : 0)
    }
    var s = "a // b", t = \`q \${1 + 2}\`
    var z = typeof f
    f(2, 3) + s.length + t.length + (z === "function" ? 100 : 0)
  `;
  const min = minify(src);
  assert.ok(min.length < src.length * 0.7, `${min.length} vs ${src.length}`);
  assert.strictEqual(run1(min), run1(src));
  assert.ok(!min.includes("comment"));
});

// -------------------------------------------------------------- bundler
const projectFiles = () => ({
  "index.html": `<!doctype html><html><head><script type="importmap">{"imports":{"nova":"/__nova/index.js"}}</script></head><body><div id="app"></div><script type="module" src="/app.js"></script><script>new EventSource("/__nova_reload").onmessage=()=>location.reload()</script></body></html>`,
  "app.js": `
import { render, Text, Column, Show, createSignal, lazy } from "nova";
import greet, { PI, double as dbl, version } from "./util.js";
import * as everything from "./reexports.js";
import data from "./data.json";
import cjs from "cjs-dep";
import { esmThing } from "esm-dep";
import { helper } from "esm-dep/sub";
const Page = lazy(() => import("./page.js"));
const [shown, setShown] = createSignal(false);
window.__setShown = setShown;
render(() => Column({ children: [
  Text({ text: greet("Ada") + "|" + PI + "|" + dbl(4) + "|" + version + "|" + everything.a + everything.b + "|" + data.name + "|" + cjs(2) + "|" + esmThing + helper + "|" + process.env.NODE_ENV }),
  Show({ when: shown, children: () => Page({ n: 7 }) }),
]}), document.getElementById("app"));
`,
  "util.js": `
export const PI = 3, version = "v1"
export function double(n) { return n * 2 }
const hidden = 5;
export { hidden as shown };
export default function greet(name) { return \`hello \${name}\` }
`,
  "reexports.js": `export * from "./a.js"; export { b } from "./b.js";`,
  "a.js": `export const a = "A";`,
  "b.js": `export const b = "B";`,
  "data.json": `{ "name": "json" }`,
  "page.js": `import { Text } from "nova"; import { shared } from "./shared.js"; export default (p) => Text({ text: "page" + p.n + shared });`,
  "shared.js": `export const shared = "!";`,
  "node_modules/cjs-dep/package.json": `{"name":"cjs-dep","main":"lib.js"}`,
  "node_modules/cjs-dep/lib.js": `const mult = require("./mult"); module.exports = function (n) { return mult(n, 10); };`,
  "node_modules/cjs-dep/mult.js": `exports = module.exports = function (a, b) { return a * b; };`,
  "node_modules/esm-dep/package.json": `{"name":"esm-dep","type":"module","exports":{".":{"import":"./index.js","default":"./index.js"},"./sub":"./sub.js"}}`,
  "node_modules/esm-dep/index.js": `export const esmThing = "esm";`,
  "node_modules/esm-dep/sub.js": `export const helper = "+sub";`,
  "public/robots.txt": "User-agent: *",
});

test("build: bundles ESM + CJS + JSON + exports maps, splits dynamic imports, runs correctly", async () => {
  const dir = mk(projectFiles());
  const logs = [];
  const res = build({ root: dir, out: "dist", log: (l) => logs.push(l) });
  assert.ok(res.chunks.length >= 1, "page.js became a chunk");
  const html = fs.readFileSync(path.join(dir, "dist/index.html"), "utf8");
  assert.ok(html.includes(`assets/${res.main}`));
  assert.ok(!html.includes("importmap") && !html.includes("EventSource"), "dev-only tags removed");
  assert.ok(fs.existsSync(path.join(dir, "dist/404.html")));
  assert.strictEqual(fs.readFileSync(path.join(dir, "dist/robots.txt"), "utf8"), "User-agent: *");
  const main = fs.readFileSync(path.join(dir, "dist/assets", res.main), "utf8");
  assert.ok(!main.includes("page" + 7) && !main.includes("shared"), "chunk code is not in main");

  fresh();
  document.body.querySelector("#app").textContent = "";
  const { scripts } = await runBuilt(res);
  const text = document.getElementById("app").textContent;
  assert.strictEqual(text, "hello Ada|3|8|v1|AB|json|20|esm+sub|production");
  window.__setShown(true);
  await delay(30);
  assert.ok(document.getElementById("app").textContent.endsWith("page7!"), document.getElementById("app").textContent);
  assert.ok(scripts.some((s) => s.startsWith("chunk-")), "chunk loaded on demand");
});

test("build: --no-minify keeps readable output; minified is smaller", () => {
  const dir = mk(projectFiles());
  const a = build({ root: dir, out: "min", log() {} });
  const b = build({ root: dir, out: "raw", minify: false, log() {} });
  assert.ok(a.bytes < b.bytes * 0.8, `${a.bytes} vs ${b.bytes}`);
});

test("build: errors name the importing file; URL imports rejected; missing entry", () => {
  const dir = mk({ "app.js": `import x from "./nope.js"; console.log(x)` });
  assert.throws(() => build({ root: dir, log() {} }), /Cannot resolve "\.\/nope\.js" imported from app\.js/);
  const dir2 = mk({ "app.js": `import x from "https://cdn.example/x.js";` });
  assert.throws(() => build({ root: dir2, log() {} }), /URL import/);
  assert.throws(() => build({ root: mk({ "x.txt": "" }), log() {} }), /No entry file/);
});

test("build: generates index.html when missing, honours --base", () => {
  const dir = mk({ "app.js": `import { render, Text } from "nova"; render(() => Text({ text: "x" }), document.getElementById("app"));` });
  const res = build({ root: dir, base: "/sub/", log() {} });
  const html = fs.readFileSync(path.join(dir, "dist/index.html"), "utf8");
  assert.ok(html.includes(`src="/sub/assets/${res.main}"`));
  assert.ok(html.includes('id="app"'));
});

test("build: string/template/regex content that looks like import/export is untouched", async () => {
  const dir = mk({ "app.js": `
    const s = "import x from 'y'"; const t = \`export default 1\`; const r = /import\\s+z/;
    // import fake from "nowhere";
    window.__out = s + "|" + t + "|" + r.source;
  `});
  const res = build({ root: dir, log() {} });
  await runBuilt(res);
  assert.strictEqual(window.__out, "import x from 'y'|export default 1|import\\s+z");
});

test("build: the router example app builds, runs, and navigates from the bundle", async () => {
  const res = build({ root: path.join(nova, "examples/router-app"), out: path.join(os.tmpdir(), "nova-router-dist"), log() {} });
  fresh();
  window.history.replaceState(null, "", "/todos");
  await runBuilt(res);
  const app = document.getElementById("app");
  assert.ok(app.textContent.includes("Todos") && app.textContent.includes("Read the docs"), app.textContent.slice(0, 200));
  document.querySelector('a[href="/users"]').dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  assert.ok(app.textContent.includes("ada"));
  assert.ok(res.bytes < 200 * 1024, `bundle is ${res.bytes} bytes`);
});

test("minified Nova source still parses as ES modules (every file)", async () => {
  const { spawnSync } = await import("node:child_process");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nova-min-"));
  const dir = path.join(nova, "src");
  const files = [];
  for (const sub of ["", "build", "testing"]) for (const f of fs.readdirSync(path.join(dir, sub)).filter((f) => f.endsWith(".js"))) files.push(path.join(dir, sub, f));
  for (const f of files) {
    const out = path.join(tmp, path.basename(f).replace(/\.js$/, ".mjs"));
    fs.writeFileSync(out, minify(fs.readFileSync(f, "utf8")));
    const r = spawnSync(process.execPath, ["--check", out], { encoding: "utf8" });
    assert.strictEqual(r.status, 0, `${path.basename(f)}: ${r.stderr.slice(0, 300)}`);
  }
});

await run("Build tool");
