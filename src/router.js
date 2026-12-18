// Nova's built-in router. Zero dependencies, plain JS config, no JSX.
//
//   const routes = [
//     { path: "/", component: Home, title: "Home" },
//     { path: "/users/:id", component: User, loader: ({ params }) => fetchUser(params.id) },
//     { path: "/settings", component: SettingsLayout, children: [
//         { index: true, component: General },
//         { path: "billing", component: Billing },
//     ]},
//     { path: "/old", redirect: "/new" },
//     { path: "/admin", component: Admin, beforeEnter: () => isAdmin() || "/login" },
//     { path: "/files/*path", component: Files },
//     { path: "*", component: NotFound },
//   ];
//
//   render(() => Router({ routes }), document.getElementById("app"));
//
// Inside any component below <Router>:
//   Link({ to: "/users/1", text: "Ada" })     NavLink(...)     Outlet()
//   useParams().id    useSearchParams()    useNavigate()("/x")    useLocation()
//
// Modes: "history" (default, real URLs; your server must fall back to
// index.html), "hash" (#/path, works on any static host) and "memory"
// (tests, embedded apps).
//
// Route components run once per mount. Params are reactive: `params.id`
// read inside a binding or effect updates when the URL changes, without
// remounting the page.

import { createPrimitive } from "./vnode.js";
import {
  createSignal, createMemo, createEffect, createContext, createResource, batch, untrack, onCleanup, getOwner,
} from "./signal.js";
import { Element } from "./components.js";
import { announce } from "./a11y.js";
import { resolveSpec, resolveExitSpec, runAnimation } from "./animation.js";

// ----------------------------------------------------------------- helpers --

const call = (v, ...a) => (typeof v === "function" ? v(...a) : v);
const isThenable = (x) => x && typeof x.then === "function";

function safeDecode(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

function shallowEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (a[k] !== b[k]) return false;
  return true;
}
const jsonEqual = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

export function splitUrl(url) {
  let hash = "", search = "";
  const h = url.indexOf("#");
  if (h >= 0) { hash = url.slice(h); url = url.slice(0, h); }
  const q = url.indexOf("?");
  if (q >= 0) { search = url.slice(q); url = url.slice(0, q); }
  return { pathname: normalizePath(url || "/"), search: search === "?" ? "" : search, hash: hash === "#" ? "" : hash };
}

export function normalizePath(p) {
  if (!p.startsWith("/")) p = "/" + p;
  p = p.replace(/\/{2,}/g, "/");
  return p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p;
}

export function parseQuery(search) {
  const out = {};
  const sp = new URLSearchParams(search || "");
  for (const key of new Set(sp.keys())) {
    const all = sp.getAll(key);
    out[key] = all.length > 1 ? all : all[0];
  }
  return out;
}

export function stringifyQuery(obj) {
  const sp = new URLSearchParams();
  for (const key of Object.keys(obj || {})) {
    const v = obj[key];
    if (v === undefined || v === null || v === false) continue;
    if (Array.isArray(v)) for (const x of v) sp.append(key, String(x));
    else sp.append(key, String(v));
  }
  const s = sp.toString();
  return s ? "?" + s : "";
}

// ---------------------------------------------------------------- matching --

export function parsePattern(pattern) {
  return pattern.split("/").filter(Boolean).map((part) => {
    if (part.startsWith("*")) return { type: "splat", name: part.slice(1) || "*" };
    if (part.startsWith(":")) {
      const optional = part.endsWith("?");
      return { type: "param", name: part.slice(1, optional ? -1 : undefined), optional };
    }
    return { type: "static", value: part };
  });
}

const SCORE = { static: 4, param: 3, optional: 2, splat: 1 };
const segScore = (s) => (s.type === "param" && s.optional ? SCORE.optional : SCORE[s.type]);

function flatten(routes, parentSegs = [], chain = [], out = []) {
  for (const route of routes) {
    const own = route.index ? [] : parsePattern(route.path || "");
    const segs = [...parentSegs, ...own];
    const next = [...chain, { route, end: segs.length }];
    if (route.children && route.children.length) {
      flatten(route.children, segs, next, out);
      if (route.component || route.redirect) out.push({ chain: next, segs });
    } else {
      out.push({ chain: next, segs });
    }
  }
  return out;
}

