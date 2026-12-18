import { test, run, assert, fresh, click, input, delay, dom } from "./helper.mjs";
const N = await import("../src/index.js");
const { render, VirtualList, createForm, required, minLength, email, min, matches, createI18n, Column, Text, Input, Checkbox, Button, createSignal, createRoot } = N;

// ---------------------------------------------------------- VirtualList
test("VirtualList renders only a window, positions rows, updates on scroll", () => {
  const app = fresh();
  const rows = Array.from({ length: 10000 }, (_, i) => ({ id: i, name: `row${i}` }));
  const ctl = {};
  render(() => VirtualList({ each: rows, itemHeight: 20, height: 100, overscan: 2, controller: ctl, key: (r) => r.id, children: (r, i) => Text({ text: () => `${i()}:${r.name}` }) }), app);
  const list = app.querySelector('[role="list"]');
  const rendered = () => app.querySelectorAll('[role="listitem"]').length;
  assert.strictEqual(rendered(), 7, "5 visible + 2 overscan");
  assert.strictEqual(list.firstChild.style.height, "200000px");
  assert.ok(app.textContent.startsWith("0:row0"));
  list.scrollTop = 2000;
  list.dispatchEvent(new dom.window.Event("scroll"));
  assert.ok(rendered() <= 10);
  const first = app.querySelector('[role="listitem"]');
  assert.strictEqual(first.textContent, "98:row98");
  assert.strictEqual(first.style.top, "1960px");
  assert.strictEqual(first.getAttribute("aria-posinset"), "99");
  assert.strictEqual(first.getAttribute("aria-setsize"), "10000");
  ctl.scrollToIndex(5000);
  assert.ok(app.textContent.includes("5000:row5000"));
});

test("VirtualList follows a reactive list and keeps rows for unchanged items", () => {
  const app = fresh();
  const [rows, setRows] = createSignal([{ id: 1 }, { id: 2 }]);
  render(() => VirtualList({ each: rows, itemHeight: 10, height: 100, children: (r) => Text({ text: String(r.id) }) }), app);
  const spans = [...app.querySelectorAll("span")];
  setRows([...rows(), { id: 3 }]);
  assert.strictEqual(app.textContent, "123");
  assert.strictEqual(app.querySelector("span"), spans[0] === app.querySelector("span") ? spans[0] : null);
});

test("VirtualList requires itemHeight", () => { assert.throws(() => VirtualList({ each: [] }), /itemHeight/); });

// ----------------------------------------------------------------- forms
test("form: rules, touched-gated errors, submit validates all and runs onSubmit with values", async () => {
  const app = fresh();
  const submitted = [];
  const form = createForm({
    initialValues: { email: "", name: "", terms: false },
    rules: { email: [required(), email()], name: [minLength(3)], terms: [(v) => v || "Please accept"] },
    onSubmit: async (v) => { submitted.push(v); },
  });
  render(() => form.Form({ children: [
    Input({ ...form.field("email").props, id: "e" }), form.Error("email", { class: "err" }),
    Checkbox({ ...form.field("terms").props }), Button({ text: "go", type: "submit" }),
  ]}), app);
  const err = app.querySelector(".err");
  assert.strictEqual(err.textContent, "", "no error before interaction");
  const inp = app.querySelector("#e");
  assert.strictEqual(inp.getAttribute("aria-invalid"), "false");
  inp.dispatchEvent(new dom.window.Event("blur"));
  await delay(2);
  assert.strictEqual(err.textContent, "This field is required");
  assert.strictEqual(inp.getAttribute("aria-invalid"), "true");
  assert.strictEqual(inp.getAttribute("aria-describedby"), err.id);
  input(inp, "bad");
  await delay(2);
  assert.strictEqual(err.textContent, "Enter a valid email address", "revalidates on change once touched");
  input(inp, "a@b.co");
  await delay(2);
  assert.strictEqual(err.textContent, "");

  const ev = new dom.window.Event("submit", { cancelable: true, bubbles: true });
  app.querySelector("form").dispatchEvent(ev);
  assert.strictEqual(ev.defaultPrevented, true);
  await delay(5);
  assert.deepStrictEqual(submitted, [], "terms is unchecked, so submit is blocked");
  assert.strictEqual(form.isValid(), false);
  form.setValue("terms", true);
  await form.handleSubmit();
  assert.deepStrictEqual(submitted, [{ email: "a@b.co", name: "", terms: true }]);
});

