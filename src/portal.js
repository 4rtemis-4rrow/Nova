// Portal and the overlay components built on it (Modal, Drawer, Popup,
// Dropdown, Tooltip, toasts). Content is mounted into another DOM node
// (document.body by default) but stays owned by its logical position in the
// tree: context, error boundaries and disposal all flow through it.

import { createPrimitive } from "./vnode.js";
import { createVNode } from "./vnode.js";
import {
  createSignal, createEffect, createMemo, untrack, onCleanup, getOwner, batch,
} from "./signal.js";
import { listen, onMount, removeRegion } from "./dom-renderer.js";
import { For } from "./control-flow.js";

const call = (v, ...a) => (typeof v === "function" ? v(...a) : v);
let uid = 0;

/**
 * Portal({ target?, children })
 * `target` is a DOM node, a CSS selector, or a function returning one
 * (default document.body). `children` may be a function: it is reactive.
 */
export function Portal({ target, children } = {}) {
  return createPrimitive((parent, before, api, ns) => {
    let tgt = typeof target === "function" ? untrack(target) : target;
    if (typeof tgt === "string") tgt = document.querySelector(tgt);
    if (!tgt) tgt = document.body;
    const anchor = document.createComment("portal");
    parent.insertBefore(anchor, before || null);
    const region = api.mountDynamic(tgt, null, typeof children === "function" ? children : () => children, ns);
    onCleanup(() => {
      removeRegion(region);
      if (anchor.parentNode) anchor.parentNode.removeChild(anchor);
    });
  });
}

// ------------------------------------------------------------- layer helpers

