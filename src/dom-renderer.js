// Mounts a component tree ONCE. There is no re-render pass and no diffing of
// whole trees. Instead:
//
//   - any prop whose value is a function is bound to the one DOM property it
//     affects, through its own effect;
//   - any *child* that is a function is a reactive region: a pair of comment
//     anchors in the real DOM whose content is replaced when the signals the
//     function read change;
//   - lists (For/Index) are keyed regions that only create, move or remove
//     the items that actually changed.
//
// There are zero wrapper elements: regions live between two empty comment
// nodes directly inside their real parent, so :nth-child, <table>, <select>
// and accessibility trees all behave.
//
// Ownership: every region/list item owns a reactive scope. Disposing a scope
// (re-running a region, removing a list item, unmounting the app) tears down
// every effect, cleanup and listener created beneath it.

import { TEXT_TYPE, PRIMITIVE_TYPE, normalizeChildren, isNode } from "./vnode.js";
import { applyLayoutDefaults, setStyleProp, removeStyleProp, STYLE_KEYS } from "./style.js";
import { css, splitStyle } from "./css.js";
import { resolveSpec, resolveExitSpec, runAnimation } from "./animation.js";
import {
  createEffect, createRoot, createSignal, getOwner, runWithOwner, untrack, batch,
  onError, onCleanup, reportError,
} from "./signal.js";

export const SVG_NS = "http://www.w3.org/2000/svg";

const TAG_MAP = {
  Text: "span", Button: "button", Input: "input", Textarea: "textarea",
  Select: "select", Option: "option", OptGroup: "optgroup", Image: "img", Icon: "span",
  Checkbox: "input", Radio: "input", Switch: "input", Slider: "input", Divider: "hr",
  Column: "div", Row: "div", Stack: "div", Container: "div", Center: "div", Spacer: "div",
  ScrollView: "div", Grid: "div", Wrap: "div", Card: "div",
  Avatar: "div", Badge: "span", Progress: "progress",
  Tabs: "div", Drawer: "div", Navbar: "nav", Sidebar: "aside",
  Dialog: "dialog", Popup: "div", Tooltip: "div", Menu: "div",
  Paragraph: "p", Heading: "h2", Anchor: "a", Label: "label", Form: "form", Fieldset: "fieldset",
  Legend: "legend", List: "ul", ListItem: "li", Code: "code", Pre: "pre", Video: "video",
  Audio: "audio", Canvas: "canvas", Table: "table", TableHead: "thead", TableBody: "tbody",
  TableFooter: "tfoot", TableRow: "tr", TableCell: "td", TableHeaderCell: "th",
  Section: "section", Header: "header", Footer: "footer", Main: "main", Article: "article",
  Details: "details", Summary: "summary", Quote: "blockquote", Strong: "strong", Emphasis: "em",
  LineBreak: "br",
};

const INPUT_TYPE_DEFAULTS = {
  Checkbox: "checkbox", Switch: "checkbox", Radio: "radio", Slider: "range",
};

// Camel-case SVG attributes that must keep their case; everything else with
// capitals (strokeWidth, fillOpacity...) is converted to kebab-case.
const SVG_CAMEL_ATTRS = new Set([
  "viewBox", "preserveAspectRatio", "gradientUnits", "gradientTransform", "patternUnits",
  "patternContentUnits", "patternTransform", "clipPathUnits", "maskUnits", "maskContentUnits",
  "markerWidth", "markerHeight", "markerUnits", "refX", "refY", "stdDeviation", "startOffset",
  "textLength", "lengthAdjust", "pathLength", "baseFrequency", "numOctaves", "tableValues",
  "filterUnits", "primitiveUnits", "spreadMethod", "xChannelSelector", "yChannelSelector",
]);

const EVENT_ALIASES = { onDoubleClick: "dblclick", onDblClick: "dblclick" };
// onInput hands the caller the current value directly, the overwhelmingly
// common case for Input/Textarea/Slider.
const VALUE_EVENTS = new Set(["onInput"]);

