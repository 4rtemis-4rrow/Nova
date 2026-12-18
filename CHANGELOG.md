# Changelog

## 3.0.0

Nova is now explicitly **client-side only** (no SSR/hydration) and has no dependencies of any kind.

### Added
- **`nova build`:** zero-dependency production bundler (ESM + CommonJS + JSON, `node_modules` resolution incl. `exports`, code splitting for `import()`, minifier, hashed assets, `public/`, `404.html`, `--base`). Includes a tokenizer that understands strings, templates, regexes and comments.
- **List animations:** `For({ animate: { enter, exit, move } })` (exit keeps DOM until the animation ends; FLIP moves).
- **`VirtualList`:** windowed rendering with `controller.scrollToIndex`, ARIA list roles.
- **`createForm`** with rules (`required`, `email`, `minLength`, `min`, `matches`, …), async and cross-field validation, touched/dirty, server errors, `Form`/`Error` helpers, `aria-invalid`/`aria-describedby` wiring.
- **`createI18n`:** reactive `t()` with interpolation/plurals/fallback chain, `Intl` formatters, lazy locale loaders, `lang`/`dir` on `<html>`.
- **Devtools:** `devtools({ router })` panel (router state + navigation log, owner tree, counters), `inspectApp`, `getStats`; named effects/memos.
- **Router:** `Outlet({ transition })`, `Link` preloading + `router.preload`, route `prefetch`, per-route `scroll`, screen-reader announcements, `focus` option, `router.log`, `route()` helper and `RouteParams<"/path/:id">` typed params.
- **Accessibility:** `announce`, `SkipLink`, `VisuallyHidden`, `Menu`/`MenuItem` (roving focus), `Switch` role, `Avatar` role/label, `Image` alt warning, `aria-haspopup`/`aria-expanded` on `Dropdown` triggers, `Tabs` orientation, error toasts as `role="alert"`.
- **`nova/testing`:** `renderForTest`, `renderRouter`, `fire`, `type`, `waitFor`, `flush`, role/text/label queries, and `installFakeDom()`: a dependency-free DOM (node tree, events with capture/bubble, focus, selectors, history/location, storage).

### Changed
- The test suite no longer needs jsdom (it still passes on it with `NOVA_TEST_DOM=jsdom`). `devDependencies` is empty.
- A rule/guard result only counts as a decision when it is `false`, a string, or a location object; other truthy values (e.g. a session object) mean "continue".

## 2.0.0

### Added
- **Router** (`Router`, `Outlet`, `Link`, `NavLink`, `Navigate`, `createRouter`, `use*` hooks): history/hash/memory modes, nested routes and layouts, params, optional params, splats, redirects, async guards, leave guards, loaders, titles, scroll handling.
- **Store** (`createStore`, `produce`, `reconcile`, `unwrap`): deep, per-property reactivity.
- **Styling:** `css`, `keyframes`, `globalStyles`, `createTheme` (tokens, dark mode); style objects accept `:hover`, `&`, `@media`, custom properties; `paddingX/Y`, `marginX/Y`; unitless-aware numbers.
- **Reactivity:** `startTransition`, `createTransition`, `createDeferred`, `createSelector`, `on`, `catchError`, `runWithOwner`; resources gain `AbortSignal`, `state()`, optional source, falsy-source skipping.
- **Control flow:** `Index`, `Cond`/`Case`, `Dynamic`, `lazy`, `Transition`; function children inside arrays; DOM nodes as children.
- **Components:** `Element(tag)`, `Heading`, `Paragraph`, `Anchor`, `Label`, `Form`, `List`, tables, `Video`/`Audio`/`Canvas`, `Select({ options })`, real `Tabs`, `Avatar`, `Spinner`, inline-SVG `Icon` + `registerIcons`, `Svg`/`Path`/`Circle`/…
- **Overlays:** `Drawer`, `createToaster`; `Tooltip({ children })`; triggers may be signals.
- **Head/utils:** `Title`, `Meta`, `createMediaQuery`, `createStorageSignal`, `debounce`, `throttle`, `createInterval`, `createWindowSize`; `onMount`, `listen`.
- `bind: [get, set]` two-way binding; `aria`/`data` prop groups; arbitrary `on*` events.
- TypeScript definitions; `nova dev` server; `examples/router-app`.

### Fixed
- Scheduling is now truly glitch-free (a diamond dependency runs the effect once; the old test only asserted "at most 3").
- Effect re-runs lost their parent owner, breaking context lookup and error boundaries after the first update.
- `Provider` mutated whichever owner happened to be current, leaking values to siblings; it is now a real scope.
- `ErrorBoundary` installed its handler on the *enclosing* owner (catching unrelated errors, clobbering nested boundaries). It now owns its scope, supports `reset`, and catches errors from event handlers.
- Building children inside `Show`/`For` tracked the signals read during construction and rebuilt the whole branch; builds are untracked.
- Nested fragments (`Show` inside `For`) corrupted order when list items moved.
- `For` called the render function for every item on every change; now only new/changed items.
- `<select value>` was set before options existed; sliders clamped `value` when it preceded `min`/`max`.
- SVG never worked (namespace check could not match); `Icon` required an external icon font.
- `Modal` Escape handler never fired (no focus); no focus trap/restore, scroll lock, or ARIA.
- `Popup`/`Tooltip` needed a DOM element at call time; now accept signals/children, flip and clamp to the viewport.
- `Stack` did not overlay children; `Spacer` did not grow; `Button` submitted forms by default.
- `class` overwrote generated classes; `createResource` could expose data with a stale `loading` flag.
- Duplicate `Popup`/`Tooltip` exports (shadowed placeholder components removed).

### Changed
- `Switch`/`Match` control flow renamed `Cond`/`Case` (`Switch` is the toggle input, which was being shadowed).
- `Waiting` shows its fallback only for the first load, not on refetch.
- Static `Fragment`s and `Portal` no longer add anchor comments; `Icon` renders an inline SVG.
- `README` no longer claims "no virtual DOM" without qualification: components return one-shot descriptions, never diffed.
