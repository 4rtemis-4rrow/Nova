// A small, dependency-free DOM implementation for testing Nova apps in Node.
// It implements what Nova (and typical app tests) need: the node tree,
// attributes/properties, classList, style, events with capture/bubble,
// focus, a selector engine, history/location, and storage. It is NOT a
// complete browser: no layout, no HTML parser, no CSS cascade.
//
//   import { installFakeDom } from "nova/testing";
//   const { window, document } = installFakeDom();

const HTML_NS = "http://www.w3.org/1999/xhtml";
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

// ------------------------------------------------------------------ events --

export class Event {
  constructor(type, init = {}) {
    this.type = type;
    this.bubbles = !!init.bubbles;
    this.cancelable = !!init.cancelable;
    this.composed = !!init.composed;
    this.defaultPrevented = false;
    this.target = null;
    this.currentTarget = null;
    this.eventPhase = 0;
    this.timeStamp = Date.now();
    this._stop = false;
    this._stopImmediate = false;
    Object.assign(this, init);
  }
  preventDefault() { if (this.cancelable) this.defaultPrevented = true; }
  stopPropagation() { this._stop = true; }
  stopImmediatePropagation() { this._stop = true; this._stopImmediate = true; }
}
export class UIEvent extends Event {}
export class FocusEvent extends UIEvent {}
export class InputEvent extends UIEvent {}
export class SubmitEvent extends Event {}
export class CustomEvent extends Event { constructor(t, i = {}) { super(t, i); this.detail = i.detail ?? null; } }
export class MouseEvent extends UIEvent {
  constructor(type, init = {}) {
    super(type, { button: 0, buttons: 0, clientX: 0, clientY: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...init });
  }
}
export class PointerEvent extends MouseEvent {}
export class WheelEvent extends MouseEvent {}
export class KeyboardEvent extends UIEvent {
  constructor(type, init = {}) {
    super(type, { key: "", code: "", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, ...init });
  }
}

class EventTarget {
  constructor() { this._listeners = new Map(); }
  addEventListener(type, fn, opts) {
    if (!fn) return;
    const capture = typeof opts === "boolean" ? opts : !!(opts && opts.capture);
    const once = !!(opts && typeof opts === "object" && opts.once);
    let list = this._listeners.get(type);
    if (!list) this._listeners.set(type, (list = []));
    if (list.some((l) => l.fn === fn && l.capture === capture)) return;
    list.push({ fn, capture, once });
  }
  removeEventListener(type, fn, opts) {
    const capture = typeof opts === "boolean" ? opts : !!(opts && opts.capture);
    const list = this._listeners.get(type);
    if (!list) return;
    const i = list.findIndex((l) => l.fn === fn && l.capture === capture);
    if (i >= 0) list.splice(i, 1);
  }
  _eventParent() { return null; }
  dispatchEvent(ev) {
    ev.target = this;
    const path = [];
    for (let n = this._eventParent(); n; n = n._eventParent()) path.push(n);
    const invoke = (node, phase, capturePass) => {
      const list = node._listeners.get(ev.type);
      if (!list) return;
      ev.currentTarget = node;
      ev.eventPhase = phase;
      for (const l of list.slice()) {
        if (phase !== 2 && l.capture !== capturePass) continue;
        if (l.once) node.removeEventListener(ev.type, l.fn, l.capture);
        try { typeof l.fn === "function" ? l.fn.call(node, ev) : l.fn.handleEvent(ev); }
        catch (e) { console.error(e); }
        if (ev._stopImmediate) return;
      }
    };
    for (let i = path.length - 1; i >= 0 && !ev._stop; i--) invoke(path[i], 1, true);
    if (!ev._stop) invoke(this, 2, false);
    if (ev.bubbles) for (let i = 0; i < path.length && !ev._stop; i++) invoke(path[i], 3, false);
    ev.currentTarget = null;
    ev.eventPhase = 0;
    return !ev.defaultPrevented;
  }
}

