import {
  render, createSignal, createEffect, createMemo, createRoot, onCleanup, batch, untrack,
  Center, Column, Row, Text, Button, Input, Card, Divider, Checkbox,
  Show, For, Fragment, Badge, ScrollView, Grid, Wrap, Slider, Progress,
  Dialog, Navbar, Sidebar, Switch, Radio, Select, Textarea, Tabs, Image,
  Icon, Avatar, Menu, Drawer, Spacer, Stack, Container,
  Portal, Modal, Tooltip,
} from "../src/index.js";

// ─────────── Reactive Style Demo ───────────

function ReactiveStyleDemo() {
  const [hue, setHue] = createSignal(200);
  const [size, setSize] = createSignal(24);
  const [opacity, setOpacity] = createSignal(1);
  const [rounded, setRounded] = createSignal(true);

  const bgColor = createMemo(() => `hsl(${hue()}, 70%, 50%)`);

  return Card({
    style: { padding: 20, radius: 12, background: "#1c1c22", width: 340 },
    children: [
      Column({ gap: 14, children: [
        Text({ text: "🎨 Reactive Styles", style: { size: 18, weight: "bold", color: "#fff" } }),
        Text({ text: () => `Hue: ${hue()}°`, style: { size: 13, color: "#aaa" } }),
        Slider({
          min: 0, max: 360, value: hue,
          style: { width: "100%" },
          onInput(v) { setHue(Number(v)); },
        }),
        Row({ gap: 12, alignItems: "center", children: [
          Text({ text: "Size", style: { size: 13, color: "#888" } }),
          Slider({
            min: 12, max: 48, value: size,
            style: { flex: 1 },
            onInput(v) { setSize(Number(v)); },
          }),
          Text({ text: () => `${size()}px`, style: { size: 12, color: "#aaa" } }),
        ]}),
        Row({ gap: 12, alignItems: "center", children: [
          Text({ text: "Opacity", style: { size: 13, color: "#888" } }),
          Slider({
            min: 0.1, max: 1, step: 0.05, value: opacity,
            style: { flex: 1 },
            onInput(v) { setOpacity(Number(v)); },
          }),
        ]}),
        Row({ gap: 10, alignItems: "center", children: [
          Text({ text: "Rounded", style: { size: 13, color: "#888" } }),
          Switch({
            checked: rounded,
            onChange() { setRounded((v) => !v); },
          }),
        ]}),
        Divider(),
        // Live preview with reactive style binding
        Container({
          style: {
            width: "100%", padding: 24,
            background: () => bgColor(),
            radius: () => rounded() ? 16 : 0,
            opacity: () => opacity(),
          },
          children: [
            Text({
              text: () => `Preview — ${size()}px`,
              style: { color: "#fff", size: () => size(), weight: "bold", align: "center" },
            }),
          ],
        }),
      ]}),
    ],
  });
}

// ─────────── Temperature Converter ───────────

function TemperatureConverter() {
  const [celsius, setCelsius] = createSignal(0);
  const [fahrenheit, setFahrenheit] = createSignal(32);

  function updateFromC(c) {
    const cVal = parseFloat(c) || 0;
    batch(() => {
      setCelsius(cVal);
      setFahrenheit(Math.round((cVal * 9/5 + 32) * 10) / 10);
    });
  }

  function updateFromF(f) {
    const fVal = parseFloat(f) || 0;
    batch(() => {
      setFahrenheit(fVal);
      setCelsius(Math.round(((fVal - 32) * 5/9) * 10) / 10);
    });
  }

  const isBoiling = createMemo(() => celsius() >= 100);
  const isFreezing = createMemo(() => celsius() <= 0);

  return Card({
    style: { padding: 20, radius: 12, background: "#1c1c22", width: 340 },
    children: [
      Column({ gap: 14, children: [
        Text({ text: "🌡️ Temperature Converter", style: { size: 18, weight: "bold", color: "#fff" } }),
        Row({ gap: 10, alignItems: "center", children: [
          Input({
            type: "number", value: celsius, onInput: updateFromC,
            style: { flex: 1, padding: 10, radius: 8, background: "#2a2a32", color: "#fff" },
          }),
          Text({ text: "°C", style: { size: 16, color: "#888" } }),
        ]}),
        Row({ gap: 10, alignItems: "center", children: [
          Input({
            type: "number", value: fahrenheit, onInput: updateFromF,
            style: { flex: 1, padding: 10, radius: 8, background: "#2a2a32", color: "#fff" },
          }),
          Text({ text: "°F", style: { size: 16, color: "#888" } }),
        ]}),
        // Reactive conditional rendering with Show
        Show({
          when: isBoiling,
          children: () => Badge({
            text: "💨 Boiling!", style: { background: "#e55", color: "#fff", radius: 6, padding: "4px 12px" },
          }),
        }),
        Show({
          when: isFreezing,
          children: () => Badge({
            text: "❄️ Freezing!", style: { background: "#55e", color: "#fff", radius: 6, padding: "4px 12px" },
          }),
        }),
        Show({
          when: () => !isBoiling() && !isFreezing(),
          children: () => Badge({
            text: "🌊 Liquid", style: { background: "#5a5", color: "#fff", radius: 6, padding: "4px 12px" },
          }),
        }),
      ]}),
    ],
  });
}

// ─────────── Timer with onCleanup ───────────

