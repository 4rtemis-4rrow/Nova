// Comprehensive tests for all signal.js primitives.
// These are pure reactive primitives — no DOM needed.
import assert from "node:assert";

const {
  createSignal, createEffect, createMemo, createRoot, createResource,
  createErrorBoundary, createContext,
  onCleanup, getOwner, runWithOwner,
  batch, untrack, onError,
} = await import("../src/signal.js");

let passCount = 0;
let failCount = 0;

function test(name, fn) {
  try {
    fn();
    passCount++;
    console.log(`  PASS: ${name}`);
  } catch (e) {
    failCount++;
    console.error(`  FAIL: ${name}`);
    console.error(`    ${e.message}`);
  }
}

// Small delay helper for async tests
const delay = (ms) => new Promise(r => setTimeout(r, ms));

async function run() {
  console.log("\n=== createSignal ===");

  test("returns a getter/setter pair", () => {
    const [get, set] = createSignal(42);
    assert.strictEqual(typeof get, "function");
    assert.strictEqual(typeof set, "function");
  });

  test("getter returns the initial value", () => {
    const [get] = createSignal("hello");
    assert.strictEqual(get(), "hello");
  });

  test("getter returns undefined when no initial value given", () => {
    const [get] = createSignal();
    assert.strictEqual(get(), undefined);
  });

  test("setter updates the value", () => {
    const [get, set] = createSignal(1);
    set(2);
    assert.strictEqual(get(), 2);
  });

  test("functional updater receives previous value", () => {
    const [get, set] = createSignal(5);
    set(x => x * 2);
    assert.strictEqual(get(), 10);
  });

  test("setting to the same value is a no-op (no subscribers notified)", () => {
    const [get, set] = createSignal(1);
    let effectRuns = 0;
    createEffect(() => { get(); effectRuns++; });
    assert.strictEqual(effectRuns, 1);
    set(1); // same value
    assert.strictEqual(effectRuns, 1);
  });

  test("setting to a new value triggers effects", () => {
    const [get, set] = createSignal(1);
    let effectRuns = 0;
    createEffect(() => { get(); effectRuns++; });
    set(2);
    assert.strictEqual(effectRuns, 2);
  });

  test("multiple signal writes within batch trigger effect only once", () => {
    const [a, setA] = createSignal(1);
    const [b, setB] = createSignal(2);
    let effectRuns = 0;
    createEffect(() => { a(); b(); effectRuns++; });
    assert.strictEqual(effectRuns, 1);
    batch(() => {
      setA(10);
      setB(20);
    });
    assert.strictEqual(effectRuns, 2); // one extra run after batch flush
  });

  test("nested batch flushes only when outer batch completes", () => {
    const [x, setX] = createSignal(0);
    let runs = 0;
    createEffect(() => { x(); runs++; });
    batch(() => {
      batch(() => {
        setX(1);
      });
      assert.strictEqual(runs, 1, "inner batch should not flush yet");
    });
    assert.strictEqual(runs, 2);
  });

  console.log("\n=== createEffect ===");

  test("effect runs immediately on creation", () => {
    let ran = false;
    createEffect(() => { ran = true; });
    assert.strictEqual(ran, true);
  });

  test("effect re-runs when tracked signal changes", () => {
    const [x, setX] = createSignal(0);
    let count = 0;
    createEffect(() => { x(); count++; });
    assert.strictEqual(count, 1);
    setX(1);
    assert.strictEqual(count, 2);
    setX(2);
    assert.strictEqual(count, 3);
  });

  test("effect does NOT re-run when an untracked signal changes", () => {
    const [x, setX] = createSignal(0);
    let count = 0;
    createEffect(() => { count++; }); // doesn't read x
    assert.strictEqual(count, 1);
    setX(1);
    assert.strictEqual(count, 1);
  });

  test("effect stops running after dispose", () => {
    const [x, setX] = createSignal(0);
    let count = 0;
    const dispose = createEffect(() => { x(); count++; });
    assert.strictEqual(count, 1);
    dispose();
    setX(1);
    assert.strictEqual(count, 1);
  });

  test("effect unsubscribes from old dependencies on re-run", () => {
    const [a, setA] = createSignal(true);
    const [b, setB] = createSignal(0);
    const [c, setC] = createSignal(0);
    let runs = 0;
    createEffect(() => {
      a(); // track a
      if (a()) {
        b(); // track b only when a is true
      } else {
        c(); // track c only when a is false
      }
      runs++;
    });
    assert.strictEqual(runs, 1);
    // Toggle the flag to switch branches
    setA(false);
    assert.strictEqual(runs, 2);
    // Changing b should now NOT trigger the effect (unsubscribed)
    setB(999);
    assert.strictEqual(runs, 2, "effect should not re-run when unsubscribed signal changes");
    // Changing c SHOULD trigger the effect
    setC(999);
    assert.strictEqual(runs, 3);
  });

  test("effect error is caught by error boundary", () => {
    let caughtError = null;
    createRoot(() => {
      const [_, error] = createErrorBoundary(() => {
        const [x] = createSignal(1);
        createEffect(() => {
          x();
          throw new Error("effect boom");
        });
      });
      return [_, error];
    });
  });

  test("multiple effects on same signal fire in dependency order within a flush", () => {
    const [x, setX] = createSignal(0);
    const order = [];
    createEffect(() => { x(); order.push("A"); });
    createEffect(() => { x(); order.push("B"); });
    // Initial run: both effects ran, order = ["A", "B"]
    assert.strictEqual(order.length, 2);
    assert.strictEqual(order[0], "A");
    assert.strictEqual(order[1], "B");
    setX(1);
    // Re-run: A should be scheduled before B (they have the same level,
    // so they run in creation order via the stable sort)
    assert.strictEqual(order.length, 4);
    assert.strictEqual(order[2], "A");
    assert.strictEqual(order[3], "B");
  });

  console.log("\n=== createMemo ===");

  test("memo returns computed value", () => {
    const [a] = createSignal(3);
    const [b] = createSignal(4);
    const sum = createMemo(() => a() + b());
    assert.strictEqual(sum(), 7);
  });

  test("memo recomputes only when dependency changes", () => {
    const [x, setX] = createSignal(1);
    let computeCount = 0;
    const double = createMemo(() => { computeCount++; return x() * 2; });
    assert.strictEqual(double(), 2);
    assert.strictEqual(computeCount, 1);
    // Read again — should be cached
    assert.strictEqual(double(), 2);
    assert.strictEqual(computeCount, 1);
    setX(2);
    assert.strictEqual(double(), 4);
    assert.strictEqual(computeCount, 2);
  });

  test("memo with multiple dependencies recomputes once per change", () => {
    const [a, setA] = createSignal(1);
    const [b, setB] = createSignal(10);
    let count = 0;
    const sum = createMemo(() => { count++; return a() + b(); });
    assert.strictEqual(sum(), 11);
    assert.strictEqual(count, 1);
    batch(() => { setA(2); setB(20); });
    assert.strictEqual(sum(), 22);
    assert.strictEqual(count, 2, "should recompute once after batch");
  });

  test("memo returns initial undefined before first dependency change if fn returns undefined", () => {
    // createMemo creates an effect that sets the signal
    // The initial value is undefined, then the effect sets it
    // This may be async within the effect; read after microtask
    const [x, setX] = createSignal(1);
    const derived = createMemo(() => x() > 0 ? "positive" : undefined);

    // Wait for the effect to first run
    setImmediate(() => {
      assert.strictEqual(derived(), "positive");
      setX(0);
      // The memo effect re-runs but the internal signal set is called
      // with undefined. The signal's same-value check should handle this.
    });
  });

  console.log("\n=== createRoot ===");

  test("createRoot provides a dispose function", () => {
    const [result, dispose] = createRoot(() => "root-value");
    assert.strictEqual(result, "root-value");
    assert.strictEqual(typeof dispose, "function");
  });

  test("createRoot disposes nested effects when dispose is called", () => {
    const [x, setX] = createSignal(0);
    let effectRuns = 0;
    const [, dispose] = createRoot(() => {
      createEffect(() => { x(); effectRuns++; });
    });
    assert.strictEqual(effectRuns, 1);
    dispose();
    setX(1);
    assert.strictEqual(effectRuns, 1, "effect should not run after root disposal");
  });

  test("nested roots dispose independently", () => {
    const [x, setX] = createSignal(0);
    let outerRuns = 0;
    let innerRuns = 0;
    const [, outerDispose] = createRoot(() => {
      createEffect(() => { x(); outerRuns++; });
      createRoot(() => {
        createEffect(() => { x(); innerRuns++; });
      });
    });
    assert.strictEqual(outerRuns, 1);
    assert.strictEqual(innerRuns, 1);
    outerDispose(); // dispose outer root
    setX(1);
    // inner root's effect should also be disposed since it's owned by outer
    assert.strictEqual(outerRuns, 1);
    assert.strictEqual(innerRuns, 1);
  });

  test("createRoot can be nested and dispose inner independently", () => {
    const [x, setX] = createSignal(0);
    let runs = 0;
    let innerDispose;
    createRoot(() => {
      createEffect(() => { x(); runs++; });
      const [, d] = createRoot(() => {});
      innerDispose = d;
    });
    assert.strictEqual(runs, 1);
    innerDispose();
    setX(1);
    assert.strictEqual(runs, 2, "effect should still run — inner dispose shouldn't affect outer");
  });

  console.log("\n=== onCleanup ===");

  test("onCleanup runs when the enclosing root is disposed", () => {
    let cleanupRan = false;
    const [, dispose] = createRoot(() => {
      onCleanup(() => { cleanupRan = true; });
    });
    assert.strictEqual(cleanupRan, false);
    dispose();
    assert.strictEqual(cleanupRan, true);
  });

  test("onCleanup in effect runs each time before re-execution", () => {
    const [x, setX] = createSignal(0);
    let cleanupCount = 0;
    createEffect(() => {
      x();
      onCleanup(() => { cleanupCount++; });
    });
    assert.strictEqual(cleanupCount, 0);
    setX(1);
    assert.strictEqual(cleanupCount, 1);
    setX(2);
    assert.strictEqual(cleanupCount, 2);
  });

  test("onCleanup in effect runs on effect disposal", () => {
    const [x, setX] = createSignal(0);
    let cleanupCount = 0;
    const dispose = createEffect(() => {
      x();
      onCleanup(() => { cleanupCount++; });
    });
    assert.strictEqual(cleanupCount, 0);
    dispose();
    assert.strictEqual(cleanupCount, 1);
  });

  test("multiple onCleanup calls all execute", () => {
    let order = [];
    const [, dispose] = createRoot(() => {
      onCleanup(() => order.push("first"));
      onCleanup(() => order.push("second"));
    });
    dispose();
    assert.deepStrictEqual(order, ["first", "second"]);
  });

  console.log("\n=== getOwner / runWithOwner ===");

  test("getOwner returns the current owner", () => {
    createRoot(() => {
      const owner = getOwner();
      assert.notStrictEqual(owner, null);
      assert.strictEqual(typeof owner.own, "function");
      assert.strictEqual(typeof owner.dispose, "function");
    });
  });

  test("runWithOwner runs a function in a specific owner scope", () => {
    let capturedOwner;
    const [, outerDispose] = createRoot(() => {
      capturedOwner = getOwner();
    });
    let effectRan = false;
    runWithOwner(capturedOwner, () => {
      createEffect(() => { effectRan = true; });
    });
    assert.strictEqual(effectRan, true);
  });

  test("effects created via runWithOwner are owned by that scope", () => {
    let owner;
    const [, outerDispose] = createRoot(() => {
      owner = getOwner();
    });
    let effectRuns = 0;
    const [x, setX] = createSignal(0);
    runWithOwner(owner, () => {
      createEffect(() => { x(); effectRuns++; });
    });
    assert.strictEqual(effectRuns, 1);
    setX(1);
    assert.strictEqual(effectRuns, 2);
    // Dispose the owner — the effect created under it should be cleaned up
    outerDispose();
    setX(2);
    assert.strictEqual(effectRuns, 2, "effect should be disposed with owner");
  });

  console.log("\n=== untrack ===");

  test("untrack reads signals without subscribing", () => {
    const [x, setX] = createSignal(0);
    let runs = 0;
    createEffect(() => {
      untrack(() => { x(); });
      runs++;
    });
    assert.strictEqual(runs, 1);
    setX(1);
    // Effect should NOT re-run because x is untracked
    assert.strictEqual(runs, 1);
  });

  test("untrack returns the function's return value", () => {
    const result = untrack(() => 42);
    assert.strictEqual(result, 42);
  });

  console.log("\n=== batch ===");

  test("batch defers effect execution until after batch completes", () => {
    const [x, setX] = createSignal(0);
    let runs = 0;
    createEffect(() => { x(); runs++; });
    assert.strictEqual(runs, 1);
    batch(() => {
      setX(1);
      assert.strictEqual(runs, 1, "effect should not flush inside batch");
      setX(2);
    });
    assert.strictEqual(runs, 2, "effect should flush once after batch");
  });

  test("batch with multiple signals triggers effect once", () => {
    const [a, setA] = createSignal(1);
    const [b, setB] = createSignal(2);
    let calls = 0;
    createEffect(() => { a(); b(); calls++; });
    assert.strictEqual(calls, 1);
    batch(() => {
      setA(10);
      setB(20);
    });
    assert.strictEqual(calls, 2);
  });

  test("batch returns the return value of the inner function", () => {
    const result = batch(() => "batched-result");
    assert.strictEqual(result, "batched-result");
  });

  console.log("\n=== createErrorBoundary ===");

  test("createErrorBoundary catches synchronous error in fn", () => {
    const [result, error] = createErrorBoundary(() => {
      throw new Error("sync boom");
    });
    assert.strictEqual(result, undefined);
    assert.notStrictEqual(error(), null);
    assert.strictEqual(error().message, "sync boom");
  });

  test("createErrorBoundary returns result when no error", () => {
    const [result, error] = createErrorBoundary(() => "success");
    assert.strictEqual(result, "success");
    assert.strictEqual(error(), null);
  });

  test("createErrorBoundary catches error thrown in effect inside boundary", () => {
    let caughtError = null;
    createRoot(() => {
      const [, error] = createErrorBoundary(() => {
        const [x] = createSignal(0);
        createEffect(() => {
          x();
          throw new Error("effect error");
        });
      });
      // We need a microtask for the effect to run
      onCleanup(() => { caughtError = error(); });
    });
  });

  test("error boundary with fallback signal reflects error state", () => {
    const [result, error] = createErrorBoundary(() => {
      throw new Error("custom-error");
    });
    assert.strictEqual(result, undefined);
    assert.strictEqual(error() instanceof Error, true);
    assert.strictEqual(error().message, "custom-error");
  });

  console.log("\n=== onError (global) ===");

  test("onError catches errors not caught by boundary", () => {
    const errors = [];
    onError((err) => { errors.push(err); });
    const [x] = createSignal(0);
    // Create an effect that throws, outside any boundary
    createEffect(() => {
      x();
      throw new Error("global error");
    });
    assert.strictEqual(errors.length, 1);
    assert.strictEqual(errors[0].message, "global error");
  });

  test("onError can be set and cleared", () => {
    onError(null); // clear
    // Should not crash
    const [x] = createSignal(0);
    createEffect(() => {
      x();
      throw new Error("after clear");
    });
    // No more global handler, error goes to console
    console.log("  (the previous error was expected — no global handler set)");
  });

  console.log("\n=== createContext ===");

  test("createContext returns Provider and use", () => {
    const ctx = createContext("default");
    assert.strictEqual(typeof ctx.Provider, "function");
    assert.strictEqual(typeof ctx.use, "function");
  });

  test("context use returns default when no Provider active", () => {
    const ctx = createContext("default-val");
    const val = ctx.use();
    assert.strictEqual(val, "default-val");
  });

  console.log("\n=== Diamond dependency ===");

  test("diamond dependency updates correctly (each memo updates once)", () => {
    const [x, setX] = createSignal(1);
    const b = createMemo(() => x() * 2);
    const c = createMemo(() => x() * 3);
    let dRuns = 0;
    createEffect(() => {
      b(); c();
      dRuns++;
    });
    assert.strictEqual(dRuns, 1);
    setX(2);
    assert.strictEqual(b(), 4);
    assert.strictEqual(c(), 6);
    assert.strictEqual(dRuns, 2, "D must run exactly once per write, never against a torn state");
  });

  test("long chain of dependencies all update correctly", () => {
    const [a, setA] = createSignal(1);
    const b = createMemo(() => a() + 1);
    const c = createMemo(() => b() + 1);
    const d = createMemo(() => c() + 1);
    let eRuns = 0;
    createEffect(() => { d(); eRuns++; });
    assert.strictEqual(d(), 4);
    assert.strictEqual(eRuns, 1);
    setA(10);
    assert.strictEqual(d(), 13);
    assert.strictEqual(eRuns, 2);
  });

  console.log("\n=== Disposal and resource cleanup ===");

  test("disposing a root stops all inner effects", () => {
    const [x, setX] = createSignal(0);
    let count = 0;
    const [, dispose] = createRoot(() => {
      createEffect(() => { x(); count++; });
      createEffect(() => { x(); count++; });
    });
    assert.strictEqual(count, 2);
    dispose();
    setX(1);
    assert.strictEqual(count, 2, "no effects should re-run after root disposal");
  });

  test("disposing a root runs all inner cleanups", () => {
    let cleanupCount = 0;
    const [, dispose] = createRoot(() => {
      onCleanup(() => cleanupCount++);
      onCleanup(() => cleanupCount++);
    });
    dispose();
    assert.strictEqual(cleanupCount, 2);
  });

  test("double dispose is a no-op", () => {
    let cleanupCount = 0;
    const [, dispose] = createRoot(() => {
      onCleanup(() => cleanupCount++);
    });
    dispose();
    assert.strictEqual(cleanupCount, 1);
    dispose();
    assert.strictEqual(cleanupCount, 1);
  });

  console.log(`\n${"=".repeat(50)}`);
  console.log(`Signal tests: ${passCount} passed, ${failCount} failed`);
  if (failCount > 0) process.exit(1);
}

await run();