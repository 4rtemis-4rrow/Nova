// Built-in components are plain functions that return a description. The
// renderer (dom-renderer.js) maps each `type` to real DOM.
//
// Props are flat: layout/visual shorthands (width, padding, background...)
// can be given directly or inside `style`. Any prop can be a function to make
// it reactive. Every component also accepts `class`, `ref`, `aria`/`data`
// objects, `on*` event handlers, and (for inputs) `bind: [get, set]`.

import { createVNode } from "./vnode.js";
import { createSignal, untrack } from "./signal.js";
import { keyframes, injectOnce } from "./css.js";
import { SVG_NS } from "./dom-renderer.js";
import { setElementFactory } from "./control-flow.js";

function define(name) {
  return (props = {}) => createVNode(name, props);
}

const resolve = (v) => (typeof v === "function" ? v() : v);

setElementFactory((tag, props) => Element(tag, props));

/** Escape hatch: any HTML (or, inside Svg, SVG) tag. Element("details", {...}) */
export function Element(tag, props = {}) {
  const vnode = createVNode("Element", props);
  vnode.tag = tag;
  return vnode;
}

// Layout
export const Column = define("Column");
export const Row = define("Row");
export const Container = define("Container");
export const Spacer = define("Spacer");
export const Fragment = define("Fragment");
export const ScrollView = define("ScrollView");
export const Grid = define("Grid");
export const Wrap = define("Wrap");
export const Center = define("Center");

/** Children are layered on top of each other (CSS grid, one cell). */
export function Stack(props = {}) {
  injectOnce("stack", ".nova-stack{display:grid}.nova-stack>*{grid-area:1/1}");
  return createVNode("Stack", { ...props, class: ["nova-stack", props.class ?? props.className] });
}

// Semantic structure
export const Section = define("Section");
export const Header = define("Header");
export const Footer = define("Footer");
export const Main = define("Main");
export const Article = define("Article");
export const Details = define("Details");
export const Summary = define("Summary");

// Text
export const Text = define("Text");
export const Paragraph = define("Paragraph");
export const Code = define("Code");
export const Pre = define("Pre");
export const Quote = define("Quote");
export const Strong = define("Strong");
export const Emphasis = define("Emphasis");
export const LineBreak = define("LineBreak");
export const Label = define("Label");
export const Anchor = (props = {}) => {
  if (props.target === "_blank" && props.rel === undefined) props = { ...props, rel: "noopener noreferrer" };
  return createVNode("Anchor", props);
};

/** Heading({ level: 1..6, text }) */
export function Heading({ level = 1, ...props } = {}) {
  const vnode = createVNode("Heading", props);
  vnode.tag = `h${Math.min(6, Math.max(1, level))}`;
  return vnode;
}

/** List({ ordered, children: [ListItem(...)] }) */
export function List({ ordered, ...props } = {}) {
  const vnode = createVNode("List", props);
  if (ordered) vnode.tag = "ol";
  return vnode;
}
export const ListItem = define("ListItem");

// Tables
export const Table = define("Table");
export const TableHead = define("TableHead");
export const TableBody = define("TableBody");
export const TableFooter = define("TableFooter");
export const TableRow = define("TableRow");
export const TableCell = define("TableCell");
export const TableHeaderCell = define("TableHeaderCell");

// Forms / input
export const Button = define("Button");
export const Input = define("Input");
export const Checkbox = define("Checkbox");
/** A checkbox exposed to assistive technology as a switch. */
export const Switch = (props = {}) => createVNode("Switch", { role: "switch", ...props });
export const Radio = define("Radio");
export const Slider = define("Slider");

export const Textarea = define("Textarea");
export const Option = define("Option");
export const OptGroup = define("OptGroup");
export const Form = define("Form");
export const Fieldset = define("Fieldset");
export const Legend = define("Legend");

/**
 * Select({ value, onChange, options: ["a", { value: "b", label: "B" }] })
 * `options` may be a function for reactive lists. Without `options`, pass
 * Option(...) children yourself.
 */