function TimerDemo() {
  const [seconds, setSeconds] = createSignal(0);
  const [running, setRunning] = createSignal(false);
  let intervalId = null;

  createEffect(() => {
    if (running()) {
      intervalId = setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
      // Cleanup when effect re-runs or component unmounts
      onCleanup(() => {
        if (intervalId) clearInterval(intervalId);
      });
    } else {
      if (intervalId) clearInterval(intervalId);
      intervalId = null;
    }
  });

  function reset() {
    setSeconds(0);
  }

  const formatted = createMemo(() => {
    const s = seconds();
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  });

  return Card({
    style: { padding: 20, radius: 12, background: "#1c1c22", width: 340 },
    children: [
      Column({ gap: 14, children: [
        Text({ text: "⏱️ Timer", style: { size: 18, weight: "bold", color: "#fff" } }),
        Text({
          text: () => formatted(),
          style: { size: 48, weight: "bold", color: "#0f0", align: "center", font: "monospace" },
        }),
        Row({ gap: 12, justify: "center", children: [
          Button({
            text: () => running() ? "⏸ Pause" : "▶ Start",
            style: { background: () => running() ? "#e67e22" : "#27ae60", color: "#fff", radius: 8, padding: "10px 20px" },
            onClick() { setRunning((v) => !v); },
          }),
          Button({
            text: "↺ Reset",
            style: { background: "#555", color: "#fff", radius: 8, padding: "10px 20px" },
            onClick: reset,
          }),
        ]}),
        Progress({
          value: () => (seconds() % 60) * (100/60),
          style: { width: "100%", height: 8, radius: 4, background: "#333", color: "#0f0" },
        }),
      ]}),
    ],
  });
}

// ─────────── Form Demo ───────────

function FormDemo() {
  const [name, setName] = createSignal("");
  const [email, setEmail] = createSignal("");
  const [message, setMessage] = createSignal("");
  const [submitted, setSubmitted] = createSignal(false);
  const [touched, setTouched] = createSignal({ name: false, email: false });

  const nameValid = createMemo(() => name().trim().length >= 2);
  const emailValid = createMemo(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email()));
  const formValid = createMemo(() => nameValid() && emailValid());

  function handleSubmit() {
    if (!formValid()) return;
    setSubmitted(true);
  }

  function resetForm() {
    batch(() => {
      setName("");
      setEmail("");
      setMessage("");
      setSubmitted(false);
      setTouched({ name: false, email: false });
    });
  }

  return Card({
    style: { padding: 20, radius: 12, background: "#1c1c22", width: 380 },
    children: [
      Column({ gap: 12, children: [
        Text({ text: "📝 Form Validation Demo", style: { size: 18, weight: "bold", color: "#fff" } }),

        Show({
          when: submitted,
          children: () => Column({ gap: 12, children: [
            Card({ style: { padding: 16, radius: 8, background: "#2a5a2a" }, children: [
              Column({ gap: 8, children: [
                Text({ text: "✅ Form Submitted!", style: { size: 16, weight: "bold", color: "#5f5" } }),
                Text({ text: () => `Name: ${name()}`, style: { color: "#ccc" } }),
                Text({ text: () => `Email: ${email()}`, style: { color: "#ccc" } }),
                Text({ text: () => `Message: ${message() || "(none)"}`, style: { color: "#ccc" } }),
                Button({
                  text: "Submit Another",
                  style: { background: "#555", color: "#fff", radius: 8, padding: 8 },
                  onClick: resetForm,
                }),
              ]}),
            ]}),
          ]}),
          fallback: () => Column({ gap: 12, children: [
            // Name field with reactive validation
            Column({ gap: 4, children: [
              Input({
                placeholder: "Name (min 2 chars)",
                value: name,
                style: {
                  padding: 10, radius: 8, width: "100%",
                  background: "#2a2a32", color: "#fff",
                  border: () => touched().name && !nameValid() ? { width: 2, color: "#e55" } : { width: 1, color: "#444" },
                },
                onInput(v) { setName(v); setTouched((t) => ({ ...t, name: true })); },
              }),
              Show({
                when: () => touched().name && !nameValid(),
                children: () => Text({ text: "Name must be at least 2 characters", style: { size: 12, color: "#e55" } }),
              }),
            ]}),
            // Email field
            Column({ gap: 4, children: [
              Input({
                placeholder: "Email address",
                value: email,
                style: {
                  padding: 10, radius: 8, width: "100%",
                  background: "#2a2a32", color: "#fff",
                  border: () => touched().email && !emailValid() ? { width: 2, color: "#e55" } : { width: 1, color: "#444" },
                },
                onInput(v) { setEmail(v); setTouched((t) => ({ ...t, email: true })); },
              }),
              Show({
                when: () => touched().email && !emailValid(),
                children: () => Text({ text: "Please enter a valid email", style: { size: 12, color: "#e55" } }),
              }),
            ]}),
            // Textarea
            Textarea({
              placeholder: "Message (optional)",
              value: message,
              style: { padding: 10, radius: 8, width: "100%", background: "#2a2a32", color: "#fff", minHeight: 60 },
              onInput(v) { setMessage(v); },
            }),
            Button({
              text: "Submit",
              disabled: () => !formValid(),
              style: {
                background: () => formValid() ? "#2196F3" : "#444",
                color: () => formValid() ? "#fff" : "#777",
                radius: 8, padding: 12, width: "100%",
                cursor: () => formValid() ? "pointer" : "not-allowed",
              },
              onClick: handleSubmit,
            }),
          ]}),
        }),
      ]}),
    ],
  });
}

// ─────────── Accordion ───────────

function AccordionItem({ title, defaultOpen, children }) {
  const [open, setOpen] = createSignal(defaultOpen ?? false);

  return Column({ children: [
    Button({
      text: () => `${open() ? "▼" : "▶"} ${title}`,
      style: {
        width: "100%", textAlign: "left", padding: "10px 12px",
        background: "#2a2a32", color: "#ddd", radius: 8,
        border: open() ? { width: 1, color: "#555" } : undefined,
      },
      onClick() { setOpen((v) => !v); },
    }),
    Show({
      when: open,
      children: () => Card({
        style: { padding: 12, radius: 0, background: "#222", width: "100%" },
        children: [children],
      }),
    }),
  ]});
}

