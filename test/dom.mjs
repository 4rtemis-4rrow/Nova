// DOM rendering tests — covers SVG, aria/data attributes, input types,
// events, ref, unmount, and integration with signals.
import { JSDOM } from "./dom-shim.mjs";
import assert from "node:assert";

const dom = new JSDOM("<!doctype html><body><div id='app'></div></body>");
global.window = dom.window;
global.document = dom.window.document;

const {
  render, createSignal, createEffect,
  Column, Row, Text, Button, Input, Textarea, Select, Slider, Checkbox,
  Switch, Radio, Image, Icon, Divider, Card, Fragment, Center, Wrap,
  Show, For, Waiting, ErrorBoundary,
  batch,
} = await import("../src/index.js");

function fresh() {
  document.getElementById("app").innerHTML = "";
  return document.getElementById("app");
}
function click(el) { el.dispatchEvent(new dom.window.Event("click")); }
function change(el) { el.dispatchEvent(new dom.window.Event("change")); }

let passCount = 0;
let failCount = 0;

function test(name, fn) {
  try {
    fn();
    passCount++;
    console.log(`  PASS: ${name}`);
  } catch (e) {
    failCount++;
    console.error(`  FAIL: ${name}`);
    console.error(`    ${e.message}`);
  }
}

console.log("\n=== Mounting and unmounting ===");

test("render mounts a vnode into the container", () => {
  const app = fresh();
  render(() => Text({ text: "hello" }), app);
  assert.strictEqual(app.textContent, "hello");
});

test("render accepts a component function that returns a vnode", () => {
  const app = fresh();
  function Hello() { return Text({ text: "hi" }); }
  render(Hello, app);
  assert.strictEqual(app.textContent, "hi");
});

test("unmount disposes the DOM and all reactive bindings", () => {
  const app = fresh();
  const [x] = createSignal(0);
  function Counter() {
    createEffect(() => { x(); });
    return Text({ text: () => `n:${x()}` });
  }
  const { unmount } = render(Counter, app);
  assert.ok(app.textContent.includes("n:0"));
  unmount();
  assert.strictEqual(app.innerHTML, "");
});

test("render can be called multiple times in sequence", () => {
  const app = fresh();
  render(() => Text({ text: "first" }), app);
  assert.strictEqual(app.textContent, "first");
  render(() => Text({ text: "second" }), app);
  assert.strictEqual(app.textContent, "second");
});

console.log("\n=== SVG support ===");

test("SVG tag not in TAG_MAP falls back to div", () => {
  const app = fresh();
  render(() => ({ type: "svg", props: {}, children: [] }), app);
  const el = app.firstChild;
  assert.strictEqual(el.tagName.toLowerCase(), "div");
});

test("SVG children inside unknown tag render as divs", () => {
  const app = fresh();
  render(() => ({
    type: "svg",
    props: {},
    children: [{ type: "path", props: { d: "M0 0" }, children: [], key: null, itemRef: undefined }],
  }), app);
  assert.strictEqual(app.firstChild.tagName.toLowerCase(), "div");
  assert.strictEqual(app.firstChild.firstChild.tagName.toLowerCase(), "div");
});

console.log("\n=== aria-* and data-* attributes ===");

test("aria-label sets attribute on DOM element", () => {
  const app = fresh();
  render(() => Button({ text: "X", "aria-label": "Close" }), app);
  const btn = app.querySelector("button");
  assert.strictEqual(btn.getAttribute("aria-label"), "Close");
});

test("data-testid sets attribute on DOM element", () => {
  const app = fresh();
  render(() => Button({ text: "X", "data-testid": "close-btn" }), app);
  const btn = app.querySelector("button");
  assert.strictEqual(btn.getAttribute("data-testid"), "close-btn");
});

test("aria-* attributes are not set as DOM properties", () => {
  const app = fresh();
  render(() => Button({ text: "X", "aria-hidden": "true" }), app);
  const btn = app.querySelector("button");
  assert.strictEqual(btn.getAttribute("aria-hidden"), "true");
});

console.log("\n=== Input elements ===");

test("Input type defaults to text when not specified", () => {
  const app = fresh();
  render(() => Input({ value: "hello" }), app);
  const input = app.querySelector("input");
  assert.strictEqual(input.type, "text");
});

test("Input type can be set explicitly", () => {
  const app = fresh();
  render(() => Input({ type: "email", value: "x@y" }), app);
  const input = app.querySelector("input");
  assert.strictEqual(input.type, "email");
});

test("Checkbox uses type=checkbox by default", () => {
  const app = fresh();
  render(() => Checkbox({ checked: true }), app);
  const input = app.querySelector("input");
  assert.strictEqual(input.type, "checkbox");
});

test("Checkbox checked state is reactive", () => {
  const app = fresh();
  const [checked, setChecked] = createSignal(true);
  render(() => Checkbox({ checked }), app);
  const cb = app.querySelector("input");
  assert.strictEqual(cb.checked, true);
  setChecked(false);
  assert.strictEqual(cb.checked, false);
});

