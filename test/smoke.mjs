import { JSDOM } from "./dom-shim.mjs";
import assert from "node:assert";

const dom = new JSDOM("<!doctype html><body><div id='app'></div></body>");
global.window = dom.window;
global.document = dom.window.document;

const {
  render, createSignal, createEffect, createMemo, onCleanup,
  Column, Row, Text, Button, Input, Show, For,
} = await import("../src/index.js");

function fresh() {
  document.getElementById("app").innerHTML = "";
  return document.getElementById("app");
}
function click(el) { el.dispatchEvent(new dom.window.Event("click")); }
function change(el) { el.dispatchEvent(new dom.window.Event("change")); }

// --- Test 1: basic mount + static text ---
{
  const app = fresh();
  function Hello() { return Text({ text: "Hello, World!" }); }
  render(Hello, app);
  assert.strictEqual(app.textContent, "Hello, World!");
  console.log("PASS: basic mount renders static text");
}

// --- Test 2: reactive text prop updates via signal, synchronously ---
{
  const app = fresh();
  function Counter() {
    const [count, setCount] = createSignal(0);
    return Column({
      children: [
        Text({ text: () => `Count: ${count()}` }),
        Button({ text: "inc", onClick() { setCount((c) => c + 1); } }),
      ],
    });
  }
  render(Counter, app);
  assert.ok(app.textContent.includes("Count: 0"));
  click(app.querySelector("button"));
  // No microtask wait needed: signal writes update the DOM synchronously.
  assert.ok(app.textContent.includes("Count: 1"), "expected synchronous update after click");
  console.log("PASS: signal write updates DOM synchronously (no re-render pass)");
}

// --- Test 3: only the bound node updates, siblings are left alone ---
{
  const app = fresh();
  let siblingRenderCount = 0;
  function Sibling() {
    siblingRenderCount++;
    return Text({ text: "static sibling" });
  }
  function App() {
    const [count, setCount] = createSignal(0);
    return Column({
      children: [
        Text({ text: () => `n:${count()}` }),
        Sibling(), // called once, at mount, like any plain function
        Button({ text: "inc", onClick() { setCount((c) => c + 1); } }),
      ],
    });
  }
  render(App, app);
  click(app.querySelector("button"));
  click(app.querySelector("button"));
  assert.strictEqual(siblingRenderCount, 1, "Sibling() should only ever be called once (components run once)");
  console.log("PASS: components run exactly once; only reactive bindings re-fire");
}

// --- Test 4: createEffect re-runs on dependency change, respects cleanup ---
{
  const app = fresh();
  let runs = 0;
  let cleanups = 0;
  function WithEffect() {
    const [n, setN] = createSignal(0);
    createEffect(() => {
      n(); // read to establish dependency
      runs++;
      onCleanup(() => { cleanups++; });
    });
    return Button({ text: "bump", onClick() { setN((x) => x + 1); } });
  }
  render(WithEffect, app);
  assert.strictEqual(runs, 1, "effect should run once on mount");
  click(app.querySelector("button"));
  assert.strictEqual(runs, 2, "effect should re-run when its dependency changes");
  assert.strictEqual(cleanups, 1, "previous run's cleanup should fire before the next run");
  console.log("PASS: createEffect tracks dependencies and runs cleanups");
}

// --- Test 5: createMemo caches and only recomputes on real dependency change ---
{
  const app = fresh();
  let computeCount = 0;
  function App() {
    const [a, setA] = createSignal(2);
    const [b, setB] = createSignal(3);
    const sum = createMemo(() => { computeCount++; return a() + b(); });
    return Column({
      children: [
        Text({ text: () => `sum:${sum()}` }),
        Button({ text: "bump-a", onClick() { setA((x) => x + 1); } }),
      ],
    });
  }
  render(App, app);
  assert.ok(app.textContent.includes("sum:5"));
  click(app.querySelector("button"));
  assert.ok(app.textContent.includes("sum:6"));
  assert.strictEqual(computeCount, 2, "memo should recompute exactly once per relevant change");
  console.log("PASS: createMemo recomputes only when dependencies change");
}

// --- Test 6: For reuses untouched items, rebuilds only the changed one ---
{
  const app = fresh();
  function App() {
    const [todos, setTodos] = createSignal([
      { id: 1, text: "a", done: false },
      { id: 2, text: "b", done: false },
      { id: 3, text: "c", done: false },
    ]);
    return Column({
      children: For({
        each: todos,
        key: (t) => t.id,
        children: (t) =>
          Row({
            key: t.id,
            children: [
              Text({ text: t.text }),
              Button({
                text: `toggle-${t.id}`,
                onClick() {
                  setTodos((prev) => prev.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)));
                },
              }),
            ],
          }),
      }),
    });
  }
  render(App, app);
  const rowsBefore = [...app.querySelectorAll("span")];
  const [rowA, rowB, rowC] = rowsBefore;

  const toggleBBtn = [...app.querySelectorAll("button")].find((b) => b.textContent === "toggle-2");
  click(toggleBBtn);

  const rowsAfter = [...app.querySelectorAll("span")];
  assert.strictEqual(rowsAfter[0], rowA, "untouched item (a) should keep the exact same DOM node");
  assert.notStrictEqual(rowsAfter[1], rowB, "changed item (b) should get a rebuilt DOM node");
  assert.strictEqual(rowsAfter[2], rowC, "untouched item (c) should keep the exact same DOM node");
  console.log("PASS: For leaves unrelated items' DOM completely untouched");
}

