// Portal tests — covers Portal mounting, disposal, and the higher-level
// components built on top (Modal, Popup, Dropdown, Tooltip).
import { JSDOM } from "./dom-shim.mjs";
import assert from "node:assert";

const dom = new JSDOM("<!doctype html><body><div id='app'></div></body>");
global.window = dom.window;
global.document = dom.window.document;

const {
  render, createSignal, createEffect,
  Portal, Modal, Popup, Dropdown, Tooltip,
  Text, Button, Column, Fragment,
  batch,
} = await import("../src/index.js");

let currentUnmount = null;

function fresh() {
  // Unmount previous render first
  if (currentUnmount) {
    currentUnmount();
    currentUnmount = null;
  }
  document.getElementById("app").innerHTML = "";
  // Also clear portal target between tests
  const target = document.getElementById("portal-target");
  if (target) target.innerHTML = "";
  // Remove any stray elements added to body by portal tests
  const body = document.body;
  for (let i = body.childNodes.length - 1; i >= 0; i--) {
    const child = body.childNodes[i];
    if (child.id !== "portal-target" && child.id !== "app") {
      body.removeChild(child);
    }
  }
  return document.getElementById("app");
}

function renderAndTrack(fn, container) {
  const result = render(fn, container);
  currentUnmount = result.unmount;
  return result;
}

function click(el) { el.dispatchEvent(new dom.window.Event("click")); }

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

// Create a target element for portal tests
const portalTarget = document.createElement("div");
portalTarget.id = "portal-target";
document.body.appendChild(portalTarget);

console.log("\n=== Portal ===");

test("Portal renders children into target element", () => {
  const app = fresh();
  renderAndTrack(() => Portal({
    target: portalTarget,
    children: [Text({ text: "portal content" })],
  }), app);
  assert.strictEqual(portalTarget.textContent, "portal content");
});

test("Portal keeps comment anchors in source location", () => {
  const app = fresh();
  renderAndTrack(() => Portal({
    target: portalTarget,
    children: [Text({ text: "x" })],
  }), app);
  // The app container keeps a single comment marking the portal's logical position
  assert.strictEqual(app.childNodes.length, 1);
  assert.strictEqual(app.childNodes[0].nodeType, 8); // Comment
  assert.strictEqual(app.textContent, "");
});

test("Portal with dynamic children updates reactively", () => {
  const app = fresh();
  const [text, setText] = createSignal("initial");
  renderAndTrack(() => Portal({
    target: portalTarget,
    children: () => Text({ text: () => text() }),
  }), app);
  assert.strictEqual(portalTarget.textContent, "initial");
  setText("updated");
  assert.strictEqual(portalTarget.textContent, "updated");
});

test("Portal defaults target to document.body", () => {
  const app = fresh();
  renderAndTrack(() => Portal({
    children: [Text({ text: "body content" })],
  }), app);
  assert.ok(document.body.textContent.includes("body content"));
});

test("Portal disposal removes content from target", () => {
  const app = fresh();
  const { unmount } = renderAndTrack(() => Portal({
    target: portalTarget,
    children: [Text({ text: "temp" })],
  }), app);
  assert.strictEqual(portalTarget.textContent, "temp");
  unmount();
  currentUnmount = null;
  assert.strictEqual(portalTarget.textContent, "");
});

test("Portal with Show conditionally renders content", () => {
  const app = fresh();
  const [show, setShow] = createSignal(true);
  renderAndTrack(() => Portal({
    target: portalTarget,
    children: () => {
      if (!show()) return [];
      return [Text({ text: "conditional" })];
    },
  }), app);
  assert.strictEqual(portalTarget.textContent, "conditional");
  setShow(false);
  assert.strictEqual(portalTarget.textContent, "");
  setShow(true);
  assert.strictEqual(portalTarget.textContent, "conditional");
});

test("Portal with For renders a list", () => {
  const app = fresh();
  const [items, setItems] = createSignal(["a", "b", "c"]);
  renderAndTrack(() => Portal({
    target: portalTarget,
    children: () => items().map((item, i) =>
      Text({ text: item, key: i })
    ),
  }), app);
  assert.strictEqual(portalTarget.textContent, "abc");
  setItems(["d", "e"]);
  assert.strictEqual(portalTarget.textContent, "de");
});

console.log("\n=== Modal ===");

test("Modal renders nothing when closed", () => {
  const app = fresh();
  const [open] = createSignal(false);
  renderAndTrack(() => Modal({
    open,
    onClose: () => {},
    children: () => Text({ text: "modal content" }),
  }), app);
  // Modal content should not be in the app container
  assert.ok(!app.textContent.includes("modal content"));
});

test("Modal renders content when open", () => {
  const app = fresh();
  const [open] = createSignal(true);
  renderAndTrack(() => Modal({
    open,
    onClose: () => {},
    children: () => Text({ text: "modal content" }),
  }), app);
  // Modal renders into document.body via Portal
  assert.ok(document.body.textContent.includes("modal content"));
});

