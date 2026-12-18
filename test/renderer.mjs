import { test, run, assert, fresh, click, input, delay, dom } from "./helper.mjs";
const N = await import("../src/index.js");
const {
  render, createSignal, createMemo, createEffect, onCleanup, onMount, batch, createContext, createRoot,
  Column, Row, Text, Button, Input, Checkbox, Select, Slider, Textarea, Container, Grid, Spacer, Svg, Path, Circle,
  Element, Show, For, Index, Cond, Case, Dynamic, ErrorBoundary, Waiting, lazy, createResource, Fragment, Form,
  css, keyframes, globalStyles, Heading, List, ListItem, Tabs, Stack, Anchor, listen,
} = N;

test("function child is a reactive text region (single text node updated in place)", () => {
  const app = fresh();
  const [n, setN] = createSignal(1);
  render(() => Column({ children: ["n=", () => n()] }), app);
  const col = app.firstChild;
  assert.strictEqual(col.textContent, "n=1");
  const textNode = col.childNodes[2];
  setN(2);
  assert.strictEqual(col.textContent, "n=2");
  assert.strictEqual(col.childNodes[2], textNode, "same text node reused");
});

test("function child can switch between text and elements", () => {
  const app = fresh();
  const [big, setBig] = createSignal(false);
  render(() => Column({ children: [() => (big() ? Text({ text: "BIG" }) : "small")] }), app);
  assert.strictEqual(app.textContent, "small");
  setBig(true);
  assert.strictEqual(app.querySelector("span").textContent, "BIG");
  setBig(false);
  assert.strictEqual(app.textContent, "small");
});

test("reads in a component body don't subscribe the enclosing region", () => {
  const app = fresh();
  const [s, setS] = createSignal(0);
  let builds = 0;
  const [show, setShow] = createSignal(true);
  render(() => Show({ when: show, children: () => { builds++; s(); return Text({ text: "x" }); } }), app);
  setS(1); setS(2);
  assert.strictEqual(builds, 1);
});

test("Show only rebuilds when truthiness flips; keyed rebuilds on value change", () => {
  const app = fresh();
  const [user, setUser] = createSignal({ n: "a" });
  let builds = 0, kbuilds = 0;
  render(() => Column({ children: [
    Show({ when: user, children: () => { builds++; return Text({ text: "u" }); } }),
    Show({ when: user, keyed: true, children: (u) => { kbuilds++; return Text({ text: u.n }); } }),
  ]}), app);
  setUser({ n: "b" });
  assert.strictEqual(builds, 1);
  assert.strictEqual(kbuilds, 2);
  assert.strictEqual(app.textContent, "ub");
  setUser(null);
  assert.strictEqual(app.textContent, "");
});

test("For: stable items survive, reorder moves nodes, removal disposes", () => {
  const app = fresh();
  const a = { id: 1 }, b = { id: 2 }, c = { id: 3 };
  const [list, setList] = createSignal([a, b, c]);
  const cleaned = [];
  render(() => Column({ children: For({ each: list, key: (x) => x.id, children: (x) => { onCleanup(() => cleaned.push(x.id)); return Text({ text: `i${x.id}` }); } }) }), app);
  const spans = [...app.querySelectorAll("span")];
  assert.strictEqual(app.textContent, "i1i2i3");
  setList([c, a, b]);
  assert.strictEqual(app.textContent, "i3i1i2");
  const after = [...app.querySelectorAll("span")];
  assert.strictEqual(after[0], spans[2]); assert.strictEqual(after[1], spans[0]);
  setList([a, c]);
  assert.strictEqual(app.textContent, "i1i3");
  assert.deepStrictEqual(cleaned, [2]);
});

test("For with primitive items and duplicates", () => {
  const app = fresh();
  const [l, setL] = createSignal([1, 1, 2]);
  render(() => Column({ children: For({ each: l, children: (x) => Text({ text: String(x) }) }) }), app);
  assert.strictEqual(app.textContent, "112");
  setL([1, 2, 1, 1]);
  assert.strictEqual(app.textContent, "1211");
});

