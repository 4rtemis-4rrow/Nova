// Control flow as ordinary functions. Components run ONCE, so a plain ternary
// or .map() on a signal would only evaluate once. These primitives are the
// reactive equivalents, and they build their branches lazily:
//
//   Show({ when: loggedIn, children: () => Dashboard(), fallback: () => Login() })
//   For({ each: todos, key: t => t.id, children: (t) => TodoRow(t) })
//
// Pass branches as functions ("thunks") so unused branches are never built and
// so they run inside the right reactive scope (context, error boundaries).

import { createPrimitive } from "./vnode.js";
import {
  createMemo, createSignal, untrack, createRoot, getOwner, onCleanup, reportError,
} from "./signal.js";

const toAccessor = (v) => (typeof v === "function" ? v : () => v);
const call = (v, ...args) => (typeof v === "function" ? v(...args) : v);

/**
 * Renders `children` while `when` is truthy, else `fallback`. The branch is
 * only rebuilt when truthiness flips. `children` receives the truthy value.
 * With `keyed: true` it is rebuilt whenever the value itself changes.
 */
export function Show({ when, children, fallback, keyed = false }) {
  return createPrimitive((parent, before, api, ns) => {
    const read = toAccessor(when);
    const cond = createMemo(() => (keyed ? read() : !!read()));
    api.mountDynamic(parent, before, () => {
      const c = cond();
      return untrack(() => (c ? call(children, keyed ? c : read()) : call(fallback)));
    }, ns);
  });
}

/**
 * Keyed reactive list. Items are matched by `key` (default: the item itself);
 * an unchanged item is never touched, a moved item is moved, a removed item is
 * disposed. `animate: { enter, exit, move, duration, easing }` animates items
 * in, out (the DOM stays until the exit finishes) and, with `move: true`,
 * glides reordered items (FLIP). `children(item, index, indexAccessor)`; `index` is the position at
 * creation, `indexAccessor()` stays current.
 */
export function For({ each, key, children, fallback, animate }) {
  return createPrimitive((parent, before, api, ns) => {
    api.mountList(parent, before, { each: toAccessor(each), key, render: children, fallback, animate }, ns);
  });
}

/** Like For but by position: `children(itemAccessor, index)`. Good for primitives. */
export function Index({ each, children, fallback }) {
  return createPrimitive((parent, before, api, ns) => {
    api.mountIndexList(parent, before, { each: toAccessor(each), render: children, fallback }, ns);
  });
}

/** Branch for Cond: Case({ when, children }) */
export function Case({ when, children }) {
  return { __match: true, when, children };
}

/**
 * Multi-branch conditional: the first Case whose `when` is truthy wins,
 * otherwise `fallback`.
 *   Cond({ fallback: () => NotFound(), children: [
 *     Case({ when: () => tab() === "a", children: () => A() }),
 *     Case({ when: () => tab() === "b", children: () => B() }),
 *   ]})
 */
export function Cond({ fallback, children }) {
  const matches = (Array.isArray(children) ? children.flat(Infinity) : [children]).filter((m) => m && m.__match);
  return createPrimitive((parent, before, api, ns) => {
    const index = createMemo(() => matches.findIndex((m) => !!call(m.when)));
    api.mountDynamic(parent, before, () => {
      const i = index();
      return untrack(() => (i < 0 ? call(fallback) : call(matches[i].children, untrack(() => call(matches[i].when)))));
    }, ns);
  });
}

/**
 * Renders a component or tag chosen at runtime.
 *   Dynamic({ component: () => tab() === "a" ? TabA : TabB, props: { id } })
 *   Dynamic({ component: () => "section", props: { children: [...] } })
 */
export function Dynamic({ component, props = {} }) {
  return createPrimitive((parent, before, api, ns) => {
    const read = toAccessor(component);
    api.mountDynamic(parent, before, () => {
      const c = read();
      return untrack(() => {
        if (!c) return null;
        if (typeof c === "string") return import_element(c, props);
        return c(props);
      });
    }, ns);
  });
}

// Late import keeps control-flow free of a components.js import cycle.
let ElementFn = null;
export function setElementFactory(fn) { ElementFn = fn; }
function import_element(tag, props) { return ElementFn(tag, props); }

/**
 * Shows `fallback` until every listed resource has its first value, then
 * `children`. Background refetches keep the current content on screen.
 * Pass `error: (err) => ...` to render something when a resource failed.
 */
export function Waiting({ for: resources, children, fallback, error }) {
  return createPrimitive((parent, before, api, ns) => {
    const list = Array.isArray(resources) ? resources : resources ? [resources] : [];
    const status = createMemo(() => {
      if (error) for (const r of list) { const e = r.error && r.error(); if (e) return { e }; }
      for (const r of list) {
        const pending = r.state ? r.state() === "pending" : r.loading();
        if (pending) return "pending";
      }
      return "ready";
    }, undefined, { equals: (a, b) => a === b });
    api.mountDynamic(parent, before, () => {
      const s = status();
      return untrack(() => {
        if (s === "pending") return call(fallback);
        if (s && s.e) return call(error, s.e);
        return call(children);
      });
    }, ns);
  });
}

/**
 * Catches errors thrown while building or running anything inside it and
 * shows `fallback(error, reset)` instead. `error` is an accessor; `reset()`
 * clears the error and rebuilds the children.
 *
 *   ErrorBoundary({
 *     children: () => Risky(),
 *     fallback: (error, reset) => Button({ text: () => error().message, onClick: reset }),
 *   })
 */
export function ErrorBoundary({ children, fallback }) {
  return createPrimitive((parent, before, api, ns) => {
    const [error, setError] = createSignal(null, { equals: false });
    const reset = () => setError(null);
    const [, dispose] = createRoot(() => {
      getOwner().errorHandler = (err) => setError(() => err ?? new Error("Unknown error"));
      api.mountDynamic(parent, before, () => {
        const err = error();
        if (err) return untrack(() => (fallback ? fallback(error, reset) : null));
        return untrack(() => {
          try { return call(children); } catch (e) { setError(() => e); return null; }
        });
      }, ns);
    });
    onCleanup(dispose);
  });
}

/**
 * Code splitting. `const Settings = lazy(() => import("./settings.js"))`
 * then use it like any component. The module's default export is the
 * component. `Settings.preload()` starts loading early.
 */
export function lazy(loader, options = {}) {
  let promise = null;
  let Comp = null;
  const load = () => promise || (promise = Promise.resolve(loader()).then((m) => (Comp = m && m.default ? m.default : m)));
  const component = (props = {}) => createPrimitive((parent, before, api, ns) => {
    const owner = getOwner();
    const [ready, setReady] = createSignal(!!Comp);
    if (!Comp) load().then(() => setReady(true), (err) => { promise = null; reportError(owner, err); });
    api.mountDynamic(parent, before, () => (ready() ? untrack(() => Comp(props)) : untrack(() => call(options.fallback))), ns);
  });
  component.preload = load;
  return component;
}
