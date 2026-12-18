// Design tokens and light/dark mode without a stylesheet.
//
//   const theme = createTheme(
//     { color: { bg: "#fff", fg: "#111", accent: "#06f" }, space: { sm: 8 } },
//     { dark: { color: { bg: "#111", fg: "#eee" } } }
//   );
//   Container({ background: theme.color.bg, color: theme.color.fg, padding: theme.space.sm })
//   theme.setMode("dark")     // "light" | "dark" | "system"

import { createSignal, createEffect } from "./signal.js";
import { globalStyles } from "./css.js";
import { toKebab } from "./css.js";

function flatten(obj, prefix = "", out = {}) {
  for (const k of Object.keys(obj)) {
    const name = prefix ? `${prefix}-${k}` : k;
    if (obj[k] !== null && typeof obj[k] === "object") flatten(obj[k], name, out);
    else out[name] = obj[k];
  }
  return out;
}

function toVars(obj, prefix = "") {
  const out = {};
  for (const k of Object.keys(obj)) {
    const name = prefix ? `${prefix}-${k}` : k;
    out[k] = obj[k] !== null && typeof obj[k] === "object" ? toVars(obj[k], name) : `var(--${toKebab(name)})`;
  }
  return out;
}

function declare(flat) {
  const decl = {};
  for (const k of Object.keys(flat)) decl[`--${toKebab(k)}`] = typeof flat[k] === "number" ? `${flat[k]}px` : flat[k];
  return decl;
}

export function createTheme(tokens, variants = {}, { storageKey = "nova-theme-mode" } = {}) {
  const rules = { ":root": declare(flatten(tokens)) };
  const names = Object.keys(variants);
  for (const name of names) {
    const vars = declare(flatten(variants[name]));
    rules[`[data-theme="${name}"]`] = vars;
    if (name === "dark") rules["@media (prefers-color-scheme: dark)"] = { ':root:not([data-theme="light"]):not([data-theme="dark"])': vars };
  }
  globalStyles(rules);

  let initial = "system";
  try { const saved = typeof localStorage !== "undefined" && localStorage.getItem(storageKey); if (saved) initial = saved; } catch { /* ignore */ }
  const [mode, setModeSignal] = createSignal(initial);

  const apply = (m) => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (m === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", m);
  };
  apply(initial);
  createEffect(() => apply(mode()));

  const setMode = (m) => {
    setModeSignal(m);
    try { if (typeof localStorage !== "undefined") localStorage.setItem(storageKey, m); } catch { /* ignore */ }
  };
  return Object.assign(toVars(tokens), { mode, setMode, variants: names });
}