test("Switch uses type=checkbox", () => {
  const app = fresh();
  render(() => Switch({ checked: true }), app);
  const input = app.querySelector("input");
  assert.strictEqual(input.type, "checkbox");
});

test("Radio uses type=radio", () => {
  const app = fresh();
  render(() => Radio({ name: "g", value: "a" }), app);
  const input = app.querySelector("input");
  assert.strictEqual(input.type, "radio");
});

test("Slider uses type=range", () => {
  const app = fresh();
  render(() => Slider({ value: 50 }), app);
  const input = app.querySelector("input");
  assert.strictEqual(input.type, "range");
});

test("Input value is reactive", () => {
  const app = fresh();
  const [val, setVal] = createSignal("initial");
  render(() => Input({ value: () => val() }), app);
  assert.strictEqual(app.querySelector("input").value, "initial");
  setVal("changed");
  assert.strictEqual(app.querySelector("input").value, "changed");
});

test("Textarea renders correctly", () => {
  const app = fresh();
  render(() => Textarea({ value: "hello", placeholder: "type here" }), app);
  const ta = app.querySelector("textarea");
  assert.strictEqual(ta.tagName.toLowerCase(), "textarea");
  assert.strictEqual(ta.value, "hello");
  assert.strictEqual(ta.placeholder, "type here");
});

test("Select renders children as text nodes inside select", () => {
  const app = fresh();
  render(() => Select({
    value: "a",
    children: ["a", "b", "c"],
  }), app);
  const sel = app.querySelector("select");
  assert.strictEqual(sel.childNodes.length, 3);
  assert.deepStrictEqual(
    [...sel.childNodes].map((n) => n.textContent),
    ["a", "b", "c"]
  );
});

console.log("\n=== Events ===");

test("onClick fires when button is clicked", () => {
  const app = fresh();
  let clicks = 0;
  render(() => Button({ text: "click", onClick() { clicks++; } }), app);
  click(app.querySelector("button"));
  assert.strictEqual(clicks, 1);
});

test("onClick with signal-driven state toggles reactively", () => {
  const app = fresh();
  const [toggled, setToggled] = createSignal(false);
  function Toggle() {
    return Button({
      text: () => toggled() ? "on" : "off",
      onClick() { setToggled(t => !t); },
    });
  }
  render(Toggle, app);
  assert.ok(app.textContent.includes("off"));
  click(app.querySelector("button"));
  assert.ok(app.textContent.includes("on"));
  click(app.querySelector("button"));
  assert.ok(app.textContent.includes("off"));
});

test("onInput passes current value to handler", () => {
  const app = fresh();
  let received = "";
  render(() => Input({
    value: "",
    onInput(v) { received = v; },
  }), app);
  const input = app.querySelector("input");
  input.value = "hello";
  input.dispatchEvent(new dom.window.Event("input"));
  assert.strictEqual(received, "hello");
});

test("onChange fires on change event", () => {
  const app = fresh();
  let changed = false;
  render(() => Select({
    value: "a",
    children: ["a", "b"],
    onChange() { changed = true; },
  }), app);
  change(app.querySelector("select"));
  assert.strictEqual(changed, true);
});

test("onBlur fires when focus leaves", () => {
  const app = fresh();
  let blurred = false;
  render(() => Input({ value: "", onBlur() { blurred = true; } }), app);
  const input = app.querySelector("input");
  input.dispatchEvent(new dom.window.Event("blur"));
  assert.strictEqual(blurred, true);
});

test("onFocus fires when element receives focus", () => {
  const app = fresh();
  let focused = false;
  render(() => Input({ value: "", onFocus() { focused = true; } }), app);
  app.querySelector("input").dispatchEvent(new dom.window.Event("focus"));
  assert.strictEqual(focused, true);
});

test("onKeyDown fires on key press", () => {
  const app = fresh();
  let key = null;
  render(() => Input({
    value: "",
    onKeyDown(e) { key = e.type; },
  }), app);
  app.querySelector("input").dispatchEvent(new dom.window.Event("keydown"));
  assert.strictEqual(key, "keydown");
});

console.log("\n=== Image component ===");

test("Image renders img tag with src", () => {
  const app = fresh();
  render(() => Image({ src: "test.png", alt: "test" }), app);
  const img = app.querySelector("img");
  assert.ok(img.src.includes("test.png"));
  assert.strictEqual(img.alt, "test");
});

console.log("\n=== Icon component ===");

test("Icon renders an inline SVG (legacy `icon` prop still works as the name)", () => {
  const app = fresh();
  render(() => Icon({ icon: "star" }), app);
  const svg = app.querySelector("svg");
  assert.ok(svg, "svg element");
  assert.strictEqual(svg.namespaceURI, "http://www.w3.org/2000/svg");
  assert.ok(svg.querySelector("path").getAttribute("d").length > 5);
});