// ------------------------------------------------------------------- nodes --

export class Node extends EventTarget {
  constructor() {
    super();
    this.parentNode = null;
    this._first = null; this._last = null; this._prev = null; this._next = null;
    this.ownerDocument = null;
  }
  get firstChild() { return this._first; }
  get lastChild() { return this._last; }
  get nextSibling() { return this._next; }
  get previousSibling() { return this._prev; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get childNodes() { const out = []; for (let n = this._first; n; n = n._next) out.push(n); return out; }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get childElementCount() { return this.children.length; }
  hasChildNodes() { return !!this._first; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n.nodeType === 9; }
  _eventParent() { return this.parentNode; }
  contains(other) { for (let n = other; n; n = n.parentNode) if (n === this) return true; return false; }

  _unlink() {
    const p = this.parentNode;
    if (!p) return;
    if (this._prev) this._prev._next = this._next; else p._first = this._next;
    if (this._next) this._next._prev = this._prev; else p._last = this._prev;
    this._prev = this._next = null;
    this.parentNode = null;
  }
  insertBefore(node, ref) {
    if (ref === undefined) ref = null;
    if (node.nodeType === 11) {
      const kids = node.childNodes;
      for (const k of kids) this.insertBefore(k, ref);
      return node;
    }
    if (ref && ref.parentNode !== this) throw new Error("NotFoundError: the reference node is not a child of this node");
    if (node === ref) return node;
    if (node.contains && node.contains(this)) throw new Error("HierarchyRequestError: cannot insert a node into its own descendant");
    node._unlink();
    node.parentNode = this;
    if (ref) {
      node._prev = ref._prev; node._next = ref;
      if (ref._prev) ref._prev._next = node; else this._first = node;
      ref._prev = node;
    } else {
      node._prev = this._last;
      if (this._last) this._last._next = node; else this._first = node;
      this._last = node;
    }
    return node;
  }
  appendChild(node) { return this.insertBefore(node, null); }
  removeChild(child) {
    if (child.parentNode !== this) throw new Error("NotFoundError: the node to be removed is not a child of this node");
    child._unlink();
    return child;
  }
  replaceChild(node, old) { this.insertBefore(node, old); this.removeChild(old); return old; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  append(...nodes) { for (const n of nodes) this.appendChild(typeof n === "string" ? this.ownerDocument.createTextNode(n) : n); }
  get textContent() {
    let out = "";
    for (let n = this._first; n; n = n._next) if (n.nodeType === 3) out += n.data; else if (n.nodeType === 1) out += n.textContent;
    return out;
  }
  set textContent(v) {
    while (this._first) this.removeChild(this._first);
    if (v !== "" && v !== null && v !== undefined) this.appendChild(this.ownerDocument.createTextNode(String(v)));
  }
}
Node.ELEMENT_NODE = 1; Node.TEXT_NODE = 3; Node.COMMENT_NODE = 8; Node.DOCUMENT_NODE = 9; Node.DOCUMENT_FRAGMENT_NODE = 11;

class CharacterData extends Node {
  constructor(data) { super(); this.data = String(data); }
  get nodeValue() { return this.data; }
  set nodeValue(v) { this.data = String(v); }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); }
  get length() { return this.data.length; }
}
export class Text extends CharacterData { get nodeType() { return 3; } get nodeName() { return "#text"; } }
export class Comment extends CharacterData { get nodeType() { return 8; } get nodeName() { return "#comment"; } }
export class DocumentFragment extends Node {
  get nodeType() { return 11; } get nodeName() { return "#document-fragment"; }
  querySelector(sel) { return queryAll(this, sel, true)[0] || null; }
  querySelectorAll(sel) { return queryAll(this, sel, false); }
}

// ------------------------------------------------------------------- style --

const kebab = (s) => (s.startsWith("--") ? s : s.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()));
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

