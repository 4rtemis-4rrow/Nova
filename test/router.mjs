import { test, run, assert, fresh, click, delay, dom } from "./helper.mjs";
const N = await import("../src/index.js");
const { createMatcher, parsePattern, parseQuery, stringifyQuery } = await import("../src/router.js");
const {
  render, Router, Outlet, Link, NavLink, Navigate, createRouter, useParams, useSearchParams, useNavigate,
  useLocation, useRoute, useLoaderData, useBeforeLeave, useRouter, createSignal, createEffect, Column, Text, Button, Row, Show,
  Waiting, createRoot,
} = N;

// ------------------------------------------------------------ matcher
test("matcher: static beats param beats splat regardless of order", () => {
  const m = createMatcher([
    { path: "*", name: "star" }, { path: "/users/:id", name: "param" }, { path: "/users/new", name: "static" },
  ]);
  assert.strictEqual(m.match("/users/new").matches[0].route.name, "static");
  assert.strictEqual(m.match("/users/42").matches[0].route.name, "param");
  assert.strictEqual(m.match("/other/deep/path").matches[0].route.name, "star");
});

test("matcher: params decoded, optional params, splat, root vs *", () => {
  const m = createMatcher([
    { path: "/", name: "root" }, { path: "/p/:a/:b?", name: "opt" }, { path: "/f/*rest", name: "splat" }, { path: "*", name: "nf" },
  ]);
  assert.strictEqual(m.match("/").matches[0].route.name, "root");
  assert.deepStrictEqual(m.match("/p/x%20y").params, { a: "x y" });
  assert.deepStrictEqual(m.match("/p/1/2").params, { a: "1", b: "2" });
  assert.deepStrictEqual(m.match("/f/a/b/c").params, { rest: "a/b/c" });
  assert.strictEqual(m.match("/zzz").matches[0].route.name, "nf");
});

test("matcher: nested routes, index route, parent pathnames, case-insensitive", () => {
  const m = createMatcher([{ path: "/settings", name: "s", children: [{ index: true, name: "idx" }, { path: "billing/:plan", name: "bill" }] }]);
  const a = m.match("/settings");
  assert.deepStrictEqual(a.matches.map((x) => x.route.name), ["s", "idx"]);
  const b = m.match("/Settings/billing/pro");
  assert.deepStrictEqual(b.matches.map((x) => x.route.name), ["s", "bill"]);
  assert.strictEqual(b.matches[0].pathname, "/Settings");
  assert.deepStrictEqual(b.params, { plan: "pro" });
  assert.strictEqual(m.match("/nope"), null);
});

test("matcher: trailing slash ignored; case-sensitive option", () => {
  const m = createMatcher([{ path: "/a" }], { caseSensitive: true });
  assert.ok(m.match("/a/")); assert.strictEqual(m.match("/A"), null);
});

test("query parse/stringify round-trip, repeated keys", () => {
  assert.deepStrictEqual(parseQuery("?a=1&b=x&b=y"), { a: "1", b: ["x", "y"] });
  assert.strictEqual(stringifyQuery({ a: 1, b: ["x", "y"], c: null, d: undefined, e: false }), "?a=1&b=x&b=y");
});

// --------------------------------------------------------- router core
const mk = (routes, extra = {}) => createRouter({ routes, mode: "memory", scroll: false, ...extra });

test("navigate: push, relative paths, query object, hash, back/forward", async () => {
  const r = mk([{ path: "/" }, { path: "/a/:id" }, { path: "/b" }]);
  assert.strictEqual(r.location().pathname, "/");
  await r.navigate("/a/1");
  assert.deepStrictEqual(r.params(), { id: "1" });
  await r.navigate("2");
  assert.strictEqual(r.location().pathname, "/a/2");
  await r.navigate({ pathname: "/b", query: { q: "hi", n: 2 }, hash: "x" });
  assert.strictEqual(r.location().search, "?q=hi&n=2"); assert.strictEqual(r.location().hash, "#x");
  assert.deepStrictEqual(r.query(), { q: "hi", n: "2" });
  r.back();
  assert.strictEqual(r.location().pathname, "/a/2");
  r.forward();
  assert.strictEqual(r.location().pathname, "/b");
});

test("navigation commits synchronously when guards are sync", () => {
  const r = mk([{ path: "/" }, { path: "/x" }]);
  r.navigate("/x");
  assert.strictEqual(r.location().pathname, "/x");
});

