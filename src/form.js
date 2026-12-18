// Form state, validation and accessibility wiring in one place.
//
//   const form = createForm({
//     initialValues: { email: "", age: 18, terms: false },
//     rules: { email: [required(), email()], age: [min(13)], terms: [(v) => v || "Please accept"] },
//     onSubmit: async (values) => { await api.signup(values); },
//   });
//
//   form.Form({ children: [
//     Label({ for: "email", text: "Email" }),
//     Input({ ...form.field("email").props, id: "email" }),
//     form.Error("email"),
//     Button({ text: () => (form.isSubmitting() ? "Saving…" : "Save"), type: "submit", disabled: form.isSubmitting }),
//   ]})

import { createSignal, createMemo, batch, untrack } from "./signal.js";
import { createVNode } from "./vnode.js";

let formCounter = 0;

// A rule "fails" by returning a message string (or `false`); anything else passes.
const normalizeResult = (r) => (typeof r === "string" && r ? r : r === false ? "Invalid value" : undefined);

// ------------------------------------------------------------- rule helpers --
const isEmpty = (v) => v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && v.length === 0);
export const required = (msg = "This field is required") => (v) => (isEmpty(v) ? msg : undefined);
export const minLength = (n, msg) => (v) => (!isEmpty(v) && String(v).length < n ? msg || `Must be at least ${n} characters` : undefined);
export const maxLength = (n, msg) => (v) => (!isEmpty(v) && String(v).length > n ? msg || `Must be at most ${n} characters` : undefined);
export const pattern = (re, msg = "Invalid format") => (v) => (!isEmpty(v) && !re.test(String(v)) ? msg : undefined);
export const email = (msg = "Enter a valid email address") => pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, msg);
export const min = (n, msg) => (v) => (!isEmpty(v) && Number(v) < n ? msg || `Must be at least ${n}` : undefined);
export const max = (n, msg) => (v) => (!isEmpty(v) && Number(v) > n ? msg || `Must be at most ${n}` : undefined);
export const matches = (other, msg = "Values do not match") => (v, values) => (v !== values[other] ? msg : undefined);

/**
 * Creates a form controller.
 *
 * options: initialValues, rules ({ field: [rule, ...] }), validate(values)
 * (returns an errors object, may be async), validateOn ("blur" default,
 * "change" or "submit"), onSubmit(values, form).
 * A rule is `(value, allValues) => string | undefined | Promise<...>`.
 */