const isEventKey = (key) => key.length > 2 && key[0] === "o" && key[1] === "n" && key[2] >= "A" && key[2] <= "Z";

// ------------------------------------------------------------ mount queue --

let mountDepth = 0;
let pendingMounts = [];

function runMountQueue() {
  while (pendingMounts.length) {
    const queue = pendingMounts;
    pendingMounts = [];
    for (const fn of queue) fn();
  }
}

function withMountScope(fn) {
  mountDepth++;
  try {
    return fn();
  } finally {
    mountDepth--;
    if (mountDepth === 0) runMountQueue();
  }
}

function afterMount(fn) {
  if (mountDepth > 0) pendingMounts.push(fn);
  else queueMicrotask(fn);
}

/**
 * Runs `fn` once the DOM created so far has been attached to its parent
 * (safe for measuring, focusing, third-party widget setup). If `fn` returns
 * a function it is registered as a cleanup.
 */
export function onMount(fn) {
  const owner = getOwner();
  afterMount(() => runWithOwner(owner, () => {
    const cleanup = untrack(fn);
    if (typeof cleanup === "function") onCleanup(cleanup);
  }));
}

/** Adds an event listener that is removed automatically when the owner is disposed. */
export function listen(target, type, handler, options) {
  const owner = getOwner();
  const wrapped = (e) => runWithOwner(owner, () => batch(() => {
    try {
      const r = handler(e);
      if (r && typeof r.catch === "function") r.catch((err) => reportError(owner, err));
    } catch (err) { reportError(owner, err); }
  }));
  target.addEventListener(type, wrapped, options);
  onCleanup(() => target.removeEventListener(type, wrapped, options));
}

// ------------------------------------------------------------ prop binding --

function bindOne(el, key, value, setter) {
  if (typeof value === "function") {
    createEffect(() => setter(el, key, value()));
  } else {
    setter(el, key, value);
  }
}

function setAttr(el, name, value) {
  if (value === undefined || value === null || value === false) el.removeAttribute(name);
  else el.setAttribute(name, value === true ? "" : String(value));
}

function setStringAttr(el, name, value) {
  // aria-* / data-*: booleans are meaningful strings ("false" must stay)
  if (value === undefined || value === null) el.removeAttribute(name);
  else el.setAttribute(name, String(value));
}

function svgAttrName(key) {
  if (key === "className") return "class";
  if (SVG_CAMEL_ATTRS.has(key)) return key;
  return key.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());
}

function setProp(el, key, value) {
  switch (key) {
    case "text": {
      const s = value === undefined || value === null ? "" : String(value);
      if (el.textContent !== s) el.textContent = s;
      return;
    }
    case "icon": // legacy: Icon({ icon: "check" })
      el.className = `nova-icon nova-icon-${value}`;
      return;
    case "value": {
      const s = value === undefined || value === null ? "" : String(value);
      if (el.value !== s) el.value = s;
      return;
    }
    case "checked": el.checked = !!value; return;
    case "role": setAttr(el, "role", value); return;
    case "for": key = "htmlFor"; break;
  }

  if (key.startsWith("aria-") || key.startsWith("data-")) { setStringAttr(el, key, value); return; }

  if (el.namespaceURI === SVG_NS) {
    const name = svgAttrName(key);
    if (value === false || value === undefined || value === null) el.removeAttribute(name);
    else el.setAttribute(name, value === true ? "" : String(value));
    return;
  }

  if (value === undefined || value === null) {
    if (key in el && typeof el[key] === "boolean") el[key] = false;
    else el.removeAttribute(key);
    return;
  }

  if (key in el) {
    try { el[key] = value; return; } catch { /* read-only property: fall through */ }
  }
  setAttr(el, key.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()), value);
}

function setStyleFromObject(el, prev, next) {
  for (const k of Object.keys(prev)) if (!(k in next)) removeStyleProp(el, k);
  for (const k of Object.keys(next)) setStyleProp(el, k, typeof next[k] === "function" ? next[k]() : next[k]);
}