test("replace does not add history entries", async () => {
  const r = mk([{ path: "/" }, { path: "/a" }, { path: "/b" }]);
  await r.navigate("/a");
  await r.navigate("/b", { replace: true });
  r.back();
  assert.strictEqual(r.location().pathname, "/");
});

test("route redirect (string and function), chained, loop-guarded", async () => {
  const r = mk([{ path: "/" }, { path: "/old", redirect: "/new" }, { path: "/new" }, { path: "/u/:id", redirect: (to) => `/new?from=${to.params.id}` }]);
  await r.navigate("/old");
  assert.strictEqual(r.location().pathname, "/new");
  await r.navigate("/u/7");
  assert.strictEqual(r.location().search, "?from=7");
  const err = console.error; console.error = () => {};
  const loop = mk([{ path: "/", redirect: "/a" }, { path: "/a", redirect: "/" }]);
  console.error = err;
  assert.ok(loop);
});

test("initial location applies redirects", () => {
  const r = mk([{ path: "/", redirect: "/home" }, { path: "/home" }]);
  assert.strictEqual(r.location().pathname, "/home");
});

test("beforeEach: cancel, redirect, async; to/from describe routes", async () => {
  const log = [];
  let authed = false;
  const r = mk([{ path: "/" }, { path: "/login" }, { path: "/secret", meta: true }], {
    beforeEach: async (to, from) => {
      log.push([from.pathname, to.pathname]);
      if (to.route && to.route.meta && !authed) return "/login";
      if (to.pathname === "/blocked") return false;
    },
  });
  await r.initialized;
  await r.navigate("/secret");
  assert.strictEqual(r.location().pathname, "/login");
  assert.strictEqual(await r.navigate("/blocked"), false);
  assert.strictEqual(r.location().pathname, "/login");
  authed = true;
  await r.navigate("/secret");
  assert.strictEqual(r.location().pathname, "/secret");
  assert.ok(log.some(([f, t]) => f === "/login" && t === "/secret"));
});

test("beforeEnter on a route; returning true continues", async () => {
  const r = mk([{ path: "/" }, { path: "/admin", beforeEnter: () => false }, { path: "/ok", beforeEnter: () => true }]);
  assert.strictEqual(await r.navigate("/admin"), false);
  assert.strictEqual(r.location().pathname, "/");
  assert.strictEqual(await r.navigate("/ok"), true);
});

test("guards: truthy non-directive return values (e.g. a session object) mean continue", async () => {
  const r = mk([{ path: "/" }, { path: "/p", beforeEnter: () => ({ user: "x" }) }, { path: "/q", beforeEnter: () => ({ pathname: "/" }) }]);
  assert.strictEqual(await r.navigate("/p"), true);
  assert.strictEqual(r.location().pathname, "/p");
  await r.navigate("/q");
  assert.strictEqual(r.location().pathname, "/");
});

test("a newer navigation cancels an older async one", async () => {
  const r = mk([{ path: "/" }, { path: "/slow", beforeEnter: () => delay(20) }, { path: "/fast" }]);
  const slow = r.navigate("/slow");
  const fast = r.navigate("/fast");
  await Promise.all([slow, fast]);
  assert.strictEqual(r.location().pathname, "/fast");
});

test("afterEach and route titles", async () => {
  let after = null;
  const r = mk([{ path: "/" }, { path: "/t", title: "Hello" }], { afterEach: (to) => { after = to.pathname; }, titleTemplate: (t) => `${t} | App` });
  await r.navigate("/t");
  assert.strictEqual(after, "/t");
  assert.strictEqual(document.title, "Hello | App");
});

test("pending signal true during async guard", async () => {
  const r = mk([{ path: "/" }, { path: "/x", beforeEnter: () => delay(10) }]);
  const p = r.navigate("/x");
  assert.strictEqual(r.pending(), true);
  await p;
  assert.strictEqual(r.pending(), false);
});

// -------------------------------------------------------- components
const Page = (name) => () => Text({ text: name });

test("Router renders matched component; Link navigates without reload; aria-current", () => {
  const app = fresh();
  render(() => Router({ mode: "memory", scroll: false, routes: [
    { path: "/", component: () => Column({ children: [Text({ text: "home" }), Link({ to: "/about", text: "go", id: "l" })] }) },
    { path: "/about", component: Page("about") },
  ]}), app);
  assert.strictEqual(app.textContent, "homego");
  const a = app.querySelector("a");
  assert.strictEqual(a.getAttribute("href"), "/about");
  const ev = new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
  a.dispatchEvent(ev);
  assert.strictEqual(ev.defaultPrevented, true);
  assert.strictEqual(app.textContent, "about");
});

