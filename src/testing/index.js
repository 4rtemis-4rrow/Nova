// Testing helpers for Nova apps. Works with the built-in fake DOM (no
// dependencies) or any DOM already on globalThis (jsdom, happy-dom, a browser).
//
//   import { renderForTest, fire, waitFor } from "nova/testing";
//
//   const t = renderForTest(() => Counter());
//   fire.click(t.getByRole("button", { name: "+1" }));
//   t.getByText("Clicked 1 times");
//   t.cleanup();

import { installFakeDom } from "./dom.js";
import { render } from "../dom-renderer.js";
import { Router } from "../router.js";
import { flushTransitions } from "../signal.js";

export { installFakeDom, FakeDOM } from "./dom.js";

const mounted = new Set();

function ensureDom() {
  if (typeof document === "undefined") installFakeDom();
}

const norm = (s) => String(s).replace(/\s+/g, " ").trim();

const IMPLICIT_ROLES = {
  button: "button", a: "link", nav: "navigation", main: "main", header: "banner", footer: "contentinfo", aside: "complementary",
  h1: "heading", h2: "heading", h3: "heading", h4: "heading", h5: "heading", h6: "heading", ul: "list", ol: "list", li: "listitem",
  select: "combobox", textarea: "textbox", img: "img", table: "table", form: "form", dialog: "dialog", progress: "progressbar", hr: "separator",
  tr: "row", td: "cell", th: "columnheader", section: "region", article: "article",
};
function roleOf(el) {
  const explicit = el.getAttribute("role");
  if (explicit) return explicit;
  const tag = el.localName;
  if (tag === "input") {
    const t = el.type;
    return t === "checkbox" ? "checkbox" : t === "radio" ? "radio" : t === "range" ? "slider" : t === "button" || t === "submit" ? "button" : "textbox";
  }
  if (tag === "a") return el.hasAttribute("href") ? "link" : null;
  return IMPLICIT_ROLES[tag] || null;
}

function accessibleName(el) {
  const label = el.getAttribute("aria-label");
  if (label) return norm(label);
  const by = el.getAttribute("aria-labelledby");
  if (by) {
    const text = by.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map((n) => n.textContent).join(" ");
    if (text) return norm(text);
  }
  if (el.id) {
    const lab = document.querySelector(`label[for="${el.id}"]`);
    if (lab) return norm(lab.textContent);
  }
  if (el.localName === "img") return norm(el.getAttribute("alt") || "");
  if (el.localName === "input" && el.type === "submit") return norm(el.value);
  return norm(el.textContent);
}

const matcher = (pattern, exact) => (text) => {
  if (pattern instanceof RegExp) return pattern.test(text);
  return exact ? text === norm(pattern) : text.toLowerCase().includes(norm(pattern).toLowerCase());
};

function bind(container) {
  const all = (sel) => Array.from(container.querySelectorAll(sel));
  const queryAllByText = (text, { exact = true, selector = "*" } = {}) => {
    const m = matcher(text, exact);
    return all(selector).filter((el) => {
      // match on an element's own text so parents of a match don't also match
      let own = "";
      for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) own += n.data;
      return own.trim() !== "" && m(norm(own));
    });
  };
  const queryAllByRole = (role, { name, exact = true } = {}) => {
    const m = name === undefined ? null : matcher(name, exact);
    return all("*").filter((el) => roleOf(el) === role && (!m || m(accessibleName(el))));
  };
  const queryAllByLabelText = (text, { exact = true } = {}) => {
    const m = matcher(text, exact);
    const out = [];
    for (const lab of all("label")) {
      if (!m(norm(lab.textContent))) continue;
      const id = lab.getAttribute("for");
      const target = id ? document.getElementById(id) : lab.querySelector("input,select,textarea");
      if (target) out.push(target);
    }
    for (const el of all("[aria-label]")) if (m(norm(el.getAttribute("aria-label"))) && !out.includes(el)) out.push(el);
    return out;
  };
  const one = (list, what) => {
    if (list.length === 0) throw new Error(`Nova testing: nothing found for ${what}\n\nCurrent DOM:\n${container.innerHTML}`);
    if (list.length > 1) throw new Error(`Nova testing: found ${list.length} elements for ${what}; use queryAll… or be more specific`);
    return list[0];
  };
  return {
    queryAll: (sel) => all(sel),
    query: (sel) => container.querySelector(sel),
    queryAllByText, queryAllByRole, queryAllByLabelText,
    queryByText: (t, o) => queryAllByText(t, o)[0] || null,
    queryByRole: (r, o) => queryAllByRole(r, o)[0] || null,
    queryByLabelText: (t, o) => queryAllByLabelText(t, o)[0] || null,
    getByText: (t, o) => one(queryAllByText(t, o), `text ${t}`),
    getByRole: (r, o) => one(queryAllByRole(r, o), `role ${r}${o && o.name !== undefined ? ` named ${o.name}` : ""}`),
    getByLabelText: (t, o) => one(queryAllByLabelText(t, o), `label ${t}`),
  };
}

