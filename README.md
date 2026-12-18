# Nova

A frontend framework with **no dependencies** where you only ever write **JavaScript or TypeScript**: no HTML, no CSS files, no JSX, no build step required.

```js
import { render, createSignal, Column, Text, Button } from "nova";

function Counter() {
  const [count, setCount] = createSignal(0);
  return Column({ gap: 8, padding: 16, children: [
    Text({ text: () => `Clicked ${count()} times` }),
    Button({ text: "+1", onClick: () => setCount((c) => c + 1) }),
  ]});
}

render(Counter, document.getElementById("app"));
```

Components are plain functions that run **once**. Anything that should change over time is a function: `text: () => count()`. Nova binds each one to the single DOM property it affects. There is no re-render and no tree diffing. (Components return small one-shot descriptions that are mounted into real DOM exactly once; they are not a virtual DOM.)

```
npm run dev            # demo app          npm run dev:router   # routing example
npm run build:router   # production build  npm test             # ~270 tests, nothing to install
```

Nova is **purely client-side** (no SSR/hydration) and has **no dependencies, not even dev ones**: the test suite runs on Nova's own fake DOM.

- `nova dev [dir]`: static files, an import map so `import … from "nova"` works in the browser, SPA fallback for client-side routes, live reload. With no `index.html` it generates one that loads `app.js`, so you can ship only JS.
- `nova build [dir] [--out dist] [--base /] [--entry app.js] [--no-minify]`: bundles ES modules, CommonJS `require` and JSON (including `node_modules` packages with `exports`/`module`/`main`), splits `import()` into on-demand chunks, minifies, hashes assets, copies `public/`, writes `index.html` and a `404.html` copy for static hosts. It reads **JavaScript**: compile TypeScript with `tsc` first. No tree-shaking, source maps, top-level `await` or live bindings of `export let`.

## What's included

| Area | API |
|---|---|
| Reactivity | `createSignal` `createMemo` `createEffect` `createRoot` `batch` `untrack` `on` `createSelector` `createResource` `createContext` `startTransition` `createDeferred` `onCleanup` `catchError` |
| Rendering | `render` `onMount` `listen` |
| Control flow | `Show` `For` (with enter/exit/move animations) `Index` `VirtualList` `Cond`/`Case` `Dynamic` `Waiting` `ErrorBoundary` `lazy` `Transition` |
| Forms | `createForm` (validation, touched/dirty, async rules, a11y wiring) and rules `required` `email` `minLength` `min` `matches` … |
| i18n | `createI18n`: reactive `t()` with interpolation and plurals, `Intl` numbers/dates/relative time/lists, lazy locales, `dir`/`lang` |
| Accessibility | `announce` `SkipLink` `VisuallyHidden`, `Menu`/`MenuItem`, focus-trapping `Modal`/`Drawer`, route-change announcements |
| Devtools | `devtools({ router })` (Ctrl+Shift+D): route state and log, live owner tree, run counters; `inspectApp`, `getStats` |
| Testing | `nova/testing`: `renderForTest` `renderRouter` `fire` `waitFor` + a dependency-free fake DOM (`installFakeDom`) |
| State | `createStore` `produce` `reconcile` `unwrap` |
| Routing | `Router` `Outlet` `Link` `NavLink` `Navigate` `createRouter` and `useParams` `useSearchParams` `useNavigate` `useLocation` `useRoute` `useLoaderData` `useBeforeLeave` … |
| Styling | style objects, `css` (hover/focus/media queries), `keyframes`, `globalStyles`, `createTheme` (tokens + dark mode) |
| Components | layout, text, forms (`bind`), tables, media, `Tabs`, `Avatar`, `Spinner`, inline-SVG `Icon`, `Svg`/`Path`/…, `Element(tag)` for anything else |
| Overlays | `Portal` `Modal` `Drawer` `Popup` `Dropdown` `Tooltip` `createToaster` |
| Head & utils | `Title` `Meta` `createMediaQuery` `createStorageSignal` `debounce` `throttle` `createInterval` |
| Types | full `.d.ts` (`src/index.d.ts`) |

