// Nova's reactive core: signals, memos, effects, ownership, batching,
// transitions and async resources. No DOM in here.
//
//   const [count, setCount] = createSignal(0);
//   count();                 // read (subscribes when called inside an effect)
//   setCount(5);             // write
//   setCount(c => c + 1);    // functional update
//
// --- How updates propagate (glitch-free) ---
//
// Every derived node is in one of three states: CLEAN, CHECK (a transitive
// source *might* have changed) or DIRTY (a direct source changed).
//
//   1. A write marks its direct observers DIRTY and everything downstream
//      CHECK, synchronously, without running any user code.
//   2. Effects that were marked are queued. When the outermost write/batch
//      ends, the queue is flushed in creation order (parents before the
//      children they own).
//   3. A node in CHECK first brings its memo sources up to date and only
//      re-runs if one of them actually produced a new value.
//
// So in a diamond (A -> B, A -> C, B+C -> D) D runs exactly once, after B
// and C settled, and memos read inside a batch are always fresh.
//
// --- Ownership ---
//
// Every effect/memo/root is an *owner*. Things created while an owner runs
// (child effects, cleanups, context values, error handlers) belong to it and
// are disposed when it re-runs or is disposed. Parents are fixed at creation
// time, so context and error boundaries keep working across re-runs.

import { createPrimitive } from "./vnode.js";

const CLEAN = 0, CHECK = 1, DIRTY = 2;
const HIGH = 1, LOW = 2;

let Listener = null;   // computation currently tracking reads
let Owner = null;      // scope currently collecting children/cleanups
let batchDepth = 0;
let flushing = false;
let idCounter = 0;
let Effects = [];      // high priority queue
let LowEffects = [];   // transition (low priority) queue
let currentLane = HIGH;
let lowScheduled = false;
let globalOnError = null;
const stats = { effectRuns: 0, memoRuns: 0, flushes: 0 };

const equalsDefault = (a, b) => a === b || (a !== a && b !== b); // NaN-safe

// ---------------------------------------------------------------- scopes ---

class Scope {
  constructor(parent) {
    this.parent = parent || null;
    this.children = null;
    this.cleanups = null;
    this.context = null;
    this.errorHandler = null;
    this.disposed = false;
    if (parent) (parent.children || (parent.children = new Set())).add(this);
  }
  own(fn) { (this.cleanups || (this.cleanups = [])).push(fn); }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.parent && this.parent.children) this.parent.children.delete(this);
    cleanScope(this);
  }
  handleError(error) { reportError(this, error); }
}

function cleanScope(scope) {
  if (scope.children) {
    const kids = Array.from(scope.children).reverse();
    scope.children.clear();
    for (const kid of kids) kid.dispose();
  }
  if (scope.cleanups) {
    const fns = scope.cleanups;
    scope.cleanups = null;
    for (let i = 0; i < fns.length; i++) {
      try { fns[i](); } catch (e) { reportError(scope.parent || scope, e); }
    }
  }
}

/**
 * Routes an error to the nearest error handler up the owner chain, then to
 * the global handler (see `onError`), then to console.error.
 */
export function reportError(scope, error) {
  let s = scope;
  while (s) {
    if (s.errorHandler) {
      try { s.errorHandler(error); return; } catch (e) { error = e; }
    }
    s = s.parent;
  }
  if (globalOnError) globalOnError(error);
  else console.error("Nova: unhandled error in reactive scope", error);
}

// ---------------------------------------------------------- computations ---

class Computation extends Scope {
  constructor(fn, value, isEffect, equals) {
    super(Owner);
    this.id = ++idCounter;
    this.fn = fn;
    this.value = value;
    this.sources = null;
    this.observers = null;
    this.state = DIRTY;
    this.isEffect = isEffect;
    this.equals = equals;
    this.queued = 0;
    this.running = false;
    this.isComputation = true;
    this.name = undefined;
    this.runs = 0;
  }
  dispose() {
    if (this.disposed) return;
    unsubscribe(this);
    super.dispose();
  }
}

function unsubscribe(node) {
  if (node.sources) {
    for (const s of node.sources) if (s.observers) s.observers.delete(node);
    node.sources.clear();
  }
}