let scrollLocks = 0;
let savedOverflow = "";
function lockScroll() {
  if (scrollLocks++ === 0) { savedOverflow = document.body.style.overflow; document.body.style.overflow = "hidden"; }
  onCleanup(() => { if (--scrollLocks === 0) document.body.style.overflow = savedOverflow; });
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function trapTab(container, e) {
  const nodes = Array.from(container.querySelectorAll(FOCUSABLE));
  if (nodes.length === 0) { e.preventDefault(); container.focus(); return; }
  const first = nodes[0], last = nodes[nodes.length - 1];
  const active = document.activeElement;
  if (e.shiftKey && (active === first || active === container)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
}

// A modal layer: Escape to close, focus trap, scroll lock, focus restore.
function layer({ onClose, closeOnEscape = true, build }) {
  return createPrimitive((parent, before, api, ns) => {
    const previouslyFocused = document.activeElement;
    let panel = null;
    lockScroll();
    listen(document, "keydown", (e) => {
      if (e.key === "Escape" && closeOnEscape && onClose) onClose();
      else if (e.key === "Tab" && panel) trapTab(panel, e);
    });
    onMount(() => {
      if (!panel) return;
      const target = panel.querySelector("[autofocus]") || panel.querySelector(FOCUSABLE) || panel;
      target.focus();
    });
    onCleanup(() => { if (previouslyFocused && previouslyFocused.focus && previouslyFocused.isConnected) previouslyFocused.focus(); });
    api.mountChild(build((el) => { panel = el; }), parent, before, ns);
  });
}

/**
 * Modal({ open, onClose, title, children, footer, width, closeOnOverlay })
 * `open` is an accessor. Closes on Escape or overlay click, traps focus,
 * locks page scroll and restores focus afterwards.
 */
export function Modal({ open, onClose, title, children, footer, width, closeOnOverlay = true, closeOnEscape = true, style } = {}) {
  return Portal({
    target: () => document.body,
    children: () => {
      if (!open || !open()) return null;
      return untrack(() => layer({
        onClose, closeOnEscape,
        build: (setPanel) => {
          const titleId = `nova-modal-title-${++uid}`;
          return createVNode("Container", {
            class: "nova-modal-overlay",
            style: {
              position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000,
              display: "flex", alignItems: "center", justifyContent: "center",
              background: "rgba(0,0,0,0.5)",
            },
            onClick: (e) => { if (closeOnOverlay && e.target === e.currentTarget && onClose) onClose(); },
            children: createVNode("Container", {
              class: "nova-modal-content",
              role: "dialog",
              "aria-modal": "true",
              "aria-labelledby": title ? titleId : undefined,
              tabIndex: -1,
              ref: setPanel,
              style: [{
                background: "#fff", color: "#111", radius: 8, padding: 24, minWidth: width || 400,
                maxWidth: "90vw", maxHeight: "90vh", overflow: "auto",
                shadow: { x: 0, y: 4, blur: 24, color: "rgba(0,0,0,0.15)" }, outline: "none",
              }, style],
              children: [
                title ? createVNode("Container", {
                  class: "nova-modal-title", id: titleId,
                  style: { fontSize: 18, fontWeight: 600, marginBottom: 16 },
                  children: [typeof title === "function" ? title : title],
                }) : null,
                call(children),
                footer ? createVNode("Container", {
                  class: "nova-modal-footer",
                  style: { marginTop: 24, display: "flex", justifyContent: "flex-end", gap: 8 },
                  children: [call(footer)],
                }) : null,
              ],
            }),
          });
        },
      }));
    },
  });
}

/**
 * Drawer({ open, onClose, side: "left"|"right"|"top"|"bottom", size, children })
 * A modal panel that slides in from an edge.
 */
export function Drawer({ open, onClose, side = "right", size = 320, children, style, closeOnOverlay = true } = {}) {
  if (open === undefined) return createVNode("Drawer", { children, style });
  const horizontal = side === "left" || side === "right";
  return Portal({
    target: () => document.body,
    children: () => {
      if (!open()) return null;
      return untrack(() => layer({
        onClose,
        build: (setPanel) => createVNode("Container", {
          class: "nova-drawer-overlay",
          style: { position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, background: "rgba(0,0,0,0.4)" },
          onClick: (e) => { if (closeOnOverlay && e.target === e.currentTarget && onClose) onClose(); },
          children: createVNode("Container", {
            class: "nova-drawer-panel", role: "dialog", "aria-modal": "true", tabIndex: -1, ref: setPanel,
            style: [{
              position: "absolute", [side]: 0,
              ...(horizontal ? { top: 0, bottom: 0, width: size } : { left: 0, right: 0, height: size }),
              background: "#fff", color: "#111", overflow: "auto", outline: "none",
              shadow: { x: 0, y: 0, blur: 24, color: "rgba(0,0,0,0.25)" },
            }, style],
            children: [call(children)],
          }),
        }),
      }));
    },
  });
}

// ------------------------------------------------------- anchored overlays --

const resolveTrigger = (trigger) => (typeof trigger === "function" ? trigger() : trigger);

function place(pop, trig, placement, offset) {
  const t = trig.getBoundingClientRect();
  const p = pop.getBoundingClientRect();
  const vw = window.innerWidth || 1024, vh = window.innerHeight || 768;
  let pl = placement;
  if (pl === "bottom" && t.bottom + offset + p.height > vh && t.top - offset - p.height >= 0) pl = "top";
  else if (pl === "top" && t.top - offset - p.height < 0 && t.bottom + offset + p.height <= vh) pl = "bottom";
  else if (pl === "right" && t.right + offset + p.width > vw && t.left - offset - p.width >= 0) pl = "left";
  else if (pl === "left" && t.left - offset - p.width < 0 && t.right + offset + p.width <= vw) pl = "right";
  let top, left;
  if (pl === "top") { top = t.top - offset - p.height; left = t.left + t.width / 2 - p.width / 2; }
  else if (pl === "bottom") { top = t.bottom + offset; left = t.left + t.width / 2 - p.width / 2; }
  else if (pl === "left") { top = t.top + t.height / 2 - p.height / 2; left = t.left - offset - p.width; }
  else { top = t.top + t.height / 2 - p.height / 2; left = t.right + offset; }
  left = Math.max(4, Math.min(left, vw - p.width - 4));
  top = Math.max(4, Math.min(top, vh - p.height - 4));
  pop.style.top = `${top}px`;
  pop.style.left = `${left}px`;
  pop.setAttribute("data-placement", pl);
}

// Shared logic: a fixed-position box kept next to its trigger.
function anchored({ trigger, placement, offset, className, extraStyle, content, dismiss }) {
  return createPrimitive((parent, before, api, ns) => {
    let el = null;
    const reposition = () => { const t = resolveTrigger(trigger); if (el && t) place(el, t, placement, offset); };
    listen(window, "resize", reposition);
    listen(window, "scroll", reposition, true);
    if (dismiss) dismiss(() => el);
    onMount(reposition);
    api.mountChild(createVNode("Container", {
      class: className,
      ref: (e) => { el = e; },
      style: [{ position: "fixed", top: 0, left: 0 }, extraStyle],
      children: content(),
    }), parent, before, ns);
  });
}

/**
 * Popup({ open, onClose, trigger, placement, offset, children })
 * `trigger` is a DOM element or an accessor returning one (e.g. the signal
 * you pass to `ref`). Flips and clamps to stay inside the viewport,
 * repositions on scroll/resize, closes on Escape or outside click.
 */
export function Popup({ open, onClose, trigger, placement = "bottom", offset = 8, children, style } = {}) {
  return Portal({
    target: () => document.body,
    children: () => {
      if (!open || !open() || !resolveTrigger(trigger)) return null;
      return untrack(() => anchored({
        trigger, placement, offset, className: `nova-popup nova-popup-${placement}`,
        extraStyle: [{
          zIndex: 1000, background: "#fff", color: "#111", radius: 6, padding: 8,
          shadow: { x: 0, y: 2, blur: 12, color: "rgba(0,0,0,0.12)" },
        }, style],
        content: () => call(children),
        dismiss: (getEl) => {
          listen(document, "keydown", (e) => { if (e.key === "Escape" && onClose) onClose(); });
          listen(document, "pointerdown", (e) => {
            const el = getEl(), t = resolveTrigger(trigger);
            if (el && !el.contains(e.target) && !(t && t.contains && t.contains(e.target)) && onClose) onClose();
          }, true);
        },
      }));
    },
  });
}

/**
 * Dropdown({ open, onClose, trigger, items: [{ label, onClick, disabled }] })
 * A Popup rendering a keyboard-friendly menu (arrow keys, Enter).
 */
export function Dropdown({ open, onClose, trigger, items = [], placement = "bottom" } = {}) {
  createEffect(() => {
    const t = resolveTrigger(trigger);
    if (!t || !t.setAttribute) return;
    t.setAttribute("aria-haspopup", "menu");
    t.setAttribute("aria-expanded", String(!!open()));
  });
  return Popup({
    open, onClose, trigger, placement,
    children: () => createVNode("Container", {
      class: "nova-dropdown-menu", role: "menu", style: { minWidth: 120 },
      onKeyDown: (e) => {
        const nodes = Array.from(e.currentTarget.querySelectorAll('[role="menuitem"]'));
        const i = nodes.indexOf(document.activeElement);
        if (e.key === "ArrowDown") { e.preventDefault(); nodes[(i + 1) % nodes.length].focus(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); nodes[(i - 1 + nodes.length) % nodes.length].focus(); }
      },
      ref: (el) => onMount(() => { const first = el.querySelector('[role="menuitem"]'); if (first) first.focus(); }),
      children: items.map((item) => createVNode("Container", {
        class: "nova-dropdown-item", role: "menuitem", tabIndex: 0,
        "aria-disabled": item.disabled ? "true" : undefined,
        style: { padding: "8px 12px", cursor: item.disabled ? "default" : "pointer", radius: 4, opacity: item.disabled ? 0.5 : 1 },
        onClick: () => { if (item.disabled) return; if (item.onClick) item.onClick(); if (onClose) onClose(); },
        onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } },
        children: [item.label],
      })),
    }),
  });
}