// Browsers normalise a few values on assignment; tests commonly rely on it.
function normalizeStyle(prop, value) {
  if (/color$/.test(prop)) {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
    if (m) {
      let h = m[1];
      if (h.length === 3) h = h.split("").map((c) => c + c).join("");
      return `rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})`;
    }
  }
  if (value === "0" && /^(top|left|right|bottom|width|height|margin|padding|min-|max-|gap|inset|border-.*(width|radius)|border-radius)/.test(prop)) return "0px";
  return value;
}

function createStyle(onChange) {
  const map = new Map();
  const api = {
    setProperty(name, value) { value = value === null || value === undefined ? "" : String(value); const k = kebab(name); if (value === "") map.delete(k); else map.set(k, normalizeStyle(k, value)); onChange(); },
    getPropertyValue(name) { return map.get(kebab(name)) || ""; },
    removeProperty(name) { const old = map.get(kebab(name)) || ""; map.delete(kebab(name)); onChange(); return old; },
    get cssText() { return Array.from(map, ([k, v]) => `${k}: ${v};`).join(" "); },
    set cssText(text) {
      map.clear();
      for (const part of String(text).split(";")) {
        const i = part.indexOf(":");
        if (i > 0) map.set(kebab(part.slice(0, i).trim()), part.slice(i + 1).trim());
      }
      onChange();
    },
    get length() { return map.size; },
    _map: map,
  };
  return new Proxy(api, {
    get(t, k) {
      if (typeof k === "symbol" || k in t) return t[k];
      return map.get(kebab(k)) || "";
    },
    set(t, k, v) {
      if (k === "cssText") { t.cssText = v; return true; }
      api.setProperty(k, v);
      return true;
    },
    has: () => true,
  });
}

// ---------------------------------------------------------------- elements --

const BOOL_ATTRS = ["disabled", "readOnly:readonly", "required", "multiple", "hidden", "open", "autofocus", "controls", "autoplay", "loop", "muted", "noValidate:novalidate", "download"];
const STR_ATTRS = ["name", "placeholder", "href", "src", "alt", "title", "rel", "target", "label", "loading", "poster", "pattern", "autocomplete", "scope", "min", "max", "step", "accept", "action", "method", "lang", "dir", "content", "charset", "httpEquiv:http-equiv", "wrap", "size", "width", "height"];
const NUM_ATTRS = ["rows", "cols", "colSpan:colspan", "rowSpan:rowspan", "maxLength:maxlength", "minLength:minlength", "tabIndex:tabindex"];
const FOCUSABLE_TAGS = new Set(["a", "button", "input", "select", "textarea", "summary"]);

export class Element extends Node {
  constructor(doc, localName, ns = HTML_NS) {
    super();
    this.ownerDocument = doc;
    this.localName = localName;
    this.namespaceURI = ns;
    this._attrs = new Map();
    this._style = null;
    this._value = null; this._checked = false; this._selected = null; this._type = null;
  }
  get nodeType() { return 1; }
  get tagName() { return this.namespaceURI === HTML_NS ? this.localName.toUpperCase() : this.localName; }
  get nodeName() { return this.tagName; }

  // attributes
  setAttribute(name, value) {
    value = String(value);
    if (name === "style") { this.style.cssText = value; return; }
    this._attrs.set(name, value);
  }
  getAttribute(name) {
    if (name === "style") { const t = this.style.cssText; return t ? t : (this._attrs.has("style") ? "" : null); }
    return this._attrs.has(name) ? this._attrs.get(name) : null;
  }
  hasAttribute(name) { return name === "style" ? this.style._map.size > 0 : this._attrs.has(name); }
  removeAttribute(name) { if (name === "style") this.style.cssText = ""; this._attrs.delete(name); }
  toggleAttribute(name, force) { const on = force === undefined ? !this.hasAttribute(name) : force; if (on) this.setAttribute(name, ""); else this.removeAttribute(name); return on; }
  getAttributeNames() { const n = Array.from(this._attrs.keys()); if (this.style._map.size) n.push("style"); return n; }

