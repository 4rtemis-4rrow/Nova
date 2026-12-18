// Declarative enter/exit animations built on the Web Animations API (no CSS
// needed). Where the API is missing (old browsers, jsdom) content simply
// appears and disappears instantly.

import { createPrimitive } from "./vnode.js";
import { createMemo, createEffect, createRoot, runWithOwner, getOwner, untrack, onCleanup } from "./signal.js";

const PRESETS = {
  fade: { from: { opacity: 0 }, to: { opacity: 1 } },
  "slide-up": { from: { opacity: 0, transform: "translateY(12px)" }, to: { opacity: 1, transform: "none" } },
  "slide-down": { from: { opacity: 0, transform: "translateY(-12px)" }, to: { opacity: 1, transform: "none" } },
  scale: { from: { opacity: 0, transform: "scale(0.95)" }, to: { opacity: 1, transform: "none" } },
};

const call = (v) => (typeof v === "function" ? v() : v);

/** Turns a preset name or `{ from, to }` into a spec. */
export function resolveSpec(spec, fallback = "fade") {
  if (!spec) return PRESETS[fallback];
  return typeof spec === "string" ? PRESETS[spec] || PRESETS[fallback] : spec;
}

/** Same as resolveSpec but a named preset plays backwards (for exits). */
export function resolveExitSpec(spec) {
  if (typeof spec === "string" || !spec) { const p = resolveSpec(spec); return { from: p.to, to: p.from }; }
  return spec;
}

export function runAnimation(els, frames, options) {
  const animations = [];
  for (const el of els) {
    if (typeof el.animate !== "function") continue;
    animations.push(el.animate(frames, { duration: 200, easing: "ease", fill: "both", ...options }));
  }
  return animations;
}

/**
 * Transition({ when, children, enter: "fade" | { from, to }, exit, duration, easing, appear })
 *
 * Like Show, but content animates in, and stays in the DOM until its exit
 * animation finishes. `exit` defaults to the reverse of `enter`.
 */
export function Transition({ when, children, enter = "fade", exit, duration = 200, easing = "ease", appear = false } = {}) {
  return createPrimitive((parent, before, api, ns) => {
    const read = typeof when === "function" ? when : () => when;
    const enterSpec = typeof enter === "string" ? PRESETS[enter] || PRESETS.fade : enter;
    const exitSpec = exit ? resolveExitSpec(exit) : { from: enterSpec.to, to: enterSpec.from };
    const start = document.createComment("");
    const end = document.createComment("");
    parent.insertBefore(start, before || null);
    parent.insertBefore(end, before || null);
    const stable = getOwner();
    let current = null;   // { dispose, nodes }
    const leaving = new Set();
    let first = true;

    const removeNow = (entry) => {
      entry.dispose();
      for (const n of entry.nodes) if (n.parentNode) n.parentNode.removeChild(n);
      leaving.delete(entry);
    };

    const show = (animate) => {
      const frag = document.createDocumentFragment();
      const [, dispose] = runWithOwner(stable, () => createRoot((d) => {
        api.mountChildren(call(children), frag, null, ns);
        return d;
      }));
      const nodes = Array.from(frag.childNodes);
      end.parentNode.insertBefore(frag, end);
      current = { dispose, nodes };
      if (animate) runAnimation(nodes.filter((n) => n.nodeType === 1), [enterSpec.from, enterSpec.to], { duration, easing });
    };

    const hide = () => {
      const entry = current;
      current = null;
      if (!entry) return;
      const anims = runAnimation(entry.nodes.filter((n) => n.nodeType === 1), [exitSpec.from, exitSpec.to], { duration, easing });
      if (anims.length === 0) { removeNow(entry); return; }
      leaving.add(entry);
      Promise.all(anims.map((a) => a.finished.catch(() => {}))).then(() => { if (leaving.has(entry)) removeNow(entry); });
    };

    const cond = createMemo(() => !!read());
    createEffect(() => {
      const c = cond();
      untrack(() => {
        for (const entry of Array.from(leaving)) removeNow(entry);
        if (c) { if (!current) show(first ? appear : true); }
        else hide();
        first = false;
      });
    });
    onCleanup(() => {
      if (current) current.dispose();
      for (const entry of leaving) entry.dispose();
    });
  });
}