function bindStyle(el, value) {
  if (!value) return;
  if (typeof value === "string") { el.style.cssText = value; return; }
  if (typeof value === "function") {
    // the whole style object is reactive
    let prev = {};
    createEffect(() => {
      const obj = value() || {};
      const { inline, nested } = splitStyle(obj);
      if (nested) el.classList.add(css(nested));
      setStyleFromObject(el, prev, inline);
      prev = inline;
    });
    return;
  }
  if (Array.isArray(value)) {
    const merge = (parts) => {
      const merged = {};
      for (const part of parts) if (part && typeof part === "object") Object.assign(merged, part);
      return merged;
    };
    if (value.some((p) => typeof p === "function")) bindStyle(el, () => merge(value.map((p) => (typeof p === "function" ? p() : p))));
    else bindStyle(el, merge(value));
    return;
  }
  const { inline, nested } = splitStyle(value);
  if (nested) el.classList.add(css(nested));
  for (const k of Object.keys(inline)) bindOne(el, k, inline[k], setStyleProp);
}

function classTokens(value, out) {
  if (!value) return out;
  if (typeof value === "string") {
    for (const t of value.split(/\s+/)) if (t) out.add(t);
  } else if (Array.isArray(value)) {
    for (const v of value) classTokens(typeof v === "function" ? v() : v, out);
  } else if (typeof value === "object") {
    for (const k of Object.keys(value)) {
      const on = typeof value[k] === "function" ? value[k]() : value[k];
      if (on) classTokens(k, out);
    }
  }
  return out;
}

// Classes are additive: `class` never clobbers classes generated for hover
// states etc. Accepts a string, array, `{ name: boolean | () => boolean }`,
// or a function returning any of those.
function bindClass(el, value) {
  if (value === undefined || value === null) return;
  const reactive = typeof value === "function" || typeof value === "object";
  if (!reactive) { for (const t of classTokens(value, new Set())) el.classList.add(t); return; }
  let applied = new Set();
  createEffect(() => {
    const next = classTokens(typeof value === "function" ? value() : value, new Set());
    for (const t of applied) if (!next.has(t)) el.classList.remove(t);
    for (const t of next) el.classList.add(t);
    applied = next;
  });
}

function attachEvent(el, type, key, handler) {
  let options;
  if (handler && typeof handler === "object" && typeof handler.handler === "function") {
    options = { capture: !!handler.capture, passive: handler.passive, once: !!handler.once };
    handler = handler.handler;
  }
  if (typeof handler !== "function") return;
  const domEvent = EVENT_ALIASES[key] || key.slice(2).toLowerCase();
  const preventDefault = type === "Form" && key === "onSubmit";
  const owner = getOwner();
  const valueFirst = VALUE_EVENTS.has(key);
  el.addEventListener(domEvent, (e) => {
    if (preventDefault) e.preventDefault();
    runWithOwner(owner, () => batch(() => {
      try {
        const result = valueFirst ? handler(e.target.value, e) : handler(e);
        if (result && typeof result.catch === "function") result.catch((err) => reportError(owner, err));
      } catch (err) {
        reportError(owner, err);
      }
    }));
  }, options);
}

// Two-way binding sugar: Input({ bind: [value, setValue] })
function bindBind(el, type, pair, deferred) {
  if (!Array.isArray(pair) || typeof pair[0] !== "function" || typeof pair[1] !== "function") return;
  const [get, set] = pair;
  const isToggle = type === "Checkbox" || type === "Switch" || el.type === "checkbox";
  const isRadio = type === "Radio" || el.type === "radio";
  if (isToggle) {
    deferred.push(() => bindOne(el, "checked", () => !!get(), setProp));
    attachEvent(el, type, "onChange", () => set(!!el.checked));
  } else if (isRadio) {
    deferred.push(() => bindOne(el, "checked", () => get() === el.value, setProp));
    attachEvent(el, type, "onChange", () => { if (el.checked) set(el.value); });
  } else {
    const numeric = el.type === "range" || el.type === "number";
    deferred.push(() => bindOne(el, "value", get, setProp));
    attachEvent(el, type, "onInput", (v) => set(numeric && v !== "" && !Number.isNaN(Number(v)) ? Number(v) : v));
    if (el.tagName === "SELECT") attachEvent(el, type, "onChange", () => set(el.value));
  }
}