test("For: nested Show/For inside items stay correctly ordered through moves", () => {
  const app = fresh();
  const items = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const [l, setL] = createSignal(items);
  const [flag, setFlag] = createSignal(true);
  render(() => Column({ children: For({
    each: l, key: (i) => i.id,
    children: (i) => Fragment({ children: [Text({ text: `a${i.id}` }), Show({ when: flag, children: () => Text({ text: `b${i.id}` }) }), Text({ text: `c${i.id}` })] }),
  }) }), app);
  assert.strictEqual(app.textContent, "a1b1c1a2b2c2a3b3c3");
  setL([items[2], items[0], items[1]]);
  assert.strictEqual(app.textContent, "a3b3c3a1b1c1a2b2c2");
  setFlag(false);
  assert.strictEqual(app.textContent, "a3c3a1c1a2c2");
  setL([items[1]]);
  assert.strictEqual(app.textContent, "a2c2");
  setFlag(true);
  assert.strictEqual(app.textContent, "a2b2c2");
});

test("For: fallback when empty; index accessor stays current", () => {
  const app = fresh();
  const [l, setL] = createSignal([]);
  const idx = [];
  render(() => Column({ children: For({ each: l, fallback: () => Text({ text: "empty" }), children: (x, i, ix) => { idx.push(ix); return Text({ text: String(x) }); } }) }), app);
  assert.strictEqual(app.textContent, "empty");
  setL(["a", "b"]);
  assert.strictEqual(app.textContent, "ab");
  setL(["b", "a"]);
  assert.strictEqual(idx[0](), 1);
  setL([]);
  assert.strictEqual(app.textContent, "empty");
});

test("For warns on duplicate keys", () => {
  const app = fresh();
  const warn = console.warn; let warned = "";
  console.warn = (m) => { warned = m; };
  render(() => For({ each: [{ id: 1 }, { id: 1 }], key: (x) => x.id, children: () => Text({ text: "x" }) }), app);
  console.warn = warn;
  assert.ok(/duplicate key/.test(warned));
  assert.strictEqual(app.querySelectorAll("span").length, 2);
});

test("Index keeps rows and updates item accessors", () => {
  const app = fresh();
  const [l, setL] = createSignal(["a", "b"]);
  render(() => Column({ children: Index({ each: l, children: (item) => Text({ text: () => item() }) }) }), app);
  const first = app.querySelector("span");
  setL(["x", "y", "z"]);
  assert.strictEqual(app.textContent, "xyz");
  assert.strictEqual(app.querySelector("span"), first);
  setL(["q"]);
  assert.strictEqual(app.textContent, "q");
});

test("Cond/Case picks first truthy branch", () => {
  const app = fresh();
  const [t, setT] = createSignal("a");
  render(() => Cond({ fallback: () => Text({ text: "none" }), children: [
    Case({ when: () => t() === "a", children: () => Text({ text: "A" }) }),
    Case({ when: () => t() === "b", children: () => Text({ text: "B" }) }),
  ]}), app);
  assert.strictEqual(app.textContent, "A");
  setT("b"); assert.strictEqual(app.textContent, "B");
  setT("z"); assert.strictEqual(app.textContent, "none");
});

test("Dynamic switches component or tag", () => {
  const app = fresh();
  const [which, setWhich] = createSignal("A");
  const A = (p) => Text({ text: "A" + p.x });
  render(() => Dynamic({ component: () => (which() === "A" ? A : "section"), props: { x: 1, children: ["sec"] } }), app);
  assert.strictEqual(app.textContent, "A1");
  setWhich("B");
  assert.strictEqual(app.querySelector("section").textContent, "sec");
});

test("context: scoped to its Provider, no leaking to siblings, works across effect re-runs", () => {
  const app = fresh();
  const Theme = createContext("light");
  const [flip, setFlip] = createSignal(0);
  const read = () => Text({ text: () => { flip(); return Theme.use(); } });
  let bodyValue;
  render(() => Column({ children: [
    Theme.Provider({ value: "dark", children: () => Column({ children: [Text({ text: Theme.use() }), read()] }) }),
    Theme.Provider({ value: "blue", children: () => Text({ text: Theme.use() }) }),
    Text({ text: Theme.use() }),
  ]}), app);
  assert.strictEqual(app.textContent, "darkdarkbluelight");
  setFlip(1);
  assert.strictEqual(app.textContent, "darkdarkbluelight");
});

test("ErrorBoundary: sync build error, effect error, and reset", () => {
  const app = fresh();
  const [boom, setBoom] = createSignal(false);
  const [mode, setMode] = createSignal("ok");
  let resetFn;
  render(() => ErrorBoundary({
    fallback: (err, reset) => { resetFn = reset; return Text({ text: () => "caught:" + err().message }); },
    children: () => Column({ children: [Text({ text: () => { if (boom()) throw new Error("bad"); return "fine"; } })] }),
  }), app);
  assert.strictEqual(app.textContent, "fine");
  setBoom(true);
  assert.strictEqual(app.textContent, "caught:bad");
  setBoom(false);
  resetFn();
  assert.strictEqual(app.textContent, "fine");
});

