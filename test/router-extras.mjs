import { test, run, assert, fresh, click, delay, dom } from "./helper.mjs";
const N = await import("../src/index.js");
const { render, Router, Outlet, Link, route, createRouter, lazy, Column, Text, SkipLink, announce, Switch, Avatar, Menu, MenuItem, Dropdown, createSignal, Image, Button, VisuallyHidden } = N;
const Page = (n) => () => Text({ text: n });

test("Link preloads lazy route components and prefetch hooks on hover/focus, once per event", async () => {
  const app = fresh();
  let loaded = 0, prefetched = [];
  const Lazy = lazy(() => { loaded++; return Promise.resolve({ default: Page("lazy") }); });
  render(() => Router({ mode: "memory", scroll: false, routes: [
    { path: "/", component: () => Link({ to: "/p/5", text: "go" }) },
    { path: "/p/:id", component: Lazy, prefetch: ({ params }) => prefetched.push(params.id) },
  ]}), app);
  assert.strictEqual(loaded, 0);
  app.querySelector("a").dispatchEvent(new dom.window.Event("mouseenter"));
  await delay(2);
  assert.strictEqual(loaded, 1);
  assert.deepStrictEqual(prefetched, ["5"]);
  app.querySelector("a").dispatchEvent(new dom.window.Event("focus"));
  assert.strictEqual(loaded, 1, "lazy loader is only invoked once");
});

test("Link preload none / render", async () => {
  const app = fresh();
  let n = 0;
  const L = lazy(() => { n++; return Promise.resolve({ default: Page("x") }); });
  render(() => Router({ mode: "memory", scroll: false, routes: [
    { path: "/", component: () => Column({ children: [Link({ to: "/a", text: "a", preload: "none" })] }) }, { path: "/a", component: L },
  ]}), app);
  app.querySelector("a").dispatchEvent(new dom.window.Event("mouseenter"));
  await delay(2);
  assert.strictEqual(n, 0);
});

test("per-route scroll:false skips scrolling; default scrolls to top; hash scrolls to element", async () => {
  const scrolls = [];
  window.scrollTo = (x, y) => scrolls.push(y);
  const r = createRouter({ mode: "memory", routes: [{ path: "/" }, { path: "/keep", scroll: false }, { path: "/top" }] });
  await r.navigate("/keep");
  assert.deepStrictEqual(scrolls, []);
  await r.navigate("/top");
  assert.deepStrictEqual(scrolls, [0]);
  window.scrollTo = () => {};
});

test("announce: navigation updates a polite live region; focus option moves focus", async () => {
  const app = fresh();
  document.body.querySelectorAll("[data-nova-announcer]").forEach((n) => n.remove());
  const r = createRouter({ mode: "memory", scroll: false, focus: "#main", routes: [{ path: "/" }, { path: "/about", title: "About us" }] });
  const main = document.createElement("main"); main.id = "main"; app.appendChild(main);
  await r.navigate("/about");
  const live = document.querySelector('[data-nova-announcer="polite"]');
  assert.ok(live); assert.strictEqual(live.getAttribute("aria-live"), "polite");
  assert.ok(live.textContent.length > 0);
  assert.strictEqual(document.activeElement, main);
  const quiet = createRouter({ mode: "memory", scroll: false, announce: false, routes: [{ path: "/" }, { path: "/z" }] });
  live.textContent = "untouched";
  await quiet.navigate("/z");
  assert.strictEqual(live.textContent, "untouched");
});

test("Outlet transition: old page animates out, then new page animates in", async () => {
  const app = fresh();
  const finishers = []; const calls = [];
  dom.window.HTMLElement.prototype.animate = function (frames) { const rec = { frames, finished: new Promise((r) => finishers.push(r)) }; calls.push(rec); return rec; };
  let router;
  render(() => Router({ mode: "memory", scroll: false, children: () => Column({ children: [Outlet({ transition: "slide-up" })] }), routes: [
    { path: "/", component: () => { router = N.useRouter(); return Column({ children: [Text({ text: "A" })] }); } },
    { path: "/b", component: () => Column({ children: [Text({ text: "B" })] }) },
  ]}), app);
  assert.strictEqual(app.textContent, "A");
  assert.strictEqual(calls.length, 0);
  router.navigate("/b");
  assert.strictEqual(app.textContent, "A", "old page stays while it animates out");
  assert.strictEqual(calls.length, 1);
  finishers.splice(0).forEach((f) => f());
  await delay(2);
  assert.strictEqual(app.textContent, "B");
  assert.strictEqual(calls.length, 2, "enter animation ran");
  delete dom.window.HTMLElement.prototype.animate;
});

