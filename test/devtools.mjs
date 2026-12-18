import { test, run, assert, fresh, click, delay, dom } from "./helper.mjs";
const N = await import("../src/index.js");
const { render, devtools, inspectApp, getStats, resetStats, createEffect, createMemo, createSignal, createRouter, Router, Column, Text, For, Show } = N;

test("stats count effect and memo runs and flushes", () => {
  resetStats();
  const [a, setA] = createSignal(0);
  const m = createMemo(() => a() * 2);
  createEffect(() => m());
  const before = getStats();
  setA(1);
  const after = getStats();
  assert.strictEqual(after.effectRuns - before.effectRuns, 1);
  assert.strictEqual(after.memoRuns - before.memoRuns, 1);
  assert.ok(after.flushes > before.flushes);
});

test("inspectApp lists mounted apps as an owner tree with names and run counts", () => {
  const app = fresh();
  const [n, setN] = createSignal(0);
  const r = render(() => Column({ children: [Text({ text: () => n() }), For({ each: [1, 2], children: (x) => Text({ text: String(x) }) })] }), app);
  const snap = inspectApp();
  assert.ok(snap.roots.length >= 1);
  const flat = JSON.stringify(snap.roots);
  assert.ok(flat.includes('"kind":"effect"'));
  r.unmount();
  assert.ok(inspectApp().roots.length < snap.roots.length);
});

test("named effects/memos show up by name", () => {
  const app = fresh();
  render(() => { createEffect(() => {}, undefined, { name: "my-effect" }); createMemo(() => 1, undefined, { name: "my-memo" }); return Text({ text: "x" }); }, app);
  const s = JSON.stringify(inspectApp().roots);
  assert.ok(s.includes("my-effect") && s.includes("my-memo"));
});

test("devtools panel: toggle button, hotkey, router/owners/stats panels, dispose", async () => {
  const app = fresh();
  const router = createRouter({ mode: "memory", scroll: false, routes: [{ path: "/" }, { path: "/u/:id", title: "U" }] });
  const dt = devtools({ router, refresh: 20 });
  const host = document.querySelector("[data-nova-devtools]");
  assert.ok(host);
  assert.strictEqual(document.querySelector("[data-nova-devtools-panel]"), null);
  click(host.querySelector("button"));
  const panel = document.querySelector("[data-nova-devtools-panel]");
  assert.ok(panel);
  assert.ok(panel.textContent.includes("location: /"));
  await router.navigate("/u/7?x=1");
  await delay(60);
  assert.ok(panel.textContent.includes("/u/7"), panel.textContent);
  assert.ok(panel.textContent.includes('{"id":"7"}'));
  assert.ok(panel.textContent.includes("[ok]"));
  const tabs = [...panel.querySelectorAll("button")];
  click(tabs.find((b) => b.textContent === "Stats"));
  assert.ok(panel.textContent.includes("effect runs:"));
  click(tabs.find((b) => b.textContent === "Owners"));
  assert.ok(panel.textContent.includes("app #") || panel.textContent.includes("No mounted apps"));
  dt.close();
  assert.strictEqual(document.querySelector("[data-nova-devtools-panel]"), null);
  document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "D", ctrlKey: true, shiftKey: true, bubbles: true }));
  assert.ok(document.querySelector("[data-nova-devtools-panel]"));
  dt.dispose();
  assert.strictEqual(document.querySelector("[data-nova-devtools]"), null);
  router.dispose();
});

test("devtools itself does not appear in the owner tree", () => {
  const before = inspectApp().roots.length;
  const dt = devtools({});
  assert.strictEqual(inspectApp().roots.length, before);
  dt.dispose();
});

await run("Devtools");