/**
 * Tooltip({ text, trigger, placement, delay })  or  Tooltip({ text, children: Button(...) })
 * Shows on hover/focus of the trigger. In the second form the child is
 * rendered in place and used as the trigger.
 */
export function Tooltip({ text, trigger, placement = "top", delay = 300, children } = {}) {
  const [show, setShow] = createSignal(false);
  const [triggerEl, setTriggerEl] = createSignal(null);
  const id = `nova-tooltip-${++uid}`;
  const getTrigger = () => resolveTrigger(trigger) || triggerEl();

  createEffect(() => {
    const t = getTrigger();
    if (!t || !t.addEventListener) return;
    let timer = null;
    const on = () => { clearTimeout(timer); timer = setTimeout(() => setShow(true), delay); };
    const off = () => { clearTimeout(timer); setShow(false); };
    const focusIn = () => { clearTimeout(timer); setShow(true); };
    t.addEventListener("mouseenter", on);
    t.addEventListener("mouseleave", off);
    t.addEventListener("focus", focusIn);
    t.addEventListener("blur", off);
    t.setAttribute("aria-describedby", id);
    onCleanup(() => {
      clearTimeout(timer);
      t.removeEventListener("mouseenter", on);
      t.removeEventListener("mouseleave", off);
      t.removeEventListener("focus", focusIn);
      t.removeEventListener("blur", off);
    });
  });

  const portal = Portal({
    target: () => document.body,
    children: () => {
      if (!show() || !getTrigger()) return null;
      return untrack(() => anchored({
        trigger: getTrigger, placement, offset: 8, className: `nova-tooltip nova-tooltip-${placement}`,
        extraStyle: {
          zIndex: 2000, background: "#333", color: "#fff", padding: "4px 8px", radius: 4,
          size: 12, whiteSpace: "nowrap", pointerEvents: "none",
        },
        content: () => [String(call(text))],
      }));
    },
  });

  if (children === undefined) return portal;
  const child = call(children);
  const wrapped = child && child.props
    ? { ...child, props: { ...child.props, ref: (el) => { setTriggerEl(el); if (typeof child.props.ref === "function") child.props.ref(el); } } }
    : child;
  return createVNode("Fragment", { children: [wrapped, portal] });
}