function bindProps(el, vnode) {
  const props = vnode.props;
  const type = vnode.type;
  applyLayoutDefaults(el, type);
  if (INPUT_TYPE_DEFAULTS[type]) el.type = INPUT_TYPE_DEFAULTS[type];
  if (type === "Button" && props.type === undefined && !vnode.tag) el.type = "button";
  const isGrid = type === "Grid";

  // `value`/`checked` are applied after children exist and after min/max/step
  // are set, otherwise <select> has nothing to select and sliders clamp.
  const deferred = [];

  for (const key of Object.keys(props)) {
    if (key === "ref") continue;
    const value = props[key];

    if (key === "style") { bindStyle(el, value); continue; }
    if (key === "class" || key === "className") { bindClass(el, value); continue; }
    if (key === "bind") { bindBind(el, type, value, deferred); continue; }
    if ((key === "aria" || key === "data") && value && typeof value === "object") {
      for (const sub of Object.keys(value)) bindOne(el, `${key}-${sub}`, value[sub], setStringAttr);
      continue;
    }
    if (isEventKey(key)) { attachEvent(el, type, key, value); continue; }
    if (key === "value" || key === "checked") { deferred.push(() => bindOne(el, key, value, setProp)); continue; }
    if (STYLE_KEYS.has(key) || (isGrid && (key === "columns" || key === "rows"))) {
      bindOne(el, key, value, setStyleProp);
      continue;
    }
    bindOne(el, key, value, setProp);
  }
  return deferred;
}

// --------------------------------------------------------------- mounting --

function insert(parent, node, before) {
  parent.insertBefore(node, before || null);
}

function comment() { return document.createComment(""); }

/**
 * Mounts any child value (description, string, number, function, array, DOM
 * node) into `parent` before `before`.
 */
export function mountChildren(items, parent, before = null, ns = null) {
  if (items === undefined || items === null || items === false || items === true) return;
  if (Array.isArray(items)) {
    for (const child of normalizeChildren(items)) mountChild(child, parent, before, ns);
    return;
  }
  mountChild(items, parent, before, ns);
}

export function mountChild(item, parent, before = null, ns = null) {
  if (item === undefined || item === null || item === false || item === true) return;
  if (typeof item === "function") { mountDynamic(parent, before, item, ns); return; }
  if (typeof item === "string" || typeof item === "number" || typeof item === "bigint") {
    insert(parent, document.createTextNode(String(item)), before);
    return;
  }
  if (Array.isArray(item)) { for (const c of normalizeChildren(item)) mountChild(c, parent, before, ns); return; }
  if (isNode(item)) { insert(parent, item, before); return; }

  switch (item.type) {
    case TEXT_TYPE:
      insert(parent, document.createTextNode(String(item.props.text ?? "")), before);
      return;
    case PRIMITIVE_TYPE:
      item.mount(parent, before, renderApi, ns);
      return;
    case "Fragment":
      for (const c of item.children) mountChild(c, parent, before, ns);
      return;
    default:
      mountElement(item, parent, before, ns);
  }
}

function mountElement(vnode, parent, before, ns) {
  const tag = vnode.tag || TAG_MAP[vnode.type] || "div";
  const elNs = vnode.ns || (vnode.type === "Element" ? ns : null);
  const el = elNs ? document.createElementNS(elNs, tag) : document.createElement(tag);
  const childNs = elNs === SVG_NS && tag === "foreignObject" ? null : elNs;

  const deferred = bindProps(el, vnode);
  for (const child of vnode.children) mountChild(child, el, null, childNs);
  for (const run of deferred) run();

  insert(parent, el, before);

  const ref = vnode.props.ref;
  if (typeof ref === "function") ref(el);
  if (vnode.props.autofocus && typeof el.focus === "function") afterMount(() => el.focus());
}