function compareBranches(a, b) {
  const n = Math.max(a.segs.length, b.segs.length);
  for (let i = 0; i < n; i++) {
    // a missing segment is more specific than any wildcard (so "/" beats "*")
    const sa = i < a.segs.length ? segScore(a.segs[i]) : 5;
    const sb = i < b.segs.length ? segScore(b.segs[i]) : 5;
    if (sa !== sb) return sb - sa;
  }
  return a.order - b.order;
}

function matchSegs(segs, path, pi, si, params, eq) {
  if (pi === segs.length) return si === path.length ? [si] : null;
  const seg = segs[pi];
  const next = (nsi) => {
    const r = matchSegs(segs, path, pi + 1, nsi, params, eq);
    if (r) r.unshift(si);
    return r;
  };
  if (seg.type === "static") return si < path.length && eq(path[si], seg.value) ? next(si + 1) : null;
  if (seg.type === "param") {
    if (si < path.length) {
      params[seg.name] = safeDecode(path[si]);
      const r = next(si + 1);
      if (r) return r;
      delete params[seg.name];
    }
    return seg.optional ? next(si) : null;
  }
  params[seg.name] = path.slice(si).map(safeDecode).join("/");
  const r = next(path.length);
  if (!r) delete params[seg.name];
  return r;
}

/**
 * Compiles a route tree. `match(pathname)` returns
 * `{ matches: [{ route, params, pathname }], params }` (root to leaf) or null.
 * Static segments beat params, params beat optional params, optional params
 * beat splats, regardless of declaration order.
 */
export function createMatcher(routes, { caseSensitive = false } = {}) {
  const branches = flatten(routes).map((b, order) => ({ ...b, order })).sort(compareBranches);
  const eq = caseSensitive ? (a, b) => safeDecode(a) === b : (a, b) => safeDecode(a).toLowerCase() === b.toLowerCase();
  return {
    match(pathname) {
      const path = pathname.split("/").filter(Boolean);
      for (const branch of branches) {
        const params = {};
        const pos = matchSegs(branch.segs, path, 0, 0, params, eq);
        if (!pos) continue;
        const matches = branch.chain.map(({ route, end }) => ({
          route,
          params,
          pathname: "/" + path.slice(0, pos[end]).join("/"),
        }));
        return { matches, params };
      }
      return null;
    },
  };
}

/** Identity helper that lets TypeScript infer `params` from the path: route({ path: "/u/:id", component }) */
export function route(definition) { return definition; }

// ----------------------------------------------------------------- history --

function createMemoryHistory(initial) {
  const entries = [{ url: normalizeInitial(initial), state: undefined }];
  let index = 0;
  const listeners = new Set();
  const read = () => ({ ...splitUrl(entries[index].url), state: entries[index].state, idx: index });
  return {
    mode: "memory",
    location: read,
    push(url, state) { entries.splice(index + 1); entries.push({ url, state }); index++; },
    replace(url, state) { entries[index] = { url, state }; },
    go(n) {
      const target = Math.max(0, Math.min(entries.length - 1, index + n));
      const delta = target - index;
      if (delta === 0) return;
      index = target;
      for (const l of Array.from(listeners)) l(delta);
    },
    revert(delta) { index = Math.max(0, Math.min(entries.length - 1, index - delta)); },
    subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    href: (url) => url,
    dispose() { listeners.clear(); },
  };
}
const normalizeInitial = (u) => (u && u.startsWith("/") ? u : "/" + (u || ""));