test("Link ignores modified clicks, target=_blank, and external URLs", () => {
  const app = fresh();
  render(() => Router({ mode: "memory", scroll: false, routes: [{ path: "/", component: () => Column({ children: [
    Link({ to: "/x", text: "a" }), Link({ to: "/x", text: "b", target: "_blank" }), Link({ to: "https://example.com", text: "c" }),
  ]}) }, { path: "/x", component: Page("x") }] }), app);
  const [a, b, c] = app.querySelectorAll("a");
  const ctrl = new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true });
  a.dispatchEvent(ctrl);
  assert.strictEqual(ctrl.defaultPrevented, false);
  assert.strictEqual(app.textContent, "abc", "ctrl-click did not navigate in-app");
  const e2 = new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }); b.dispatchEvent(e2);
  assert.strictEqual(e2.defaultPrevented, false);
  assert.strictEqual(c.getAttribute("href"), "https://example.com");
});

test("NavLink gets active class on current and descendant routes", () => {
  const app = fresh();
  let nav;
  render(() => Router({ mode: "memory", scroll: false, initialPath: "/docs/intro", routes: [
    { path: "/", component: Page("h") }, { path: "/docs/*rest", component: () => Column({ children: [NavLink({ to: "/docs", text: "docs" }), NavLink({ to: "/", text: "home" })] }) },
  ], children: () => Column({ children: [Outlet()] }) }), app);
  const [docs, home] = app.querySelectorAll("a");
  assert.ok(docs.classList.contains("active"));
  assert.ok(!home.classList.contains("active"), "root link only active on /");
});

test("nested routes: layout stays mounted while child changes; params reactive without remount", () => {
  const app = fresh();
  let layoutBuilds = 0, userBuilds = 0, router;
  const seen = [];
  render(() => Router({ mode: "memory", scroll: false, initialPath: "/users/1", routes: [
    { path: "/users", component: () => { layoutBuilds++; return Column({ children: [Text({ text: "layout|" }), Outlet()] }); }, children: [
      { index: true, component: Page("list") },
      { path: ":id", component: () => { userBuilds++; const p = useParams(); router = useRouter(); return Text({ text: () => "user" + p.id }); } },
    ]},
  ]}), app);
  assert.strictEqual(app.textContent, "layout|user1");
  router.navigate("/users/2");
  assert.strictEqual(app.textContent, "layout|user2");
  assert.deepStrictEqual([layoutBuilds, userBuilds], [1, 1], "no remount on param change");
  router.navigate("/users");
  assert.strictEqual(app.textContent, "layout|list");
  assert.strictEqual(layoutBuilds, 1);
});

test("notFound component and catch-all route", () => {
  const app = fresh();
  render(() => Router({ mode: "memory", scroll: false, initialPath: "/zzz", routes: [{ path: "/", component: Page("h") }], notFound: () => Text({ text: "404" }) }), app);
  assert.strictEqual(app.textContent, "404");
});

test("useSearchParams reads reactively and merges updates", () => {
  const app = fresh();
  let setQ, router;
  render(() => Router({ mode: "memory", scroll: false, initialPath: "/s?page=1&keep=y", routes: [{ path: "/s", component: () => {
    const [q, set] = useSearchParams(); setQ = set; router = useRouter();
    return Text({ text: () => `page=${q.page}` });
  } }] }), app);
  assert.strictEqual(app.textContent, "page=1");
  setQ({ page: 2 });
  assert.strictEqual(app.textContent, "page=2");
  assert.strictEqual(router.location().search, "?page=2&keep=y");
  setQ({ keep: null });
  assert.strictEqual(router.location().search, "?page=2");
});

test("useNavigate, useLocation, useRoute", () => {
  const app = fresh();
  let go;
  render(() => Router({ mode: "memory", scroll: false, routes: [
    { path: "/", component: () => { go = useNavigate(); const loc = useLocation(); const r = useRoute(); return Text({ text: () => `${loc.pathname}:${r().route.name}` }); }, name: "home" },
    { path: "/b", component: () => { const loc = useLocation(); const r = useRoute(); return Text({ text: () => `${loc.pathname}:${r().route.name}` }); }, name: "bee" },
  ]}), app);
  assert.strictEqual(app.textContent, "/:home");
  go("/b");
  assert.strictEqual(app.textContent, "/b:bee");
});