  get id() { return this.getAttribute("id") || ""; }
  set id(v) { this.setAttribute("id", v); }
  get className() { return this.getAttribute("class") || ""; }
  set className(v) { this.setAttribute("class", v); }
  get classList() {
    const el = this;
    const tokens = () => (el.getAttribute("class") || "").split(/\s+/).filter(Boolean);
    const write = (t) => el._attrs.set("class", t.join(" "));
    return {
      add(...c) { const t = tokens(); for (const x of c) if (!t.includes(x)) t.push(x); write(t); },
      remove(...c) { write(tokens().filter((x) => !c.includes(x))); if (!el._attrs.get("class")) el._attrs.delete("class"); },
      contains: (c) => tokens().includes(c),
      toggle(c, force) { const has = tokens().includes(c); const on = force === undefined ? !has : force; if (on) this.add(c); else this.remove(c); return on; },
      get length() { return tokens().length; },
      [Symbol.iterator]: () => tokens()[Symbol.iterator](),
      toString: () => tokens().join(" "),
    };
  }
  get style() { return this._style || (this._style = createStyle(() => {})); }

  // form-ish properties
  get type() {
    if (this._type !== null) return this._type;
    const t = this._attrs.get("type");
    if (this.localName === "input") return t || "text";
    if (this.localName === "button") return t || "submit";
    return t || "";
  }
  set type(v) { this._type = String(v); this._attrs.set("type", String(v)); }
  get checked() { return this._checked; }
  set checked(v) { this._checked = !!v; }
  get value() {
    const n = this.localName;
    if (n === "select") {
      const opts = this.options;
      const sel = opts.find((o) => o._selected === true) || (opts.find((o) => o._selected === null && !o.disabled) ) ;
      return sel ? sel.value : "";
    }
    if (n === "option") return this._value !== null ? this._value : (this._attrs.has("value") ? this._attrs.get("value") : this.textContent);
    if (this._value !== null) return this._value;
    return this._attrs.get("value") || "";
  }
  set value(v) {
    v = v === null || v === undefined ? "" : String(v);
    const n = this.localName;
    if (n === "select") {
      let found = false;
      for (const o of this.options) { o._selected = !found && o.value === v; if (o._selected) found = true; }
      if (!found) for (const o of this.options) o._selected = false;
      return;
    }
    if (n === "input" && this.type === "range") {
      const min = this._attrs.has("min") ? Number(this._attrs.get("min")) : 0;
      const max = this._attrs.has("max") ? Number(this._attrs.get("max")) : 100;
      const num = Number(v);
      v = Number.isNaN(num) ? String((min + max) / 2) : String(Math.min(max, Math.max(min, num)));
    }
    this._value = v;
  }
  get options() {
    const out = [];
    const walk = (n) => { for (let c = n._first; c; c = c._next) { if (c.localName === "option") out.push(c); else if (c.localName === "optgroup") walk(c); } };
    walk(this);
    return out;
  }
  get selected() { return this._selected === true; }
  set selected(v) { this._selected = !!v; }
  get selectedIndex() { const v = this.options; const s = v.findIndex((o) => o._selected === true); return s >= 0 ? s : (v.length ? 0 : -1); }
  get htmlFor() { return this.getAttribute("for") || ""; }
  set htmlFor(v) { this.setAttribute("for", v); }
  get tabIndex() { return this._attrs.has("tabindex") ? Number(this._attrs.get("tabindex")) : (FOCUSABLE_TAGS.has(this.localName) ? 0 : -1); }
  set tabIndex(v) { this._attrs.set("tabindex", String(v)); }

  get innerHTML() { let s = ""; for (let n = this._first; n; n = n._next) s += serialize(n); return s; }
  set innerHTML(v) { if (v !== "") throw new Error("fake DOM: innerHTML only supports clearing (set to \"\")"); this.textContent = ""; }
  get outerHTML() { return serialize(this); }

