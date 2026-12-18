// Translates Nova's style objects into real inline CSS. Each property is
// applied individually so the renderer can bind single fields to signals
// (e.g. `color: () => (done() ? "#777" : "#eee")`).

import { cssValue, styleValueToCss, normalizeStyleKey, toKebab } from "./css.js";

// Layout defaults per built-in component (overridable via explicit style).
export const LAYOUT_DEFAULTS = {
  Column: { display: "flex", flexDirection: "column" },
  Row: { display: "flex", flexDirection: "row" },
  Center: { display: "flex", alignItems: "center", justifyContent: "center" },
  Wrap: { display: "flex", flexWrap: "wrap" },
  Grid: { display: "grid" },
  ScrollView: { display: "block", overflow: "auto" },
  Card: { display: "block" },
  Spacer: { flex: "1 1 auto" },
};

export function applyLayoutDefaults(el, type) {
  const defaults = LAYOUT_DEFAULTS[type];
  if (defaults) Object.assign(el.style, defaults);
}

// Shorthands that expand to more than one CSS property.
const MULTI = {
  paddingX: ["paddingLeft", "paddingRight"],
  paddingY: ["paddingTop", "paddingBottom"],
  marginX: ["marginLeft", "marginRight"],
  marginY: ["marginTop", "marginBottom"],
};

export function setStyleProp(el, key, value) {
  const s = el.style;
  if (value === undefined || value === null || value === false) {
    removeStyleProp(el, key);
    return;
  }
  if (MULTI[key]) {
    for (const k of MULTI[key]) s[k] = cssValue(k, value);
    return;
  }
  if (key === "columns" || key === "rows") {
    // Grid sugar: columns: 3  ->  repeat(3, 1fr)
    const prop = key === "columns" ? "gridTemplateColumns" : "gridTemplateRows";
    s[prop] = typeof value === "number" ? `repeat(${value}, 1fr)` : String(value);
    return;
  }
  const k = normalizeStyleKey(key);
  const css = styleValueToCss(k, value);
  if (k.startsWith("--")) { s.setProperty(k, css); return; }
  try {
    if (k in s) s[k] = css;
    else s.setProperty(toKebab(k), css);
  } catch { /* ignore unknown style keys */ }
}

export function removeStyleProp(el, key) {
  const keys = MULTI[key] || [normalizeStyleKey(key)];
  for (const raw of keys) {
    const k = raw === "columns" ? "gridTemplateColumns" : raw === "rows" ? "gridTemplateRows" : raw;
    if (k.startsWith("--")) el.style.removeProperty(k);
    else el.style.removeProperty(toKebab(k));
  }
}

// Props that may be given directly on a component (without `style:`).
export const STYLE_KEYS = new Set([
  "width", "height", "minWidth", "maxWidth", "minHeight", "maxHeight",
  "padding", "paddingX", "paddingY", "margin", "marginX", "marginY",
  "radius", "background", "color", "opacity",
  "size", "weight", "align", "gap", "border", "shadow", "cursor",
  "display", "position", "top", "left", "right", "bottom", "zIndex",
  "overflow", "flex", "flexWrap", "justify", "alignItems", "font",
]);