function clearBetween(start, end) {
  const parent = start.parentNode;
  while (start.nextSibling && start.nextSibling !== end) parent.removeChild(start.nextSibling);
}

/**
 * A reactive region. `fn` is tracked; whatever it returns replaces the
 * region's content. Returning a string/number only updates one text node.
 */
export function mountDynamic(parent, before, fn, ns = null) {
  const start = comment();
  const end = comment();
  insert(parent, start, before);
  insert(parent, end, before);
  let textNode = null;

  createEffect(() => {
    const value = fn();
    untrack(() => withMountScope(() => {
      const isText = typeof value === "string" || typeof value === "number" || typeof value === "bigint";
      if (isText) {
        const s = String(value);
        if (textNode && start.nextSibling === textNode && textNode.nextSibling === end) {
          if (textNode.data !== s) textNode.data = s;
          return;
        }
      }
      clearBetween(start, end);
      textNode = null;
      const p = end.parentNode;
      if (isText) {
        textNode = document.createTextNode(String(value));
        p.insertBefore(textNode, end);
      } else {
        mountChildren(value, p, end, ns);
      }
    }));
  });
  return { start, end };
}

/** Removes both anchors of a region and everything between them. */
export function removeRegion({ start, end }) {
  const parent = start.parentNode;
  if (!parent) return;
  clearBetween(start, end);
  parent.removeChild(start);
  if (end.parentNode === parent) parent.removeChild(end);
}

// ------------------------------------------------------------- keyed lists --

function rangeNodes(first, last) {
  const nodes = [];
  for (let n = first; n; n = n.nextSibling) {
    nodes.push(n);
    if (n === last) break;
  }
  return nodes;
}

function removeEntry(entry) {
  if (entry.dispose) entry.dispose();
  if (entry.frag) return;
  for (const n of rangeNodes(entry.first, entry.last)) if (n.parentNode) n.parentNode.removeChild(n);
}

// Builds an entry's DOM inside a DocumentFragment under a fresh scope that is
// a child of `stable` (so it survives re-runs of the list's effect).
function createEntry(stable, build, ns) {
  const frag = document.createDocumentFragment();
  const [, dispose] = runWithOwner(stable, () => createRoot((dispose) => {
    build(frag, ns);
    return dispose;
  }));
  if (!frag.firstChild) frag.appendChild(comment());
  return { frag, first: frag.firstChild, last: frag.lastChild, dispose };
}

function positionEntries(start, end, entries) {
  const parent = start.parentNode;
  let cursor = start.nextSibling;
  for (const e of entries) {
    if (e.frag) {
      parent.insertBefore(e.frag, cursor);
      e.frag = null;
    } else if (e.first === cursor) {
      cursor = e.last.nextSibling;
    } else {
      const frag = document.createDocumentFragment();
      for (const n of rangeNodes(e.first, e.last)) frag.appendChild(n);
      parent.insertBefore(frag, cursor);
    }
  }
}

function toArray(value) {
  if (value === undefined || value === null || value === false) return [];
  return Array.from(value);
}

/**
 * Keyed list region (what `For` uses).
 *
 *   options.each      () => array (tracked)
 *   options.key       (item, index) => key (default: the item itself)
 *   options.render    (item, index, indexAccessor) => children
 *   options.fallback  () => children, shown while the list is empty
 *
 * An item whose key and reference are unchanged is never touched: no DOM
 * rebuild, no lost focus or input state. A changed item under the same key
 * is rebuilt; removed items are disposed; reordered items are moved.
 */