  // geometry (no layout engine)
  getBoundingClientRect() { return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  get offsetWidth() { return 0; } get offsetHeight() { return 0; }
  get clientWidth() { return 0; } get clientHeight() { return 0; }
  get scrollTop() { return this._scrollTop || 0; } set scrollTop(v) { this._scrollTop = v; }
  get scrollHeight() { return 0; }
  scrollIntoView() {}
  scrollTo() {}

  focus() {
    const doc = this.ownerDocument;
    if (!this.isConnected || this === doc._active) return;
    if (!(FOCUSABLE_TAGS.has(this.localName) || this._attrs.has("tabindex") || this._attrs.get("contenteditable") !== undefined)) return;
    if (this.disabled) return;
    const prev = doc._active;
    doc._active = this;
    if (prev && prev.isConnected) prev.dispatchEvent(new FocusEvent("blur"));
    this.dispatchEvent(new FocusEvent("focus"));
    this.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  }
  blur() {
    const doc = this.ownerDocument;
    if (doc._active !== this) return;
    doc._active = null;
    this.dispatchEvent(new FocusEvent("blur"));
    this.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  }
  click() {
    if (this.disabled) return;
    const isCheck = this.localName === "input" && (this.type === "checkbox" || this.type === "radio");
    const before = this._checked;
    if (isCheck) this._checked = this.type === "radio" ? true : !this._checked;
    const ok = this.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    if (isCheck) {
      if (!ok) this._checked = before;
      else { this.dispatchEvent(new Event("input", { bubbles: true })); this.dispatchEvent(new Event("change", { bubbles: true })); }
    }
  }

  matches(sel) { return matchesSelector(this, sel); }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (n.matches(sel)) return n; return null; }
  querySelector(sel) { return queryAll(this, sel, true)[0] || null; }
  querySelectorAll(sel) { return queryAll(this, sel, false); }
  getElementsByTagName(tag) { return queryAll(this, tag, false); }
  cloneNode(deep) {
    const c = new Element(this.ownerDocument, this.localName, this.namespaceURI);
    for (const [k, v] of this._attrs) c._attrs.set(k, v);
    if (this._style) c.style.cssText = this.style.cssText;
    if (deep) for (let n = this._first; n; n = n._next) c.appendChild(n.cloneNode ? n.cloneNode(true) : n);
    return c;
  }
}

function defineReflect(list, kind) {
  for (const entry of list) {
    const [prop, attr = prop.toLowerCase()] = entry.split(":");
    if (Object.getOwnPropertyDescriptor(Element.prototype, prop)) continue;
    Object.defineProperty(Element.prototype, prop, {
      configurable: true,
      get() {
        if (kind === "bool") return this._attrs.has(attr);
        if (kind === "num") return this._attrs.has(attr) ? Number(this._attrs.get(attr)) : (prop === "maxLength" || prop === "minLength" ? -1 : prop === "rows" ? 2 : prop === "cols" ? 20 : 1);
        return this._attrs.has(attr) ? this._attrs.get(attr) : "";
      },
      set(v) {
        if (kind === "bool") { if (v) this._attrs.set(attr, ""); else this._attrs.delete(attr); }
        else this._attrs.set(attr, String(v));
      },
    });
  }
}
defineReflect(BOOL_ATTRS, "bool");
defineReflect(STR_ATTRS, "str");
defineReflect(NUM_ATTRS.filter((n) => !n.startsWith("tabIndex")), "num");

export const HTMLElement = Element;

