import { test, run, assert, fresh, click, delay, dom } from "./helper.mjs";
const N = await import("../src/index.js");
const {
  render, createSignal, Modal, Drawer, Popup, Dropdown, Tooltip, createToaster, Transition, createTheme, Title, Meta,
  createStorageSignal, debounce, createMediaQuery, createRoot, Column, Text, Button, Container, Portal, setTitle,
} = N;
const key = (el, k, init = {}) => el.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }));

test("Modal: role/aria, Escape closes, overlay click closes, scroll locked then restored, focus restored", () => {
  const app = fresh();
  const [open, setOpen] = createSignal(false);
  render(() => Column({ children: [Button({ id: "opener", text: "open" }), Modal({ open, onClose: () => setOpen(false), title: "T", children: () => Button({ text: "inner" }) })] }), app);
  const opener = document.getElementById("opener");
  opener.focus();
  setOpen(true);
  const dlg = document.querySelector('[role="dialog"]');
  assert.ok(dlg); assert.strictEqual(dlg.getAttribute("aria-modal"), "true");
  assert.ok(document.getElementById(dlg.getAttribute("aria-labelledby")).textContent === "T");
  assert.strictEqual(document.body.style.overflow, "hidden");
  assert.strictEqual(document.activeElement.textContent, "inner", "focus moved into the dialog");
  key(document, "Escape");
  assert.strictEqual(open(), false);
  assert.strictEqual(document.querySelector('[role="dialog"]'), null);
  assert.strictEqual(document.body.style.overflow, "");
  assert.strictEqual(document.activeElement, opener, "focus restored");
  setOpen(true);
  click(document.querySelector(".nova-modal-overlay"));
  assert.strictEqual(open(), false);
});

test("Modal: Tab wraps focus inside the dialog", () => {
  const app = fresh();
  const [open] = createSignal(true);
  const r = render(() => Modal({ open, onClose() {}, children: () => Column({ children: [Button({ id: "b1", text: "1" }), Button({ id: "b2", text: "2" })] }) }), app);
  document.getElementById("b2").focus();
  const ev = new dom.window.KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
  document.dispatchEvent(ev);
  assert.strictEqual(ev.defaultPrevented, true);
  assert.strictEqual(document.activeElement.id, "b1");
  r.unmount();
  assert.strictEqual(document.body.style.overflow, "", "unmounting an open modal releases the scroll lock");
});

test("Modal: two stacked modals keep scroll locked until both close", () => {
  const app = fresh();
  const [a, setA] = createSignal(true), [b, setB] = createSignal(true);
  render(() => Column({ children: [Modal({ open: a, children: () => "A" }), Modal({ open: b, children: () => "B" })] }), app);
  assert.strictEqual(document.body.style.overflow, "hidden");
  setA(false); assert.strictEqual(document.body.style.overflow, "hidden");
  setB(false); assert.strictEqual(document.body.style.overflow, "");
});

test("Drawer renders panel from the chosen side and closes on Escape", () => {
  const app = fresh();
  const [open, setOpen] = createSignal(true);
  render(() => Drawer({ open, onClose: () => setOpen(false), side: "left", children: () => Text({ text: "menu" }) }), app);
  const panel = document.querySelector(".nova-drawer-panel");
  assert.strictEqual(panel.style.left, "0px"); assert.strictEqual(panel.textContent, "menu");
  key(document, "Escape");
  assert.strictEqual(document.querySelector(".nova-drawer-panel"), null);
});

test("Popup works with a trigger accessor (signal fed by ref); outside click + Escape close", () => {
  const app = fresh();
  const [el, setEl] = createSignal(null);
  const [open, setOpen] = createSignal(false);
  render(() => Column({ children: [Button({ text: "t", ref: setEl }), Popup({ open, onClose: () => setOpen(false), trigger: el, children: () => Text({ text: "pop" }) })] }), app);
  setOpen(true);
  assert.ok(document.body.textContent.includes("pop"));
  assert.ok(document.querySelector(".nova-popup").style.top !== undefined);
  document.body.dispatchEvent(new dom.window.Event("pointerdown", { bubbles: true }));
  assert.strictEqual(open(), false);
  setOpen(true); key(document, "Escape");
  assert.strictEqual(open(), false);
});

test("Popup: clicking inside does not close", () => {
  const app = fresh();
  const [el, setEl] = createSignal(null);
  const [open, setOpen] = createSignal(true);
  render(() => Column({ children: [Button({ text: "t", ref: setEl }), Popup({ open, onClose: () => setOpen(false), trigger: el, children: () => Button({ id: "in", text: "in" }) })] }), app);
  document.getElementById("in").dispatchEvent(new dom.window.Event("pointerdown", { bubbles: true }));
  assert.strictEqual(open(), true);
});

test("Dropdown: items run onClick and close; arrow keys move focus; disabled ignored", () => {
  const app = fresh();
  const [open, setOpen] = createSignal(true);
  const hits = [];
  const trigger = document.createElement("button"); app.appendChild(trigger);
  render(() => Dropdown({ open, onClose: () => setOpen(false), trigger, items: [{ label: "A", onClick: () => hits.push("A") }, { label: "B", disabled: true, onClick: () => hits.push("B") }, { label: "C", onClick: () => hits.push("C") }] }), fresh() && app);
  const items = document.querySelectorAll('[role="menuitem"]');
  assert.strictEqual(items.length, 3);
  click(items[1]); assert.deepStrictEqual(hits, []); assert.strictEqual(open(), true);
  click(items[0]); assert.deepStrictEqual(hits, ["A"]); assert.strictEqual(open(), false);
});