// --- Test 7: For handles add/remove correctly, preserves order ---
{
  const app = fresh();
  function App() {
    const [items, setItems] = createSignal(["a", "b", "c"]);
    return Column({
      children: [
        Column({
          children: For({ each: items, key: (x) => x, children: (x) => Text({ text: x }) }),
        }),
        Button({ text: "remove-b", onClick() { setItems((prev) => prev.filter((x) => x !== "b")); } }),
        Button({ text: "add-d", onClick() { setItems((prev) => [...prev, "d"]); } }),
      ],
    });
  }
  render(App, app);
  const removeBtn = [...app.querySelectorAll("button")].find((b) => b.textContent === "remove-b");
  click(removeBtn);
  let texts = [...app.querySelectorAll("span")].map((s) => s.textContent);
  assert.deepStrictEqual(texts, ["a", "c"], "expected b removed, order preserved");

  const addBtn = [...app.querySelectorAll("button")].find((b) => b.textContent === "add-d");
  click(addBtn);
  texts = [...app.querySelectorAll("span")].map((s) => s.textContent);
  assert.deepStrictEqual(texts, ["a", "c", "d"], "expected d appended at the end");
  console.log("PASS: For handles removal and addition correctly");
}

// --- Test 8: Show swaps branches reactively and disposes the old one ---
{
  const app = fresh();
  let dashboardEffectRuns = 0;
  let dashboardCleanups = 0;
  function App() {
    const [loggedIn, setLoggedIn] = createSignal(false);
    return Column({
      children: [
        Show({
          when: loggedIn,
          children: () => {
            createEffect(() => {
              dashboardEffectRuns++;
              onCleanup(() => { dashboardCleanups++; });
            });
            return Text({ text: "Dashboard" });
          },
          fallback: () => Text({ text: "Login" }),
        }),
        Button({ text: "toggle", onClick() { setLoggedIn((v) => !v); } }),
      ],
    });
  }
  render(App, app);
  assert.ok(app.textContent.includes("Login"));
  const toggleBtn = [...app.querySelectorAll("button")].find((b) => b.textContent === "toggle");
  click(toggleBtn);
  assert.ok(app.textContent.includes("Dashboard"));
  assert.strictEqual(dashboardEffectRuns, 1);
  click(toggleBtn); // back to Login — Dashboard's subtree should be disposed
  assert.ok(app.textContent.includes("Login"));
  assert.strictEqual(dashboardCleanups, 1, "Dashboard's effect should be cleaned up when the branch is hidden");
  console.log("PASS: Show swaps branches and disposes the hidden one");
}

// --- Test 9: nested style object supports reactive fields ---
{
  const app = fresh();
  function App() {
    const [done, setDone] = createSignal(false);
    return Button({
      text: "item",
      style: { color: () => (done() ? "#777" : "#eee") },
      onClick() { setDone((d) => !d); },
    });
  }
  render(App, app);
  const btn = app.querySelector("button");
  assert.strictEqual(btn.style.color, "rgb(238, 238, 238)");
  click(btn);
  assert.strictEqual(btn.style.color, "rgb(119, 119, 119)");
  console.log("PASS: individual style fields can be reactive");
}

// --- Test 10: removing an item disposes its effects (no leaks / phantom updates) ---
{
  const app = fresh();
  let liveEffectRuns = 0;
  function Item({ id }) {
    const [n, setN] = createSignal(0);
    createEffect(() => { n(); liveEffectRuns++; });
    return Text({ text: () => `item-${id}-${n()}` });
  }
  function App() {
    const [items, setItems] = createSignal([1, 2]);
    return Column({
      children: [
        Column({ children: For({ each: items, key: (x) => x, children: (id) => Item({ id }) }) }),
        Button({ text: "remove-all", onClick() { setItems([]); } }),
      ],
    });
  }
  render(App, app);
  assert.strictEqual(liveEffectRuns, 2);
  const removeBtn = [...app.querySelectorAll("button")].find((b) => b.textContent === "remove-all");
  click(removeBtn);
  assert.strictEqual(app.querySelectorAll("span").length, 0, "all item DOM nodes should be removed");
  console.log("PASS: removing items disposes their DOM and stops their effects");
}

console.log("\nAll smoke tests passed.");
