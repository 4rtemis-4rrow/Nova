import { test, run, assert, fresh, delay, dom } from "./helper.mjs";
const N = await import("../src/index.js");
const { render, For, Column, Text, createSignal } = N;

const mockAnimate = () => {
  const calls = [];
  const finishers = [];
  dom.window.HTMLElement.prototype.animate = function (frames, opts) {
    const rec = { el: this, frames, opts };
    rec.finished = new Promise((r) => finishers.push(r));
    calls.push(rec);
    return rec;
  };
  return { calls, finish: () => finishers.splice(0).forEach((f) => f()), restore: () => delete dom.window.HTMLElement.prototype.animate };
};

test("For animate: removed items stay until exit finishes, in place; added items animate in", async () => {
  const app = fresh();
  const m = mockAnimate();
  const [l, setL] = createSignal(["a", "b", "c"]);
  render(() => Column({ children: For({ each: l, animate: { enter: "fade", exit: "fade" }, children: (x) => Text({ text: x }) }) }), app);
  assert.strictEqual(m.calls.length, 0, "no enter animation on first render");
  setL(["a", "c"]);
  assert.strictEqual(app.textContent, "abc", "b is still present while animating out");
  assert.strictEqual(m.calls.length, 1);
  assert.deepStrictEqual(m.calls[0].frames, [{ opacity: 1 }, { opacity: 0 }]);
  setL(["a", "x", "c"]);
  assert.strictEqual(app.textContent, "abxc");
  m.finish();
  await delay(2);
  assert.strictEqual(app.textContent, "axc");
  m.restore();
});

test("For animate: disposed immediately (effects stop) even while exiting", async () => {
  const app = fresh();
  const m = mockAnimate();
  const [l, setL] = createSignal([1, 2]);
  const [t, setT] = createSignal("x");
  let cleaned = 0;
  render(() => Column({ children: For({ each: l, animate: { exit: "fade" }, children: (n) => { N.onCleanup(() => cleaned++); return Text({ text: () => n + t() }); } }) }), app);
  setL([1]);
  assert.strictEqual(cleaned, 1);
  setT("y");
  assert.strictEqual(app.textContent, "1y2x", "the exiting row is frozen");
  m.finish(); await delay(2);
  assert.strictEqual(app.textContent, "1y");
  m.restore();
});

test("For animate: without Web Animations support removal is immediate", () => {
  const app = fresh();
  const [l, setL] = createSignal([1, 2]);
  render(() => Column({ children: For({ each: l, animate: { enter: "fade" }, children: (n) => Text({ text: String(n) }) }) }), app);
  setL([2]);
  assert.strictEqual(app.textContent, "2");
});

test("For animate move: reordered items get a FLIP transform animation", () => {
  const app = fresh();
  const m = mockAnimate();
  const [l, setL] = createSignal(["a", "b"]);
  const proto = dom.window.HTMLElement.prototype;
  const orig = proto.getBoundingClientRect;
  proto.getBoundingClientRect = function () { const t = Array.from(this.parentNode.children).indexOf(this) * 20; return { top: t, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; };
  render(() => Column({ children: For({ each: l, animate: { move: true }, children: (x) => Text({ text: x }) }) }), app);
  setL(["b", "a"]);
  assert.ok(m.calls.some((c) => c.frames[0].transform === "translate(0px, -20px)"), JSON.stringify(m.calls.map((c) => c.frames)));
  proto.getBoundingClientRect = orig;
  m.restore();
});

await run("List animations");