// ------------------------------------------------------------------ toasts --

/**
 * const toaster = createToaster();
 * Column({ children: [App(), toaster.Toaster({ position: "bottom-right" })] })
 * toaster.show("Saved!", { type: "success", duration: 3000 })
 */
export function createToaster() {
  const [toasts, setToasts] = createSignal([]);
  let nextId = 0;
  const dismiss = (id) => setToasts((list) => list.filter((t) => t.id !== id));
  const show = (message, { type = "info", duration = 4000 } = {}) => {
    const id = ++nextId;
    setToasts((list) => [...list, { id, message, type }]);
    if (duration > 0) setTimeout(() => dismiss(id), duration);
    return id;
  };
  const colors = { info: "#333", success: "#1a7f37", error: "#b42318", warning: "#9a6700" };
  function Toaster({ position = "bottom-right" } = {}) {
    const [v, h] = position.split("-");
    return Portal({
      target: () => document.body,
      children: createVNode("Container", {
        role: "region", "aria-live": "polite", class: "nova-toaster",
        style: {
          position: "fixed", zIndex: 3000, [v]: 16, [h]: 16, display: "flex", flexDirection: "column", gap: 8,
        },
        children: For({
          each: toasts, key: (t) => t.id,
          children: (t) => createVNode("Container", {
            role: t.type === "error" ? "alert" : "status", class: "nova-toast",
            style: { background: colors[t.type] || colors.info, color: "#fff", padding: "10px 14px", radius: 6, cursor: "pointer", maxWidth: 320 },
            onClick: () => dismiss(t.id),
            children: [t.message],
          }),
        }),
      }),
    });
  }
  return { toasts, show, dismiss, Toaster };
}