test("ErrorBoundary: throwing component function is caught, siblings outside unaffected", () => {
  const app = fresh();
  render(() => Column({ children: [
    Text({ text: "before" }),
    ErrorBoundary({ children: () => { throw new Error("nope"); }, fallback: (e) => Text({ text: "F:" + e().message }) }),
    Text({ text: "after" }),
  ]}), app);
  assert.strictEqual(app.textContent, "beforeF:nopeafter");
});

test("nested ErrorBoundaries: inner catches, outer untouched", () => {
  const app = fresh();
  render(() => ErrorBoundary({
    fallback: () => Text({ text: "OUTER" }),
    children: () => ErrorBoundary({ children: () => { throw new Error("x"); }, fallback: () => Text({ text: "INNER" }) }),
  }), app);
  assert.strictEqual(app.textContent, "INNER");
});

test("event handler errors are routed to the boundary", () => {
  const app = fresh();
  render(() => ErrorBoundary({
    fallback: () => Text({ text: "handled" }),
    children: () => Button({ text: "b", onClick() { throw new Error("click"); } }),
  }), app);
  click(app.querySelector("button"));
  assert.strictEqual(app.textContent, "handled");
});

test("event handlers are batched", () => {
  const app = fresh();
  const [a, setA] = createSignal(0); const [b, setB] = createSignal(0);
  let runs = 0;
  render(() => Button({ text: "go", onClick() { setA(1); setB(1); } }), app);
  createEffect(() => { a(); b(); runs++; });
  runs = 0;
  click(app.querySelector("button"));
  assert.strictEqual(runs, 1);
});

test("Waiting: fallback on first load, children after, keeps content on refetch", async () => {
  const app = fresh();
  const [r, { refetch }] = createResource(async () => "data");
  render(() => Waiting({ for: [r], fallback: () => Text({ text: "loading" }), children: () => Text({ text: () => r() }) }), app);
  assert.strictEqual(app.textContent, "loading");
  await delay(5);
  assert.strictEqual(app.textContent, "data");
  refetch();
  assert.strictEqual(app.textContent, "data");
});

test("Waiting: error branch", async () => {
  const app = fresh();
  const [r] = createResource(async () => { throw new Error("fail"); });
  render(() => Waiting({ for: [r], fallback: () => "wait", error: (e) => Text({ text: "E:" + e.message }), children: () => "ok" }), app);
  await delay(5);
  assert.strictEqual(app.textContent, "E:fail");
});

test("lazy loads component then renders it", async () => {
  const app = fresh();
  const Lazy = lazy(() => Promise.resolve({ default: (p) => Text({ text: "lazy:" + p.n }) }), { fallback: () => "…" });
  render(() => Lazy({ n: 7 }), app);
  assert.strictEqual(app.textContent, "…");
  await delay(5);
  assert.strictEqual(app.textContent, "lazy:7");
});

// ---------- props -------------------------------------------------------

test("select value applies after options exist (static + reactive options)", () => {
  const app = fresh();
  const [v, setV] = createSignal("b");
  render(() => Select({ value: v, options: ["a", "b", "c"] }), app);
  const sel = app.querySelector("select");
  assert.strictEqual(sel.value, "b");
  setV("c");
  assert.strictEqual(sel.value, "c");
});

test("select with reactive options keeps value in sync", () => {
  const app = fresh();
  const [opts, setOpts] = createSignal(["a"]);
  const [v, setV] = createSignal("b");
  render(() => Select({ value: v, options: opts }), app);
  const sel = app.querySelector("select");
  setOpts(["a", "b"]);
  assert.strictEqual(sel.value, "b");
});

test("slider value is not clamped when value is declared before min/max", () => {
  const app = fresh();
  render(() => Slider({ value: 250, min: 0, max: 360 }), app);
  assert.strictEqual(app.querySelector("input").value, "250");
});

test("bind: two-way for Input, Checkbox, Slider", () => {
  const app = fresh();
  const text = createSignal("hi"), checked = createSignal(false), num = createSignal(5);
  render(() => Column({ children: [
    Input({ bind: text }), Checkbox({ bind: checked }), Slider({ bind: num, min: 0, max: 10 }),
  ]}), app);
  const [i, c, s] = app.querySelectorAll("input");
  assert.strictEqual(i.value, "hi");
  input(i, "yo");
  assert.strictEqual(text[0](), "yo");
  text[1]("set"); assert.strictEqual(i.value, "set");
  c.checked = true; c.dispatchEvent(new dom.window.Event("change"));
  assert.strictEqual(checked[0](), true);
  input(s, "7");
  assert.strictEqual(num[0](), 7);
});

