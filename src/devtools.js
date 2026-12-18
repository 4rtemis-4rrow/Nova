// Built-in developer tools. Client-side only, zero dependencies.
//
//   import { devtools } from "nova";
//   devtools({ router });          // floating ⚡ button; toggle with Ctrl+Shift+D
//
// Panels: Router (location, matches, params, navigation log), Owners (the
// live reactive tree with run counts), Stats (effect/memo runs, flushes).

import { render, getRoots } from "./dom-renderer.js";
import { createSignal, getStats, inspectOwner, createEffect, onCleanup, untrack, batch } from "./signal.js";
import { createVNode } from "./vnode.js";
import { For, Show } from "./control-flow.js";

const mono = "ui-monospace, SFMono-Regular, Menlo, monospace";

/** A JSON-friendly snapshot of everything devtools can show. */
export function snapshot(router) {
  const out = {
    stats: getStats(),
    roots: getRoots().map((r) => inspectOwner(r)),
  };
  if (router) {
    out.router = {
      mode: router.mode,
      location: untrack(router.location),
      params: untrack(router.params),
      query: untrack(router.query),
      matches: untrack(router.matches).map((m) => ({ path: m.route.path ?? (m.route.index ? "(index)" : ""), pathname: m.pathname })),
      pending: untrack(router.pending),
      log: router.log ? router.log.slice().reverse() : [],
    };
  }
  return out;
}

function flatten(node, depth, out) {
  const label = node.name || node.kind;
  const bits = [];
  if (node.runs) bits.push(`${node.runs}×`);
  if (node.sources) bits.push(`${node.sources} deps`);
  if (node.observers) bits.push(`${node.observers} subs`);
  if (node.cleanups) bits.push(`${node.cleanups} cleanups`);
  if (node.context) bits.push("context");
  if (node.boundary) bits.push("boundary");
  out.push({ depth, text: `${label}${bits.length ? "  · " + bits.join(" · ") : ""}`, kind: node.kind });
  for (const c of node.children) flatten(c, depth + 1, out);
}

/**
 * Mounts the devtools panel. Options: router, open (initially), hotkey (default
 * true), refresh (ms between auto-updates while open, default 500).
 * Returns { open, close, toggle, dispose, snapshot }.
 */
export function devtools({ router, open: startOpen = false, hotkey = true, refresh = 500 } = {}) {
  const host = document.createElement("div");
  host.setAttribute("data-nova-devtools", "");
  document.body.appendChild(host);
  const [isOpen, setOpen] = createSignal(startOpen);
  const [tab, setTab] = createSignal(router ? "router" : "owners");
  const [snap, setSnap] = createSignal(snapshot(router), { equals: false });
  const update = () => setSnap(snapshot(router));

  let timer = null;
  const app = render(() => {
    createEffect(() => {
      clearInterval(timer);
      if (isOpen()) { untrack(update); timer = setInterval(update, refresh); }
    });
    onCleanup(() => clearInterval(timer));

    const V = (props) => createVNode("Container", props);
    const T = (props) => createVNode("Text", props);
    const tabBtn = (id, label) => createVNode("Button", {
      text: label, onClick: () => setTab(id),
      style: () => ({ background: tab() === id ? "#5b5bf0" : "transparent", color: "#fff", border: "none", padding: "4px 10px", radius: 4, cursor: "pointer", font: "inherit" }),
    });

    const routerPanel = () => V({ style: { display: "flex", flexDirection: "column", gap: 6 }, children: () => {
      const r = snap().router;
      if (!r) return T({ text: "No router passed to devtools({ router })" });
      return [
        T({ text: `mode: ${r.mode}   pending: ${r.pending}` }),
        T({ text: `location: ${r.location.pathname}${r.location.search}${r.location.hash}` }),
        T({ text: `params: ${JSON.stringify(r.params)}` }),
        T({ text: `query: ${JSON.stringify(r.query)}` }),
        T({ text: "matches:", style: { fontWeight: 600, marginTop: 6 } }),
        ...r.matches.map((m) => T({ text: `  ${m.path || "/"}  →  ${m.pathname}` })),
        T({ text: "navigation log:", style: { fontWeight: 600, marginTop: 6 } }),
        ...r.log.slice(0, 10).map((l) => T({ text: `  ${new Date(l.time).toLocaleTimeString()}  ${l.from} → ${l.to}  [${l.result}]` })),
      ];
    }});

    const ownersPanel = () => V({ children: () => {
      const rows = [];
      snap().roots.forEach((r, i) => { rows.push({ depth: 0, text: `app #${i + 1}`, kind: "scope" }); flatten(r, 1, rows); });
      return rows.length ? rows.map((row) => T({
        text: row.text, style: { display: "block", paddingLeft: row.depth * 12, color: row.kind === "effect" ? "#9cf" : row.kind === "memo" ? "#fc9" : "#ddd", whiteSpace: "pre" },
      })) : T({ text: "No mounted apps" });
    }});

    const statsPanel = () => V({ style: { display: "flex", flexDirection: "column", gap: 4 }, children: () => {
      const s = snap().stats;
      return [`effect runs: ${s.effectRuns}`, `memo runs: ${s.memoRuns}`, `flushes: ${s.flushes}`, `apps: ${snap().roots.length}`].map((t) => T({ text: t }));
    }});

    if (hotkey) {
      const onKey = (e) => { if (e.ctrlKey && e.shiftKey && (e.key === "D" || e.key === "d")) { e.preventDefault(); setOpen((o) => !o); } };
      document.addEventListener("keydown", onKey);
      onCleanup(() => document.removeEventListener("keydown", onKey));
    }

    return V({ style: { position: "fixed", right: 12, bottom: 12, zIndex: 2147483000, font: `12px ${mono}`, color: "#eee" }, children: [
      Show({ when: isOpen, children: () => V({
        "data-nova-devtools-panel": "", role: "dialog", "aria-label": "Nova devtools",
        style: { width: 420, maxWidth: "90vw", height: 320, maxHeight: "60vh", overflow: "auto", background: "#16161d", padding: 10, radius: 8, marginBottom: 8, shadow: { x: 0, y: 4, blur: 20, color: "rgba(0,0,0,.5)" } },
        children: [
          V({ style: { display: "flex", gap: 6, marginBottom: 8, alignItems: "center" }, children: [
            tabBtn("router", "Router"), tabBtn("owners", "Owners"), tabBtn("stats", "Stats"),
            createVNode("Button", { text: "↻", "aria-label": "Refresh", onClick: update, style: { marginLeft: "auto", background: "transparent", color: "#fff", border: "none", cursor: "pointer" } }),
          ]}),
          Show({ when: () => tab() === "router", children: routerPanel }),
          Show({ when: () => tab() === "owners", children: ownersPanel }),
          Show({ when: () => tab() === "stats", children: statsPanel }),
        ],
      }) }),
      createVNode("Button", {
        text: "⚡", "aria-label": "Toggle Nova devtools", "aria-expanded": () => String(isOpen()), onClick: () => setOpen((o) => !o),
        style: { background: "#5b5bf0", color: "#fff", border: "none", radius: 20, width: 40, height: 40, cursor: "pointer", fontSize: 18, float: "right" },
      }),
    ]});
  }, host, { internal: true });

  return {
    open: () => setOpen(true), close: () => setOpen(false), toggle: () => setOpen((o) => !o),
    isOpen, snapshot: () => snapshot(router),
    dispose() { app.unmount(); host.remove(); },
  };
}