export function mountList(parent, before, options, ns = null) {
  const { each, key, render, fallback, animate } = options;
  const start = comment();
  const end = comment();
  insert(parent, start, before);
  insert(parent, end, before);
  const stable = getOwner();
  let entries = new Map(); // key -> entry
  let fallbackEntry = null;
  let allOrder = [];       // last rendered order, including entries still animating out
  const leaving = new Set();
  let firstRun = true;

  const elementsOf = (entry) => rangeNodes(entry.first, entry.last).filter((n) => n.nodeType === 1);
  const enterSpec = animate ? resolveSpec(animate.enter, "fade") : null;
  const exitSpec = animate ? (animate.exit ? resolveExitSpec(animate.exit) : (animate.enter ? { from: enterSpec.to, to: enterSpec.from } : null)) : null;
  const animOptions = animate ? { duration: animate.duration, easing: animate.easing } : null;
  Object.keys(animOptions || {}).forEach((k) => animOptions[k] === undefined && delete animOptions[k]);

  // Removes an item; with `animate.exit` its DOM stays until the animation ends.
  const retire = (entry) => {
    if (entry.dispose) entry.dispose();
    if (entry.frag) return;
    const els = exitSpec ? elementsOf(entry) : [];
    const anims = els.length ? runAnimation(els, [exitSpec.from, exitSpec.to], animOptions) : [];
    if (!anims.length) { removeEntry({ first: entry.first, last: entry.last, frag: null }); return; }
    leaving.add(entry);
    Promise.all(anims.map((a) => (a.finished || Promise.resolve()).catch(() => {}))).then(() => {
      leaving.delete(entry);
      removeEntry({ first: entry.first, last: entry.last, frag: null });
    });
  };

  createEffect(() => {
    const items = toArray(each());
    untrack(() => withMountScope(() => {
      const next = new Map();
      const order = [];
      const dupCount = new Map();
      const created = [];

      // FLIP: remember where reused items are before anything moves
      const before = animate && animate.move && !firstRun ? new Map() : null;
      if (before) for (const e of entries.values()) { const el = elementsOf(e)[0]; if (el && el.getBoundingClientRect) before.set(e, el.getBoundingClientRect()); }

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        let k = key ? key(item, i) : item;
        if (next.has(k)) {
          const n = (dupCount.get(k) || 0) + 1;
          dupCount.set(k, n);
          if (key) console.warn(`Nova: duplicate key "${String(k)}" in For. Items with the same key can't be told apart; provide a unique key for each item.`);
          k = `\u0000dup${n}:${typeof k === "object" ? "" : String(k)}`;
        }
        let entry = entries.get(k);
        if (entry && entry.item === item) {
          entry.setIndex(i);
        } else {
          if (entry) { retire(entry); entries.delete(k); }
          const [indexGet, setIndex] = createSignal(i);
          entry = createEntry(stable, (frag, nsArg) => {
            mountChildren(render(item, i, indexGet), frag, null, nsArg);
          }, ns);
          entry.item = item;
          entry.setIndex = setIndex;
          created.push(entry);
        }
        next.set(k, entry);
        order.push(entry);
      }

      const removed = [];
      for (const [k, entry] of entries) if (next.get(k) !== entry) { removed.push(entry); retire(entry); }
      entries = next;

      if (fallback) {
        if (order.length === 0) {
          if (!fallbackEntry) fallbackEntry = createEntry(stable, (frag, nsArg) => mountChildren(fallback(), frag, null, nsArg), ns);
          order.push(fallbackEntry);
        } else if (fallbackEntry) {
          retire(fallbackEntry);
          fallbackEntry = null;
        }
      }

      // entries still animating out keep their slot in the DOM
      const full = order.slice();
      if (leaving.size) {
        for (const e of allOrder) {
          if (!leaving.has(e) || full.includes(e)) continue;
          const idx = allOrder.indexOf(e);
          let at = 0;
          for (let j = idx - 1; j >= 0; j--) { const p = full.indexOf(allOrder[j]); if (p >= 0) { at = p + 1; break; } }
          full.splice(at, 0, e);
        }
      }
      allOrder = full;
      positionEntries(start, end, full);

      if (animate && !firstRun) {
        if (enterSpec && animate.enter) for (const e of created) {
          const els = elementsOf(e);
          if (els.length) runAnimation(els, [enterSpec.from, enterSpec.to], animOptions);
        }
        if (before) for (const [e, rect] of before) {
          if (!order.includes(e)) continue;
          const el = elementsOf(e)[0];
          if (!el || !el.getBoundingClientRect) continue;
          const now = el.getBoundingClientRect();
          const dx = rect.left - now.left, dy = rect.top - now.top;
          if (dx || dy) runAnimation([el], [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], animOptions);
        }
      }
      firstRun = false;
    }));
  });
}

