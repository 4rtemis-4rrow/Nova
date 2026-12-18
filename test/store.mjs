import { test, run, assert, fresh } from "./helper.mjs";
const { createStore, produce, reconcile, unwrap, createEffect, createRoot, render, For, Text, Column, batch, createMemo } = await import("../src/index.js");

test("reads are tracked per property", () => {
  const [s, set] = createStore({ a: 1, b: 2 });
  let runsA = 0, runsB = 0;
  createEffect(() => { s.a; runsA++; });
  createEffect(() => { s.b; runsB++; });
  set("a", 5);
  assert.deepStrictEqual([runsA, runsB], [2, 1]);
  assert.strictEqual(s.a, 5);
});

test("nested path set, functional set, merge", () => {
  const [s, set] = createStore({ user: { name: "Ada", age: 30 }, n: 1 });
  let name = "";
  createEffect(() => { name = s.user.name; });
  set("user", "name", "Grace");
  assert.strictEqual(name, "Grace");
  set("n", (n) => n + 1);
  assert.strictEqual(s.n, 2);
  set("user", { age: 31 });
  assert.strictEqual(s.user.age, 31); assert.strictEqual(s.user.name, "Grace");
  set({ n: 10 });
  assert.strictEqual(s.n, 10);
});

test("arrays: push via produce, length and index reads tracked, iteration tracked", () => {
  const [s, set] = createStore({ todos: [{ id: 1, done: false }] });
  let len = 0, ids = "";
  createEffect(() => { len = s.todos.length; });
  createEffect(() => { ids = s.todos.map((t) => t.id).join(","); });
  set(produce((d) => { d.todos.push({ id: 2, done: false }); }));
  assert.strictEqual(len, 2); assert.strictEqual(ids, "1,2");
  set("todos", (t) => t.filter((x) => x.id !== 1));
  assert.strictEqual(ids, "2");
  set("todos", 0, "done", true);
  assert.strictEqual(s.todos[0].done, true);
});

test("add and delete keys notify key iteration and `in`", () => {
  const [s, set] = createStore({ a: 1 });
  let keys = "", has = false;
  createEffect(() => { keys = Object.keys(s).join(","); });
  createEffect(() => { has = "b" in s; });
  set("b", 2);
  assert.strictEqual(keys, "a,b"); assert.strictEqual(has, true);
  set("b", undefined);
  assert.strictEqual(keys, "a"); assert.strictEqual(has, false);
});

test("proxies keep identity; direct mutation is rejected", () => {
  const [s] = createStore({ o: { x: 1 } });
  assert.strictEqual(s.o, s.o);
  assert.throws(() => { s.o.x = 2; }, /setState/);
  assert.throws(() => { delete s.o.x; }, /setState/);
});

test("unwrap returns the plain object", () => {
  const raw = { a: { b: 1 } };
  const [s] = createStore(raw);
  assert.strictEqual(unwrap(s), raw);
  assert.strictEqual(unwrap(s.a), raw.a);
});

test("writes batch: one effect run for multi-field produce", () => {
  const [s, set] = createStore({ a: 1, b: 1 });
  let runs = 0;
  createEffect(() => { s.a; s.b; runs++; });
  set(produce((d) => { d.a = 2; d.b = 2; }));
  assert.strictEqual(runs, 2);
});

test("same value write does not notify", () => {
  const [s, set] = createStore({ a: 1 });
  let runs = 0;
  createEffect(() => { s.a; runs++; });
  set("a", 1);
  assert.strictEqual(runs, 1);
});

test("reconcile keeps identity of matching items by id", () => {
  const [s, set] = createStore({ list: [{ id: 1, t: "a" }, { id: 2, t: "b" }] });
  const first = s.list[0];
  set("list", reconcile([{ id: 1, t: "A" }, { id: 3, t: "c" }]));
  assert.strictEqual(s.list.length, 2);
  assert.strictEqual(s.list[0], first, "id 1 kept its proxy");
  assert.strictEqual(first.t, "A");
  assert.strictEqual(s.list[1].id, 3);
});

test("For over a store array keeps rows alive while fields change", () => {
  const app = fresh();
  const [s, set] = createStore({ todos: [{ id: 1, title: "a" }, { id: 2, title: "b" }] });
  render(() => Column({ children: For({ each: () => s.todos, key: (t) => t.id, children: (t) => Text({ text: () => t.title }) }) }), app);
  const spans = [...app.querySelectorAll("span")];
  set("todos", 0, "title", "A!");
  assert.strictEqual(app.textContent, "A!b");
  assert.strictEqual(app.querySelector("span"), spans[0], "row not rebuilt");
  set(produce((d) => { d.todos.push({ id: 3, title: "c" }); }));
  assert.strictEqual(app.textContent, "A!bc");
  set("todos", (l) => l.filter((t) => t.id !== 2));
  assert.strictEqual(app.textContent, "A!c");
});

test("memo over a store", () => {
  const [s, set] = createStore({ items: [1, 2, 3] });
  let total;
  createRoot(() => { const m = createMemo(() => s.items.reduce((a, b) => a + b, 0)); createEffect(() => { total = m(); }); });
  set("items", (l) => [...l, 4]);
  assert.strictEqual(total, 10);
});

await run("Store");