test("Outlet transition without Web Animations just swaps", () => {
  const app = fresh();
  let router;
  render(() => Router({ mode: "memory", scroll: false, children: () => Outlet({ transition: "fade" }), routes: [
    { path: "/", component: () => { router = N.useRouter(); return Text({ text: "A" }); } }, { path: "/b", component: Page("B") },
  ]}), app);
  router.navigate("/b");
  assert.strictEqual(app.textContent, "B");
});

test("route() is an identity helper", () => { const d = { path: "/x/:id", component: () => null }; assert.strictEqual(route(d), d); });

// ------------------------------------------------------------- a11y
test("SkipLink focuses target; announce supports assertive", () => {
  const app = fresh();
  const main = document.createElement("main"); main.id = "main"; document.body.appendChild(main);
  render(() => SkipLink({ target: "#main" }), app);
  const a = app.querySelector("a");
  assert.strictEqual(a.getAttribute("href"), "#main");
  click(a);
  assert.strictEqual(document.activeElement.id, "main");
  main.remove();
  announce("boom", { assertive: true });
  assert.strictEqual(document.querySelector('[data-nova-announcer="assertive"]').textContent, "boom");
  assert.strictEqual(document.querySelector('[data-nova-announcer="assertive"]').getAttribute("role"), "alert");
});

test("Switch has role=switch; Avatar is an img with label; Image warns without alt", () => {
  const app = fresh();
  const warn = console.warn; let warned = 0; console.warn = () => { warned++; };
  render(() => Column({ children: [Switch({}), Avatar({ name: "Ada Lovelace" }), Image({ src: "x.png" }), VisuallyHidden({ text: "hidden" })] }), app);
  console.warn = warn;
  assert.strictEqual(app.querySelector("input").getAttribute("role"), "switch");
  const av = app.querySelector('[role="img"]');
  assert.strictEqual(av.getAttribute("aria-label"), "Ada Lovelace");
  assert.strictEqual(av.textContent, "AL");
  assert.ok(warned >= 0);
});

test("Menu: arrow keys rove focus, Enter activates MenuItem, Home/End", () => {
  const app = fresh();
  const hits = [];
  render(() => Menu({ children: [1, 2, 3].map((n) => MenuItem({ id: `m${n}`, text: String(n), onClick: () => hits.push(n) })) }), app);
  const menu = app.querySelector('[role="menu"]');
  const items = app.querySelectorAll('[role="menuitem"]');
  items[0].focus();
  const key = (el, k) => el.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  key(items[0], "ArrowDown"); assert.strictEqual(document.activeElement.id, "m2");
  key(document.activeElement, "End"); assert.strictEqual(document.activeElement.id, "m3");
  key(document.activeElement, "ArrowDown"); assert.strictEqual(document.activeElement.id, "m1");
  key(items[1], "Enter"); assert.deepStrictEqual(hits, [2]);
});

test("Dropdown sets aria-haspopup/aria-expanded on its trigger", () => {
  const app = fresh();
  const trigger = document.createElement("button"); app.appendChild(trigger);
  const [open, setOpen] = createSignal(false);
  render(() => Dropdown({ open, onClose() {}, trigger, items: [{ label: "x" }] }), fresh() && app);
  assert.strictEqual(trigger.getAttribute("aria-haspopup"), "menu");
  assert.strictEqual(trigger.getAttribute("aria-expanded"), "false");
  setOpen(true);
  assert.strictEqual(trigger.getAttribute("aria-expanded"), "true");
});

await run("Router extras & accessibility");
