// Shared test harness: jsdom globals + a tiny runner that sets the exit code.
import { JSDOM } from "./dom-shim.mjs";
import assert from "node:assert";

export const dom = new JSDOM("<!doctype html><html><head></head><body><div id='app'></div></body></html>", { url: "http://localhost/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.Node = dom.window.Node;
globalThis.Event = dom.window.Event;
globalThis.localStorage = dom.window.localStorage;
globalThis.HTMLElement = dom.window.HTMLElement;
window.scrollTo = () => {};

export { assert };
let pass = 0, fail = 0;
const queue = [];

export function test(name, fn) { queue.push({ name, fn }); }

export async function run(title) {
  console.log(`\n=== ${title} ===`);
  for (const { name, fn } of queue) {
    try { await fn(); pass++; console.log(`  PASS: ${name}`); }
    catch (e) { fail++; console.error(`  FAIL: ${name}\n    ${e && e.stack ? e.stack.split("\n").slice(0, 4).join("\n    ") : e}`); }
  }
  console.log(`\n${title}: ${pass} passed, ${fail} failed`);
  if (fail) process.exitCode = 1;
}

export function fresh() {
  const app = document.getElementById("app");
  app.innerHTML = "";
  for (const n of Array.from(document.body.childNodes)) if (n !== app) document.body.removeChild(n);
  return app;
}
export const click = (el, init = {}) => el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
export const input = (el, value) => { el.value = value; el.dispatchEvent(new dom.window.Event("input", { bubbles: true })); };
export const delay = (ms = 0) => new Promise((r) => setTimeout(r, ms));
