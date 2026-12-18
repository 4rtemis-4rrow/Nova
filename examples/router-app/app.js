// A small multi-page app: routing, nested layouts, params, a guard, a loader,
// a store, theming. No HTML file needed: `npm run dev:router` generates one.
import {
  render, Router, Outlet, Link, NavLink, Navigate, Column, Row, Text, Button, Input, Heading, Paragraph, Spacer,
  For, Show, Waiting, createSignal, createStore, produce, createTheme, globalStyles,
  useParams, useSearchParams, useNavigate, useLoaderData, useRouter, Title,
} from "nova";

const theme = createTheme(
  { color: { bg: "#ffffff", fg: "#1a1a22", muted: "#667", accent: "#5b5bf0", card: "#f3f3f8" } },
  { dark: { color: { bg: "#14141a", fg: "#eeeef4", muted: "#99a", card: "#1e1e28" } } },
);
globalStyles({ "*": { boxSizing: "border-box" }, body: { margin: 0, fontFamily: "system-ui, sans-serif", background: theme.color.bg, color: theme.color.fg } });

// ── app state ───────────────────────────────────────────────────────────────
const [session, setSession] = createSignal(null);
const [store, setStore] = createStore({
  todos: [{ id: 1, title: "Read the docs", done: true }, { id: 2, title: "Build something", done: false }],
});
let nextId = 3;

// ── pages ───────────────────────────────────────────────────────────────────
const Home = () => Column({ gap: 12, children: [
  Title({ text: "Home · Nova" }),
  Heading({ level: 1, text: "Welcome" }),
  Paragraph({ text: "Routing, nested layouts, guards, loaders and a store, in plain JS." }),
  Link({ to: "/users/ada?tab=bio", text: "Visit Ada's profile →", color: theme.color.accent }),
]});

const Todos = () => {
  const [draft, setDraft] = createSignal("");
  const add = () => {
    if (!draft().trim()) return;
    setStore(produce((s) => { s.todos.push({ id: nextId++, title: draft().trim(), done: false }); }));
    setDraft("");
  };
  return Column({ gap: 12, children: [
    Heading({ level: 1, text: "Todos" }),
    Row({ gap: 8, children: [
      Input({ bind: [draft, setDraft], placeholder: "What needs doing?", onKeyDown: (e) => e.key === "Enter" && add(), flex: 1, padding: 8 }),
      Button({ text: "Add", onClick: add, padding: "8px 14px" }),
    ]}),
    For({
      each: () => store.todos, key: (t) => t.id,
      fallback: () => Text({ text: "Nothing to do 🎉", color: theme.color.muted }),
      children: (t) => Row({ gap: 8, padding: 8, radius: 8, background: theme.color.card, children: [
        Button({ text: () => (t.done ? "✓" : "○"), onClick: () => setStore(produce((s) => { const x = s.todos.find((y) => y.id === t.id); x.done = !x.done; })) }),
        Text({ text: () => t.title, style: () => ({ textDecoration: t.done ? "line-through" : "none", opacity: t.done ? 0.5 : 1 }) }),
        Spacer(),
        Button({ text: "✕", onClick: () => setStore("todos", (l) => l.filter((x) => x.id !== t.id)) }),
      ]}),
    }),
  ]});
};

// Nested: UsersLayout renders an Outlet for either the list or one user.
const UsersLayout = () => Column({ gap: 12, children: [Heading({ level: 1, text: "Users" }), Outlet()] });
const UserList = () => Column({ gap: 6, children: ["ada", "grace", "linus"].map((u) => Link({ to: `/users/${u}`, text: u })) });

const fakeApi = (id) => new Promise((res, rej) => setTimeout(() => (id === "nobody" ? rej(new Error("No such user")) : res({ name: id[0].toUpperCase() + id.slice(1), bio: `${id} writes software.` })), 300));
const User = () => {
  const params = useParams();                       // reactive: params.id updates in place
  const [query, setQuery] = useSearchParams();
  const user = useLoaderData();
  return Column({ gap: 10, children: [
    Waiting({
      for: [user], fallback: () => Text({ text: "Loading…" }), error: (e) => Text({ text: `Error: ${e.message}`, color: "crimson" }),
      children: () => Column({ gap: 8, children: [
        Heading({ level: 2, text: () => user().name }),
        Row({ gap: 8, children: ["bio", "repos"].map((tab) => Button({ text: tab, onClick: () => setQuery({ tab }), weight: () => (query.tab === tab ? "bold" : "normal") })) }),
        Paragraph({ text: () => (query.tab === "repos" ? `${params.id} has 12 repos.` : user().bio) }),
      ]}),
    }),
    Link({ to: "/users", text: "← all users" }),
  ]});
};

const Login = () => {
  const go = useNavigate();
  return Column({ gap: 12, children: [
    Heading({ level: 1, text: "Sign in" }),
    Button({ text: "Sign in as demo", onClick: () => { setSession({ name: "Demo" }); go("/account"); }, padding: 10 }),
  ]});
};
const Account = () => Column({ gap: 12, children: [
  Heading({ level: 1, text: () => `Hi, ${session()?.name}` }),
  Button({ text: "Sign out", onClick: () => { setSession(null); useRouter().navigate("/"); }, padding: 10 }),
]});

const NotFound = () => Column({ gap: 8, children: [Heading({ level: 1, text: "404" }), Link({ to: "/", text: "Go home" })] });

// ── shell ───────────────────────────────────────────────────────────────────
const link = (to, text, extra = {}) => NavLink({ to, text, end: to === "/", padding: "6px 10px", radius: 6, activeClass: "active", ...extra });

const Shell = () => Column({ minHeight: "100vh", children: [
  Row({ gap: 6, padding: 12, alignItems: "center", background: theme.color.card, children: [
    Text({ text: "⚡ Nova", weight: "bold", size: 18, marginX: 8 }),
    link("/", "Home"), link("/todos", "Todos"), link("/users", "Users"),
    Spacer(),
    Show({ when: session, fallback: () => link("/login", "Sign in"), children: () => link("/account", "Account") }),
    Button({ text: "🌓", onClick: () => theme.setMode(theme.mode() === "dark" ? "light" : "dark"), padding: "6px 10px" }),
  ]}),
  Column({ padding: 24, maxWidth: 720, children: [Outlet()] }),
]});

globalStyles({ "a.active": { background: "rgba(91,91,240,0.18)", fontWeight: 600 }, a: { color: "inherit", textDecoration: "none" } });

const routes = [
  { path: "/", component: Home, title: "Home" },
  { path: "/todos", component: Todos, title: "Todos" },
  { path: "/users", component: UsersLayout, children: [
    { index: true, component: UserList, title: "Users" },
    { path: ":id", component: User, title: (to) => `User ${to.params.id}`, loader: ({ params, signal }) => fakeApi(params.id) },
  ]},
  { path: "/account", component: Account, beforeEnter: () => session() || "/login" },
  { path: "/login", component: Login },
  { path: "/people/:id", redirect: (to) => `/users/${to.params.id}` },
  { path: "*", component: NotFound },
];

render(() => Router({ routes, titleTemplate: (t) => `${t} · Nova`, children: Shell }), document.getElementById("app"));