function AccordionDemo() {
  return Card({
    style: { padding: 20, radius: 12, background: "#1c1c22", width: 380 },
    children: [
      Column({ gap: 8, children: [
        Text({ text: "🔽 Accordion", style: { size: 18, weight: "bold", color: "#fff" } }),
        AccordionItem({ title: "What is Nova?", children:
          Text({ text: "Nova is a fine-grained reactive UI framework. Components run once, and only the specific DOM nodes that depend on changed state update — no virtual DOM diffing needed.", style: { color: "#aaa", size: 13 } }),
        }),
        AccordionItem({ title: "Key Features", defaultOpen: true, children:
          Column({ gap: 6, children: [
            Text({ text: "✅ Fine-grained reactivity with signals", style: { color: "#aaa", size: 13 } }),
            Text({ text: "✅ Keyed reconciliation via For/Show", style: { color: "#aaa", size: 13 } }),
            Text({ text: "✅ Built-in layout components (Column, Row, Grid, etc.)", style: { color: "#aaa", size: 13 } }),
            Text({ text: "✅ Reactive style bindings (function-valued props)", style: { color: "#aaa", size: 13 } }),
            Text({ text: "✅ Automatic cleanup via owner scopes", style: { color: "#aaa", size: 13 } }),
          ]}),
        }),
        AccordionItem({ title: "Signals & Effects", children:
          Column({ gap: 6, children: [
            Text({ text: "Signals are the core reactive primitive. createSignal returns a getter/setter pair. Effects automatically track dependencies and re-run when they change.", style: { color: "#aaa", size: 13 } }),
            Text({ text: "createMemo caches derived values. batch groups writes. untrack reads without subscribing.", style: { color: "#aaa", size: 13 } }),
          ]}),
        }),
        AccordionItem({ title: "Getting Started", children:
          Text({ text: "Install via npm: npm install nova-ui. Import the components you need, compose them with signals for state, and render with the render() function.", style: { color: "#aaa", size: 13 } }),
        }),
      ]}),
    ],
  });
}

// ─────────── Color Theme Picker ───────────

function ColorThemePicker() {
  const [theme, setTheme] = createSignal("dark");
  const [accent, setAccent] = createSignal("blue");
  const [notifications, setNotifications] = createSignal(true);
  const [fontSize, setFontSize] = createSignal("medium");

  const themeColors = () => {
    if (theme() === "dark") return { bg: "#1c1c22", fg: "#fff", card: "#2a2a32", muted: "#888" };
    return { bg: "#f5f5f5", fg: "#222", card: "#fff", muted: "#888" };
  };

  const accentColors = {
    blue: "#2196F3", green: "#4CAF50", purple: "#9C27B0", orange: "#FF9800", red: "#f44336",
  };

  return Card({
    style: {
      padding: 20, radius: 12, width: 340,
      background: () => themeColors().bg,
      color: () => themeColors().fg,
    },
    children: [
      Column({ gap: 14, children: [
        Text({ text: "🎨 Theme Picker", style: { size: 18, weight: "bold" } }),

        Row({ gap: 10, alignItems: "center", children: [
          Text({ text: "Theme:", style: { size: 13, color: () => themeColors().muted } }),
          Radio({ name: "theme", checked: () => theme() === "light", onChange() { setTheme("light"); } }),
          Text({ text: "Light", style: { size: 13 } }),
          Radio({ name: "theme", checked: () => theme() === "dark", onChange() { setTheme("dark"); } }),
          Text({ text: "Dark", style: { size: 13 } }),
        ]}),

        Row({ gap: 10, alignItems: "center", children: [
          Text({ text: "Accent:", style: { size: 13, color: () => themeColors().muted } }),
          Select({
            value: accent, onChange(v) { setAccent(v); },
            style: { padding: 6, radius: 6, background: () => themeColors().card, color: () => themeColors().fg },
            children: [
              { type: "__text__", props: { text: "Blue" }, children: [], key: "blue" },
              { type: "__text__", props: { text: "Green" }, children: [], key: "green" },
              { type: "__text__", props: { text: "Purple" }, children: [], key: "purple" },
              { type: "__text__", props: { text: "Orange" }, children: [], key: "orange" },
              { type: "__text__", props: { text: "Red" }, children: [], key: "red" },
            ].map((opt, i) => ({ ...opt, key: i })),
          }),
        ]}),

        Row({ gap: 10, alignItems: "center", children: [
          Text({ text: "Large Text:", style: { size: 13, color: () => themeColors().muted } }),
          Switch({
            checked: () => fontSize() === "large",
            onChange() { setFontSize((v) => v === "large" ? "medium" : "large"); },
          }),
        ]}),

        Row({ gap: 10, alignItems: "center", children: [
          Text({ text: "Notifications:", style: { size: 13, color: () => themeColors().muted } }),
          Switch({
            checked: notifications,
            onChange() { setNotifications((v) => !v); },
          }),
        ]}),

        Divider(),

        // Live preview using all the reactive theme values
        Card({
          style: {
            padding: 16, radius: 10,
            background: () => themeColors().card,
            border: { width: 2, color: () => accentColors[accent()] },
          },
          children: [
            Column({ gap: 8, children: [
              Text({
                text: () => `Theme Demo`,
                style: { size: () => fontSize() === "large" ? 22 : 16, weight: "bold", color: () => accentColors[accent()] },
              }),
              Text({
                text: () => `Current theme: ${theme()}, accent: ${accent()}`,
                style: { size: 13, color: () => themeColors().muted },
              }),
              Show({
                when: notifications,
                children: () => Badge({
                  text: "🔔 Notifications ON",
                  style: { background: () => accentColors[accent()], color: "#fff", radius: 6, padding: "3px 10px" },
                }),
                fallback: () => Badge({
                  text: "🔕 Notifications OFF",
                  style: { background: "#555", color: "#aaa", radius: 6, padding: "3px 10px" },
                }),
              }),
            ]}),
          ],
        }),
      ]}),
    ],
  });
}

// ─────────── Dashboard Stats ───────────

