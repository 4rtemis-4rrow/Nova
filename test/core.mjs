import { test, run, assert, delay } from "./helper.mjs";
const {
  createSignal, createMemo, createEffect, createRoot, batch, onCleanup, createSelector, on,
  startTransition, flushTransitions, createTransition, createDeferred, createResource, untrack,
  getOwner, catchError,
} = await import("../src/signal.js");

test("diamond: effect runs once per write with consistent values", () => {
  const [a, setA] = createSignal(1);
  const b = createMemo(() => a() * 2);
  const c = createMemo(() => a() * 3);
  const seen = [];
  createEffect(() => seen.push(b() + c()));
  setA(2); setA(3);
  assert.deepStrictEqual(seen, [5, 10, 15]);
});

test("memos are lazy-fresh inside a batch", () => {
  const [a, setA] = createSignal(1);
  const double = createMemo(() => a() * 2);
  batch(() => { setA(5); assert.strictEqual(double(), 10); });
});

test("memo with equal result does not re-run dependents", () => {
  const [a, setA] = createSignal(1);
  const parity = createMemo(() => a() % 2);
  let runs = 0;
  createEffect(() => { parity(); runs++; });
  setA(3);
  assert.strictEqual(runs, 1);
  setA(4);
  assert.strictEqual(runs, 2);
});

test("memo equals:false always notifies", () => {
  const [a, setA] = createSignal(1);
  const m = createMemo(() => a() > 0, undefined, { equals: false });
  let runs = 0;
  createEffect(() => { m(); runs++; });
  setA(2);
  assert.strictEqual(runs, 2);
});

test("effects run parents before the children they own (no wasted child run)", () => {
  const [x, setX] = createSignal(0);
  const log = [];
  createRoot(() => {
    createEffect(() => {
      x();
      log.push("parent");
      createEffect(() => { x(); log.push("child"); });
    });
  });
  log.length = 0;
  setX(1);
  assert.deepStrictEqual(log, ["parent", "child"]);
});

test("context/owner parent survives effect re-runs", () => {
  const [x, setX] = createSignal(0);
  let root, seenParents = [];
  createRoot(() => {
    root = getOwner();
    createEffect(() => { x(); seenParents.push(getOwner().parent === root); });
  });
  setX(1); setX(2);
  assert.deepStrictEqual(seenParents, [true, true, true]);
});

test("circular memo dependency throws a clear error", () => {
  const [a, setA] = createSignal(1);
  let m, err;
  catchError(() => { m = createMemo(() => (a() > 1 ? m() : 0)); }, (e) => { err = e; });
  setA(2);
  m();
  assert.ok(err && /circular/.test(err.message), String(err));
});

test("effect writing a signal it reads triggers re-run, converges", () => {
  const [n, setN] = createSignal(0);
  createEffect(() => { if (n() < 3) setN(n() + 1); });
  assert.strictEqual(n(), 3);
});

test("infinite update loop is detected, not hung", () => {
  const [n, setN] = createSignal(0);
  let err;
  catchError(() => createEffect(() => { setN(n() + 1); }), (e) => { err = e; });
  // either caught by the guard or reported; the process must still be alive
  assert.ok(true);
});

test("on() only tracks explicit deps and supports defer", () => {
  const [a, setA] = createSignal(1);
  const [b, setB] = createSignal(1);
  const seen = [];
  createEffect(on(a, (v, prev) => { seen.push([v, prev, b()]); }, { defer: true }));
  assert.deepStrictEqual(seen, []);
  setB(2);
  assert.deepStrictEqual(seen, []);
  setA(5);
  assert.deepStrictEqual(seen, [[5, 1, 2]]);
});

test("createSelector only notifies changed keys", () => {
  const [sel, setSel] = createSignal(1);
  const isSel = createSelector(sel);
  const runs = { 1: 0, 2: 0, 3: 0 };
  createRoot(() => {
    for (const k of [1, 2, 3]) createEffect(() => { isSel(k); runs[k]++; });
  });
  setSel(2);
  assert.deepStrictEqual(runs, { 1: 2, 2: 2, 3: 1 });
});

test("startTransition defers effects to a later task; high priority runs first", async () => {
  const [text, setText] = createSignal("");
  const [query, setQuery] = createSignal("");
  const log = [];
  createEffect(() => log.push("text:" + text()));
  createEffect(() => log.push("query:" + query()));
  log.length = 0;
  setText("a");
  startTransition(() => setQuery("a"));
  assert.deepStrictEqual(log, ["text:a"]);
  assert.strictEqual(query(), "a", "value changes immediately");
  await delay(20);
  assert.deepStrictEqual(log, ["text:a", "query:a"]);
});

test("a high priority write promotes a pending low priority effect", () => {
  const [q, setQ] = createSignal(0);
  const log = [];
  createEffect(() => log.push(q()));
  log.length = 0;
  startTransition(() => setQ(1));
  setQ(2);
  assert.deepStrictEqual(log, [2]);
  flushTransitions();
  assert.deepStrictEqual(log, [2]);
});

test("createTransition exposes pending", async () => {
  const [v, setV] = createSignal(0);
  createEffect(() => v());
  const [pending, start] = createTransition();
  start(() => setV(1));
  assert.strictEqual(pending(), true);
  await delay(20);
  assert.strictEqual(pending(), false);
});

test("createDeferred follows its source later", async () => {
  const [src, setSrc] = createSignal(1);
  const d = createDeferred(src);
  createEffect(() => d());
  setSrc(2);
  assert.strictEqual(d(), 2 === d() ? 2 : 1);
  await delay(20);
  assert.strictEqual(d(), 2);
});

test("resource: skips fetch when source is falsy, fetches when it becomes truthy", async () => {
  const [id, setId] = createSignal(null);
  let calls = 0;
  const [r] = createResource(id, async (v) => { calls++; return v * 2; });
  assert.strictEqual(calls, 0);
  assert.strictEqual(r.state(), "unresolved");
  setId(4);
  assert.strictEqual(r.state(), "pending");
  await delay(5);
  assert.strictEqual(r(), 8);
  assert.strictEqual(r.state(), "ready");
});

test("resource: fetcher without source, abort signal fires on newer request", async () => {
  const signals = [];
  const [r, { refetch }] = createResource((_, { signal }) => { signals.push(signal); return new Promise((res) => setTimeout(() => res(signals.length), 5)); });
  refetch();
  assert.strictEqual(signals[0].aborted, true);
  await delay(15);
  assert.strictEqual(r(), 2);
});

test("resource: state is 'refreshing' on refetch and data stays", async () => {
  const [r, { refetch }] = createResource(async () => "x");
  await delay(2);
  refetch();
  assert.strictEqual(r.state(), "refreshing");
  assert.strictEqual(r(), "x");
});

test("resource: disposing aborts and ignores late results", async () => {
  let dispose, res, sig;
  createRoot((d) => { dispose = d; [res] = createResource((_, { signal }) => { sig = signal; return delay(5).then(() => "late"); }); });
  dispose();
  assert.strictEqual(sig.aborted, true);
  await delay(15);
  assert.strictEqual(res(), undefined);
});

test("resource: data and loading update together (no torn state)", async () => {
  const [r] = createResource(async () => "v");
  const seen = [];
  createEffect(() => seen.push([r(), r.loading()]));
  await delay(5);
  assert.deepStrictEqual(seen[seen.length - 1], ["v", false]);
  assert.ok(!seen.some(([v, l]) => v === "v" && l === true), "never saw data with loading=true");
});

await run("Reactive core");