export function Select(props = {}) {
  const { options, placeholder, ...rest } = props;
  if (!options) return createVNode("Select", props);
  const toOption = (o) => {
    const opt = o !== null && typeof o === "object" ? o : { value: o, label: String(o) };
    return Option({ value: opt.value, text: opt.label ?? String(opt.value), disabled: opt.disabled });
  };
  const build = (list) => [
    placeholder !== undefined ? Option({ value: "", text: placeholder, disabled: true }) : null,
    ...(list || []).map(toOption),
  ];
  const reactive = typeof options === "function";
  const value = rest.value;
  if (reactive && typeof value === "function") rest.value = () => { options(); return value(); };
  return createVNode("Select", { ...rest, children: reactive ? () => build(options()) : build(options) });
}

// Media
let warnedAlt = false;
/** Image({ src, alt }). Pass alt: "" for decorative images. */
export const Image = (props = {}) => {
  if (props.alt === undefined && !warnedAlt) {
    warnedAlt = true;
    console.warn("Nova: Image without `alt`. Describe the image for screen readers, or pass alt: \"\" if it is purely decorative.");
  }
  return createVNode("Image", props);
};
export const Video = define("Video");
export const Audio = define("Audio");
export const Canvas = define("Canvas");

// Display
export const Divider = define("Divider");
export const Card = define("Card");
export const Progress = define("Progress");

export function Badge(props = {}) {
  return createVNode("Badge", {
    ...props,
    style: [{ display: "inline-flex", alignItems: "center", padding: "2px 8px", radius: 999, size: 12, weight: 600 }, props.style],
  });
}

/** Avatar({ src, name, size }): image if `src`, otherwise initials from `name`. */
export function Avatar({ src, name, size = 40, ...props } = {}) {
  const initials = () => String(resolve(name) || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  return createVNode("Avatar", {
    role: "img",
    "aria-label": () => resolve(name) || "Avatar",
    ...props,
    style: [{
      width: size, height: size, radius: "50%", overflow: "hidden", display: "inline-flex",
      alignItems: "center", justifyContent: "center", background: "#8884", flex: "none",
      size: Math.round(size * 0.4), weight: 600,
    }, props.style],
    children: () => (resolve(src)
      ? Image({ src, alt: resolve(name) || "", style: { width: "100%", height: "100%", objectFit: "cover" } })
      : initials()),
  });
}

/** An indeterminate loading spinner. Spinner({ size: 24, color: "#09f" }) */
export function Spinner({ size = 24, color = "currentColor", thickness = 3, ...props } = {}) {
  const spin = keyframes({ to: { transform: "rotate(360deg)" } });
  return createVNode("Container", {
    role: "status",
    "aria-label": "Loading",
    ...props,
    style: [{
      width: size, height: size, display: "inline-block", radius: "50%", flex: "none",
      border: { width: thickness, color: "#8883" },
      borderTopColor: color,
      animation: `${spin} 0.8s linear infinite`,
    }, props.style],
  });
}

// Icons: inline SVG, no icon font required.
const ICONS = {
  check: "M20 6L9 17l-5-5",
  x: "M18 6L6 18M6 6l12 12",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  menu: "M3 6h18M3 12h18M3 18h18",
  "chevron-down": "M6 9l6 6 6-6",
  "chevron-up": "M18 15l-6-6-6 6",
  "chevron-left": "M15 18l-6-6 6-6",
  "chevron-right": "M9 18l6-6-6-6",
  "arrow-left": "M19 12H5M12 19l-7-7 7-7",
  "arrow-right": "M5 12h14M12 5l7 7-7 7",
  "arrow-up": "M12 19V5M5 12l7-7 7 7",
  "arrow-down": "M12 5v14M19 12l-7 7-7-7",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  trash: "M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z",
  info: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01",
  warning: "M12 3L2 21h20L12 3zM12 10v5M12 18h.01",
  heart: "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.7-7.6 1.1-1.1a5.5 5.5 0 0 0 0-7.7z",
  star: "M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1L12 2z",
  external: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3",
  copy: "M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1",
  eye: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
};

/** Registers custom icons: registerIcons({ logo: "M0 0h24v24H0z" }) (24x24 stroke paths). */
export function registerIcons(map) { Object.assign(ICONS, map); }

/** Icon({ name: "check", size: 20, color, strokeWidth }) or Icon({ path: "M..." }) */
export function Icon({ name, icon, path, size = 20, color = "currentColor", strokeWidth = 2, ...props } = {}) {
  const d = () => path !== undefined ? resolve(path) : ICONS[resolve(name ?? icon)] || "";
  const vnode = createVNode("Element", {
    viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: color,
    strokeWidth, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true",
    ...props,
    children: Element("path", { d }),
  });
  vnode.tag = "svg";
  vnode.ns = SVG_NS;
  vnode.children[0].ns = SVG_NS;
  return vnode;
}

// SVG building blocks
function svgTag(tag) {
  return (props = {}) => {
    const vnode = Element(tag, props);
    vnode.ns = SVG_NS;
    return vnode;
  };
}
export const Svg = svgTag("svg");
export const Path = svgTag("path");
export const Circle = svgTag("circle");
export const Rect = svgTag("rect");
export const Line = svgTag("line");
export const Polyline = svgTag("polyline");
export const Polygon = svgTag("polygon");
export const Ellipse = svgTag("ellipse");
export const G = svgTag("g");
export const Defs = svgTag("defs");
export const LinearGradient = svgTag("linearGradient");
export const RadialGradient = svgTag("radialGradient");
export const Stop = svgTag("stop");
export const Use = svgTag("use");
export const SvgText = svgTag("text");

// Navigation / structure
export const Navbar = define("Navbar");
export const Sidebar = define("Sidebar");
export const Dialog = define("Dialog");

const ITEM = '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]';
/**
 * A menu with roving keyboard focus (Up/Down/Home/End). Fill it with
 * MenuItem(...) children.
 */
export function Menu(props = {}) {
  return createVNode("Menu", {
    role: "menu",
    ...props,
    onKeyDown: (e) => {
      if (typeof props.onKeyDown === "function") props.onKeyDown(e);
      const items = Array.from(e.currentTarget.querySelectorAll(ITEM));
      if (!items.length) return;
      const i = items.indexOf(document.activeElement);
      let next = -1;
      if (e.key === "ArrowDown") next = (i + 1) % items.length;
      else if (e.key === "ArrowUp") next = (i - 1 + items.length) % items.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = items.length - 1;
      if (next >= 0) { e.preventDefault(); items[next].focus(); }
    },
  });
}

/** A focusable menu entry; Enter/Space activates it like a click. */
export function MenuItem(props = {}) {
  return createVNode("Container", {
    role: "menuitem", tabIndex: -1,
    ...props,
    onKeyDown: (e) => {
      if (typeof props.onKeyDown === "function") props.onKeyDown(e);
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); }
    },
  });
}