## Core ideas

**Reactive props and children.** Any prop can be a value or a function. A function *child* is a reactive region:

```js
Text({ text: () => `Hello ${name()}` })
Column({ children: ["Count: ", () => count(), () => (count() > 5 ? Text({ text: "big!" }) : null)] })
```

**Control flow is lazy.** Because components run once, use `Show`/`For` (and pass branches as functions so unused ones are never built):

```js
Show({ when: user, children: (u) => Profile(u), fallback: () => Login() })
For({ each: todos, key: (t) => t.id, children: (t) => TodoRow(t), fallback: () => Text({ text: "Empty" }) })
```

Unchanged `For` items are never touched (focus, caret and scroll survive); moved items are moved; removed items are disposed with all their effects and listeners.

**Forms.** `Input({ bind: [value, setValue] })` wires value + input in one go (also `Checkbox`, `Switch`, `Radio`, `Slider`, `Select`). `onInput` receives the value first: `onInput: (v) => …`. Event handlers are batched and errors in them reach your `ErrorBoundary`.

**Styling without CSS files.** Inline keys can be reactive; hover/focus/media queries become generated classes:

```js
Button({
  text: "Save",
  style: {
    padding: "8px 16px", radius: 8, background: () => (dirty() ? "#5b5bf0" : "#ccc"),
    ":hover": { filter: "brightness(1.1)" },
    "@media (max-width: 600px)": { width: "100%" },
  },
  class: { busy: saving },      // string | array | { name: boolean | () => boolean }
})
```

Numbers become `px` except unitless properties (`opacity`, `zIndex`, `flex`, `lineHeight`…). Shorthands: `radius`, `size` (font-size), `weight`, `font`, `align` (text-align), `justify`, `paddingX/Y`, `marginX/Y`, `shadow: {x,y,blur,color}`, `border: {width,color}`. Nested `:hover`/`@media` rules are static; for dynamic values inside them use a CSS variable (`"--accent": () => color()`).

**Stores** give fine-grained deep reactivity:

```js
const [state, setState] = createStore({ todos: [], user: { name: "Ada" } });
setState("user", "name", "Grace");
setState("todos", (t) => [...t, newTodo]);
setState(produce((s) => { s.todos[0].done = true; }));
setState("todos", reconcile(fromServer));        // keeps identity of unchanged rows
```
Direct assignment on `state` throws on purpose: all writes go through `setState`.

**Async.** `createResource(source, fetcher)` gives `data()`, `.loading()`, `.error()`, `.state()`, `refetch`, `mutate`; the fetcher receives an `AbortSignal` that fires on newer requests and disposal; a falsy source skips the fetch. `Waiting({ for: [r], fallback, error, children })` shows a fallback only for the first load; refetches keep content on screen. `startTransition(() => setQuery(v))` applies heavy updates at low priority so typing stays snappy.

**Context** is scoped properly (no leaking to siblings): `Ctx.Provider({ value, children: () => Page() })`, `Ctx.use()`. Pass `children` as a function so the subtree is built inside the provider.

## Routing

```js
const routes = [
  { path: "/", component: Home, title: "Home" },
  { path: "/users/:id", component: User, loader: ({ params, signal }) => fetchUser(params.id) },
  { path: "/settings", component: SettingsLayout, children: [          // nested: layout renders Outlet()
      { index: true, component: General },
      { path: "billing", component: Billing },
  ]},
  { path: "/admin", component: Admin, beforeEnter: () => isAdmin() || "/login" },
  { path: "/old/:id", redirect: (to) => `/new/${to.params.id}` },
  { path: "/files/*path", component: Files },                           // splat
  { path: "*", component: NotFound },
];

render(() => Router({ routes, mode: "history" }), document.getElementById("app"));
```

