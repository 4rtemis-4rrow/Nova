// Deeply reactive state with per-property tracking.
//
//   const [state, setState] = createStore({ user: { name: "Ada" }, todos: [] });
//
//   Text({ text: () => state.user.name })          // re-runs only when name changes
//   setState("user", "name", "Grace");             // path set
//   setState("todos", todos => [...todos, t]);     // functional set at a path
//   setState("todos", 0, { done: true });          // shallow merge into an object
//   setState(produce(s => { s.todos.push(t); }));  // mutate a draft
//   setState("todos", reconcile(fromServer));      // diff new data into old, keeping identity
//
// Reading `state` gives stable proxy objects, so `For({ each: () => state.todos })`
// keeps rows alive while fields change underneath them. Direct assignment on
// the state proxy is blocked on purpose: updates go through setState.

import { createTrigger, batch, getListener, untrack } from "./signal.js";

const RAW = Symbol("nova.raw");
const KEYS = Symbol("nova.keys");

const proxies = new WeakMap();   // raw -> read-only proxy
const nodes = new WeakMap();     // raw -> Map<key, [track, trigger]>

function isWrappable(v) {
  if (v === null || typeof v !== "object") return false;
  if (Array.isArray(v)) return true;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function nodeFor(raw, key) {
  let map = nodes.get(raw);
  if (!map) nodes.set(raw, (map = new Map()));
  let n = map.get(key);
  if (!n) map.set(key, (n = createTrigger()));
  return n;
}

function trackKey(raw, key) { if (getListener()) nodeFor(raw, key)[0](); }
function triggerKey(raw, key) {
  const map = nodes.get(raw);
  const n = map && map.get(key);
  if (n) n[1]();
}

const readHandler = {
  get(raw, key, receiver) {
    if (key === RAW) return raw;
    if (typeof key === "symbol") return raw[key];
    const own = Object.prototype.hasOwnProperty.call(raw, key);
    if (own || Array.isArray(raw)) trackKey(raw, key);
    else if (getListener()) trackKey(raw, key); // tracking a missing key lets it appear later
    const value = raw[key];
    if (typeof value === "function" && Array.isArray(raw)) return value; // array methods read through the proxy
    return isWrappable(value) ? wrap(value) : value;
  },
  has(raw, key) { if (typeof key !== "symbol") trackKey(raw, key); return key in raw; },
  ownKeys(raw) { trackKey(raw, KEYS); return Reflect.ownKeys(raw); },
  set() { throw new Error("Nova store: don't assign to state directly, use setState()"); },
  deleteProperty() { throw new Error("Nova store: don't delete from state directly, use setState()"); },
};

function wrap(raw) {
  let p = proxies.get(raw);
  if (!p) proxies.set(raw, (p = new Proxy(raw, readHandler)));
  return p;
}

/** Returns the plain object underneath a store proxy (mutations to it are NOT reactive). */
export function unwrap(value) {
  return value && value[RAW] ? value[RAW] : value;
}

// ------------------------------------------------------------------- writes

function setKey(raw, key, value) {
  value = unwrap(value);
  const had = Object.prototype.hasOwnProperty.call(raw, key);
  if (had && raw[key] === value) return;
  const isArr = Array.isArray(raw);
  const oldLength = isArr ? raw.length : 0;
  raw[key] = value;
  triggerKey(raw, key);
  if (!had) triggerKey(raw, KEYS);
  if (isArr && raw.length !== oldLength) triggerKey(raw, "length");
}

function deleteKey(raw, key) {
  if (!Object.prototype.hasOwnProperty.call(raw, key)) return;
  delete raw[key];
  triggerKey(raw, key);
  triggerKey(raw, KEYS);
}

function setArray(raw, next) {
  next = next.map(unwrap);
  const oldLength = raw.length;
  const max = Math.max(oldLength, next.length);
  for (let i = 0; i < max; i++) {
    if (i < next.length) {
      if (raw[i] !== next[i] || i >= oldLength) { raw[i] = next[i]; triggerKey(raw, String(i)); }
    } else {
      delete raw[i];
      triggerKey(raw, String(i));
    }
  }
  raw.length = next.length;
  if (oldLength !== next.length) { triggerKey(raw, "length"); }
  triggerKey(raw, KEYS);
}

function mergeInto(raw, patch) {
  for (const k of Object.keys(patch)) {
    const v = patch[k];
    if (v === undefined) deleteKey(raw, k);
    else setKey(raw, k, v);
  }
}

// Applies `value` (plain value, updater function or patch object) at `raw[key]`.
function applyAt(rawParent, key, value) {
  const current = rawParent[key];
  const next = typeof value === "function" ? value(isWrappable(current) ? wrap(current) : current) : value;
  if (next === undefined) { deleteKey(rawParent, key); return; }
  if (isWrappable(current) && isWrappable(next) && !Array.isArray(current) && !Array.isArray(next) && unwrap(next) !== current) {
    mergeInto(current, unwrap(next)); // objects merge shallowly
    return;
  }
  if (Array.isArray(current) && Array.isArray(next) && unwrap(next) !== current) {
    setArray(current, next);
    return;
  }
  setKey(rawParent, key, next);
}

/**
 * `[state, setState]`. setState forms:
 *   setState({ a: 1 })                    merge into root
 *   setState(prev => ({ a: prev.a + 1 })) functional merge into root
 *   setState("a", "b", value)             set path (last arg may be a value, updater or patch)
 *   setState(produce(draft => { ... }))   mutate a draft
 */
export function createStore(initial = {}) {
  const root = unwrap(initial);
  const state = wrap(root);

  function setState(...args) {
    batch(() => untrack(() => {
      if (args.length === 1) {
        const a = args[0];
        if (typeof a === "function" && a[PRODUCE]) { a(root); return; }
        if (typeof a === "function" && a[RECONCILE]) { a(root, null); return; }
        const next = typeof a === "function" ? a(state) : a;
        if (next && typeof next === "object") mergeInto(root, unwrap(next));
        return;
      }
      let raw = root;
      for (let i = 0; i < args.length - 2; i++) {
        let key = args[i];
        const child = raw[key];
        if (!isWrappable(child)) throw new Error(`Nova store: can't set a path through "${String(key)}", it is not an object or array`);
        raw = child;
      }
      const key = args[args.length - 2];
      const value = args[args.length - 1];
      if (typeof value === "function" && value[PRODUCE]) { value(raw[key]); return; }
      if (typeof value === "function" && value[RECONCILE]) { value(raw, key); return; }
      applyAt(raw, key, value);
    }));
  }
  return [state, setState];
}

// -------------------------------------------------------------------- produce

const PRODUCE = Symbol("nova.produce");
const RECONCILE = Symbol("nova.reconcile");

const writeProxies = new WeakMap();
const writeHandler = {
  get(raw, key) {
    if (key === RAW) return raw;
    const v = raw[key];
    if (isWrappable(v)) return draft(v);
    if (typeof v === "function" && Array.isArray(raw)) return v;
    return v;
  },
  set(raw, key, value) { if (typeof key === "symbol") { raw[key] = value; return true; } setKey(raw, key, value); return true; },
  deleteProperty(raw, key) { deleteKey(raw, key); return true; },
};
function draft(raw) {
  let p = writeProxies.get(raw);
  if (!p) writeProxies.set(raw, (p = new Proxy(raw, writeHandler)));
  return p;
}

/** `setState(produce(draft => { draft.todos.push(x); draft.user.name = "Z"; }))` */
export function produce(fn) {
  const wrapper = (raw) => { fn(draft(raw)); };
  wrapper[PRODUCE] = true;
  return wrapper;
}

// ------------------------------------------------------------------ reconcile

function reconcileValue(target, source, key) {
  source = unwrap(source);
  if (target === source) return target;
  if (Array.isArray(target) && Array.isArray(source)) {
    const merged = source.map((item) => {
      const match = isWrappable(item) && item[key] !== undefined ? target.find((t) => isWrappable(t) && t[key] === item[key]) : undefined;
      return match ? reconcileValue(match, item, key) : item;
    });
    setArray(target, merged);
    return target;
  }
  if (isWrappable(target) && isWrappable(source) && !Array.isArray(target) && !Array.isArray(source)) {
    for (const k of Object.keys(target)) if (!(k in source)) deleteKey(target, k);
    for (const k of Object.keys(source)) {
      const t = target[k], s = source[k];
      if (isWrappable(t) && isWrappable(s) && Array.isArray(t) === Array.isArray(s)) reconcileValue(t, s, key);
      else setKey(target, k, s);
    }
    return target;
  }
  return source;
}

/**
 * Diffs `value` into the existing data so unchanged objects keep their
 * identity (and their DOM). Arrays of objects are matched by `key` (default "id").
 *   setState("todos", reconcile(serverTodos))
 */
export function reconcile(value, { key = "id" } = {}) {
  const wrapper = (parent, prop) => {
    if (prop === null) { reconcileValue(parent, value, key); return; }
    const current = parent[prop];
    const result = reconcileValue(current, value, key);
    if (result !== current) setKey(parent, prop, result);
  };
  wrapper[RECONCILE] = true;
  return wrapper;
}