function DashboardStats() {
  const [stats, setStats] = createSignal([
    { label: "Users", value: 1247, change: "+12%", up: true },
    { label: "Revenue", value: 48200, change: "+8%", up: true, fmt: (v) => `$${(v / 1000).toFixed(1)}k` },
    { label: "Sessions", value: 8923, change: "-3%", up: false },
    { label: "Load Time", value: 142, change: "-18%", up: true, fmt: (v) => `${v}ms` },
  ]);

  return Row({
    gap: 12, style: { flexWrap: "wrap", justify: "center" },
    children: For({
      each: stats,
      key: (s) => s.label,
      children: (stat) => Card({
        style: { padding: 16, radius: 12, background: "#1c1c22", width: 150, minWidth: 150 },
        children: [
          Column({ gap: 8, children: [
            Text({ text: stat.label, style: { size: 12, color: "#888" } }),
            Text({
              text: stat.fmt ? stat.fmt(stat.value) : String(stat.value),
              style: { size: 28, weight: "bold", color: "#fff" },
            }),
            Row({ gap: 4, alignItems: "center", children: [
              Text({
                text: stat.change,
                style: { size: 13, color: stat.up ? "#4CAF50" : "#e55", weight: "bold" },
              }),
              Text({ text: stat.up ? "↑" : "↓", style: { size: 12, color: stat.up ? "#4CAF50" : "#e55" } }),
              Text({ text: "vs last month", style: { size: 11, color: "#666" } }),
            ]}),
          ]}),
        ],
      }),
    }),
  });
}

// ─────────── Live Search / Filter List ───────────

function LiveSearchList() {
  const items = [
    "Apple", "Banana", "Blueberry", "Cherry", "Date", "Elderberry",
    "Fig", "Grape", "Grapefruit", "Kiwi", "Lemon", "Lime",
    "Mango", "Orange", "Papaya", "Peach", "Pear", "Pineapple",
    "Plum", "Pomegranate", "Raspberry", "Strawberry", "Tangerine", "Watermelon",
  ];

  const [query, setQuery] = createSignal("");
  const [sortAsc, setSortAsc] = createSignal(true);

  const filtered = createMemo(() => {
    const q = query().toLowerCase();
    let result = q ? items.filter((i) => i.toLowerCase().includes(q)) : items;
    if (!sortAsc()) result = [...result].reverse();
    return result;
  });

  return Card({
    style: { padding: 20, radius: 12, background: "#1c1c22", width: 340 },
    children: [
      Column({ gap: 12, children: [
        Text({ text: "🔍 Live Search", style: { size: 18, weight: "bold", color: "#fff" } }),
        Row({ gap: 8, alignItems: "center", children: [
          Input({
            placeholder: "Search fruits...",
            value: query,
            style: { flex: 1, padding: 10, radius: 8, background: "#2a2a32", color: "#fff" },
            onInput(v) { setQuery(v); },
            onKeyDown(e) { if (e.key === "Escape") setQuery(""); },
          }),
          Button({
            text: () => sortAsc() ? "A→Z" : "Z→A",
            style: { background: "#555", color: "#fff", radius: 8, padding: "10px 12px" },
            onClick() { setSortAsc((v) => !v); },
          }),
        ]}),
        Text({
          text: () => `${filtered().length} of ${items.length} items`,
          style: { size: 12, color: "#888" },
        }),
        Divider(),
        ScrollView({
          style: { maxHeight: 240 },
          children: Show({
            when: () => filtered().length > 0,
            children: () => Column({
              gap: 4,
              children: For({
                each: filtered,
                key: (item) => item,
                children: (item, i) => Row({
                  gap: 10, alignItems: "center",
                  style: { padding: "6px 10px", background: i % 2 === 0 ? "#2a2a32" : "transparent", radius: 6 },
                  children: [
                    Text({ text: `${i + 1}.`, style: { size: 12, color: "#666", width: 28 } }),
                    Text({ text: item, style: { size: 14, color: "#eee" } }),
                    Badge({
                      text: item.length > 6 ? "long" : "short",
                      style: {
                        background: item.length > 6 ? "#5a5" : "#55a",
                        color: "#fff", radius: 4, padding: "2px 8px", size: 11,
                      },
                    }),
                  ],
                }),
              }),
            }),
            fallback: () => Center({
              style: { padding: 20 },
              children: [Text({ text: "No results found 🔍", style: { color: "#777" } })],
            }),
          }),
        }),
      ]}),
    ],
  });
}

// ─────────── Nested Interactive Demo ───────────

function InteractiveGrid() {
  const [cells, setCells] = createSignal(
    Array.from({ length: 5 }, (_, r) =>
      Array.from({ length: 5 }, (_, c) => ({ r, c, on: false, clicks: 0 }))
    )
  );

  function toggleCell(r, c) {
    setCells((prev) => prev.map((row, ri) =>
      ri === r
        ? row.map((cell, ci) =>
            ci === c ? { ...cell, on: !cell.on, clicks: cell.clicks + 1 } : cell
          )
        : row
    ));
  }

  function resetGrid() {
    setCells(Array.from({ length: 5 }, (_, r) =>
      Array.from({ length: 5 }, (_, c) => ({ r, c, on: false, clicks: 0 }))
    ));
  }

  const activeCount = createMemo(() =>
    cells().reduce((sum, row) => sum + row.filter((c) => c.on).length, 0)
  );

  return Card({
    style: { padding: 20, radius: 12, background: "#1c1c22", width: 340 },
    children: [
      Column({ gap: 12, children: [
        Text({ text: "🧩 Interactive Grid", style: { size: 18, weight: "bold", color: "#fff" } }),
        Row({ gap: 10, alignItems: "center", children: [
          Text({ text: () => `${activeCount()} cells active`, style: { size: 13, color: "#888" } }),
          Spacer(),
          Button({
            text: "↺ Reset",
            style: { background: "#555", color: "#fff", radius: 6, padding: "6px 12px" },
            onClick: resetGrid,
          }),
        ]}),
        Column({
          gap: 4, children: For({
            each: cells,
            key: (_, i) => i,
            children: (row, ri) => Row({
              gap: 4, justify: "center",
              children: For({
                each: () => row,
                key: (cell) => `${cell.r}-${cell.c}`,
                children: (cell) => Button({
                  text: () => cell.on ? "●" : "○",
                  style: {
                    width: 48, height: 48, radius: 8,
                    background: () => cell.on ? "#4CAF50" : "#333",
                    color: "#fff", size: 18,
                    cursor: "pointer",
                  },
                  onClick() { toggleCell(ri, cell.c); },
                }),
              }),
            }),
          }),
        }),
        Show({
          when: () => activeCount() === 25,
          children: () => Badge({
            text: "🎉 ALL CELLS ACTIVE!",
            style: { background: "#FF9800", color: "#fff", radius: 8, padding: "8px 16px", width: "100%", align: "center" },
          }),
        }),
      ]}),
    ],
  });
}