function createBrowserHistory(base) {
  const stripBase = (p) => (base && (p === base || p.startsWith(base + "/")) ? p.slice(base.length) || "/" : p);
  let idx = (window.history.state && window.history.state.idx) || 0;
  const listeners = new Set();
  let silent = 0;
  const onPop = () => {
    const next = (window.history.state && window.history.state.idx) || 0;
    const delta = next - idx;
    idx = next;
    if (silent > 0) { silent--; return; }
    for (const l of Array.from(listeners)) l(delta);
  };
  window.addEventListener("popstate", onPop);
  return {
    mode: "history",
    location() {
      const l = window.location;
      return {
        pathname: normalizePath(stripBase(l.pathname)),
        search: l.search,
        hash: l.hash,
        state: window.history.state ? window.history.state.state : undefined,
        idx,
      };
    },
    push(url, state) { idx++; window.history.pushState({ idx, state }, "", base + url); },
    replace(url, state) { window.history.replaceState({ idx, state }, "", base + url); },
    go(n) { window.history.go(n); },
    revert(delta) { silent++; window.history.go(-delta); },
    subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    href: (url) => base + url,
    dispose() { window.removeEventListener("popstate", onPop); listeners.clear(); },
  };
}

function createHashHistory() {
  let idx = (window.history.state && window.history.state.idx) || 0;
  const listeners = new Set();
  let silent = 0;
  const current = () => {
    const h = window.location.hash.replace(/^#/, "");
    return h || "/";
  };
  const onPop = () => {
    const next = (window.history.state && window.history.state.idx) || 0;
    const delta = next - idx;
    idx = next;
    if (silent > 0) { silent--; return; }
    for (const l of Array.from(listeners)) l(delta);
  };
  window.addEventListener("popstate", onPop);
  return {
    mode: "hash",
    location() {
      return { ...splitUrl(current()), hash: "", state: window.history.state ? window.history.state.state : undefined, idx };
    },
    push(url, state) { idx++; window.history.pushState({ idx, state }, "", "#" + url); },
    replace(url, state) { window.history.replaceState({ idx, state }, "", "#" + url); },
    go(n) { window.history.go(n); },
    revert(delta) { silent++; window.history.go(-delta); },
    subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    href: (url) => "#" + url,
    dispose() { window.removeEventListener("popstate", onPop); listeners.clear(); },
  };
}

// ------------------------------------------------------------------ router --

/** A proxy that reads through an accessor, so `params.id` is reactive. */
function reactiveObject(accessor) {
  return new Proxy({}, {
    get: (_, k) => (typeof k === "symbol" ? undefined : accessor()[k]),
    has: (_, k) => k in accessor(),
    ownKeys: () => Reflect.ownKeys(accessor()),
    getOwnPropertyDescriptor: (_, k) => (k in accessor() ? { enumerable: true, configurable: true, value: accessor()[k] } : undefined),
  });
}

/**
 * Creates a router. Usually you pass the same options straight to
 * `Router({...})`; create one yourself to navigate from outside components.
 *
 * Options: routes, mode ("history" | "hash" | "memory"), base, initialPath
 * (memory), beforeEach(to, from), afterEach(to, from), notFound (component),
 * caseSensitive, scroll (false to disable scroll handling), titleTemplate.
 *
 * Guards return `false` to cancel, a path/location to redirect, or nothing.
 * They may be async.
 */
export function createRouter(options = {}) {
  const { routes = [], mode = "history", beforeEach, afterEach, scroll = true, caseSensitive = false } = options;
  let base = options.base || "";
  if (base.endsWith("/")) base = base.slice(0, -1);
  if (base && !base.startsWith("/")) base = "/" + base;

  const matcher = createMatcher(routes, { caseSensitive });
  const history = mode === "memory" ? createMemoryHistory(options.initialPath || "/")
    : mode === "hash" ? createHashHistory()
    : createBrowserHistory(base);

  const [location, setLocation] = createSignal(history.location(), { equals: false });
  const [pending, setPending] = createSignal(false);
  const [ready, setReady] = createSignal(false);

  const result = createMemo(() => matcher.match(location().pathname));
  const matches = createMemo(() => (result() ? result().matches : []));
  const params = createMemo(() => (result() ? result().params : {}), undefined, { equals: shallowEqual });
  const query = createMemo(() => parseQuery(location().search), undefined, { equals: jsonEqual });
  const route = createMemo(() => { const m = matches(); return m.length ? m[m.length - 1] : null; });

  const log = [];
  const leaveGuards = new Set();
  const scrollPositions = new Map();
  let navToken = 0;
  let disposed = false;

  const describe = (loc) => {
    const r = matcher.match(loc.pathname);
    const ms = r ? r.matches : [];
    return {
      pathname: loc.pathname, search: loc.search, hash: loc.hash, state: loc.state,
      fullPath: loc.pathname + loc.search + loc.hash,
      query: parseQuery(loc.search), params: r ? r.params : {},
      matches: ms, route: ms.length ? ms[ms.length - 1].route : null,
    };
  };

  // Turns a string or { pathname, query, hash } into { pathname, search, hash }.
  function resolveTarget(to) {
    const cur = untrack(location);
    if (typeof to === "string") {
      const u = new URL(to, "http://nova.local" + cur.pathname + cur.search);
      return { pathname: normalizePath(u.pathname), search: u.search, hash: u.hash };
    }
    const pathname = to.pathname !== undefined ? normalizePath(new URL(to.pathname, "http://nova.local" + cur.pathname).pathname) : cur.pathname;
    const search = to.query !== undefined ? stringifyQuery(to.query) : to.search !== undefined ? to.search : (to.pathname !== undefined ? "" : cur.search);
    const hash = to.hash !== undefined ? (to.hash && !to.hash.startsWith("#") ? "#" + to.hash : to.hash) : "";
    return { pathname, search, hash };
  }

  const toUrl = (t) => t.pathname + t.search + t.hash;

  // Runs `steps` in order; a step may return a promise. Stays synchronous
  // when every step is synchronous, so plain navigations commit immediately.
  // Only `false`, a string, or a location object counts as a decision; any
  // other return value (e.g. a truthy session object) means "continue".
  const isDirective = (v) => v === false || typeof v === "string"
    || (v !== null && typeof v === "object" && ("pathname" in v || "query" in v || "search" in v || "hash" in v));

  function runSteps(steps, token, finish) {
    let i = 0;
    const next = () => {
      while (i < steps.length) {
        if (token !== navToken) return false;
        const out = steps[i++]();
        if (isThenable(out)) {
          return out.then((v) => {
            if (token !== navToken) return false;
            if (isDirective(v)) return v;
            return next();
          });
        }
        if (isDirective(out)) return out;
      }
      return token !== navToken ? false : finish();
    };
    return next();
  }

  function navigate(to, opts = {}) {
    if (disposed) return Promise.resolve(false);
    const token = ++navToken;
    const target = resolveTarget(to);
    const from = describe(untrack(location));
    const dest = describe({ ...target, state: opts.state });
    const redirects = opts._redirects || 0;
    if (redirects > 10) { console.error("Nova router: too many redirects"); return Promise.resolve(false); }

    const redirectTo = (r) => {
      if (r === false) return false;
      return navigate(r, { replace: true, state: opts.state, _redirects: redirects + 1, _pop: false });
    };

    const steps = [];
    if (!opts._initial) {
      for (const g of Array.from(leaveGuards)) {
        steps.push(() => {
          const r = g(dest, from);
          return isThenable(r) ? r.then((v) => (v === false ? false : undefined)) : (r === false ? false : undefined);
        });
      }
    }
    if (beforeEach) steps.push(() => beforeEach(dest, from));
    for (const m of dest.matches) {
      if (m.route.redirect !== undefined) steps.push(() => call(m.route.redirect, dest));
      if (m.route.beforeEnter) steps.push(() => m.route.beforeEnter(dest, from));
    }

    setPending(true);
    const finish = () => {
      if (!opts._pop) {
        scrollPositions.set(untrack(location).idx, typeof window !== "undefined" ? window.scrollY || 0 : 0);
        const url = toUrl(target);
        if (opts.replace || opts._initial) history.replace(url, opts.state);
        else history.push(url, opts.state);
      }
      batch(() => { setLocation(history.location()); setPending(false); setReady(true); });
      const leaf = dest.route;
      if (leaf && leaf.title !== undefined && typeof document !== "undefined") {
        const t = call(leaf.title, dest);
        document.title = options.titleTemplate ? options.titleTemplate(t) : t;
      }
      const routeScroll = leaf ? leaf.scroll : undefined;
      if (scroll && !opts._initial && typeof window !== "undefined" && opts.scroll !== false && routeScroll !== false) handleScroll(target, opts, history.location().idx);
      if (!opts._initial && typeof document !== "undefined") {
        if (options.announce !== false) {
          const msg = typeof options.announce === "function" ? options.announce(dest)
            : (document.title || (leaf && leaf.title !== undefined ? call(leaf.title, dest) : "") || `Navigated to ${dest.pathname}`);
          announce(msg);
        }
        if (options.focus) {
          const el = document.querySelector(options.focus);
          if (el) { if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1"); el.focus({ preventScroll: true }); }
        }
      }
      log.push({ time: Date.now(), from: from.fullPath, to: dest.fullPath, result: "ok" });
      if (log.length > 50) log.shift();
      if (afterEach) afterEach(dest, from);
      return true;
    };

    const settle = (out) => {
      if (out === true) return true;
      if (out === false) {
        log.push({ time: Date.now(), from: from.fullPath, to: dest.fullPath, result: "cancelled" });
        if (log.length > 50) log.shift();
        if (token === navToken) setPending(false);
        if (opts._pop && opts._delta) history.revert(opts._delta);
        return false;
      }
      if (typeof out === "string" || (out && typeof out === "object")) return redirectTo(out);
      return out;
    };

    const out = runSteps(steps, token, finish);
    if (isThenable(out)) return out.then(settle);
    return Promise.resolve(settle(out));
  }

  function handleScroll(target, opts, idx) {
    try {
      if (opts._pop && scrollPositions.has(idx)) { window.scrollTo(0, scrollPositions.get(idx)); return; }
      if (target.hash) {
        const el = document.getElementById(safeDecode(target.hash.slice(1)));
        if (el && el.scrollIntoView) { el.scrollIntoView(); return; }
      }
      window.scrollTo(0, 0);
    } catch { /* environments without scrolling */ }
  }

  const unsubscribe = history.subscribe((delta) => {
    navigate(history.location().pathname + history.location().search + history.location().hash, { _pop: true, _delta: delta, state: history.location().state });
  });

  const router = {
    options, mode: history.mode, base, log,
    location, matches, route, params, query, pending, ready,
    navigate,
    back: () => history.go(-1),
    forward: () => history.go(1),
    go: (n) => history.go(n),
    href: (to) => history.href(toUrl(resolveTarget(to))),
    resolve: (to) => toUrl(resolveTarget(to)),
    isActive(to, { end = false } = {}) {
      const target = resolveTarget(to).pathname;
      const current = location().pathname;
      if (target === "/") return current === "/"; // the root link is only active on the root
      return current === target || (!end && current.startsWith(target + "/"));
    },
    /** Starts loading code (lazy components) and data hooks for a route before navigating to it. */
    preload(to) {
      const r = matcher.match(resolveTarget(to).pathname);
      if (!r) return Promise.resolve();
      const ctx = { params: r.params, query: parseQuery(resolveTarget(to).search), router };
      const jobs = [];
      for (const m of r.matches) {
        const c = m.route.component;
        if (c && typeof c.preload === "function") jobs.push(c.preload());
        if (typeof m.route.prefetch === "function") jobs.push(m.route.prefetch(ctx));
      }
      return Promise.all(jobs).then(() => undefined, () => undefined);
    },
    addLeaveGuard(fn) { leaveGuards.add(fn); return () => leaveGuards.delete(fn); },
    dispose() { disposed = true; unsubscribe(); history.dispose(); leaveGuards.clear(); },
    params$: reactiveObject(params),
    query$: reactiveObject(query),
    location$: reactiveObject(location),
  };

  if (getOwner()) onCleanup(() => router.dispose());

  // Apply guards/redirects to the initial URL. Stays synchronous unless a guard is async.
  const initial = history.location();
  router.initialized = navigate(initial.pathname + initial.search + initial.hash, { replace: true, _initial: true, state: initial.state });
  return router;
}

// ----------------------------------------------------------------- context --

const RouterContext = createContext(null);
const OutletContext = createContext({ level: 0 });

/** The router instance (throws outside <Router>). */
export function useRouter() {
  const router = RouterContext.use();
  if (!router) throw new Error("Nova router: this must be used inside a Router({...}) component");
  return router;
}
/** Reactive params: `useParams().id` */
export function useParams() { return useRouter().params$; }
/** Reactive location: pathname, search, hash, state */
export function useLocation() { return useRouter().location$; }
/** `[query, setSearchParams]`. setSearchParams(obj | fn, { replace }) merges; null/undefined/false removes a key. */
export function useSearchParams() {
  const router = useRouter();
  const set = (update, { replace = false } = {}) => {
    const current = untrack(router.query);
    const patch = typeof update === "function" ? update(current) : update;
    const merged = { ...current, ...patch };
    return router.navigate({ query: merged }, { replace, scroll: false });
  };
  return [router.query$, set];
}
export const useQuery = useSearchParams;
export function useNavigate() { return useRouter().navigate; }
/** Accessor for the match (route, params, pathname) at the current route level. */
export function useRoute() {
  const router = useRouter();
  const ctx = OutletContext.use();
  return () => router.matches()[ctx.level - 1];
}
export function useMatches() { return useRouter().matches; }
/** Resource created by the route's `loader` (see route option `loader`). */
export function useLoaderData() {
  const ctx = OutletContext.use();
  if (!ctx.data) throw new Error("Nova router: this route has no `loader`");
  return ctx.data;
}
/** Accessor: is `to` the current location (or a parent of it unless `end`)? */
export function useIsActive(to, options) {
  const router = useRouter();
  return () => router.isActive(call(to), options);
}
/**
 * Register a guard that runs when leaving the current page. Return `false`
 * to stay (e.g. after `confirm()` for unsaved changes). Removed automatically
 * when the component is disposed.
 */
export function useBeforeLeave(fn) {
  const remove = useRouter().addLeaveGuard(fn);
  onCleanup(remove);
}

// -------------------------------------------------------------- components --

/**
 * Root router component. Pass router options (or `{ router }` for one you
 * created). `children` is optional: a function returning your app shell, which
 * should contain `Outlet()`. Without it the matched route is rendered directly.
 */
export function Router(options = {}) {
  return createPrimitive((parent, before, api, ns) => {
    const router = options.router || createRouter(options);
    if (!options.router) onCleanup(() => router.dispose());
    api.mountChildren(RouterContext.Provider({
      value: router,
      children: () => OutletContext.Provider({
        value: { level: 0 },
        children: () => (options.children ? call(options.children) : Outlet()),
      }),
    }), parent, before, ns);
  });
}

function elementsBetween(start, end) {
  const out = [];
  for (let n = start.nextSibling; n && n !== end; n = n.nextSibling) if (n.nodeType === 1) out.push(n);
  return out;
}

/**
 * Renders the matched child route at this nesting level.
 * `transition`: "fade" | "slide-up" | "slide-down" | "scale" | { enter, exit, duration, easing }
 * animates route changes (old page out, then new page in).
 */
export function Outlet({ fallback, transition } = {}) {
  return createPrimitive((parent, before, api, ns) => {
    const router = useRouter();
    const { level } = OutletContext.use();
    const routeAt = createMemo(() => {
      const m = router.matches()[level];
      return m ? m.route : null;
    });
    const content = () => {
      if (!router.ready()) return call(fallback);
      const r = routeAt();
      if (!r) {
        if (level === 0 && router.options.notFound) return router.options.notFound({ router });
        return call(fallback);
      }
      return renderRoute(router, r, level);
    };

    if (!transition) {
      api.mountDynamic(parent, before, () => { router.ready(); routeAt(); return untrack(content); }, ns);
      return;
    }

    const cfg = typeof transition === "string" || ("from" in transition) ? { enter: transition } : transition;
    const enterSpec = resolveSpec(cfg.enter, "fade");
    const exitSpec = cfg.exit ? resolveExitSpec(cfg.exit) : { from: enterSpec.to, to: enterSpec.from };
    const animOpts = {};
    if (cfg.duration !== undefined) animOpts.duration = cfg.duration;
    if (cfg.easing !== undefined) animOpts.easing = cfg.easing;
    const region = api.createSwitchRegion(parent, before, ns);
    let token = 0;
    let first = true;
    createEffect(() => {
      router.ready();
      routeAt();
      untrack(() => {
        const t = ++token;
        const swap = () => {
          if (t !== token) return;
          region.set(content);
          if (!first) runAnimation(elementsBetween(region.start, region.end), [enterSpec.from, enterSpec.to], animOpts);
          first = false;
        };
        const old = first ? [] : elementsBetween(region.start, region.end);
        const anims = old.length ? runAnimation(old, [exitSpec.from, exitSpec.to], animOpts) : [];
        if (!anims.length) swap();
        else Promise.all(anims.map((a) => (a.finished || Promise.resolve()).catch(() => {}))).then(swap);
      });
    });
  });
}

function renderRoute(router, route, level) {
  let data;
  if (route.loader) {
    const source = createMemo(() => ({ params: router.params(), query: router.query() }), undefined, { equals: jsonEqual });
    [data] = createResource(source, (s, info) => route.loader({ params: s.params, query: s.query, signal: info.signal, router }));
  }
  return OutletContext.Provider({
    value: { level: level + 1, route, data },
    children: () => (route.component
      ? route.component({ params: router.params$, query: router.query$, route, router, data })
      : Outlet()),
  });
}

/**
 * Link({ to, text | children, replace, state, activeClass, end, preload, ...anchorProps })
 * `preload`: "intent" (default: warm lazy routes on hover/focus/touch), "render", or "none".
 * Client-side navigation with a real href (middle-click, copy link and
 * open-in-new-tab keep working). Sets aria-current="page" when active.
 */
export function Link({ to, href, replace, state, activeClass, end, text, children, onClick, target, preload = "intent", ...rest } = {}) {
  return createPrimitive((parent, before, api, ns) => {
    const router = useRouter();
    const dest = to !== undefined ? to : href;
    const external = typeof call(dest) === "string" && /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(call(dest));
    const active = () => !external && router.isActive(call(dest), { end });
    const props = {
      ...rest,
      target,
      href: () => (external ? call(dest) : router.href(call(dest))),
      "aria-current": () => (active() && (end || router.resolve(call(dest)) === router.location().pathname) ? "page" : undefined),
      onClick: (e) => {
        if (onClick) onClick(e);
        if (e.defaultPrevented || external) return;
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (target && target !== "_self") return;
        if (rest.download !== undefined) return;
        e.preventDefault();
        router.navigate(call(dest), { replace, state });
      },
      text,
      children,
    };
    if (!external && preload !== "none") {
      const warm = () => router.preload(call(dest));
      const chain = (key) => (e) => { warm(); if (typeof rest[key] === "function") rest[key](e); };
      if (preload === "render") warm();
      else { props.onMouseEnter = chain("onMouseEnter"); props.onFocus = chain("onFocus"); props.onTouchStart = chain("onTouchStart"); }
    }
    if (activeClass) props.class = [rest.class ?? rest.className, { [activeClass]: active }];
    api.mountChild(Element("a", props), parent, before, ns);
  });
}

/** Link that gets class "active" (override with activeClass) when its route is current. */
export function NavLink(props = {}) {
  return Link({ activeClass: "active", ...props });
}

/** Redirects as soon as it is mounted: Navigate({ to: "/login" }) */
export function Navigate({ to, replace = true, state } = {}) {
  return createPrimitive(() => {
    const router = useRouter();
    untrack(() => router.navigate(call(to), { replace, state }));
  });
}
export const Redirect = Navigate;