function track(node) {
  if (Listener && !Listener.disposed) {
    (Listener.sources || (Listener.sources = new Set())).add(node);
    (node.observers || (node.observers = new Set())).add(Listener);
  }
}

function queueEffect(node) {
  if (currentLane === LOW) {
    if (!node.queued) { node.queued = LOW; LowEffects.push(node); }
  } else if (node.queued !== HIGH) {
    node.queued = HIGH;
    Effects.push(node);
  }
}

function mark(node, state) {
  if (node.state >= state) {
    // already stale; but a high priority write must promote a low priority effect
    if (node.isEffect && currentLane === HIGH && node.queued === LOW) queueEffect(node);
    return;
  }
  const wasClean = node.state === CLEAN;
  node.state = state;
  if (node.isEffect && (wasClean || node.queued === 0)) queueEffect(node);
  if (node.observers) for (const o of node.observers) mark(o, CHECK);
}

function updateIfNecessary(node) {
  if (node.state === CHECK) {
    if (node.sources) {
      for (const src of Array.from(node.sources)) {
        if (src.isComputation) {
          updateIfNecessary(src);
          if (node.state === DIRTY) break;
        }
      }
    }
  }
  if (node.state === DIRTY) update(node);
  else node.state = CLEAN;
}

function update(node) {
  if (node.disposed) { node.state = CLEAN; return; }
  if (node.running) throw new Error("Nova: circular dependency detected in a memo or effect");
  unsubscribe(node);
  cleanScope(node);

  const prevL = Listener, prevO = Owner;
  Listener = node; Owner = node;
  node.state = CLEAN;
  node.running = true;
  node.runs++;
  if (node.isEffect) stats.effectRuns++; else stats.memoRuns++;
  batchDepth++;
  let changed = false;
  try {
    const next = node.fn(node.value);
    if (node.isEffect) {
      node.value = next;
    } else if (node.equals === false || !node.equals(node.value, next)) {
      node.value = next;
      changed = true;
    }
  } catch (error) {
    reportError(node, error);
  } finally {
    node.running = false;
    Listener = prevL; Owner = prevO;
    batchDepth--;
  }
  if (changed && node.observers) for (const o of node.observers) mark(o, DIRTY);
  if (batchDepth === 0 && !flushing) flush();
}

function flush() {
  if (flushing) return;
  flushing = true;
  stats.flushes++;
  const prevLane = currentLane;
  currentLane = HIGH;
  try {
    let guard = 0;
    while (Effects.length) {
      if (++guard > 10000) {
        Effects = [];
        throw new Error("Nova: effects keep re-triggering each other (possible infinite update loop)");
      }
      const queue = Effects;
      Effects = [];
      queue.sort((a, b) => a.id - b.id);
      for (const e of queue) {
        if (e.queued !== HIGH) continue;
        e.queued = 0;
        if (!e.disposed && e.state !== CLEAN) updateIfNecessary(e);
      }
    }
  } finally {
    flushing = false;
    currentLane = prevLane;
  }
  if (LowEffects.length) scheduleLow();
}

// ------------------------------------------------------- low priority lane --

const lowIdleListeners = new Set();
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

function scheduleLow() {
  if (lowScheduled) return;
  lowScheduled = true;
  setTimeout(() => { lowScheduled = false; runLow(8); }, 0);
}

function runLow(budgetMs) {
  if (flushing) { scheduleLow(); return; }
  const start = now();
  LowEffects.sort((a, b) => a.id - b.id);
  while (LowEffects.length) {
    const e = LowEffects.shift();
    if (e.queued !== LOW) continue;
    e.queued = 0;
    if (!e.disposed && e.state !== CLEAN) {
      batchDepth++;
      try { updateIfNecessary(e); } finally { batchDepth--; }
      if (batchDepth === 0 && !flushing) flush();
    }
    if (budgetMs !== Infinity && now() - start > budgetMs && LowEffects.length) {
      scheduleLow();
      return;
    }
  }
  for (const fn of Array.from(lowIdleListeners)) fn();
}