function escapeText(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
function serialize(n) {
  if (n.nodeType === 3) return escapeText(n.data);
  if (n.nodeType === 8) return `<!--${n.data}-->`;
  if (n.nodeType !== 1) return "";
  let attrs = "";
  for (const [k, v] of n._attrs) attrs += ` ${k}="${v.replace(/"/g, "&quot;")}"`;
  const css = n.style.cssText;
  if (css) attrs += ` style="${css}"`;
  if (VOID.has(n.localName)) return `<${n.localName}${attrs}>`;
  return `<${n.localName}${attrs}>${n.innerHTML}</${n.localName}>`;
}

// ---------------------------------------------------------------- selectors --

function parseSelector(sel) {
  const groups = [];
  let i = 0;
  const s = sel.trim();
  const readIdent = () => { const m = /^[\w\-\u00a0-\uffff\\]+/.exec(s.slice(i)); if (!m) throw new Error(`fake DOM: bad selector "${sel}"`); i += m[0].length; return m[0].replace(/\\/g, ""); };
  const parseCompound = () => {
    const c = { tag: null, id: null, classes: [], attrs: [], nots: [] };
    if (s[i] === "*") i++;
    else if (/[\w]/.test(s[i] || "")) c.tag = readIdent().toLowerCase();
    while (i < s.length) {
      const ch = s[i];
      if (ch === "#") { i++; c.id = readIdent(); }
      else if (ch === ".") { i++; c.classes.push(readIdent()); }
      else if (ch === "[") {
        i++;
        const name = readIdent();
        let op = null, val = null;
        if (s[i] !== "]") {
          op = s[i] === "=" ? "=" : s[i] + s[i + 1]; i += op.length;
          if (s[i] === '"' || s[i] === "'") { const q = s[i++]; const end = s.indexOf(q, i); val = s.slice(i, end); i = end + 1; }
          else { const m = /^[^\]\s]+/.exec(s.slice(i)); val = m[0]; i += val.length; }
        }
        if (s[i] !== "]") throw new Error(`fake DOM: bad selector "${sel}"`);
        i++;
        c.attrs.push({ name, op, val });
      } else if (ch === ":") {
        i++;
        const name = readIdent();
        if (name === "not") {
          i++; // (
          const inner = parseCompound();
          while (s[i] === " ") i++;
          i++; // )
          c.nots.push(inner);
        } else if (name === "first-child" || name === "last-child" || name === "checked" || name === "disabled") c.attrs.push({ pseudo: name });
        else throw new Error(`fake DOM: unsupported pseudo-class :${name}`);
      } else break;
    }
    return c;
  };
  while (i < s.length) {
    const chain = [];
    let comb = " ";
    while (i < s.length && s[i] !== ",") {
      while (s[i] === " ") i++;
      if (s[i] === ">") { comb = ">"; i++; while (s[i] === " ") i++; }
      else if (s[i] === "+" || s[i] === "~") throw new Error("fake DOM: sibling combinators are not supported");
      if (i >= s.length || s[i] === ",") break;
      chain.push({ comb, c: parseCompound() });
      comb = " ";
      while (s[i] === " ") i++;
    }
    groups.push(chain);
    if (s[i] === ",") i++;
    while (s[i] === " ") i++;
  }
  return groups;
}