- **Modes:** `"history"` (default; your server must fall back to `index.html`, `nova dev` does), `"hash"` (works on any static host), `"memory"` (tests). Optional `base: "/app"`.
- **Matching:** static beats `:param` beats `:optional?` beats `*splat`, regardless of declaration order. Case-insensitive by default.
- **Params are reactive** and don't remount the page: `useParams().id` inside a binding updates when the URL changes. Layouts stay mounted when only the child route changes.
- **Guards:** `beforeEach(to, from)`, per-route `beforeEnter`, and `useBeforeLeave(fn)` for unsaved changes. Return `false` to cancel or a path/location to redirect; sync or async. Cancelled back/forward presses restore the URL.
- **Typed params:** `route({ path: "/u/:id", component: ({ params }) => … })` and `useParams("/u/:id")` infer `params.id` as `string` (`RouteParams<"/u/:id/:opt?">` is exported).
- **Transitions & preloading:** `Outlet({ transition: "fade" })` animates page changes; `Link` warms lazy routes and `prefetch` hooks on hover/focus (`preload: "none"` to opt out); route `scroll: false` keeps the scroll position.
- **Accessibility:** navigations are announced to screen readers (`announce: false` to disable) and `focus: "#main"` moves focus after each one; add `SkipLink({ target: "#main" })` first in your app.
- **Data:** a route `loader` becomes a resource: `const data = useLoaderData()` (`data()`, `data.loading()`), refetched when params or query change.
- **Navigation:** `Link({ to, text })` (real `href`, so middle-click/copy-link work; modified clicks and external URLs are left to the browser), `NavLink` (adds `active` class), `useNavigate()("/x", { replace })`, `router.back()`.
- **Search params:** `const [q, setQ] = useSearchParams(); q.page; setQ({ page: 2 })` merges; `null` removes a key.
- Titles: route `title` (string or function) + `titleTemplate`. Scroll to top / to `#hash` / restore on back (disable with `scroll: false`).
- Create a router yourself to navigate from outside components: `const router = createRouter({...}); Router({ router })`.

## Forms, lists, i18n

```js
const form = createForm({
  initialValues: { email: "", terms: false },
  rules: { email: [required(), email()], terms: [(v) => v || "Please accept"] },
  onSubmit: async (values) => { await api.signup(values); },
});
form.Form({ children: [
  Input({ ...form.field("email").props, type: "email" }),   // bind, onBlur, aria-invalid, aria-describedby
  form.Error("email"),                                       // role="alert", empty until touched/submitted
  Button({ text: () => (form.isSubmitting() ? "Saving…" : "Save"), type: "submit" }),
]})
```

```js
VirtualList({ each: rows, itemHeight: 36, height: 480, children: (row, i) => Row({ children: [Text({ text: () => `${i() + 1}. ${row.name}` })] }) })
For({ each: todos, key: (t) => t.id, animate: { enter: "slide-up", exit: "fade", move: true }, children: TodoRow })

const i18n = createI18n({ locale: "en", fallbackLocale: "en", messages: { en: { items: { one: "{count} item", other: "{count} items" } } }, loaders: { fr: () => import("./fr.js") } });
Text({ text: () => i18n.t("items", { count: n() }) });  i18n.setLocale("fr");
```
`VirtualList` rows have a fixed `itemHeight`. Exit animations use the Web Animations API; without it items are removed immediately.

## Testing

```js
import { renderForTest, fire, waitFor } from "nova/testing";   // works in plain Node, no DOM package needed
const t = renderForTest(() => Counter());
fire.click(t.getByRole("button", { name: "+1" }));
t.getByText("Clicked 1 times");
```
`installFakeDom()` implements the node tree, attributes/properties, `style`, `classList`, events (capture/bubble), focus, a selector engine, `history`/`location`, and storage. It has no layout or CSS cascade. The same suite also passes on jsdom (`NOVA_TEST_DOM=jsdom`).

## Things to know

- Components run once. Read signals inside functions (`() => count()`), not directly in the body, if you want updates.
- Build anything that depends on context or can throw inside a function child (`children: () => Page()`), so it runs inside the right scope.
- `createContext().Provider` and `ErrorBoundary` are real scopes: effects created below them are owned and disposed correctly.
- `Switch` is the toggle input. The multi-branch conditional is `Cond`/`Case`.
- Nova is client-side only. There is no server rendering or hydration.
