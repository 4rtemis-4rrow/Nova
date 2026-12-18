// Accessibility helpers.

import { createVNode } from "./vnode.js";
import { css } from "./css.js";

const HIDDEN = { position: "absolute", width: 1, height: 1, margin: -1, padding: 0, overflow: "hidden", clip: "rect(0,0,0,0)", whiteSpace: "nowrap", border: 0 };

let regions = {};

/**
 * Announces `message` to screen readers via a visually hidden live region.
 * announce("Saved", { assertive: true }) interrupts; default is polite.
 */
export function announce(message, { assertive = false } = {}) {
  if (typeof document === "undefined") return;
  const kind = assertive ? "assertive" : "polite";
  let el = regions[kind];
  if (!el || !el.isConnected) {
    el = document.createElement("div");
    el.setAttribute("role", assertive ? "alert" : "status");
    el.setAttribute("aria-live", kind);
    el.setAttribute("aria-atomic", "true");
    el.setAttribute("data-nova-announcer", kind);
    Object.assign(el.style, { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0,0,0,0)", whiteSpace: "nowrap" });
    document.body.appendChild(el);
    regions[kind] = el;
  }
  el.textContent = "";
  el.textContent = String(message);
}

/** Content for assistive technology only. */
export function VisuallyHidden(props = {}) {
  return createVNode("Text", { ...props, style: [HIDDEN, props.style] });
}

/**
 * A "skip to content" link that appears when focused with the keyboard.
 * Place it first in your app: SkipLink({ target: "#main" })
 */
export function SkipLink({ target = "#main", text = "Skip to content", ...props } = {}) {
  const cls = css({ ...HIDDEN, ":focus": { position: "fixed", top: 8, left: 8, width: "auto", height: "auto", margin: 0, padding: "8px 12px", clip: "auto", background: "#000", color: "#fff", zIndex: 5000, radius: 6 } });
  return createVNode("Anchor", {
    ...props, href: target, text, class: [cls, props.class],
    onClick: (e) => {
      const el = document.querySelector(target);
      if (!el) return;
      e.preventDefault();
      if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
      el.focus();
      if (typeof props.onClick === "function") props.onClick(e);
    },
  });
}