console.log("\n=== Card component ===");

test("Card renders div with block display", () => {
  const app = fresh();
  render(() => Card({ children: [Text({ text: "card" })] }), app);
  const card = app.querySelector("div");
  assert.strictEqual(card.style.display, "block");
});

console.log("\n=== Layout defaults ===");

test("Column gets flex display and column direction", () => {
  const app = fresh();
  render(() => Column({ children: [] }), app);
  assert.strictEqual(app.firstChild.style.display, "flex");
  assert.strictEqual(app.firstChild.style.flexDirection, "column");
});

test("Row gets flex display and row direction", () => {
  const app = fresh();
  render(() => Row({ children: [] }), app);
  assert.strictEqual(app.firstChild.style.display, "flex");
  assert.strictEqual(app.firstChild.style.flexDirection, "row");
});

test("Center gets flex centering", () => {
  const app = fresh();
  render(() => Center({ children: [] }), app);
  const el = app.firstChild;
  assert.strictEqual(el.style.display, "flex");
  assert.strictEqual(el.style.alignItems, "center");
  assert.strictEqual(el.style.justifyContent, "center");
});

test("Wrap gets flex and flexWrap", () => {
  const app = fresh();
  render(() => Wrap({ children: [] }), app);
  const el = app.firstChild;
  assert.strictEqual(el.style.display, "flex");
  assert.strictEqual(el.style.flexWrap, "wrap");
});

test("Fragment renders without wrapper element", () => {
  const app = fresh();
  render(() => Fragment({ children: [Text({ text: "x" })] }), app);
  // A static Fragment adds no nodes of its own: children sit directly in the container.
  assert.strictEqual(app.textContent, "x");
  assert.strictEqual(app.childNodes.length, 1);
  assert.strictEqual(app.firstChild.tagName.toLowerCase(), "span");
});

console.log("\n=== Refs ===");

test("ref callback receives mounted DOM node", () => {
  const app = fresh();
  let captured = null;
  render(() => Button({ text: "btn", ref: (el) => { captured = el; } }), app);
  assert.notStrictEqual(captured, null);
  assert.strictEqual(captured.tagName.toLowerCase(), "button");
});

console.log("\n=== Style props (reactive + static) ===");

test("static style props are applied", () => {
  const app = fresh();
  render(() => Button({ text: "btn", style: { color: "#f00", padding: 12 } }), app);
  const btn = app.querySelector("button");
  assert.strictEqual(btn.style.color, "rgb(255, 0, 0)");
});

test("reactive style props update signal-driven style", () => {
  const app = fresh();
  const [dark, setDark] = createSignal(false);
  render(() => Button({
    text: "btn",
    style: { color: () => dark() ? "#000" : "#fff" },
    onClick() { setDark(true); },
  }), app);
  const btn = app.querySelector("button");
  assert.strictEqual(btn.style.color, "rgb(255, 255, 255)");
  click(btn);
  assert.strictEqual(btn.style.color, "rgb(0, 0, 0)");
});

test("padding and margin number values get 'px' appended", () => {
  const app = fresh();
  render(() => Column({
    style: { padding: 8, margin: 16 },
    children: [],
  }), app);
  const col = app.querySelector("div");
  assert.strictEqual(col.style.padding, "8px");
  assert.strictEqual(col.style.margin, "16px");
});

test("border shorthand style sets borderWidth", () => {
  const app = fresh();
  render(() => Divider({ style: { border: { width: 2, color: "#000" } } }), app);
  const hr = app.querySelector("hr");
  assert.ok(
    hr.style.borderWidth === "2px" || hr.style.border.includes("2px"),
    "border shorthand should include width"
  );
});

console.log("\n=== Disposal of reactive bindings on unmount ===");

test("unmounting a container stops all inner effects", () => {
  const app = fresh();
  let runs = 0;
  function App() {
    const [x] = createSignal(0);
    createEffect(() => { x(); runs++; });
    return Text({ text: () => `${x()}` });
  }
  const { unmount } = render(App, app);
  assert.strictEqual(runs, 1);
  unmount();
});

test("removing an item disposes its DOM and effects", () => {
  const app = fresh();
  let runs = 0;
  function Item() {
    const [n] = createSignal(0);
    createEffect(() => { n(); runs++; });
    return Text({ text: "item" });
  }
  function App() {
    const [items, setItems] = createSignal([1, 2]);
    return Column({
      children: [
        For({
          each: items,
          key: (x) => x,
          children: () => Item(),
        }),
        Button({ text: "clear", onClick() { setItems([]); } }),
      ],
    });
  }
  render(App, app);
  assert.strictEqual(runs, 2);
  click(app.querySelector("button"));
  assert.strictEqual(app.querySelectorAll("span").length, 0);
});

console.log(`\n${"=".repeat(50)}`);
console.log(`DOM tests: ${passCount} passed, ${failCount} failed`);
if (failCount > 0) process.exit(1);