// ─────────── Tabs Demo ───────────

function DemoSection({ label, children }) {
  return Column({ gap: 8, children: [
    Text({ text: label, style: { size: 14, color: "#888", weight: "bold" } }),
    children,
  ]});
}

// ─────────── Portal Demo ───────────

function PortalDemo() {
  const [count, setCount] = createSignal(0);
  const [modalOpen, setModalOpen] = createSignal(false);
  const [portalCount, setPortalCount] = createSignal(0);
  let tooltipTrigger = null;

  const isEven = createMemo(() => count() % 2 === 0);
  const isPositive = createMemo(() => count() > 0);

  // Custom portal target — a floating panel in the top-right
  const portalPanel = document.createElement("div");
  portalPanel.id = "portal-panel";
  portalPanel.style.cssText = `
    position: fixed; top: 100px; right: 20px; width: 280px;
    padding: 20px; background: linear-gradient(135deg, #667eea, #764ba2);
    border-radius: 12px; color: white; font-family: sans-serif;
    box-shadow: 0 10px 30px rgba(0,0,0,0.3); z-index: 500;
  `;
  // Ensure the panel is in the DOM
  createEffect(() => {
    if (!document.body.contains(portalPanel)) {
      document.body.appendChild(portalPanel);
    }
  });

  return Column({ gap: 16, children: [
    // ── Portal: render reactive content into a different DOM node ──
    Card({
      style: { padding: 24, radius: 16, background: "#1c1c22", width: 340 },
      children: [
        Column({ gap: 14, children: [
          Text({ text: "🔮 Portal", style: { size: 18, weight: "bold", color: "#fff" } }),
          Text({ text: "Content below renders into a floating panel in the top-right corner via Portal.", style: { size: 13, color: "#888" } }),
          Row({ gap: 10, alignItems: "center", children: [
            Button({
              text: portalCount() === 0 ? "Show Portal" : `Portal count: ${portalCount()}`,
              style: { background: "#667eea", color: "#fff", radius: 8, padding: "10px 16px", flex: 1 },
              onClick() { setPortalCount((v) => v + 1); },
            }),
            Button({
              text: "Reset",
              style: { background: "#555", color: "#ddd", radius: 8, padding: "10px 12px" },
              onClick() { setPortalCount(0); },
            }),
          ]}),
          Portal({
            target: portalPanel,
            children: [
              Text({ text: "🔮 Portal Panel", style: { size: 16, weight: "bold", color: "#fff" } }),
              Text({ text: () => `Reactive count: ${portalCount()}`, style: { size: 13, color: "#ddd", margin: "8px 0" } }),
              Badge({
                text: () => portalCount() === 0 ? "No clicks yet" : `${portalCount()} clicks`,
                style: {
                  background: portalCount() > 5 ? "#4CAF50" : portalCount() > 0 ? "#FF9800" : "#555",
                  color: "#fff", radius: 6, padding: "4px 12px", size: 12,
                },
              }),
            ],
          }),
        ]}),
      ],
    }),

    // ── Modal: portal-based dialog ──
    Card({
      style: { padding: 24, radius: 16, background: "#1c1c22", width: 340 },
      children: [
        Column({ gap: 14, children: [
          Text({ text: "📋 Modal", style: { size: 18, weight: "bold", color: "#fff" } }),
          Text({ text: "Open a modal dialog that renders into document.body via Portal, escaping ancestor overflow/ z-index.", style: { size: 13, color: "#888" } }),
          Button({
            text: "Open Modal",
            style: { background: "#2196F3", color: "#fff", radius: 8, padding: "10px 16px" },
            onClick() { setModalOpen(true); },
          }),
          Modal({
            open: modalOpen,
            onClose: () => setModalOpen(false),
            title: "Nova Modal Demo",
            children: () => Column({ gap: 12, children: [
              Text({ text: "This modal is rendered via Portal into document.body.", style: { size: 14, color: "#333" } }),
              Text({ text: () => `Current portal count: ${portalCount()}`, style: { size: 13, color: "#666" } }),
              Row({ gap: 8, children: [
                Button({
                  text: "Increment from Modal",
                  style: { background: "#4CAF50", color: "#fff", radius: 6, padding: "8px 14px" },
                  onClick() { setPortalCount((v) => v + 1); },
                }),
                Button({
                  text: "Close",
                  style: { background: "#e55", color: "#fff", radius: 6, padding: "8px 14px" },
                  onClick() { setModalOpen(false); },
                }),
              ]}),
            ]}),
            footer: () => Row({ gap: 8, justify: "end", children: [
              Button({
                text: "Cancel",
                style: { background: "#555", color: "#fff", radius: 6, padding: "8px 16px" },
                onClick() { setModalOpen(false); },
              }),
              Button({
                text: "Confirm",
                style: { background: "#2196F3", color: "#fff", radius: 6, padding: "8px 16px" },
                onClick() { setModalOpen(false); setPortalCount((v) => v + 10); },
              }),
            ]}),
          }),
        ]}),
      ],
    }),

    // ── Tooltip: hover-triggered portal ──
    Card({
      style: { padding: 24, radius: 16, background: "#1c1c22", width: 340 },
      children: [
        Column({ gap: 14, children: [
          Text({ text: "💡 Tooltip", style: { size: 18, weight: "bold", color: "#fff" } }),
          Text({ text: "Hover the button below. The tooltip renders into document.body via Portal.", style: { size: 13, color: "#888" } }),
          Button({
            text: "Hover me",
            ref: (el) => { tooltipTrigger = el; },
            style: { background: "#FF9800", color: "#fff", radius: 8, padding: "10px 16px" },
          }),
          tooltipTrigger ? Tooltip({
            text: "I'm a Portal-based Tooltip!",
            trigger: tooltipTrigger,
            placement: "top",
            delay: 200,
          }) : null,
        ]}),
      ],
    }),
  ]});
}