/**
 * Like mountList but items are matched by index and handed to `render` as a
 * signal accessor: the row stays put and only its bindings update. Best for
 * lists of primitives or objects without stable identity.
 */
export function mountIndexList(parent, before, options, ns = null) {
  const { each, render, fallback } = options;
  const start = comment();
  const end = comment();
  insert(parent, start, before);
  insert(parent, end, before);
  const stable = getOwner();
  const rows = []; // { entry, set }
  let fallbackEntry = null;

  createEffect(() => {
    const items = toArray(each());
    untrack(() => withMountScope(() => {
      batch(() => {
        for (let i = 0; i < items.length; i++) {
          if (i < rows.length) {
            rows[i].set(() => items[i]);
          } else {
            const [get, set] = createSignal(items[i]);
            const entry = createEntry(stable, (frag, nsArg) => mountChildren(render(get, i), frag, null, nsArg), ns);
            rows.push({ entry, set });
          }
        }
      });
      while (rows.length > items.length) removeEntry(rows.pop().entry);
      const order = rows.map((r) => r.entry);
      if (fallback) {
        if (order.length === 0) {
          if (!fallbackEntry) fallbackEntry = createEntry(stable, (frag, nsArg) => mountChildren(fallback(), frag, null, nsArg), ns);
          order.push(fallbackEntry);
        } else if (fallbackEntry) {
          removeEntry(fallbackEntry);
          fallbackEntry = null;
        }
      }
      positionEntries(start, end, order);
    }));
  });
}

/**
 * A region you drive by hand: `createSwitchRegion(parent, before)` returns
 * `{ set(children), clear() }`; each set() disposes the previous content and
 * mounts the new one under a fresh scope. Used by Transition and the router.
 */
export function createSwitchRegion(parent, before, ns = null) {
  const start = comment();
  const end = comment();
  insert(parent, start, before);
  insert(parent, end, before);
  const stable = getOwner();
  let current = null;
  return {
    start, end,
    set(build) {
      untrack(() => withMountScope(() => {
        if (current) { current.dispose(); clearBetween(start, end); current = null; }
        if (build === null || build === undefined) return;
        const [, dispose] = runWithOwner(stable, () => createRoot((d) => {
          mountChildren(typeof build === "function" ? build() : build, end.parentNode, end, ns);
          return d;
        }));
        current = { dispose };
      }));
    },
    clear() { this.set(null); },
  };
}

// ----------------------------------------------------------------- entry --

export const renderApi = {
  mountChild, mountChildren, mountDynamic, mountList, mountIndexList, createSwitchRegion,
  withMountScope,
};

/**
 * Mounts a root component into a DOM container.
 *
 *   const app = render(App, document.getElementById("app"));
 *   app.unmount();
 *
 * `App` is called exactly once. Everything after that updates through
 * fine-grained bindings. Options: `onError` (global error handler).
 */
const liveRoots = new Set();
/** The owner scopes of every app mounted with render() (for devtools). */
export function getRoots() { return Array.from(liveRoots); }

export function render(root, container, options = {}) {
  if (options.onError) onError(options.onError);
  container.textContent = "";
  const [, dispose] = createRoot(() => {
    if (!options.internal) { const owner = getOwner(); liveRoots.add(owner); onCleanup(() => liveRoots.delete(owner)); }
    withMountScope(() => {
      const content = typeof root === "function" ? root() : root;
      mountChildren(content, container, null, null);
    });
  });
  return {
    unmount() {
      dispose();
      container.textContent = "";
    },
    dispose,
  };
}
