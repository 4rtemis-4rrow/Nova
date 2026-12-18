// Standalone test for createResource and Waiting.
// These are pure reactive primitives — no DOM needed.
import assert from "node:assert";

const {
  createSignal, createEffect, createResource, createRoot, getOwner,
} = await import("../src/signal.js");

// --- Test 1: createResource resolves and sets data, loading, error ---
{
  const [source, setSource] = createSignal("initial");
  const [resource] = createResource(source, (key) =>
    Promise.resolve(`resolved:${key}`)
  );

  // Wait for the initial fetch to settle
  await new Promise(r => setTimeout(r, 10));

  assert.strictEqual(resource(), "resolved:initial", "data should be resolved value");
  assert.strictEqual(resource.loading(), false, "loading should be false after resolve");
  assert.strictEqual(resource.error(), null, "error should be null after resolve");
  console.log("PASS: createResource resolves and exposes data/loading/error");
}

// --- Test 2: createResource re-fetches when source changes ---
{
  const [source, setSource] = createSignal("a");
  const [resource] = createResource(source, (key) =>
    Promise.resolve(`val:${key}`)
  );

  await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(resource(), "val:a", "initial value");

  setSource("b");
  await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(resource(), "val:b", "re-fetched after source change");
  console.log("PASS: createResource re-fetches when source signal changes");
}

// --- Test 3: createResource handles errors ---
{
  const [source, setSource] = createSignal("ok");
  const [resource] = createResource(source, (key) => {
    if (key === "fail") return Promise.reject(new Error("fetch failed"));
    return Promise.resolve(`data:${key}`);
  });

  await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(resource(), "data:ok", "initial success");

  setSource("fail");
  await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(resource.error() instanceof Error, true, "error should be set");
  assert.strictEqual(resource.error().message, "fetch failed");
  assert.strictEqual(resource.loading(), false, "loading should be false after error");
  console.log("PASS: createResource captures errors");
}

// --- Test 4: createResource ignores stale responses ---
{
  const [source, setSource] = createSignal(1);
  let resolveOrder = [];
  const [resource] = createResource(source, (key) =>
    new Promise(resolve => {
      setTimeout(() => {
        resolveOrder.push(key);
        resolve(`val:${key}`);
      }, key === 1 ? 20 : 5); // first request slower than second
    })
  );

  // Let first fetch start, then change source before it resolves
  await new Promise(r => setTimeout(r, 5));
  setSource(2);
  await new Promise(r => setTimeout(r, 30));

  // The slow response for key=1 should be ignored
  assert.strictEqual(resource(), "val:2", "should have the latest value");
  assert.deepStrictEqual(resolveOrder, [2, 1], "both fetches complete but only latest wins");
  console.log("PASS: createResource ignores stale (out-of-order) responses");
}

// --- Test 5: mutate sets data directly without fetching ---
{
  const [source, setSource] = createSignal("x");
  const [resource, { mutate }] = createResource(source, (key) =>
    Promise.resolve(`fetched:${key}`)
  );

  await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(resource(), "fetched:x");

  mutate("optimistic value");
  assert.strictEqual(resource(), "optimistic value", "mutate should set data directly");
  console.log("PASS: createResource mutate sets data without fetching");
}

// --- Test 6: refetch re-runs the fetcher ---
{
  let callCount = 0;
  const [source, setSource] = createSignal("x");
  const [resource, { refetch }] = createResource(source, (key) => {
    callCount++;
    return Promise.resolve(`call:${callCount}`);
  });

  await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(callCount, 1, "initial fetch");
  assert.strictEqual(resource(), "call:1");

  refetch();
  await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(callCount, 2, "refetch should call fetcher again");
  assert.strictEqual(resource(), "call:2");
  console.log("PASS: createResource refetch re-runs the fetcher");
}

console.log("\nAll resource tests passed.");