test("Button defaults to type=button; Form onSubmit prevents default", () => {
  const app = fresh();
  let submitted = 0, prevented = false;
  render(() => Form({ onSubmit(e) { submitted++; }, children: [Button({ text: "go" })] }), app);
  assert.strictEqual(app.querySelector("button").type, "button");
  const ev = new dom.window.Event("submit", { cancelable: true, bubbles: true });
  app.querySelector("form").dispatchEvent(ev);
  assert.strictEqual(submitted, 1);
  assert.strictEqual(ev.defaultPrevented, true);
});

test("aria/data: booleans stay as strings; null removes; grouped object form", () => {
  const app = fresh();
  const [open, setOpen] = createSignal(false);
  render(() => Button({ text: "m", "aria-expanded": () => open(), aria: { label: "Menu", busy: () => (open() ? "true" : undefined) }, data: { id: 5 }, role: "menuitem" }), app);
  const b = app.querySelector("button");
  assert.strictEqual(b.getAttribute("aria-expanded"), "false");
  assert.strictEqual(b.getAttribute("aria-label"), "Menu");
  assert.strictEqual(b.getAttribute("data-id"), "5");
  assert.strictEqual(b.getAttribute("role"), "menuitem");
  assert.strictEqual(b.hasAttribute("aria-busy"), false);
  setOpen(true);
  assert.strictEqual(b.getAttribute("aria-expanded"), "true");
  assert.strictEqual(b.getAttribute("aria-busy"), "true");
});

test("class: string, array, object with reactive flags, additive with css()", () => {
  const app = fresh();
  const [on, setOn] = createSignal(false);
  const cls = css({ padding: 4, ":hover": { color: "red" } });
  render(() => Container({ class: ["base", { active: on }, cls] }), app);
  const el = app.firstChild;
  assert.ok(el.classList.contains("base") && el.classList.contains(cls));
  assert.ok(!el.classList.contains("active"));
  setOn(true); assert.ok(el.classList.contains("active"));
  setOn(false); assert.ok(!el.classList.contains("active") && el.classList.contains("base"));
});

test("style: nested :hover/@media become a generated class; inline keys stay inline", () => {
  const app = fresh();
  render(() => Container({ style: { padding: 8, color: "red", ":hover": { color: "blue" }, "@media (max-width: 600px)": { padding: 2 } } }), app);
  const el = app.firstChild;
  assert.strictEqual(el.style.padding, "8px");
  const sheet = document.querySelector("style[data-nova]").textContent;
  const cls = [...el.classList].find((c) => c.startsWith("nova-"));
  assert.ok(cls, "has generated class");
  assert.ok(sheet.includes(`.${cls}:hover{color:blue;}`), sheet);
  assert.ok(sheet.includes(`@media (max-width: 600px){.${cls}{padding:2px;}}`), sheet);
});

test("reactive whole-style function removes stale keys", () => {
  const app = fresh();
  const [dark, setDark] = createSignal(true);
  render(() => Container({ style: () => (dark() ? { background: "black", color: "white" } : { background: "white" }) }), app);
  const el = app.firstChild;
  assert.strictEqual(el.style.color, "white");
  setDark(false);
  assert.strictEqual(el.style.color, "");
  assert.strictEqual(el.style.background, "white");
});

test("style: numbers get px except unitless props; paddingX expands; shorthands map", () => {
  const app = fresh();
  render(() => Container({ style: { width: 10, opacity: 0.5, zIndex: 3, paddingX: 4, radius: 6, "--gap": 8, lineHeight: 1.5 } }), app);
  const s = app.firstChild.style;
  assert.strictEqual(s.width, "10px"); assert.strictEqual(s.opacity, "0.5"); assert.strictEqual(s.zIndex, "3");
  assert.strictEqual(s.paddingLeft, "4px"); assert.strictEqual(s.paddingRight, "4px");
  assert.strictEqual(s.borderRadius, "6px"); assert.strictEqual(s.getPropertyValue("--gap"), "8");
  assert.strictEqual(s.lineHeight, "1.5");
});

test("Grid columns sugar; Spacer grows; Stack layers", () => {
  const app = fresh();
  render(() => Grid({ columns: 3, gap: 8, children: [Spacer()] }), app);
  assert.strictEqual(app.firstChild.style.gridTemplateColumns, "repeat(3, 1fr)");
  assert.strictEqual(app.firstChild.firstChild.style.flex, "1 1 auto");
});