test("Modal toggles visibility reactively", () => {
  const app = fresh();
  const [open, setOpen] = createSignal(false);
  renderAndTrack(() => Modal({
    open,
    onClose: () => setOpen(false),
    children: () => Text({ text: "toggle modal" }),
  }), app);
  assert.ok(!document.body.textContent.includes("toggle modal"));
  setOpen(true);
  assert.ok(document.body.textContent.includes("toggle modal"));
  setOpen(false);
  assert.ok(!document.body.textContent.includes("toggle modal"));
});

test("Modal renders title", () => {
  const app = fresh();
  const [open] = createSignal(true);
  renderAndTrack(() => Modal({
    open,
    onClose: () => {},
    title: "My Title",
    children: () => Text({ text: "body" }),
  }), app);
  assert.ok(document.body.textContent.includes("My Title"));
});

test("Modal renders footer", () => {
  const app = fresh();
  const [open] = createSignal(true);
  renderAndTrack(() => Modal({
    open,
    onClose: () => {},
    children: () => Text({ text: "body" }),
    footer: () => Text({ text: "footer" }),
  }), app);
  assert.ok(document.body.textContent.includes("footer"));
});

console.log("\n=== Popup ===");

test("Popup renders nothing when closed", () => {
  const app = fresh();
  const [open] = createSignal(false);
  const trigger = document.createElement("button");
  renderAndTrack(() => Popup({
    open,
    onClose: () => {},
    trigger,
    children: () => Text({ text: "popup content" }),
  }), app);
  assert.ok(!document.body.textContent.includes("popup content"));
});

test("Popup renders content when open", () => {
  const app = fresh();
  const [open] = createSignal(true);
  const trigger = document.createElement("button");
  document.body.appendChild(trigger);
  renderAndTrack(() => Popup({
    open,
    onClose: () => {},
    trigger,
    children: () => Text({ text: "popup open" }),
  }), app);
  assert.ok(document.body.textContent.includes("popup open"));
  document.body.removeChild(trigger);
});

console.log("\n=== Dropdown ===");

test("Dropdown renders nothing when closed", () => {
  const app = fresh();
  const [open] = createSignal(false);
  const trigger = document.createElement("button");
  renderAndTrack(() => Dropdown({
    open,
    onClose: () => {},
    trigger,
    items: [{ label: "Item 1", onClick: () => {} }],
  }), app);
  assert.ok(!document.body.textContent.includes("Item 1"));
});

test("Dropdown renders items when open", () => {
  const app = fresh();
  const [open] = createSignal(true);
  const trigger = document.createElement("button");
  document.body.appendChild(trigger);
  renderAndTrack(() => Dropdown({
    open,
    onClose: () => {},
    trigger,
    items: [
      { label: "Edit", onClick: () => {} },
      { label: "Delete", onClick: () => {} },
    ],
  }), app);
  assert.ok(document.body.textContent.includes("Edit"));
  assert.ok(document.body.textContent.includes("Delete"));
  document.body.removeChild(trigger);
});

test("Dropdown item click calls onClick and onClose", () => {
  const app = fresh();
  const [open, setOpen] = createSignal(true);
  let itemClicked = false;
  let closed = false;
  const trigger = document.createElement("button");
  document.body.appendChild(trigger);
  renderAndTrack(() => Dropdown({
    open,
    onClose: () => { closed = true; },
    trigger,
    items: [
      { label: "Click Me", onClick: () => { itemClicked = true; } },
    ],
  }), app);
  // Find the dropdown item and click it
  const items = document.body.querySelectorAll(".nova-dropdown-item");
  assert.strictEqual(items.length, 1);
  click(items[0]);
  assert.strictEqual(itemClicked, true);
  assert.strictEqual(closed, true);
  document.body.removeChild(trigger);
});

console.log("\n=== Tooltip ===");

test("Tooltip renders nothing initially", () => {
  const app = fresh();
  const trigger = document.createElement("button");
  renderAndTrack(() => Tooltip({
    text: "tooltip text",
    trigger,
  }), app);
  assert.ok(!document.body.textContent.includes("tooltip text"));
});

// Async tooltip test — run at the end
async function runTooltipTest() {
  const app = fresh();
  const trigger = document.createElement("button");
  document.body.appendChild(trigger);
  renderAndTrack(() => Tooltip({
    text: "hover tooltip",
    trigger,
    delay: 0,
  }), app);
  // Simulate mouseenter
  trigger.dispatchEvent(new dom.window.Event("mouseenter"));
  // Wait for the timeout (delay=0, but setTimeout(0) is still async)
  await new Promise(r => setTimeout(r, 10));
  try {
    assert.ok(document.body.textContent.includes("hover tooltip"));
    console.log("  PASS: Tooltip shows on mouseenter");
    passCount++;
  } catch (e) {
    console.error("  FAIL: Tooltip shows on mouseenter");
    console.error(`    ${e.message}`);
    failCount++;
  }
  document.body.removeChild(trigger);
}

// Run everything and report
async function main() {
  await runTooltipTest();

  console.log(`\n${"=".repeat(50)}`);
  console.log(`Portal tests: ${passCount} passed, ${failCount} failed`);
  if (failCount > 0) process.exit(1);
}

main();