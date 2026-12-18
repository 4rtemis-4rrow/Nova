// Windowed rendering for very long lists: only the rows near the viewport
// exist in the DOM, so 100,000 rows cost the same as 20.
//
//   VirtualList({
//     each: () => rows(), itemHeight: 36, height: 400,
//     children: (row, index) => Row({ children: [Text({ text: () => `${index() + 1}. ${row.name}` })] }),
//   })
//
// Rows have a fixed height (`itemHeight`). `height` is the viewport height in
// px, or any CSS size (e.g. "100%"), in which case it is measured.

import { createVNode } from "./vnode.js";
import { createSignal, createMemo } from "./signal.js";
import { onMount, listen } from "./dom-renderer.js";
import { For } from "./control-flow.js";

export function VirtualList({ each, itemHeight, height = 400, overscan = 3, key, children, controller, style, ...rest } = {}) {
  if (!itemHeight || itemHeight <= 0) throw new Error("Nova VirtualList: `itemHeight` (a positive number of px) is required");
  const read = typeof each === "function" ? each : () => each;
  const [scrollTop, setScrollTop] = createSignal(0);
  const [measured, setMeasured] = createSignal(typeof height === "number" ? height : 400);
  const viewport = typeof height === "number" ? () => height : measured;
  let el = null;

  const items = createMemo(() => read() || [], undefined, { equals: false });
  const total = () => items().length;
  const start = createMemo(() => Math.max(0, Math.floor(scrollTop() / itemHeight) - overscan));
  const end = createMemo(() => Math.min(total(), Math.ceil((scrollTop() + viewport()) / itemHeight) + overscan));
  const slice = createMemo(() => items().slice(start(), end()), undefined, { equals: false });

  if (controller) {
    controller.scrollToIndex = (i) => {
      const top = Math.max(0, Math.min(i, total() - 1)) * itemHeight;
      if (el) el.scrollTop = top;
      setScrollTop(top);
    };
    controller.scrollTop = scrollTop;
    controller.range = () => [start(), end()];
  }

  return createVNode("Container", {
    ...rest,
    role: "list",
    style: [{ height, overflow: "auto", position: "relative" }, style],
    ref: (node) => {
      el = node;
      onMount(() => {
        if (typeof height !== "number" && el.clientHeight) setMeasured(el.clientHeight);
        if (typeof ResizeObserver !== "undefined" && typeof height !== "number") {
          const ro = new ResizeObserver(() => el.clientHeight && setMeasured(el.clientHeight));
          ro.observe(el);
          return () => ro.disconnect();
        }
      });
      if (typeof rest.ref === "function") rest.ref(node);
    },
    onScroll: () => { if (el) setScrollTop(el.scrollTop); },
    children: createVNode("Container", {
      style: { height: () => total() * itemHeight, position: "relative" },
      children: For({
        each: slice,
        key: key ? (item, i) => key(item, start() + i) : undefined,
        children: (item, _i, rel) => {
          const index = () => start() + rel();
          return createVNode("Container", {
            role: "listitem",
            "aria-posinset": () => index() + 1,
            "aria-setsize": total,
            style: { position: "absolute", left: 0, right: 0, height: itemHeight, top: () => index() * itemHeight },
            children: children(item, index),
          });
        },
      }),
    }),
  });
}