/**
 * Runs `fn` so that the effects its writes trigger are applied at low
 * priority (in a later task, time-sliced), keeping high priority work like
 * typing responsive. Signal *values* still change immediately.
 *
 *   onInput(v) { setText(v); startTransition(() => setQuery(v)); }
 */
export function startTransition(fn) {
  const prev = currentLane;
  currentLane = LOW;
  batchDepth++;
  try {
    return fn();
  } finally {
    batchDepth--;
    currentLane = prev;
    if (batchDepth === 0 && !flushing) flush();
    else if (LowEffects.length) scheduleLow();
  }
}

/** Synchronously applies all pending low priority updates (mainly for tests). */
export function flushTransitions() {
  runLow(Infinity);
}

/** `[isPending, start]`: like startTransition but exposes a pending flag. */
export function createTransition() {
  const [pending, setPending] = createSignal(false);
  const start = (fn) => {
    setPending(true);
    startTransition(fn);
    if (!LowEffects.length) { setPending(false); return; }
    const done = () => { lowIdleListeners.delete(done); setPending(false); };
    lowIdleListeners.add(done);
  };
  return [pending, start];
}

/** A signal that follows `source` through the low priority lane. */
export function createDeferred(source) {
  const [value, setValue] = createSignal(untrack(source));
  let first = true;
  createEffect(() => {
    const v = source();
    if (first) { first = false; return; }
    startTransition(() => setValue(() => v));
  });
  return value;
}

// -------------------------------------------------------------- public API --

/**
 * Creates a disposal scope. Effects, nested roots, cleanups and context
 * created while `fn` runs belong to it. Returns `[result, dispose]`.
 * Reads inside `fn` are never tracked by an outer effect.
 */
export function createRoot(fn) {
  const scope = new Scope(Owner);
  const prevO = Owner, prevL = Listener;
  Owner = scope; Listener = null;
  try {
    const dispose = () => scope.dispose();
    return [fn(dispose), dispose];
  } catch (e) {
    scope.dispose();
    throw e;
  } finally {
    Owner = prevO; Listener = prevL;
  }
}

/** Registers a function to run when the current owner re-runs or is disposed. */
export function onCleanup(fn) {
  if (Owner) Owner.own(fn);
  return fn;
}

export function getOwner() { return Owner; }
export function getListener() { return Listener; }

export function runWithOwner(owner, fn) {
  const prev = Owner;
  Owner = owner;
  try { return fn(); } finally { Owner = prev; }
}

/** Reads signals inside `fn` without subscribing to them. */
export function untrack(fn) {
  const prev = Listener;
  Listener = null;
  try { return fn(); } finally { Listener = prev; }
}

/** Groups writes so dependents update once, after the outermost batch ends. */
export function batch(fn) {
  batchDepth++;
  try {
    return fn();
  } finally {
    batchDepth--;
    if (batchDepth === 0 && !flushing) flush();
  }
}

/**
 * A reactive value. A signal is a plain pair of functions: create it
 * anywhere, store it in objects/arrays, pass it around.
 *
 * options.equals: `false` to always notify, or `(a, b) => boolean`.
 */
export function createSignal(initialValue, options) {
  const node = {
    value: initialValue,
    observers: null,
    equals: options && options.equals !== undefined ? options.equals : equalsDefault,
  };
  const read = () => { track(node); return node.value; };
  const write = (next) => {
    const value = typeof next === "function" ? next(node.value) : next;
    if (node.equals !== false && node.equals(node.value, value)) return value;
    node.value = value;
    notify(node);
    return value;
  };
  return [read, write];
}

function notify(node) {
  if (node.observers) {
    for (const o of Array.from(node.observers)) mark(o, DIRTY);
  }
  if (batchDepth === 0 && !flushing) flush();
}

/** Low level: `[track, trigger]` pair with no value (used by stores). */
export function createTrigger() {
  const node = { observers: null };
  return [() => track(node), () => notify(node)];
}

/**
 * Runs `fn` immediately, tracking the signals it reads, and re-runs it when
 * any of them change. `fn` receives its previous return value. Returns a
 * dispose function. Register cleanups with onCleanup().
 */
export function createEffect(fn, initial, options) {
  const effect = new Computation(fn, initial, true, null);
  if (options && options.name) effect.name = options.name;
  update(effect);
  return () => effect.dispose();
}