export function createForm(options = {}) {
  const { initialValues = {}, rules = {}, validate, validateOn = "blur", onSubmit } = options;
  const formId = `nova-form-${++formCounter}`;
  const fields = new Map();
  let initial = { ...initialValues };

  const [submitCount, setSubmitCount] = createSignal(0);
  const [isSubmitting, setSubmitting] = createSignal(false);
  const [submitError, setSubmitError] = createSignal(null);
  const [version, bump] = createSignal(0);

  function fieldState(name) {
    let f = fields.get(name);
    if (!f) {
      const [value, setValue] = createSignal(initial[name]);
      const [error, setError] = createSignal(undefined);
      const [touched, setTouched] = createSignal(false);
      f = { name, value, setValue, error, setError, touched, setTouched, token: 0 };
      fields.set(name, f);
      bump((v) => v + 1);
    }
    return f;
  }
  for (const name of Object.keys(initial)) fieldState(name);
  for (const name of Object.keys(rules)) fieldState(name);

  const snapshot = () => {
    const out = {};
    for (const [name, f] of fields) out[name] = f.value();
    return out;
  };
  const values = createMemo(() => { version(); return snapshot(); }, undefined, { equals: false });

  async function validateField(name) {
    const f = fieldState(name);
    const token = ++f.token;
    const all = untrack(snapshot);
    let message;
    for (const rule of rules[name] || []) {
      message = normalizeResult(await rule(untrack(f.value), all));
      if (message) break;
    }
    if (!message && validate) {
      const result = await validate(all);
      if (result && result[name]) message = normalizeResult(result[name]);
    }
    if (token === f.token) f.setError(message || undefined);
    return !message;
  }

  async function validateAll() {
    const all = untrack(snapshot);
    const results = await Promise.all(Array.from(fields.keys()).map((n) => validateField(n)));
    if (validate) {
      const errs = (await validate(all)) || {};
      batch(() => { for (const [n, msg] of Object.entries(errs)) if (msg) fieldState(n).setError(msg); });
      if (Object.values(errs).some(Boolean)) return false;
    }
    return results.every(Boolean);
  }

  const visibleError = (name) => () => {
    const f = fieldState(name);
    return f.touched() || submitCount() > 0 ? f.error() : undefined;
  };

  function field(name) {
    const f = fieldState(name);
    const setValue = (v) => {
      f.setValue(() => v);
      if (validateOn === "change" || f.touched() || submitCount() > 0) validateField(name);
    };
    return {
      name,
      value: f.value,
      setValue,
      error: f.error,
      visibleError: visibleError(name),
      touched: f.touched,
      dirty: () => f.value() !== initial[name],
      validate: () => validateField(name),
      /** Spread into Input/Checkbox/Select/...: `Input({ ...form.field("email").props })` */
      props: {
        name,
        bind: [f.value, setValue],
        onBlur: () => { f.setTouched(true); if (validateOn !== "submit") validateField(name); },
        "aria-invalid": () => (visibleError(name)() ? "true" : "false"),
        "aria-describedby": () => (visibleError(name)() ? `${formId}-${name}-error` : undefined),
      },
    };
  }

  const isValid = () => { version(); for (const f of fields.values()) if (f.error()) return false; return true; };
  const isDirty = () => { version(); for (const f of fields.values()) if (f.value() !== initial[f.name]) return true; return false; };

  async function handleSubmit(e) {
    if (e && e.preventDefault) e.preventDefault();
    batch(() => { setSubmitCount((c) => c + 1); for (const f of fields.values()) f.setTouched(true); setSubmitError(null); });
    const ok = await validateAll();
    if (!ok) return false;
    if (!onSubmit) return true;
    setSubmitting(true);
    try {
      await onSubmit(untrack(snapshot), form);
      return true;
    } catch (err) {
      setSubmitError(() => err);
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  function reset(next) {
    if (next) initial = { ...initial, ...next };
    batch(() => {
      for (const f of fields.values()) { f.token++; f.setValue(() => initial[f.name]); f.setError(undefined); f.setTouched(false); }
      setSubmitCount(0); setSubmitError(null);
    });
  }

  const form = {
    id: formId,
    field, values, isValid, isDirty, isSubmitting, submitCount, submitError,
    errors: () => { version(); const out = {}; for (const f of fields.values()) if (f.error()) out[f.name] = f.error(); return out; },
    setValue: (name, v) => field(name).setValue(v),
    setValues: (obj) => batch(() => { for (const [k, v] of Object.entries(obj)) fieldState(k).setValue(() => v); }),
    /** Show errors from elsewhere, e.g. the server: form.setErrors({ email: "Already taken" }) */
    setErrors: (obj) => batch(() => { for (const [k, v] of Object.entries(obj)) { const f = fieldState(k); f.setError(v || undefined); f.setTouched(true); } }),
    validate: validateAll,
    handleSubmit, reset,
    /** A <form> wired to handleSubmit (default submit is prevented). */
    Form: (props = {}) => createVNode("Form", { noValidate: true, ...props, onSubmit: handleSubmit }),
    /** Error text for a field; announced to screen readers, empty until touched/submitted. */
    Error: (name, props = {}) => createVNode("Text", {
      role: "alert", id: `${formId}-${name}-error`, ...props,
      text: visibleError(name),
    }),
  };
  return form;
}
