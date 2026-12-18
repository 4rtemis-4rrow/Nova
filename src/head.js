// Document <head> management: titles and meta tags as components.

import { createPrimitive } from "./vnode.js";
import { createEffect, onCleanup } from "./signal.js";

/** setTitle("Inbox") — plain imperative version. */
export function setTitle(title) { document.title = title; }

/**
 * Title({ text }): sets document.title while mounted (text may be a
 * function) and restores the previous title when removed.
 */
export function Title({ text }) {
  return createPrimitive(() => {
    const prev = document.title;
    createEffect(() => { document.title = String(typeof text === "function" ? text() : text); });
    onCleanup(() => { document.title = prev; });
  });
}

/** Meta({ name | property, content }): adds a <meta> to <head> while mounted. */
export function Meta({ content, ...attrs }) {
  return createPrimitive(() => {
    const el = document.createElement("meta");
    for (const k of Object.keys(attrs)) el.setAttribute(k, attrs[k]);
    document.head.appendChild(el);
    createEffect(() => el.setAttribute("content", String(typeof content === "function" ? content() : content)));
    onCleanup(() => el.remove());
  });
}