/**
 * A cached derived value, recomputed lazily and only when a dependency
 * actually changed. options.equals controls when downstream is notified.
 */
export function createMemo(fn, initial, options) {
  const equals = options && options.equals !== undefined ? options.equals : equalsDefault;
  const memo = new Computation(fn, initial, false, equals);
  if (options && options.name) memo.name = options.name;
  update(memo);
  return () => {
    if (memo.running) throw new Error("Nova: circular dependency detected in a memo (it reads itself)");
    if (!memo.disposed && memo.state !== CLEAN) updateIfNecessary(memo);
    track(memo);
    return memo.value;
  };
}

/**
 * Explicit-dependency helper: only `deps` is tracked, `fn` runs untracked.
 *
 *   createEffect(on(userId, (id, prevId) => load(id), { defer: true }))
 */
export function on(deps, fn, options = {}) {
  const multi = Array.isArray(deps);
  let prev;
  let first = true;
  return (prevValue) => {
    const input = multi ? deps.map((d) => d()) : deps();
    if (first && options.defer) { first = false; prev = input; return undefined; }
    first = false;
    const result = untrack(() => fn(input, prev, prevValue));
    prev = input;
    return result;
  };
}

/**
 * O(1) "is this the selected one" checks for big lists: only the previously
 * and newly selected keys re-run, not every row.
 *
 *   const isSelected = createSelector(selectedId);
 *   Row({ class: { active: () => isSelected(item.id) } })
 */
export function createSelector(source, equalityFn = equalsDefault) {
  const subs = new Map(); // key -> { get, set, count }
  let current = untrack(source);
  createEffect(() => {
    const next = source();
    const prev = current;
    current = next;
    batch(() => {
      for (const [key, entry] of subs) {
        const was = equalityFn(key, prev), is = equalityFn(key, next);
        if (was !== is) entry.set(is);
      }
    });
  });
  return (key) => {
    let entry = subs.get(key);
    if (!entry) {
      const [get, set] = createSignal(equalityFn(key, current));
      entry = { get, set, count: 0 };
      subs.set(key, entry);
    }
    if (Listener) {
      entry.count++;
      onCleanup(() => { if (--entry.count <= 0 && subs.get(key) === entry) subs.delete(key); });
    }
    return entry.get();
  };
}

// ---------------------------------------------------------------- inspection --

/** Counters for devtools and performance tests. */
export function getStats() { return { ...stats }; }
export function resetStats() { stats.effectRuns = 0; stats.memoRuns = 0; stats.flushes = 0; }

/** A plain-object snapshot of an owner and everything it owns. */
export function inspectOwner(scope, depth = 0, maxDepth = 12) {
  const kind = scope.isComputation ? (scope.isEffect ? "effect" : "memo") : "scope";
  const node = {
    kind, name: scope.name, runs: scope.runs || 0,
    sources: scope.sources ? scope.sources.size : 0,
    observers: scope.observers ? scope.observers.size : 0,
    cleanups: scope.cleanups ? scope.cleanups.length : 0,
    context: scope.context ? scope.context.size : 0,
    boundary: !!scope.errorHandler,
    children: [],
  };
  if (scope.children && depth < maxDepth) for (const c of scope.children) node.children.push(inspectOwner(c, depth + 1, maxDepth));
  return node;
}

// ------------------------------------------------------------------ errors --

/** Sets the global handler for errors no boundary caught. */
export function onError(handler) {
  globalOnError = handler;
}

/**
 * Runs `fn` in a child scope whose errors (sync, or from any effect created
 * inside it, now or later) go to `handler` instead of propagating up.
 */
export function catchError(fn, handler) {
  const scope = new Scope(Owner);
  scope.errorHandler = handler;
  const prevO = Owner;
  Owner = scope;
  try {
    return fn();
  } catch (e) {
    handler(e);
  } finally {
    Owner = prevO;
  }
}

/**
 * Returns `[result, error]` where `error` is a signal holding the first
 * error thrown inside `fn` or any effect created in it.
 */
