// Runs every test file in a fresh process; fails if any file fails.
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const files = readdirSync(dir).filter((f) => f.endsWith(".mjs") && !["run.mjs", "helper.mjs", "dom-shim.mjs"].includes(f)).sort();
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(dir, f)], { encoding: "utf8" });
  const out = (r.stdout || "") + (r.stderr || "");
  const bad = r.status !== 0 || /\bFAIL:/.test(out);
  const summary = out.split("\n").filter((l) => /passed|All .* passed/.test(l)).pop() || "";
  console.log(`${bad ? "✗" : "✓"} ${f.padEnd(22)} ${summary.trim()}`);
  if (bad) { failed++; console.log(out.split("\n").filter((l) => /FAIL|Error/.test(l) || l.startsWith("    ")).slice(0, 20).join("\n")); }
}
console.log(failed ? `\n${failed} file(s) failed` : "\nAll test files passed");
process.exit(failed ? 1 : 0);