/**
 * Tabs({ tabs: [{ id, label, content: () => View() }], value?, defaultValue?, onChange? })
 * Keyboard accessible (arrow keys, Home/End) with proper ARIA roles.
 * Content is built lazily when a tab is first shown and rebuilt when
 * re-selected. Without `tabs`, Tabs is just a plain container.
 */
export function Tabs(props = {}) {
  const { tabs, value, defaultValue, onChange, tabStyle, activeTabStyle, panelStyle, ...rest } = props;
  if (!tabs) return createVNode("Tabs", props);

  const [inner, setInner] = createSignal(defaultValue ?? (tabs[0] && tabs[0].id));
  const current = () => (typeof value === "function" ? value() : inner());
  const select = (id) => { setInner(id); if (onChange) onChange(id); };
  let buttons = [];

  const onKeyDown = (e) => {
    const i = tabs.findIndex((t) => t.id === current());
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    select(tabs[next].id);
    if (buttons[next]) buttons[next].focus();
  };

  return createVNode("Tabs", {
    ...rest,
    style: [{ display: "flex", flexDirection: "column" }, rest.style],
    children: [
      Row({
        role: "tablist",
        "aria-orientation": "horizontal",
        children: tabs.map((t, i) => Button({
          role: "tab",
          id: `nova-tab-${t.id}`,
          text: t.label,
          "aria-selected": () => String(current() === t.id),
          "aria-controls": `nova-panel-${t.id}`,
          tabIndex: () => (current() === t.id ? 0 : -1),
          style: () => ({ ...(tabStyle || {}), ...(current() === t.id ? activeTabStyle || { fontWeight: "bold" } : {}) }),
          ref: (el) => { buttons[i] = el; },
          onClick: () => select(t.id),
          onKeyDown,
        })),
      }),
      Container({
        role: "tabpanel",
        style: panelStyle,
        "aria-labelledby": () => `nova-tab-${current()}`,
        id: () => `nova-panel-${current()}`,
        children: () => {
          const tab = tabs.find((t) => t.id === current());
          return tab ? untrack(() => resolve(tab.content)) : null;
        },
      }),
    ],
  });
}