export function createErrorBoundary(fn) {
  const [error, setError] = createSignal(null);
  const scope = new Scope(Owner);
  scope.errorHandler = (err) => setError(err);
  const prevO = Owner;
  Owner = scope;
  try {
    return [fn(), error];
  } catch (err) {
    setError(err);
    return [undefined, error];
  } finally {
    Owner = prevO;
  }
}

// ----------------------------------------------------------------- context --

/**
 * Passes values down the owner tree without prop drilling.
 *
 *   const Theme = createContext("light");
 *   Theme.Provider({ value: "dark", children: () => Page() })
 *   Theme.use()   // "dark" anywhere below
 *
 * `children` should be a function so it runs *inside* the provider's scope;
 * components built before the provider is mounted can't see its value.
 */
export function createContext(defaultValue) {
  const key = { defaultValue };

  function Provider({ value, children }) {
    return createPrimitive((parent, before, api) => {
      const [, dispose] = createRoot(() => {
        Owner.context = new Map([[key, value]]);
        const content = typeof children === "function" ? children() : children;
        api.mountChildren(content, parent, before);
      });
      onCleanup(dispose);
    });
  }

  function use() {
    for (let s = Owner; s; s = s.parent) {
      if (s.context && s.context.has(key)) return s.context.get(key);
    }
    return defaultValue;
  }

  return { Provider, use, id: key };
}

export function useContext(context) { return context.use(); }

// ---------------------------------------------------------------- resources --

/**
 * A signal backed by a promise.
 *
 *   const [user, { refetch, mutate }] = createResource(userId, (id, { signal }) =>
 *     fetch(`/api/users/${id}`, { signal }).then(r => r.json()));
 *
 *   user()          // latest resolved value
 *   user.loading()  // true while a request is in flight
 *   user.error()    // last error, or null
 *   user.state()    // "unresolved" | "pending" | "ready" | "refreshing" | "errored"
 *
 * - `createResource(fetcher)` fetches once (and again on refetch()).
 * - If the source is `false`, `null` or `undefined` nothing is fetched.
 * - The fetcher gets an AbortSignal that fires when a newer request starts
 *   or the owner is disposed; stale results are always ignored.
 */
export function createResource(source, fetcher, options = {}) {
  if (typeof fetcher !== "function") {
    if (fetcher && typeof fetcher === "object") options = fetcher;
    fetcher = source;
    source = () => true;
  }
  const getSource = typeof source === "function" ? source : () => source;

  const [data, setData] = createSignal(options.initialValue);
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal(null);
  const [resolved, setResolved] = createSignal(options.initialValue !== undefined);

  let generation = 0;
  let controller = null;
  let disposed = false;

  function abort() { if (controller) { controller.abort(); controller = null; } }

  function doFetch(src, refetching) {
    const gen = ++generation;
    abort();
    controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const info = { signal: controller ? controller.signal : undefined, refetching: !!refetching, value: untrack(data) };
    batch(() => { setLoading(true); setError(null); });
    let promise;
    try {
      promise = Promise.resolve(fetcher(src, info));
    } catch (e) {
      promise = Promise.reject(e);
    }
    promise.then(
      (value) => {
        if (disposed || gen !== generation) return;
        batch(() => { setData(() => value); setResolved(true); setLoading(false); });
      },
      (err) => {
        if (disposed || gen !== generation) return;
        batch(() => { setError(() => err); setLoading(false); });
      }
    );
  }

  createEffect(() => {
    const src = getSource();
    if (src === false || src === null || src === undefined) {
      untrack(() => { abort(); generation++; setLoading(false); });
      return;
    }
    untrack(() => doFetch(src, false));
  });

  onCleanup(() => { disposed = true; abort(); });

  const refetch = () => {
    const src = untrack(getSource);
    if (src === false || src === null || src === undefined) return;
    doFetch(src, true);
  };
  const mutate = (value) => setData(typeof value === "function" ? value : () => value);

  const state = () => {
    const l = loading(), e = error(), r = resolved();
    if (l) return r ? "refreshing" : "pending";
    if (e) return "errored";
    return r ? "ready" : "unresolved";
  };

  const accessor = Object.assign(() => data(), { loading, error, state, mutate, refetch });
  return [accessor, { mutate, refetch }];
}