test("Navigate component redirects on mount", () => {
  const app = fresh();
  let router;
  render(() => Router({ mode: "memory", scroll: false, routes: [{ path: "/", component: () => Navigate({ to: "/dest" }) }, { path: "/dest", component: Page("dest") }] }), app);
  assert.strictEqual(app.textContent, "dest");
});

test("loader: data resource per route, refetches when params change, errors surface", async () => {
  const app = fresh();
  const calls = [];
  let router;
  render(() => Router({ mode: "memory", scroll: false, initialPath: "/u/1", routes: [{
    path: "/u/:id",
    loader: async ({ params }) => { calls.push(params.id); if (params.id === "bad") throw new Error("nope"); return { name: "user" + params.id }; },
    component: () => { router = useRouter(); const data = useLoaderData(); return Waiting({ for: [data], fallback: () => "loading", error: (e) => "err:" + e.message, children: () => Text({ text: () => data().name }) }); },
  }]}), app);
  assert.strictEqual(app.textContent, "loading");
  await delay(5);
  assert.strictEqual(app.textContent, "user1");
  router.navigate("/u/2");
  await delay(5);
  assert.strictEqual(app.textContent, "user2");
  router.navigate("/u/bad");
  await delay(5);
  assert.strictEqual(app.textContent, "err:nope");
  assert.deepStrictEqual(calls, ["1", "2", "bad"]);
});

test("useBeforeLeave can block navigation, removed after unmount", async () => {
  const app = fresh();
  let router, allow = false;
  render(() => Router({ mode: "memory", scroll: false, routes: [
    { path: "/", component: () => { router = useRouter(); useBeforeLeave(() => allow); return Text({ text: "form" }); } },
    { path: "/other", component: Page("other") },
  ]}), app);
  assert.strictEqual(await router.navigate("/other"), false);
  assert.strictEqual(app.textContent, "form");
  allow = true;
  assert.strictEqual(await router.navigate("/other"), true);
  assert.strictEqual(app.textContent, "other");
  allow = false;
  assert.strictEqual(await router.navigate("/"), true, "guard removed with the component");
});

test("useRouter outside Router throws a helpful error", () => {
  assert.throws(() => useParams(), /inside a Router/);
});

test("unmounting the app disposes the router (no more history listeners)", () => {
  const app = fresh();
  const r = render(() => Router({ mode: "memory", scroll: false, routes: [{ path: "/", component: Page("x") }] }), app);
  r.unmount();
  assert.strictEqual(app.innerHTML, "");
});

// ------------------------------------------------ browser history modes
test("history mode: pushState URLs, base path, popstate back, link hrefs", async () => {
  window.history.replaceState(null, "", "/app/");
  const router = createRouter({ mode: "history", base: "/app", scroll: false, routes: [{ path: "/" }, { path: "/p/:id" }] });
  assert.strictEqual(router.location().pathname, "/");
  await router.navigate("/p/9");
  assert.strictEqual(window.location.pathname, "/app/p/9");
  assert.strictEqual(router.href("/p/9"), "/app/p/9");
  assert.deepStrictEqual(router.params(), { id: "9" });
  window.history.back();
  await delay(20);
  assert.strictEqual(router.location().pathname, "/");
  window.history.forward();
  await delay(20);
  assert.strictEqual(router.location().pathname, "/p/9");
  router.dispose();
});

test("history mode: a guard cancelling a back button press restores the URL", async () => {
  window.history.replaceState(null, "", "/");
  let block = false;
  const router = createRouter({ mode: "history", scroll: false, routes: [{ path: "/" }, { path: "/a" }], beforeEach: () => (block ? false : undefined) });
  await router.navigate("/a");
  block = true;
  window.history.back();
  await delay(40);
  assert.strictEqual(router.location().pathname, "/a");
  assert.strictEqual(window.location.pathname, "/a");
  router.dispose();
});

test("hash mode: #/path URLs and hashchange navigation", async () => {
  window.history.replaceState(null, "", "/index.html");
  const router = createRouter({ mode: "hash", scroll: false, routes: [{ path: "/" }, { path: "/x/:n" }] });
  await router.navigate("/x/5");
  assert.strictEqual(window.location.hash, "#/x/5");
  assert.strictEqual(router.href("/x/5"), "#/x/5");
  window.history.back();
  await delay(20);
  assert.strictEqual(router.location().pathname, "/");
  router.dispose();
});

await run("Router");
