// Styling without writing CSS files. Everything that can't be expressed as an
// inline style (hover/focus states, media queries, keyframes, global resets,
// theme variables) is generated from plain JS objects and injected into one
// <style data-nova> element.
//
//   css({ padding: 8, ":hover": { background: "#eee" }, "@media (max-width: 600px)": { padding: 4 } })
//     // -> "nova-1a2b3c", add it as className
//   keyframes({ from: { opacity: 0 }, to: { opacity: 1 } })   // -> animation name
//   globalStyles({ "*": { boxSizing: "border-box" }, body: { margin: 0 } })

const UNITLESS = new Set([
  "opacity", "zIndex", "flex", "flexGrow", "flexShrink", "fontWeight", "lineHeight", "order",
  "zoom", "scale", "aspectRatio", "columnCount", "lineClamp", "WebkitLineClamp", "gridRow",
  "gridColumn", "gridArea", "orphans", "widows", "tabSize", "fillOpacity", "strokeOpacity",
  "strokeMiterlimit", "floodOpacity", "stopOpacity",
]);

// Nova's shorthand names -> real CSS property names.
const ALIASES = {
  radius: "borderRadius", size: "fontSize", weight: "fontWeight", font: "fontFamily",
  align: "textAlign", justify: "justifyContent",
};

export function toKebab(name) {
  if (name.startsWith("--")) return name;
  return name.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()).replace(/^ms-/, "-ms-").replace(/^webkit-/, "-webkit-");
}

export function cssValue(key, value) {
  if (typeof value === "number" && value !== 0 && !UNITLESS.has(key) && !key.startsWith("--")) return `${value}px`;
  return String(value);
}

/** Converts one style value (incl. Nova's border/shadow objects) to a CSS string. */
export function styleValueToCss(key, value) {
  if (key === "border" || key === "borderTop" || key === "borderBottom" || key === "borderLeft" || key === "borderRight" || key === "outline") {
    if (value && typeof value === "object") {
      const w = value.width ?? 1;
      return `${cssValue("width", w)} ${value.style ?? "solid"} ${value.color ?? "currentColor"}`;
    }
  }
  if (key === "boxShadow" || key === "shadow") {
    if (value && typeof value === "object") {
      const sh = value;
      return `${cssValue("x", sh.x ?? 0)} ${cssValue("y", sh.y ?? 0)} ${cssValue("b", sh.blur ?? 0)} ${sh.spread != null ? cssValue("s", sh.spread) + " " : ""}${sh.color ?? "rgba(0,0,0,0.4)"}`;
    }
  }
  return cssValue(key, value);
}

export function normalizeStyleKey(key) {
  if (key === "shadow") return "boxShadow";
  return ALIASES[key] || key;
}

function isNestedKey(key) {
  return key.startsWith(":") || key.startsWith("&") || key.startsWith("@") || key.includes(" ") || key.startsWith(">");
}

export { isNestedKey };

// ----------------------------------------------------------- sheet management

let sheetEl = null;
const ruleCache = new Map();
let counter = 0;

function getSheet() {
  if (typeof document === "undefined") return null;
  if (sheetEl && sheetEl.isConnected) return sheetEl;
  const existing = document.head && document.head.querySelector("style[data-nova]");
  sheetEl = existing || document.createElement("style");
  if (!existing) {
    sheetEl.setAttribute("data-nova", "");
    (document.head || document.documentElement).appendChild(sheetEl);
  }
  return sheetEl;
}

function inject(cssText) {
  const el = getSheet();
  if (el) el.appendChild(document.createTextNode(cssText + "\n"));
}

/** Test helper / escape hatch: forget generated rules (does not remove them from the page). */
export function resetCssCache() {
  ruleCache.clear();
  sheetEl = null;
}

function declarations(obj) {
  let out = "";
  for (const key of Object.keys(obj)) {
    const raw = obj[key];
    if (raw === undefined || raw === null || raw === false || isNestedKey(key)) continue;
    if (typeof raw === "function") continue; // reactive values can't live in a static rule
    const k = normalizeStyleKey(key);
    out += `${toKebab(k)}:${styleValueToCss(k, raw)};`;
  }
  return out;
}

// Builds rule text for `selector` from a style object, recursing into
// nested selectors and at-rules.
function buildRules(selector, obj) {
  let out = "";
  const own = declarations(obj);
  if (own) out += `${selector}{${own}}`;
  for (const key of Object.keys(obj)) {
    if (!isNestedKey(key)) continue;
    const val = obj[key];
    if (!val || typeof val !== "object") continue;
    if (key.startsWith("@")) {
      out += `${key}{${buildRules(selector, val)}}`;
    } else if (key.includes("&")) {
      out += buildRules(key.replace(/&/g, selector), val);
    } else if (key.startsWith(":")) {
      out += buildRules(selector + key, val);
    } else {
      out += buildRules(`${selector} ${key}`, val);
    }
  }
  return out;
}

/**
 * Generates a class for a style object (hover/focus/media queries etc.
 * included) and returns its name. Identical objects share one class.
 */
export function css(styles) {
  const probe = JSON.stringify(styles, (k, v) => (typeof v === "function" ? undefined : v));
  const hit = ruleCache.get(probe);
  if (hit) return hit;
  const name = `nova-${(++counter).toString(36)}`;
  ruleCache.set(probe, name);
  inject(buildRules(`.${name}`, styles));
  return name;
}

/** Splits a style object into inline-able entries and nested (needs a class) entries. */
export function splitStyle(obj) {
  const inline = {};
  let nested = null;
  for (const key of Object.keys(obj)) {
    if (isNestedKey(key)) (nested || (nested = {}))[key] = obj[key];
    else inline[key] = obj[key];
  }
  return { inline, nested };
}

/** Injects styles for arbitrary selectors once. */
export function globalStyles(rules) {
  let text = "";
  for (const selector of Object.keys(rules)) {
    if (selector.startsWith("@")) text += `${selector}{${typeof rules[selector] === "object" ? Object.keys(rules[selector]).map((s) => buildRules(s, rules[selector][s])).join("") : ""}}`;
    else text += buildRules(selector, rules[selector]);
  }
  inject(text);
}

/** Registers @keyframes and returns the generated animation name. */
export function keyframes(frames) {
  const probe = "kf:" + JSON.stringify(frames);
  const hit = ruleCache.get(probe);
  if (hit) return hit;
  const name = `nova-kf-${(++counter).toString(36)}`;
  ruleCache.set(probe, name);
  let body = "";
  for (const step of Object.keys(frames)) body += `${step}{${declarations(frames[step])}}`;
  inject(`@keyframes ${name}{${body}}`);
  return name;
}

/** Injects a one-off rule block once, keyed by id (used for built-in component styles). */
const injectedOnce = new Set();
export function injectOnce(id, cssText) {
  if (!getSheet()) return;
  if (injectedOnce.has(id) && sheetEl && sheetEl.isConnected && sheetEl.textContent.includes(cssText)) return;
  injectedOnce.add(id);
  inject(cssText);
}