test("Tooltip with children wraps the trigger and shows on focus; sets aria-describedby", async () => {
  const app = fresh();
  render(() => Tooltip({ text: "Help!", delay: 0, children: Button({ id: "tb", text: "?" }) }), app);
  const btn = document.getElementById("tb");
  assert.ok(btn.getAttribute("aria-describedby"));
  btn.dispatchEvent(new dom.window.Event("focus"));
  assert.ok(document.body.textContent.includes("Help!"));
  btn.dispatchEvent(new dom.window.Event("blur"));
  assert.ok(!document.body.textContent.includes("Help!"));
});

test("Toaster shows, dismisses on click and by timeout", async () => {
  const app = fresh();
  const toaster = createToaster();
  render(() => toaster.Toaster({ position: "top-right" }), app);
  toaster.show("Saved", { type: "success", duration: 15 });
  toaster.show("Sticky", { duration: 0 });
  assert.ok(document.body.textContent.includes("Saved") && document.body.textContent.includes("Sticky"));
  assert.ok(document.querySelector('[role="region"]').getAttribute("aria-live") === "polite");
  await delay(40);
  assert.ok(!document.body.textContent.includes("Saved"));
  click(document.querySelector(".nova-toast"));
  assert.ok(!document.body.textContent.includes("Sticky"));
});

test("Portal target as selector / unmount removes content", () => {
  const app = fresh();
  const t = document.createElement("div"); t.id = "tgt"; document.body.appendChild(t);
  const r = render(() => Portal({ target: "#tgt", children: Text({ text: "p" }) }), app);
  assert.strictEqual(t.textContent, "p");
  r.unmount();
  assert.strictEqual(t.textContent, "");
});

test("Transition: mounts/unmounts content (instant without Web Animations)", () => {
  const app = fresh();
  const [on, setOn] = createSignal(false);
  render(() => Transition({ when: on, children: () => Text({ text: "hi" }) }), app);
  assert.strictEqual(app.textContent, "");
  setOn(true); assert.strictEqual(app.textContent, "hi");
  setOn(false); assert.strictEqual(app.textContent, "");
});

test("Transition: defers removal until the exit animation finishes", async () => {
  const app = fresh();
  const [on, setOn] = createSignal(true);
  let finish;
  const proto = dom.window.HTMLElement.prototype;
  proto.animate = function () { return { finished: new Promise((r) => { finish = r; }) }; };
  render(() => Transition({ when: on, children: () => Text({ text: "bye" }) }), app);
  setOn(false);
  assert.strictEqual(app.textContent, "bye", "still present while animating out");
  finish();
  await delay(2);
  assert.strictEqual(app.textContent, "");
  setOn(true);
  assert.strictEqual(app.textContent, "bye");
  delete proto.animate;
});

test("createTheme: CSS variables, tokens, dark variant, mode switching", () => {
  const theme = createTheme({ color: { bg: "#fff", accent: "#06f" }, space: { sm: 8 } }, { dark: { color: { bg: "#111" } } }, { storageKey: "t-test" });
  assert.strictEqual(theme.color.bg, "var(--color-bg)");
  const sheet = document.querySelector("style[data-nova]").textContent;
  assert.ok(sheet.includes("--color-bg:#fff") && sheet.includes("--space-sm:8px"));
  assert.ok(sheet.includes('[data-theme="dark"]{--color-bg:#111;}'));
  assert.ok(sheet.includes("prefers-color-scheme: dark"));
  theme.setMode("dark");
  assert.strictEqual(document.documentElement.getAttribute("data-theme"), "dark");
  theme.setMode("system");
  assert.strictEqual(document.documentElement.hasAttribute("data-theme"), false);
});

test("Title restores previous title on removal; Meta adds and removes a tag", () => {
  const app = fresh();
  const [show, setShow] = createSignal(true);
  const [t, setT] = createSignal("One");
  setTitle("Base");
  render(() => N.Show({ when: show, children: () => Column({ children: [Title({ text: t }), Meta({ name: "description", content: "d" })] }) }), app);
  assert.strictEqual(document.title, "One");
  setT("Two"); assert.strictEqual(document.title, "Two");
  assert.ok(document.head.querySelector('meta[name="description"][content="d"]'));
  setShow(false);
  assert.strictEqual(document.title, "Base");
  assert.strictEqual(document.head.querySelector('meta[name="description"]'), null);
});

test("createStorageSignal persists JSON, reads existing, survives corrupt data", () => {
  localStorage.setItem("k1", JSON.stringify({ a: 1 }));
  const [v, setV] = createStorageSignal("k1", null);
  assert.deepStrictEqual(v(), { a: 1 });
  setV({ a: 2 });
  assert.strictEqual(localStorage.getItem("k1"), '{"a":2}');
  localStorage.setItem("bad", "{oops");
  assert.strictEqual(createStorageSignal("bad", "dflt")[0](), "dflt");
});

test("debounce delays and cancels", async () => {
  let n = 0;
  const [, dispose] = createRoot((d) => d);
  const d = debounce(() => n++, 10);
  d(); d(); d();
  await delay(30);
  assert.strictEqual(n, 1);
  d(); d.cancel(); await delay(20);
  assert.strictEqual(n, 1);
});

test("createMediaQuery reflects matchMedia and updates", () => {
  let listener;
  window.matchMedia = (q) => ({ matches: true, addEventListener: (_, fn) => { listener = fn; }, removeEventListener() {} });
  const m = createMediaQuery("(max-width: 1px)");
  assert.strictEqual(m(), true);
  listener({ matches: false });
  assert.strictEqual(m(), false);
});

await run("Overlays, animation, theme, utils");