// ─────────── Main App ───────────

const TABS = ["Dashboard", "Forms & Inputs", "Data & Lists", "Playground"];

function App() {
  const [activeTab, setActiveTab] = createSignal(0);
  const [sidebarOpen, setSidebarOpen] = createSignal(false);

  createEffect(() => {
    document.title = `Nova Demo — ${TABS[activeTab()]}`;
  });

  return Center({
    style: { width: "100vw", minHeight: "100vh", background: "#111" },
    children: [
      Column({
        style: { width: "100%", maxWidth: 1100, padding: 16 },
        children: [
          // ── Navbar ──
          Navbar({
            style: {
              width: "100%", padding: "12px 20px", radius: 12, margin: "0 0 16px 0",
              background: "#1a1a22", display: "flex", alignItems: "center",
            },
            children: [
              Row({
                gap: 12, style: { alignItems: "center", width: "100%" },
                children: [
                  Text({ text: "⚡ Nova UI", style: { size: 20, weight: "bold", color: "#4CAF50" } }),
                  Text({ text: "v1.0", style: { size: 12, color: "#666" } }),
                  Spacer(),
                  // Tab buttons
                  For({
                    each: () => TABS,
                    key: (t) => t,
                    children: (tab, i) => Button({
                      text: tab,
                      style: {
                        padding: "8px 16px", radius: 8,
                        background: () => activeTab() === i ? "#4CAF50" : "transparent",
                        color: () => activeTab() === i ? "#fff" : "#888",
                        weight: () => activeTab() === i ? "bold" : "normal",
                      },
                      onClick() { setActiveTab(i); },
                    }),
                  }),
                  Button({
                    text: () => sidebarOpen() ? "✕ Menu" : "☰ Menu",
                    style: { background: "#333", color: "#fff", radius: 8, padding: "8px 12px" },
                    onClick() { setSidebarOpen((v) => !v); },
                  }),
                ],
              }),
            ],
          }),

          // ── Sidebar Drawer ──
          Show({
            when: sidebarOpen,
            children: () => Sidebar({
              style: {
                position: "fixed", top: 0, left: 0, width: 240, height: "100vh",
                background: "#1a1a22", zIndex: 1000, padding: 20, overflow: "auto",
              },
              children: [
                Column({ gap: 12, children: [
                  Row({ gap: 10, alignItems: "center", children: [
                    Text({ text: "📋 Menu", style: { size: 18, weight: "bold", color: "#fff" } }),
                    Spacer(),
                    Button({
                      text: "✕", style: { background: "transparent", color: "#e55", padding: 4 },
                      onClick() { setSidebarOpen(false); },
                    }),
                  ]}),
                  Divider(),
                  ...["Dashboard", "Forms & Inputs", "Data & Lists", "Playground"].map((name, i) =>
                    Button({
                      text: name,
                      style: {
                        width: "100%", textAlign: "left", padding: "10px 14px", radius: 8,
                        background: () => activeTab() === i ? "#4CAF50" : "transparent",
                        color: () => activeTab() === i ? "#fff" : "#aaa",
                      },
                      onClick() { setActiveTab(i); setSidebarOpen(false); },
                    })
                  ),
                  Divider(),
                  Text({ text: "Built with Nova ❤️", style: { size: 12, color: "#555" } }),
                ]}),
              ],
            }),
          }),

          // ── Tab Content ──
          Show({
            when: () => activeTab() === 0,
            children: () => Column({ gap: 16, children: [
              // Dashboard row
              DashboardStats(),
              Wrap({
                gap: 16, style: { justify: "center" },
                children: [
                  ReactiveStyleDemo(),
                  TimerDemo(),
                  ColorThemePicker(),
                ],
              }),
            ]}),
          }),

          Show({
            when: () => activeTab() === 1,
            children: () => Wrap({
              gap: 16, style: { justify: "center" },
              children: [
                // Counter (existing demo style)
                Card({
                  style: { padding: 24, radius: 16, background: "#1c1c22", width: 320 },
                  children: [
                    Column({ gap: 16, children: [
                      Text({ text: "🔢 Counter", style: { size: 18, weight: "bold", color: "#fff" } }),
                      (() => {
                        const [count, setCount] = createSignal(0);
                        return Column({ gap: 14, children: [
                          Text({
                            text: () => `Count: ${count()}`,
                            style: { size: 28, weight: "bold", color: "#fff" },
                          }),
                          Row({
                            gap: 12, children: [
                              Button({
                                text: "−5",
                                style: { background: "#e55", color: "#fff", radius: 8, padding: 12, width: 48 },
                                onClick() { setCount((c) => c - 5); },
                              }),
                              Button({
                                text: "−",
                                style: { background: "#555", color: "#fff", radius: 8, padding: 12, width: 48 },
                                onClick() { setCount((c) => c - 1); },
                              }),
                              Button({
                                text: "Increment",
                                style: { background: "#4CAF50", color: "white", radius: 8, padding: 12, flex: 1 },
                                onClick() { setCount((c) => c + 1); },
                              }),
                              Button({
                                text: "+5",
                                style: { background: "#2196F3", color: "#fff", radius: 8, padding: 12, width: 48 },
                                onClick() { setCount((c) => c + 5); },
                              }),
                            ],
                          }),
                          Row({ gap: 8, children: [
                            Button({
                              text: "↺ Reset",
                              style: { background: "#333", color: "#ddd", radius: 8, padding: "8px 16px" },
                              onClick() { setCount(0); },
                            }),
                            Button({
                              text: "Double",
                              style: { background: "#9C27B0", color: "#fff", radius: 8, padding: "8px 16px" },
                              onClick() { setCount((c) => c * 2); },
                            }),
                          ]}),
                          // Reactive status badges
                          Row({ gap: 6, children: [
                            Show({ when: () => count() > 0, children: () => Badge({ text: "Positive", style: { background: "#4CAF50", color: "#fff", radius: 4, padding: "2px 8px", size: 11 } }) }),
                            Show({ when: () => count() < 0, children: () => Badge({ text: "Negative", style: { background: "#e55", color: "#fff", radius: 4, padding: "2px 8px", size: 11 } }) }),
                            Show({ when: () => count() === 0, children: () => Badge({ text: "Zero", style: { background: "#FF9800", color: "#fff", radius: 4, padding: "2px 8px", size: 11 } }) }),
                            Show({ when: () => count() % 2 === 0 && count() !== 0, children: () => Badge({ text: "Even", style: { background: "#2196F3", color: "#fff", radius: 4, padding: "2px 8px", size: 11 } }) }),
                            Show({ when: () => count() % 2 !== 0, children: () => Badge({ text: "Odd", style: { background: "#9C27B0", color: "#fff", radius: 4, padding: "2px 8px", size: 11 } }) }),
                          ]}),
                        ]});
                      })(),
                    ]}),
                  ],
                }),

                FormDemo(),
                TemperatureConverter(),
              ]}),
          }),

          Show({
            when: () => activeTab() === 2,
            children: () => Column({ gap: 16, children: [
              // Todo list — full featured
              (() => {
                const [todos, setTodos] = createSignal([
                  { id: 1, text: "Design the API", done: true },
                  { id: 2, text: "Build the renderer", done: true },
                  { id: 3, text: "Ship the demo", done: false },
                  { id: 4, text: "Write documentation", done: false },
                  { id: 5, text: "Add unit tests", done: false },
                ]);
                const [draft, setDraft] = createSignal("");
                const [filter, setFilter] = createSignal("all");

                createEffect(() => {
                  document.title = `Nova Demo — ${todos().filter((t) => !t.done).length} left`;
                });

                function addTodo() {
                  const text = draft().trim();
                  if (!text) return;
                  setTodos((prev) => [...prev, { id: Date.now(), text, done: false }]);
                  setDraft("");
                }

                const filteredTodos = createMemo(() => {
                  const f = filter();
                  const all = todos();
                  if (f === "active") return all.filter((t) => !t.done);
                  if (f === "done") return all.filter((t) => t.done);
                  return all;
                });

                function TodoItem({ todo, onToggle, onRemove }) {
                  return Row({
                    gap: 10,
                    style: { padding: 8, alignItems: "center" },
                    children: [
                      Checkbox({
                        checked: todo.done,
                        onChange() { onToggle(todo.id); },
                      }),
                      Text({
                        text: todo.text,
                        style: { color: todo.done ? "#555" : "#eee", flex: 1, size: 14 },
                      }),
                      Badge({
                        text: todo.done ? "done" : "pending",
                        style: {
                          background: todo.done ? "#2a5a2a" : "#5a352a",
                          color: todo.done ? "#5f5" : "#fa5",
                          radius: 4, padding: "2px 8px", size: 11,
                        },
                      }),
                      Button({
                        text: "✕",
                        style: { background: "transparent", color: "#e55", padding: 4, width: 28 },
                        onClick() { onRemove(todo.id); },
                      }),
                    ],
                  });
                }

                return Card({
                  style: { padding: 24, radius: 16, background: "#1c1c22", width: 420 },
                  children: [
                    Column({
                      gap: 12, children: [
                        Text({ text: "📋 Todo App", style: { size: 22, weight: "bold", color: "#fff" } }),
                        Row({ gap: 8, children: [
                          Input({
                            placeholder: "What needs doing?",
                            value: draft,
                            style: { flex: 1, padding: 10, radius: 8, background: "#2a2a32", color: "#fff" },
                            onInput(value) { setDraft(value); },
                            onKeyDown(e) { if (e.key === "Enter") addTodo(); },
                          }),
                          Button({
                            text: "Add",
                            style: { background: "#2196F3", color: "white", radius: 8, padding: "10px 16px" },
                            onClick: addTodo,
                          }),
                        ]}),
                        // Filter buttons
                        Row({ gap: 6, children: [
                          ["all", "active", "done"].map((f) =>
                            Button({
                              text: f.charAt(0).toUpperCase() + f.slice(1),
                              style: {
                                padding: "4px 12px", radius: 6,
                                background: () => filter() === f ? "#4CAF50" : "#333",
                                color: () => filter() === f ? "#fff" : "#aaa",
                                size: 12,
                              },
                              onClick() { setFilter(f); },
                            })
                          ),
                          Spacer(),
                          Text({
                            text: () => `${todos().filter((t) => !t.done).length} left`,
                            style: { size: 12, color: "#888" },
                          }),
                        ]}),
                        Divider(),
                        Show({
                          when: () => filteredTodos().length > 0,
                          children: () =>
                            Column({
                              children: For({
                                each: filteredTodos,
                                key: (todo) => todo.id,
                                children: (todo) =>
                                  TodoItem({
                                    todo,
                                    onToggle(id) {
                                      setTodos((prev) =>
                                        prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t))
                                      );
                                    },
                                    onRemove(id) {
                                      setTodos((prev) => prev.filter((t) => t.id !== id));
                                    },
                                  }),
                              }),
                            }),
                          fallback: () => Center({
                            style: { padding: 20 },
                            children: [Text({ text: "Nothing to do 🎉", style: { color: "#777" } })],
                          }),
                        }),
                      ],
                    }),
                  ],
                });
              })(),

              Wrap({
                gap: 16, style: { justify: "center" },
                children: [
                  LiveSearchList(),
                  AccordionDemo(),
                ],
              }),
            ]}),
          }),

          Show({
            when: () => activeTab() === 3,
            children: () => Column({ gap: 16, children: [
              PortalDemo(),
              Wrap({
                gap: 16, style: { justify: "center" },
                children: [
                  InteractiveGrid(),
                  // Todo item as styled card demo
                  Card({
                    style: { padding: 24, radius: 16, background: "#1c1c22", width: 340 },
                    children: [
                      Column({ gap: 14, children: [
                        Text({ text: "🔧 Feature Showcase", style: { size: 18, weight: "bold", color: "#fff" } }),
                        // Avatar + Badge combo
                        Row({ gap: 10, alignItems: "center", children: [
                          Avatar({ style: { width: 40, height: 40, radius: "50%", background: "#4CAF50" } }),
                          Column({ gap: 2, children: [
                            Text({ text: "Nova User", style: { size: 16, weight: "bold", color: "#fff" } }),
                            Row({ gap: 6, children: [
                              Badge({ text: "Online", style: { background: "#4CAF50", radius: 4, padding: "1px 6px", size: 11, color: "#fff" } }),
                              Badge({ text: "Admin", style: { background: "#2196F3", radius: 4, padding: "1px 6px", size: 11, color: "#fff" } }),
                            ]}),
                          ]}),
                        ]}),
                        Divider(),
                        // Text with various styles
                        Column({ gap: 6, children: [
                          Text({ text: "Text variants:", style: { size: 12, color: "#888" } }),
                          Text({ text: "Bold header", style: { size: 18, weight: "bold", color: "#fff" } }),
                          Text({ text: "Italic subtitle", style: { size: 14, color: "#aaa", font: "italic 14px sans-serif" } }),
                          Text({ text: "Small muted text", style: { size: 12, color: "#666" } }),
                          Text({ text: "Right-aligned", style: { size: 13, color: "#888", align: "right" } }),
                        ]}),
                        Divider(),
                        // Progress variants
                        Column({ gap: 6, children: [
                          Text({ text: "Progress bars:", style: { size: 12, color: "#888" } }),
                          Progress({ value: 25, style: { width: "100%", height: 6, radius: 3, background: "#333", color: "#4CAF50" } }),
                          Progress({ value: 50, style: { width: "100%", height: 6, radius: 3, background: "#333", color: "#2196F3" } }),
                          Progress({ value: 75, style: { width: "100%", height: 6, radius: 3, background: "#333", color: "#FF9800" } }),
                          Progress({ value: 100, style: { width: "100%", height: 6, radius: 3, background: "#333", color: "#e55" } }),
                        ]}),
                      ]}),
                    ],
                  }),
                  // onCleanup / createRoot demo
                  (() => {
                    const [show, setShow] = createSignal(true);
                    return Column({ gap: 12, children: [
                      Card({
                        style: { padding: 20, radius: 12, background: "#1c1c22", width: 340 },
                        children: [
                          Column({ gap: 12, children: [
                            Text({ text: "🧹 Cleanup Demo", style: { size: 18, weight: "bold", color: "#fff" } }),
                            Text({ text: "Toggle to mount/unmount. The timer auto-cleans up via onCleanup.", style: { size: 13, color: "#888" } }),
                            Button({
                              text: () => show() ? "Hide Timer" : "Show Timer",
                              style: { background: "#333", color: "#fff", radius: 8, padding: "10px 16px" },
                              onClick() { setShow((v) => !v); },
                            }),
                            Show({
                              when: show,
                              children: () => (() => {
                                const [t, setT] = createSignal(0);
                                createEffect(() => {
                                  const id = setInterval(() => setT((v) => v + 1), 500);
                                  onCleanup(() => clearInterval(id));
                                });
                                return Text({
                                  text: () => `⏳ Auto-cleanup timer: ${t()} ticks`,
                                  style: { size: 14, color: "#4CAF50" },
                                });
                              })(),
                            }),
                          ]}),
                        ],
                      }),
                    ]});
                  })(),
                ],
              }),
              // ScrollView with many items
              Card({
                style: { padding: 20, radius: 12, background: "#1c1c22" },
                children: [
                  Column({ gap: 10, children: [
                    Text({ text: "📜 ScrollView (100 items)", style: { size: 18, weight: "bold", color: "#fff" } }),
                    ScrollView({
                      style: { maxHeight: 200, overflow: "auto" },
                      children: Column({
                        gap: 2,
                        children: For({
                          each: () => Array.from({ length: 100 }, (_, i) => i + 1),
                          key: (n) => n,
                          children: (n) => Row({
                            gap: 10, alignItems: "center",
                            style: { padding: "6px 12px", background: n % 2 === 0 ? "#2a2a32" : "transparent", radius: 4 },
                            children: [
                              Text({ text: `#${n}`, style: { size: 12, color: "#666", width: 32 } }),
                              Text({ text: `Item ${n}`, style: { size: 13, color: "#ccc" } }),
                              Spacer(),
                              Badge({
                                text: n % 3 === 0 ? "Fizz" : n % 5 === 0 ? "Buzz" : n % 3 === 0 && n % 5 === 0 ? "FizzBuzz" : "",
                                style: { background: "#333", color: "#aaa", radius: 4, padding: "1px 8px", size: 11 },
                              }),
                            ],
                          }),
                        }),
                      }),
                    }),
                  ]}),
                ],
              }),
            ]}),
          }),

          // ── Footer ──
          Divider({ style: { color: "#333", margin: "24px 0 12px" } }),
          Center({
            children: [
              Text({
                text: () => `Built with Nova UI — Fine-grained reactivity in action. Tab: ${TABS[activeTab()]}`,
                style: { size: 12, color: "#555" },
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

render(App, document.getElementById("app"));