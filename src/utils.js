// Small reactive utilities every app ends up writing.

import { createSignal, createEffect, onCleanup, getOwner } from "./signal.js";
import { listen } from "./dom-renderer.js";

/** Reactive `matchMedia`: const isNarrow = createMediaQuery("(max-width: 600px)") */
export function createMediaQuery(query) {
  const mq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query) : null;
  const [matches, setMatches] = createSignal(mq ? mq.matches : false);
  if (mq) {
    const handler = (e) => setMatches(e.matches);
    if (mq.addEventListener) mq.addEventListener("change", handler);
    else if (mq.addListener) mq.addListener(handler);
    onCleanup(() => (mq.removeEventListener ? mq.removeEventListener("change", handler) : mq.removeListener && mq.removeListener(handler)));
  }
  return matches;
}

/**
 * A signal persisted to localStorage (JSON) and synced across tabs.
 *   const [theme, setTheme] = createStorageSignal("theme", "light");
 */
export function createStorageSignal(key, initial, { storage } = {}) {
  const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
  let start = initial;
  try {
    const raw = store && store.getItem(key);
    if (raw !== null && raw !== undefined) start = JSON.parse(raw);
  } catch { /* corrupt or blocked storage: use the default */ }
  const [value, setValue] = createSignal(start);
  createEffect(() => {
    const v = value();
    try { if (store) store.setItem(key, JSON.stringify(v)); } catch { /* quota or private mode */ }
  });
  if (typeof window !== "undefined" && store === (typeof localStorage !== "undefined" ? localStorage : null) && getOwner()) {
    listen(window, "storage", (e) => {
      if (e.key !== key) return;
      try { setValue(() => (e.newValue === null ? initial : JSON.parse(e.newValue))); } catch { /* ignore */ }
    });
  }
  return [value, setValue];
}

/** Returns a debounced function (with .cancel()). Cancelled automatically on cleanup. */
export function debounce(fn, ms = 200) {
  let timer = null;
  const wrapped = (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
  wrapped.cancel = () => clearTimeout(timer);
  onCleanup(wrapped.cancel);
  return wrapped;
}

/** Returns a throttled function that fires at most once per `ms` (leading + trailing). */
export function throttle(fn, ms = 200) {
  let last = 0, timer = null, lastArgs;
  const wrapped = (...args) => {
    lastArgs = args;
    const wait = ms - (Date.now() - last);
    if (wait <= 0) { last = Date.now(); fn(...args); }
    else if (!timer) timer = setTimeout(() => { timer = null; last = Date.now(); fn(...lastArgs); }, wait);
  };
  wrapped.cancel = () => clearTimeout(timer);
  onCleanup(wrapped.cancel);
  return wrapped;
}

/** Runs `fn` every `ms` until the owner is disposed. */
export function createInterval(fn, ms) {
  const id = setInterval(fn, ms);
  onCleanup(() => clearInterval(id));
  return () => clearInterval(id);
}

/** Reactive window size: const size = createWindowSize(); size().width */
export function createWindowSize() {
  const read = () => ({ width: window.innerWidth, height: window.innerHeight });
  const [size, setSize] = createSignal(read());
  listen(window, "resize", () => setSize(read()));
  return size;
}
