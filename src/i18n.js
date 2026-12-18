// Reactive internationalisation on top of the built-in Intl APIs.
//
//   const i18n = createI18n({
//     locale: "en", fallbackLocale: "en",
//     messages: {
//       en: { hello: "Hello, {name}!", items: { one: "{count} item", other: "{count} items" } },
//       es: { hello: "¡Hola, {name}!" },
//     },
//     loaders: { fr: () => import("./fr.js") },     // optional lazy locales
//   });
//   Text({ text: () => i18n.t("hello", { name: "Ada" }) })   // updates when the locale changes
//   i18n.setLocale("es")

import { createSignal, createEffect, batch, untrack } from "./signal.js";

const RTL = new Set(["ar", "he", "fa", "ur", "ps", "sd", "yi", "dv", "ug"]);

function lookup(table, key) {
  if (!table) return undefined;
  if (Object.prototype.hasOwnProperty.call(table, key)) return table[key];
  let node = table;
  for (const part of key.split(".")) {
    if (node === null || typeof node !== "object" || !Object.prototype.hasOwnProperty.call(node, part)) return undefined;
    node = node[part];
  }
  return node;
}

const PLURAL_KEYS = new Set(["zero", "one", "two", "few", "many", "other"]);
const isPluralObject = (v) => v && typeof v === "object" && Object.keys(v).some((k) => PLURAL_KEYS.has(k) || k.startsWith("="));

function interpolate(str, params) {
  return str.replace(/\{(\w+)\}/g, (m, name) => (params && params[name] !== undefined ? String(params[name]) : m));
}

export function createI18n(options = {}) {
  const { fallbackLocale, loaders = {}, storageKey, missing } = options;
  const store = { ...(options.messages || {}) };
  let initial = options.locale || fallbackLocale || "en";
  if (storageKey) { try { const saved = localStorage.getItem(storageKey); if (saved) initial = saved; } catch { /* storage unavailable */ } }

  const [locale, setLocaleSignal] = createSignal(initial);
  const [version, bump] = createSignal(0);
  const [loading, setLoading] = createSignal(false);
  const caches = { number: new Map(), date: new Map(), plural: new Map(), relative: new Map(), list: new Map() };

  const cached = (kind, loc, opts, make) => {
    const k = loc + JSON.stringify(opts || {});
    let v = caches[kind].get(k);
    if (!v) caches[kind].set(k, (v = make()));
    return v;
  };

  const chain = (loc) => {
    const out = [loc];
    const lang = loc.split("-")[0];
    if (lang !== loc) out.push(lang);
    if (fallbackLocale && !out.includes(fallbackLocale)) { out.push(fallbackLocale); const fl = fallbackLocale.split("-")[0]; if (!out.includes(fl)) out.push(fl); }
    return out;
  };

  function t(key, params, opts) {
    const loc = locale();
    version();
    for (const l of chain(loc)) {
      let msg = lookup(store[l], key);
      if (msg === undefined) continue;
      if (typeof msg === "function") return msg(params || {});
      if (isPluralObject(msg)) {
        const count = Number(params && params.count);
        const exact = msg[`=${count}`];
        if (exact !== undefined) msg = exact;
        else {
          const rules = cached("plural", l, null, () => new Intl.PluralRules(l));
          msg = msg[rules.select(count)] ?? msg.other ?? "";
        }
      }
      if (typeof msg !== "string") continue;
      return interpolate(msg, params && "count" in params ? { ...params, count: n(params.count, undefined, loc) } : params);
    }
    if (missing) missing(key, loc);
    return opts && opts.default !== undefined ? opts.default : key;
  }

  function n(value, numberOptions, loc = locale()) {
    return cached("number", loc, numberOptions, () => new Intl.NumberFormat(loc, numberOptions)).format(value);
  }
  function d(value, dateOptions, loc = locale()) {
    return cached("date", loc, dateOptions, () => new Intl.DateTimeFormat(loc, dateOptions)).format(value instanceof Date ? value : new Date(value));
  }
  function rt(value, unit, relOptions, loc = locale()) {
    return cached("relative", loc, relOptions, () => new Intl.RelativeTimeFormat(loc, relOptions)).format(value, unit);
  }
  function list(items, listOptions, loc = locale()) {
    return cached("list", loc, listOptions, () => new Intl.ListFormat(loc, listOptions)).format(items);
  }

  function addMessages(loc, messages) {
    store[loc] = { ...(store[loc] || {}), ...messages };
    bump((v) => v + 1);
  }

  /** Switches locale, loading it first if it has a loader. Resolves when applied. */
  async function setLocale(next) {
    const missingTable = !store[next] && !store[next.split("-")[0]];
    const loader = loaders[next] || loaders[next.split("-")[0]];
    if (missingTable && loader) {
      setLoading(true);
      try {
        const mod = await loader();
        addMessages(next, (mod && mod.default) || mod);
      } finally { setLoading(false); }
    }
    batch(() => setLocaleSignal(next));
    if (storageKey) { try { localStorage.setItem(storageKey, next); } catch { /* ignore */ } }
  }

  const dir = () => (RTL.has(locale().split("-")[0]) ? "rtl" : "ltr");

  createEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.setAttribute("lang", locale());
    document.documentElement.setAttribute("dir", dir());
  });

  return { locale, setLocale, loading, t, n, d, rt, list, dir, addMessages, locales: () => Object.keys(store) };
}
