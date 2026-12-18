// Test DOM selection: Nova's built-in fake DOM by default (zero dependencies).
// NOVA_TEST_DOM=jsdom runs the same suite against jsdom (needs `npm i jsdom`) to
// cross-check the fake DOM against a real implementation.
let JSDOM;
if (process.env.NOVA_TEST_DOM === "jsdom") ({ JSDOM } = await import("jsdom"));
else ({ FakeDOM: JSDOM } = await import("../src/testing/dom.js"));
export { JSDOM };