/** Event helpers. Handlers run synchronously, so the DOM is updated when they return. */
export const fire = {
  click: (el, init = {}) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, ...init })),
  dblClick: (el) => el.dispatchEvent(new window.MouseEvent("dblclick", { bubbles: true, cancelable: true })),
  /** Sets the value and fires `input` (what onInput/bind listen to). */
  input: (el, value) => { el.value = value; return el.dispatchEvent(new window.Event("input", { bubbles: true })); },
  change: (el, value) => { if (value !== undefined) el.value = value; return el.dispatchEvent(new window.Event("change", { bubbles: true })); },
  check: (el, checked = true) => { el.checked = checked; el.dispatchEvent(new window.Event("input", { bubbles: true })); return el.dispatchEvent(new window.Event("change", { bubbles: true })); },
  keyDown: (el, key, init = {}) => el.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init })),
  keyUp: (el, key, init = {}) => el.dispatchEvent(new window.KeyboardEvent("keyup", { key, bubbles: true, cancelable: true, ...init })),
  submit: (el) => el.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })),
  focus: (el) => el.focus(),
  blur: (el) => { el.dispatchEvent(new window.Event("blur")); el.blur(); },
  mouseEnter: (el) => el.dispatchEvent(new window.Event("mouseenter")),
  scroll: (el, top) => { if (top !== undefined) el.scrollTop = top; return el.dispatchEvent(new window.Event("scroll")); },
};

/** Types text character by character, firing input for each (like a user). */
export function type(el, text) {
  let value = el.value || "";
  for (const ch of text) { value += ch; fire.input(el, value); }
}

/** Resolves once pending microtasks, timers and low-priority updates have settled. */
export async function flush(ms = 0) {
  flushTransitions();
  await new Promise((r) => setTimeout(r, ms));
  flushTransitions();
}

/** Retries `check` until it stops throwing (or returns without throwing), up to `timeout` ms. */
export async function waitFor(check, { timeout = 1000, interval = 5 } = {}) {
  const start = Date.now();
  for (;;) {
    try { const r = await check(); return r; }
    catch (e) {
      if (Date.now() - start > timeout) throw e;
      await new Promise((r) => setTimeout(r, interval));
    }
  }
}

/**
 * Mounts `ui` (a component function) into a fresh container.
 * Options: container, onError. For routed apps use renderRouter().
 * Returns query helpers (getByText, getByRole, …), `container`, `unmount()`
 * and `cleanup()`.
 */
export function renderForTest(ui, options = {}) {
  ensureDom();
  const container = options.container || document.createElement("div");
  if (!container.isConnected) document.body.appendChild(container);
  const app = render(ui, container, { onError: options.onError });
  const handle = {
    container,
    ...bind(container),
    unmount() { app.unmount(); mounted.delete(handle); },
    cleanup() { app.unmount(); container.remove(); mounted.delete(handle); },
    flush, waitFor, fire, type,
  };
  mounted.add(handle);
  return handle;
}

/** Unmounts everything renderForTest created. Call in afterEach. */
export function cleanup() {
  for (const h of Array.from(mounted)) h.cleanup();
}

/**
 * Mounts a router app for tests and returns helpers plus the router:
 *   const t = renderRouter({ routes, initialPath: "/users/1" });
 *   await t.router.navigate("/x");
 */
export function renderRouter(routerOptions, wrapper) {
  ensureDom();
  const { createRouter } = routerModule;
  const router = createRouter({ mode: "memory", scroll: false, announce: false, ...routerOptions });
  const t = renderForTest(() => Router({ router, children: wrapper }));
  return Object.assign(t, { router });
}
import * as routerModule from "../router.js";