const selCache = new Map();
function compound(el, c) {
  if (c.tag && el.localName !== c.tag) return false;
  if (c.id && el.id !== c.id) return false;
  for (const cl of c.classes) if (!el.classList.contains(cl)) return false;
  for (const a of c.attrs) {
    if (a.pseudo) {
      if (a.pseudo === "first-child" && el.parentNode && el.parentNode._first !== el) return false;
      if (a.pseudo === "last-child" && el.parentNode && el.parentNode._last !== el) return false;
      if (a.pseudo === "checked" && !el.checked) return false;
      if (a.pseudo === "disabled" && !el.hasAttribute("disabled")) return false;
      continue;
    }
    const v = el.getAttribute(a.name);
    if (v === null) return false;
    if (a.op === "=" && v !== a.val) return false;
    if (a.op === "^=" && !v.startsWith(a.val)) return false;
    if (a.op === "$=" && !v.endsWith(a.val)) return false;
    if (a.op === "*=" && !v.includes(a.val)) return false;
    if (a.op === "~=" && !v.split(/\s+/).includes(a.val)) return false;
  }
  for (const n of c.nots) if (compound(el, n)) return false;
  return true;
}
function matchChain(el, chain, idx) {
  const { comb, c } = chain[idx];
  if (!compound(el, c)) return false;
  if (idx === 0) return true;
  if (chain[idx].comb === ">") {
    const p = el.parentNode;
    return !!p && p.nodeType === 1 && matchChain(p, chain, idx - 1);
  }
  for (let p = el.parentNode; p && p.nodeType === 1; p = p.parentNode) if (matchChain(p, chain, idx - 1)) return true;
  return false;
}
function matchesSelector(el, sel) {
  let groups = selCache.get(sel);
  if (!groups) selCache.set(sel, (groups = parseSelector(sel)));
  return groups.some((chain) => matchChain(el, chain, chain.length - 1));
}
function queryAll(root, sel, firstOnly) {
  let groups = selCache.get(sel);
  if (!groups) selCache.set(sel, (groups = parseSelector(sel)));
  const out = [];
  const walk = (node) => {
    for (let c = node._first; c; c = c._next) {
      if (c.nodeType !== 1) continue;
      if (groups.some((chain) => matchChain(c, chain, chain.length - 1))) { out.push(c); if (firstOnly) return true; }
      if (walk(c)) return true;
    }
    return false;
  };
  walk(root);
  return out;
}

// ---------------------------------------------------------------- document --

export class Document extends Node {
  constructor() {
    super();
    this.ownerDocument = null;
    this._active = null;
    this.documentElement = this.createElement("html");
    this.appendChild(this.documentElement);
    this.head = this.createElement("head");
    this.body = this.createElement("body");
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.readyState = "complete";
    this.defaultView = null;
  }
  get nodeType() { return 9; } get nodeName() { return "#document"; }
  _eventParent() { return this.defaultView; }
  createElement(tag) { return new Element(this, String(tag).toLowerCase()); }
  createElementNS(ns, tag) { return new Element(this, ns === HTML_NS ? String(tag).toLowerCase() : String(tag), ns); }
  createTextNode(t) { const n = new Text(t); n.ownerDocument = this; return n; }
  createComment(t) { const n = new Comment(t); n.ownerDocument = this; return n; }
  createDocumentFragment() { const f = new DocumentFragment(); f.ownerDocument = this; return f; }
  getElementById(id) { return queryAll(this, `#${id}`, true)[0] || null; }
  querySelector(sel) { return queryAll(this, sel, true)[0] || null; }
  querySelectorAll(sel) { return queryAll(this, sel, false); }
  getElementsByTagName(t) { return queryAll(this, t, false); }
  get activeElement() { return this._active && this._active.isConnected ? this._active : this.body; }
  hasFocus() { return true; }
  get title() { const t = this.head.querySelector("title"); return t ? t.textContent : ""; }
  set title(v) { let t = this.head.querySelector("title"); if (!t) { t = this.createElement("title"); this.head.appendChild(t); } t.textContent = String(v); }
}

// ------------------------------------------------------ window / history ----

class Storage {
  constructor() { this._m = new Map(); }
  get length() { return this._m.size; }
  key(i) { return Array.from(this._m.keys())[i] ?? null; }
  getItem(k) { return this._m.has(String(k)) ? this._m.get(String(k)) : null; }
  setItem(k, v) { this._m.set(String(k), String(v)); }
  removeItem(k) { this._m.delete(String(k)); }
  clear() { this._m.clear(); }
}

