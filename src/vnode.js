// Every built-in component call (Text({...}), Button({...}), ...) produces a
// plain, one-shot description of a piece of UI:
//
//   { type: "Button", props: { text: "Click" }, children: [...], key: null }
//
// These are NOT a virtual DOM in the React sense: they are never diffed
// against a previous version of themselves. Each description is mounted
// exactly once into real DOM, and from then on only fine-grained signal
// bindings touch that DOM. Users never construct these by hand.
//
// A child can be:
//   - a description (what components return)
//   - a string or number (becomes a text node)
//   - a function (a reactive region: re-evaluated when the signals it reads
//     change, e.g. `() => count() > 3 ? "big" : "small"`)
//   - an array (flattened)
//   - a DOM Node (mounted as-is, handy for interop with other libraries)
//   - null / undefined / boolean (ignored)

export const TEXT_TYPE = "__text__";
export const PRIMITIVE_TYPE = "__primitive__";

export function createVNode(type, props = {}) {
  const { children, key, ...rest } = props;
  return {
    type,
    props: rest,
    children: normalizeChildren(children),
    key: key ?? null,
    // Set by renderers that need to tell "same item, nothing changed" apart
    // from "new value in the same slot".
    itemRef: undefined,
  };
}

/**
 * A primitive is a description with its own mounting logic. Control flow
 * (Show, For, Switch, ErrorBoundary, Portal, Provider, ...) is built from
 * these. `mount(parent, before, api)` must insert its DOM into `parent`
 * before `before` and return nothing; cleanup goes through onCleanup().
 */
export function createPrimitive(mount, key = null) {
  return { type: PRIMITIVE_TYPE, props: {}, children: [], key, mount, itemRef: undefined };
}

function isNode(x) {
  return typeof Node !== "undefined" && x instanceof Node;
}

export function normalizeChildren(children) {
  if (children === undefined || children === null || children === false || children === true) return [];
  const out = [];
  const walk = (c) => {
    if (c === null || c === undefined || c === false || c === true) return;
    if (Array.isArray(c)) { for (const x of c) walk(x); return; }
    if (typeof c === "string" || typeof c === "number" || typeof c === "bigint") {
      out.push({ type: TEXT_TYPE, props: { text: String(c) }, children: [], key: null });
      return;
    }
    out.push(c); // description, function, or DOM Node
  };
  walk(children);
  return out;
}

export { isNode };