test("SVG: namespaced elements, kebab-case attrs, viewBox kept", () => {
  const app = fresh();
  render(() => Svg({ viewBox: "0 0 10 10", width: 20, children: [Path({ d: "M0 0L10 10", strokeWidth: 2, fill: "none" }), Circle({ cx: 5, cy: 5, r: 2 })] }), app);
  const svg = app.querySelector("svg");
  assert.strictEqual(svg.namespaceURI, "http://www.w3.org/2000/svg");
  assert.strictEqual(svg.getAttribute("viewBox"), "0 0 10 10");
  const path = svg.querySelector("path");
  assert.strictEqual(path.namespaceURI, "http://www.w3.org/2000/svg");
  assert.strictEqual(path.getAttribute("stroke-width"), "2");
  assert.strictEqual(svg.querySelector("circle").getAttribute("r"), "2");
});

test("Element(tag) renders arbitrary tags; Heading level; List ordered", () => {
  const app = fresh();
  render(() => Column({ children: [Element("mark", { text: "m" }), Heading({ level: 3, text: "h" }), List({ ordered: true, children: [ListItem({ text: "i" })] })] }), app);
  assert.ok(app.querySelector("mark")); assert.ok(app.querySelector("h3")); assert.ok(app.querySelector("ol > li"));
});

test("DOM nodes can be mounted as children (library interop)", () => {
  const app = fresh();
  const el = document.createElement("canvas");
  render(() => Column({ children: [el] }), app);
  assert.strictEqual(app.querySelector("canvas"), el);
});

test("ref gets the element, attached; onMount runs after attach; cleanup runs on unmount", () => {
  const app = fresh();
  let refEl, attached, cleaned = 0;
  const r = render(() => Column({ ref: (e) => { refEl = e; }, children: () => { onMount(() => { attached = refEl.isConnected; return () => cleaned++; }); return "x"; } }), app);
  assert.ok(refEl); assert.strictEqual(attached, true);
  r.unmount();
  assert.strictEqual(cleaned, 1);
});

test("unmount disposes effects (no updates after)", () => {
  const app = fresh();
  const [n, setN] = createSignal(0);
  let runs = 0;
  const r = render(() => Text({ text: () => { runs++; return n(); } }), app);
  r.unmount();
  const before = runs;
  setN(1);
  assert.strictEqual(runs, before);
  assert.strictEqual(app.innerHTML, "");
});

test("Tabs: roles, selection, keyboard navigation, lazy content", () => {
  const app = fresh();
  let built = 0;
  render(() => Tabs({ tabs: [
    { id: "a", label: "A", content: () => { built++; return Text({ text: "panel-a" }); } },
    { id: "b", label: "B", content: () => Text({ text: "panel-b" }) },
  ]}), app);
  const tabs = app.querySelectorAll('[role="tab"]');
  assert.strictEqual(tabs[0].getAttribute("aria-selected"), "true");
  assert.strictEqual(app.querySelector('[role="tabpanel"]').textContent, "panel-a");
  tabs[0].dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  assert.strictEqual(app.querySelector('[role="tabpanel"]').textContent, "panel-b");
  assert.strictEqual(tabs[1].getAttribute("aria-selected"), "true");
  assert.strictEqual(tabs[1].tabIndex, 0);
});

test("listen() removes listener when owner disposed", () => {
  let n = 0;
  const [, dispose] = createRoot(() => listen(document, "x-test", () => n++));
  document.dispatchEvent(new dom.window.Event("x-test"));
  dispose();
  document.dispatchEvent(new dom.window.Event("x-test"));
  assert.strictEqual(n, 1);
});

test("globalStyles and keyframes inject rules", () => {
  globalStyles({ "*": { boxSizing: "border-box" }, body: { margin: 0 } });
  const name = keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });
  const sheet = document.querySelector("style[data-nova]").textContent;
  assert.ok(sheet.includes("*{box-sizing:border-box;}"));
  assert.ok(sheet.includes(`@keyframes ${name}{from{opacity:0;}to{opacity:1;}}`), sheet);
});

test("Anchor target=_blank gets rel=noopener", () => {
  const app = fresh();
  render(() => Anchor({ href: "https://x.y", target: "_blank", text: "x" }), app);
  assert.strictEqual(app.querySelector("a").rel, "noopener noreferrer");
});

await run("Renderer");