export class Window extends EventTarget {
  constructor(url) {
    super();
    const doc = new Document();
    doc.defaultView = this;
    this.document = doc;
    this.innerWidth = 1024; this.innerHeight = 768; this.scrollX = 0; this.scrollY = 0;
    this.localStorage = new Storage();
    this.sessionStorage = new Storage();
    this.navigator = { userAgent: "nova-fake-dom" };
    for (const [k, v] of Object.entries({ Event, UIEvent, FocusEvent, InputEvent, SubmitEvent, CustomEvent, MouseEvent, PointerEvent, WheelEvent, KeyboardEvent, Node, Element, HTMLElement, Text, Comment, DocumentFragment, Document })) this[k] = v;

    let entries = [{ state: null, url: new URL(url) }];
    let index = 0;
    const self = this;
    const current = () => entries[index].url;
    this.location = {
      get href() { return current().href; }, get origin() { return current().origin; }, get host() { return current().host; },
      get hostname() { return current().hostname; }, get port() { return current().port; }, get protocol() { return current().protocol; },
      get pathname() { return current().pathname; }, get search() { return current().search; },
      get hash() { return current().hash; },
      set hash(v) { const u = new URL(current()); u.hash = v; entries.splice(index + 1); entries.push({ state: null, url: u }); index++; self.dispatchEvent(new Event("hashchange")); },
      assign(u) { entries.splice(index + 1); entries.push({ state: null, url: new URL(u, current()) }); index++; },
      replace(u) { entries[index] = { state: null, url: new URL(u, current()) }; },
      toString() { return current().href; },
    };
    let pending = Promise.resolve();
    const go = (n) => {
      const target = index + n;
      if (target < 0 || target >= entries.length || n === 0) return;
      setTimeout(() => {
        const t = index + n;
        if (t < 0 || t >= entries.length) return;
        index = t;
        self.dispatchEvent(new Event("popstate", { state: entries[index].state }));
      }, 0);
    };
    this.history = {
      get length() { return entries.length; },
      get state() { return entries[index].state; },
      pushState(state, _t, u) { entries.splice(index + 1); entries.push({ state, url: u == null ? current() : new URL(u, current()) }); index++; },
      replaceState(state, _t, u) { entries[index] = { state, url: u == null ? current() : new URL(u, current()) }; },
      back() { go(-1); }, forward() { go(1); }, go,
    };
    this.scrollTo = (x, y) => { this.scrollX = x || 0; this.scrollY = y || 0; };
    this.getComputedStyle = (el) => el.style;
    this.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 16);
    this.cancelAnimationFrame = (id) => clearTimeout(id);
    this.setTimeout = setTimeout; this.clearTimeout = clearTimeout;
    this.addEventListener = EventTarget.prototype.addEventListener.bind(this);
  }
  get window() { return this; }
  get self() { return this; }
}

/** Mimics `new JSDOM(html, { url })` just enough for existing test setups. */
export class FakeDOM {
  constructor(html = "", { url = "http://localhost/" } = {}) {
    this.window = new Window(url);
    if (/id=['"]app['"]/.test(html)) {
      const app = this.window.document.createElement("div");
      app.id = "app";
      this.window.document.body.appendChild(app);
    }
  }
}

/**
 * Installs a fake DOM on globalThis (window, document, Node, Event,
 * localStorage, …) and returns `{ window, document, uninstall }`.
 */
export function installFakeDom({ url = "http://localhost/", appId = "app" } = {}) {
  const window = new Window(url);
  const { document } = window;
  if (appId) { const app = document.createElement("div"); app.id = appId; document.body.appendChild(app); }
  const names = ["window", "document", "Node", "Element", "HTMLElement", "Text", "Comment", "DocumentFragment", "Event", "MouseEvent", "KeyboardEvent", "CustomEvent", "InputEvent", "FocusEvent", "PointerEvent", "localStorage", "sessionStorage", "navigator", "requestAnimationFrame", "cancelAnimationFrame", "getComputedStyle"];
  const saved = {};
  for (const n of names) {
    saved[n] = Object.getOwnPropertyDescriptor(globalThis, n);
    const value = n === "window" ? window : n === "document" ? document : window[n];
    Object.defineProperty(globalThis, n, { value, configurable: true, writable: true });
  }
  return {
    window, document,
    uninstall() { for (const n of names) { if (saved[n]) Object.defineProperty(globalThis, n, saved[n]); else delete globalThis[n]; } },
  };
}