test("form: async rules, stale results ignored, validate(values) cross-field, setErrors, reset, dirty, submit errors", async () => {
  const form = createForm({
    initialValues: { a: "", b: "" },
    rules: { a: [async (v) => { await delay(v === "slow" ? 20 : 1); return v === "taken" || v === "slow" ? "nope" : undefined; }] },
    validate: (v) => (v.a && v.b && v.a === v.b ? { b: "must differ" } : {}),
    onSubmit: async () => { throw new Error("server down"); },
  });
  const a = form.field("a");
  a.setValue("slow"); await a.validate();   // older result
  a.setValue("ok"); await a.validate();
  await delay(30);
  assert.strictEqual(form.field("a").error(), undefined, "stale async result did not overwrite newer");
  form.setValues({ a: "x", b: "x" });
  assert.strictEqual(await form.validate(), false);
  assert.strictEqual(form.field("b").error(), "must differ");
  assert.strictEqual(form.isDirty(), true);
  form.setValues({ b: "y" });
  assert.strictEqual(await form.handleSubmit(), false);
  assert.strictEqual(form.submitError().message, "server down");
  assert.strictEqual(form.isSubmitting(), false);
  form.setErrors({ a: "Already taken" });
  assert.strictEqual(form.errors().a, "Already taken");
  form.reset();
  assert.deepStrictEqual(form.values(), { a: "", b: "" });
  assert.deepStrictEqual(form.errors(), {});
  assert.strictEqual(form.isDirty(), false);
});

test("form: validateOn change, matches/min rules", async () => {
  const form = createForm({ initialValues: { p: "", q: "", n: 1 }, validateOn: "change", rules: { q: [matches("p")], n: [min(5)] } });
  form.field("p").setValue("abc");
  form.field("q").setValue("abd");
  await delay(2);
  assert.strictEqual(form.field("q").error(), "Values do not match");
  form.field("n").setValue(7); await delay(2);
  assert.strictEqual(form.field("n").error(), undefined);
});

// ------------------------------------------------------------------ i18n
test("i18n: interpolation, plurals, nested keys, fallback chain, reactive locale", () => {
  const i = createI18n({ locale: "es-MX", fallbackLocale: "en", messages: {
    en: { hello: "Hello, {name}!", nested: { deep: "deep" }, items: { "=0": "no items", one: "{count} item", other: "{count} items" }, only_en: "english" },
    es: { hello: "¡Hola, {name}!" },
  }});
  const seen = [];
  createRoot(() => N.createEffect(() => seen.push(i.t("hello", { name: "Ada" }))));
  assert.deepStrictEqual(seen, ["¡Hola, Ada!"]);
  assert.strictEqual(i.t("only_en"), "english", "falls back to fallbackLocale");
  assert.strictEqual(i.t("nested.deep"), "deep");
  assert.strictEqual(i.t("items", { count: 0 }), "no items");
  assert.strictEqual(i.t("items", { count: 1 }), "1 item");
  assert.strictEqual(i.t("items", { count: 1234 }), "1.234 items".replace(".", i.n(1234)[1] === "." ? "." : i.n(1234)[1]));
  assert.strictEqual(i.t("missing.key"), "missing.key");
  assert.strictEqual(i.t("missing.key", {}, { default: "dflt" }), "dflt");
  return i.setLocale("en").then(() => assert.deepStrictEqual(seen, ["¡Hola, Ada!", "Hello, Ada!"]));
});

test("i18n: lazy loaders, addMessages reactivity, dir/lang on <html>, number/date/relative/list formatting", async () => {
  const i = createI18n({ locale: "en", messages: { en: { a: "A" } }, loaders: { ar: async () => ({ default: { a: "أ" } }) } });
  const seen = [];
  createRoot(() => N.createEffect(() => seen.push(i.t("a"))));
  await i.setLocale("ar");
  assert.strictEqual(i.t("a"), "أ");
  assert.strictEqual(document.documentElement.getAttribute("dir"), "rtl");
  assert.strictEqual(document.documentElement.getAttribute("lang"), "ar");
  await i.setLocale("en");
  assert.strictEqual(document.documentElement.getAttribute("dir"), "ltr");
  i.addMessages("en", { a: "A2" });
  assert.strictEqual(seen[seen.length - 1], "A2");
  assert.strictEqual(i.n(1234.5, { style: "currency", currency: "USD" }), "$1,234.50");
  assert.strictEqual(i.d(new Date(Date.UTC(2020, 0, 2)), { timeZone: "UTC", dateStyle: "medium" }), "Jan 2, 2020");
  assert.strictEqual(i.rt(-1, "day", { numeric: "auto" }), "yesterday");
  assert.strictEqual(i.list(["a", "b", "c"]), "a, b, and c");
});

test("i18n: function messages and missing() callback", () => {
  const missing = [];
  const i = createI18n({ locale: "en", messages: { en: { f: ({ n }) => `n=${n}` } }, missing: (k, l) => missing.push([k, l]) });
  assert.strictEqual(i.t("f", { n: 3 }), "n=3");
  i.t("nope");
  assert.deepStrictEqual(missing, [["nope", "en"]]);
});

await run("VirtualList, forms, i18n");
