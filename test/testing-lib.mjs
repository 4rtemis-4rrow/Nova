// Tests for nova/testing run WITHOUT any prior DOM setup: it must install its own.
import assert from "node:assert";
const T = await import("../src/testing/index.js");
const N = await import("../src/index.js");
const { renderForTest, renderRouter, fire, type, waitFor, flush, cleanup } = T;
const { createSignal, Column, Text, Button, Input, Label, Link, Outlet, Heading, createResource, Waiting, Form } = N;

let pass = 0, fail = 0;
const test = async (name, fn) => { try { await fn(); pass++; console.log(`  PASS: ${name}`); } catch (e) { fail++; console.error(`  FAIL: ${name}\n    ${e.stack.split("\n").slice(0, 4).join("\n    ")}`); } finally { cleanup(); } };

console.log("\n=== nova/testing ===");
assert.strictEqual(typeof document, "undefined", "no DOM before first use");

await test("renderForTest installs the fake DOM and queries by text/role/label", () => {
  function Counter() {
    const [n, setN] = createSignal(0);
    return Column({ children: [Text({ text: () => `Clicked ${n()} times` }), Button({ text: "+1", onClick: () => setN((c) => c + 1) }), Label({ for: "nm", text: "Name" }), Input({ id: "nm" })] });
  }
  const t = renderForTest(Counter);
  fire.click(t.getByRole("button", { name: "+1" }));
  fire.click(t.getByRole("button", { name: /\+1/ }));
  t.getByText("Clicked 2 times");
  type(t.getByLabelText("Name"), "Ada");
  assert.strictEqual(t.getByLabelText("Name").value, "Ada");
  assert.strictEqual(t.queryByText("nope"), null);
  assert.throws(() => t.getByText("nope"), /nothing found/);
});

await test("getBy* errors on ambiguity", () => {
  const t = renderForTest(() => Column({ children: [Button({ text: "a" }), Button({ text: "b" })] }));
  assert.throws(() => t.getByRole("button"), /found 2/);
  assert.strictEqual(t.queryAllByRole("button").length, 2);
});

await test("waitFor and flush handle async resources", async () => {
  const t = renderForTest(() => {
    const [r] = createResource(async () => "loaded");
    return Waiting({ for: [r], fallback: () => Text({ text: "loading" }), children: () => Text({ text: () => r() }) });
  });
  t.getByText("loading");
  await waitFor(() => t.getByText("loaded"));
  await flush();
});

await test("renderRouter drives a memory router", async () => {
  const t = renderRouter({
    initialPath: "/users/1",
    routes: [{ path: "/", component: () => Text({ text: "home" }) }, { path: "/users/:id", component: ({ params }) => Heading({ text: () => `user ${params.id}` }) }],
  }, () => Outlet());
  t.getByRole("heading", { name: "user 1" });
  await t.router.navigate("/");
  t.getByText("home");
});

await test("cleanup unmounts everything", () => {
  renderForTest(() => Text({ text: "x" }));
  const n = document.body.children.length;
  cleanup();
  assert.ok(document.body.children.length < n);
});

console.log(`\nnova/testing: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
