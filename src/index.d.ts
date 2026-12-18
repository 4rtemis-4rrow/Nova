// Type definitions for Nova. Hand-written; the runtime stays plain JavaScript.

// ───────────────────────────── core types ─────────────────────────────

export type Accessor<T> = () => T;
export type Setter<T> = {
  (value: Exclude<T, Function>): T;
  (updater: (prev: T) => T): T;
};
export type Signal<T> = [get: Accessor<T>, set: Setter<T>];
/** A value, or a function returning it (making that prop/child reactive). */
export type Reactive<T> = T | (() => T);

export interface SignalOptions<T> { equals?: false | ((a: T, b: T) => boolean); /** Shown in devtools (memos). */ name?: string }

/** A one-shot description of UI, produced by components. Not a diffed virtual DOM. */
export interface VNode {
  type: string;
  props: Record<string, any>;
  children: any[];
  key: string | number | null;
  tag?: string;
  ns?: string;
}

export type Child =
  | VNode | string | number | bigint | boolean | null | undefined | Node
  | (() => Child | Child[])
  | Child[];
export type Children = Child;

export type Component<P = {}> = (props?: P) => VNode;

// ───────────────────────────── reactivity ─────────────────────────────

export function createSignal<T>(): Signal<T | undefined>;
export function createSignal<T>(initial: T, options?: SignalOptions<T>): Signal<T>;
export function createEffect<T>(fn: (prev: T | undefined) => T, initial?: T, options?: { name?: string }): () => void;
export function createEffect(fn: () => void): () => void;
export function createMemo<T>(fn: (prev: T | undefined) => T, initial?: T, options?: SignalOptions<T>): Accessor<T>;
export function createRoot<T>(fn: (dispose: () => void) => T): [T, () => void];
export function onCleanup(fn: () => void): () => void;
export function onError(handler: (error: unknown) => void): void;
export function catchError<T>(fn: () => T, handler: (error: unknown) => void): T | undefined;
export function batch<T>(fn: () => T): T;
export function untrack<T>(fn: () => T): T;
export function on<S, T>(
  deps: Accessor<S> | Accessor<any>[],
  fn: (input: S, prevInput: S | undefined, prevValue: T | undefined) => T,
  options?: { defer?: boolean },
): (prev: T | undefined) => T | undefined;
export function createSelector<K, S = K>(source: Accessor<S>, equals?: (key: K, selected: S) => boolean): (key: K) => boolean;
export function createErrorBoundary<T>(fn: () => T): [T | undefined, Accessor<unknown>];

export interface Owner {
  parent: Owner | null;
  disposed: boolean;
  errorHandler: ((error: unknown) => void) | null;
  dispose(): void;
}
export function getOwner(): Owner | null;
export function runWithOwner<T>(owner: Owner | null, fn: () => T): T;

/** Apply the effects of writes inside `fn` at low priority (a later, time-sliced task). */
export function startTransition<T>(fn: () => T): T;
export function flushTransitions(): void;
export function createTransition(): [pending: Accessor<boolean>, start: (fn: () => void) => void];
export function createDeferred<T>(source: Accessor<T>): Accessor<T>;

export interface Context<T> {
  Provider(props: { value: T; children: Child | (() => Child) }): VNode;
  use(): T;
}
export function createContext<T>(defaultValue: T): Context<T>;
export function useContext<T>(context: Context<T>): T;

export type ResourceState = "unresolved" | "pending" | "ready" | "refreshing" | "errored";
export interface Resource<T> {
  (): T | undefined;
  loading: Accessor<boolean>;
  error: Accessor<unknown>;
  state: Accessor<ResourceState>;
  mutate(value: T | ((prev: T | undefined) => T)): void;
  refetch(): void;
}
export interface FetcherInfo<T> { signal: AbortSignal | undefined; refetching: boolean; value: T | undefined }
export interface ResourceOptions<T> { initialValue?: T }
export function createResource<T, S>(
  source: Reactive<S | false | null | undefined>,
  fetcher: (source: S, info: FetcherInfo<T>) => T | Promise<T>,
  options?: ResourceOptions<T>,
): [Resource<T>, { mutate: Resource<T>["mutate"]; refetch: () => void }];
export function createResource<T>(
  fetcher: (source: true, info: FetcherInfo<T>) => T | Promise<T>,
  options?: ResourceOptions<T>,
): [Resource<T>, { mutate: Resource<T>["mutate"]; refetch: () => void }];

// ───────────────────────────── rendering ─────────────────────────────

export function render(root: (() => Child) | Child, container: Element, options?: { onError?: (e: unknown) => void }): { unmount(): void; dispose(): void };
/** Runs after the DOM created so far is attached. May return a cleanup function. */
export function onMount(fn: () => void | (() => void)): void;
/** addEventListener that is removed automatically on disposal. */
export function listen<K extends keyof DocumentEventMap>(target: Document, type: K, handler: (e: DocumentEventMap[K]) => void, options?: AddEventListenerOptions | boolean): void;
export function listen<K extends keyof WindowEventMap>(target: Window, type: K, handler: (e: WindowEventMap[K]) => void, options?: AddEventListenerOptions | boolean): void;
export function listen(target: EventTarget, type: string, handler: (e: any) => void, options?: AddEventListenerOptions | boolean): void;

// ───────────────────────────── styling ─────────────────────────────

type CssLength = number | string;
export interface StyleObject {
  width?: Reactive<CssLength>; height?: Reactive<CssLength>;
  minWidth?: Reactive<CssLength>; maxWidth?: Reactive<CssLength>;
  minHeight?: Reactive<CssLength>; maxHeight?: Reactive<CssLength>;
  padding?: Reactive<CssLength>; paddingX?: Reactive<CssLength>; paddingY?: Reactive<CssLength>;
  margin?: Reactive<CssLength>; marginX?: Reactive<CssLength>; marginY?: Reactive<CssLength>;
  /** border-radius */ radius?: Reactive<CssLength>;
  background?: Reactive<string>; color?: Reactive<string>; opacity?: Reactive<number | string>;
  /** font-size */ size?: Reactive<CssLength>;
  /** font-weight */ weight?: Reactive<number | string>;
  /** font-family */ font?: Reactive<string>;
  /** text-align */ align?: Reactive<"left" | "right" | "center" | "justify" | "start" | "end">;
  /** justify-content */ justify?: Reactive<string>;
  alignItems?: Reactive<string>; gap?: Reactive<CssLength>; cursor?: Reactive<string>;
  display?: Reactive<string>; position?: Reactive<string>;
  top?: Reactive<CssLength>; left?: Reactive<CssLength>; right?: Reactive<CssLength>; bottom?: Reactive<CssLength>;
  zIndex?: Reactive<number | string>; overflow?: Reactive<string>; flex?: Reactive<number | string>; flexWrap?: Reactive<string>;
  border?: Reactive<string | { width?: CssLength; style?: string; color?: string }>;
  shadow?: Reactive<string | { x?: CssLength; y?: CssLength; blur?: CssLength; spread?: CssLength; color?: string }>;
  /** Any other CSS property in camelCase, or a `--custom-property`. */
  [property: string]: Reactive<string | number | undefined | null | false | StyleObject | Record<string, any>>;
}
export type StyleValue = StyleObject | (() => StyleObject) | string | Array<StyleObject | (() => StyleObject) | undefined | null | false>;
export type ClassValue =
  | string | undefined | null | false
  | Record<string, Reactive<boolean | undefined | null>>
  | ClassValue[]
  | (() => ClassValue);

/** Generate a class (hover/focus/media queries allowed) and return its name. */
export function css(styles: StyleObject): string;
/** Register @keyframes; returns the animation name. */
export function keyframes(frames: Record<string, StyleObject>): string;
/** Inject rules for arbitrary selectors once. */
export function globalStyles(rules: Record<string, StyleObject | Record<string, StyleObject>>): void;

type TokenTree = { [key: string]: string | number | TokenTree };
type VarTree<T> = { [K in keyof T]: T[K] extends object ? VarTree<T[K]> : string };
export type Theme<T> = VarTree<T> & {
  mode: Accessor<"light" | "dark" | "system" | string>;
  setMode(mode: string): void;
  variants: string[];
};
export function createTheme<T extends TokenTree>(tokens: T, variants?: Record<string, TokenTree>, options?: { storageKey?: string }): Theme<T>;

// ───────────────────────────── props ─────────────────────────────

type Handler<E extends Event = Event> = ((e: E) => unknown) | { handler: (e: E) => unknown; capture?: boolean; passive?: boolean; once?: boolean };

export interface EventProps {
  onClick?: Handler<MouseEvent>; onDoubleClick?: Handler<MouseEvent>; onDblClick?: Handler<MouseEvent>;
  onChange?: Handler; onFocus?: Handler<FocusEvent>; onBlur?: Handler<FocusEvent>;
  onKeyDown?: Handler<KeyboardEvent>; onKeyUp?: Handler<KeyboardEvent>;
  onMouseEnter?: Handler<MouseEvent>; onMouseLeave?: Handler<MouseEvent>;
  onMouseDown?: Handler<MouseEvent>; onMouseUp?: Handler<MouseEvent>; onMouseMove?: Handler<MouseEvent>;
  onPointerDown?: Handler<PointerEvent>; onPointerUp?: Handler<PointerEvent>; onPointerMove?: Handler<PointerEvent>;
  onTouchStart?: Handler<TouchEvent>; onTouchEnd?: Handler<TouchEvent>;
  onScroll?: Handler; onWheel?: Handler<WheelEvent>;
  onDragStart?: Handler<DragEvent>; onDragOver?: Handler<DragEvent>; onDrop?: Handler<DragEvent>;
  onLoad?: Handler; onError?: Handler; onContextMenu?: Handler<MouseEvent>;
  onSubmit?: Handler<SubmitEvent>;
  /** Called with the current value first, then the event. */
  onInput?: ((value: string, e: Event) => unknown);
  /** Any other `on…` handler maps to the lower-cased DOM event name. */
  [event: `on${Uppercase<string>}${string}`]: Handler<any> | ((value: string, e: Event) => void) | undefined;
}

export interface CommonProps extends EventProps {
  key?: string | number;
  ref?: (el: any) => void;
  id?: Reactive<string>;
  class?: ClassValue;
  className?: ClassValue;
  style?: StyleValue;
  children?: Children;
  role?: Reactive<string>;
  title?: Reactive<string>;
  tabIndex?: Reactive<number>;
  hidden?: Reactive<boolean>;
  autofocus?: boolean;
  aria?: Record<string, Reactive<string | number | boolean | undefined | null>>;
  data?: Record<string, Reactive<string | number | boolean | undefined | null>>;
  [attr: `aria-${string}`]: Reactive<string | number | boolean | undefined | null>;
  [attr: `data-${string}`]: Reactive<string | number | boolean | undefined | null>;
  // style shorthands may be given directly
  width?: Reactive<CssLength>; height?: Reactive<CssLength>; minWidth?: Reactive<CssLength>; maxWidth?: Reactive<CssLength>;
  minHeight?: Reactive<CssLength>; maxHeight?: Reactive<CssLength>;
  padding?: Reactive<CssLength>; paddingX?: Reactive<CssLength>; paddingY?: Reactive<CssLength>;
  margin?: Reactive<CssLength>; marginX?: Reactive<CssLength>; marginY?: Reactive<CssLength>;
  radius?: Reactive<CssLength>; background?: Reactive<string>; color?: Reactive<string>; opacity?: Reactive<number | string>;
  size?: Reactive<CssLength>; weight?: Reactive<number | string>; font?: Reactive<string>;
  align?: StyleObject["align"]; justify?: Reactive<string>; alignItems?: Reactive<string>; gap?: Reactive<CssLength>;
  cursor?: Reactive<string>; display?: Reactive<string>; position?: Reactive<string>;
  top?: Reactive<CssLength>; left?: Reactive<CssLength>; right?: Reactive<CssLength>; bottom?: Reactive<CssLength>;
  zIndex?: Reactive<number | string>; overflow?: Reactive<string>; flex?: Reactive<number | string>; flexWrap?: Reactive<string>;
  border?: StyleObject["border"]; shadow?: StyleObject["shadow"];
}

export interface TextProps extends CommonProps { text?: Reactive<string | number> }
export interface GridProps extends CommonProps { columns?: Reactive<number | string>; rows?: Reactive<number | string> }
export interface ButtonProps extends TextProps { disabled?: Reactive<boolean>; type?: "button" | "submit" | "reset"; name?: string; value?: Reactive<string> }
export interface InputProps extends CommonProps {
  value?: Reactive<string | number>; placeholder?: Reactive<string>; type?: string; disabled?: Reactive<boolean>;
  readOnly?: Reactive<boolean>; required?: boolean; name?: string; min?: Reactive<number | string>; max?: Reactive<number | string>;
  step?: Reactive<number | string>; maxLength?: number; pattern?: string; autocomplete?: string;
  /** Two-way binding: `bind: [value, setValue]` */
  bind?: [Accessor<any>, (v: any) => any];
}
export interface ToggleProps extends CommonProps { checked?: Reactive<boolean>; disabled?: Reactive<boolean>; name?: string; value?: string; bind?: [Accessor<boolean>, (v: boolean) => any] }
export interface RadioProps extends CommonProps { checked?: Reactive<boolean>; disabled?: Reactive<boolean>; name?: string; value?: string; bind?: [Accessor<string>, (v: string) => any] }
export interface SliderProps extends InputProps { min?: Reactive<number>; max?: Reactive<number>; step?: Reactive<number>; value?: Reactive<number> }
export type SelectOption = string | number | { value: string | number; label?: string; disabled?: boolean };
export interface SelectProps extends CommonProps {
  value?: Reactive<string | number>; disabled?: Reactive<boolean>; name?: string; placeholder?: string;
  options?: SelectOption[] | (() => SelectOption[]); bind?: [Accessor<string>, (v: string) => any];
}
export interface ImageProps extends CommonProps { src?: Reactive<string>; alt?: Reactive<string>; loading?: "lazy" | "eager" }
export interface AnchorProps extends TextProps { href?: Reactive<string>; target?: string; rel?: string; download?: string | boolean }
export interface HeadingProps extends TextProps { level?: 1 | 2 | 3 | 4 | 5 | 6 }
export interface ListProps extends CommonProps { ordered?: boolean }
export interface MediaProps extends CommonProps { src?: Reactive<string>; controls?: boolean; autoplay?: boolean; loop?: boolean; muted?: boolean; poster?: string }
export interface ProgressProps extends CommonProps { value?: Reactive<number>; max?: Reactive<number> }
export interface AvatarProps extends CommonProps { src?: Reactive<string>; name?: Reactive<string>; size?: number }
export interface SpinnerProps extends CommonProps { size?: number; color?: string; thickness?: number }
export interface IconProps extends CommonProps { name?: Reactive<string>; icon?: Reactive<string>; path?: Reactive<string>; size?: number; strokeWidth?: number }
export interface TabItem { id: string; label: string; content: Child | (() => Child) }
export interface TabsProps extends Omit<CommonProps, "onChange"> {
  tabs?: TabItem[]; value?: Accessor<string>; defaultValue?: string; onChange?: (id: string) => void;
  tabStyle?: StyleObject; activeTabStyle?: StyleObject; panelStyle?: StyleObject;
}
export interface SvgProps extends CommonProps { [attr: string]: any }

export function Element(tag: string, props?: CommonProps & Record<string, any>): VNode;
export function registerIcons(icons: Record<string, string>): void;

export const Column: Component<CommonProps>;
export const Row: Component<CommonProps>;
export const Stack: Component<CommonProps>;
export const Container: Component<CommonProps>;
export const Spacer: Component<CommonProps>;
export const Fragment: Component<{ children?: Children }>;
export const ScrollView: Component<CommonProps>;
export const Grid: Component<GridProps>;
export const Wrap: Component<CommonProps>;
export const Center: Component<CommonProps>;
export const Section: Component<CommonProps>;
export const Header: Component<CommonProps>;
export const Footer: Component<CommonProps>;
export const Main: Component<CommonProps>;
export const Article: Component<CommonProps>;
export const Details: Component<CommonProps & { open?: Reactive<boolean> }>;
export const Summary: Component<TextProps>;
export const Text: Component<TextProps>;
export const Paragraph: Component<TextProps>;
export const Code: Component<TextProps>;
export const Pre: Component<TextProps>;
export const Quote: Component<TextProps>;
export const Strong: Component<TextProps>;
export const Emphasis: Component<TextProps>;
export const LineBreak: Component<CommonProps>;
export const Label: Component<TextProps & { for?: string }>;
export const Anchor: Component<AnchorProps>;
export const Heading: Component<HeadingProps>;
export const List: Component<ListProps>;
export const ListItem: Component<TextProps>;
export const Table: Component<CommonProps>;
export const TableHead: Component<CommonProps>;
export const TableBody: Component<CommonProps>;
export const TableFooter: Component<CommonProps>;
export const TableRow: Component<CommonProps>;
export const TableCell: Component<TextProps & { colSpan?: number; rowSpan?: number }>;
export const TableHeaderCell: Component<TextProps & { colSpan?: number; rowSpan?: number; scope?: string }>;
export const Button: Component<ButtonProps>;
export const Input: Component<InputProps>;
export const Textarea: Component<InputProps & { rows?: number; cols?: number }>;
export const Checkbox: Component<ToggleProps>;
export const Switch: Component<ToggleProps>;
export const Radio: Component<RadioProps>;
export const Slider: Component<SliderProps>;
export const Select: Component<SelectProps>;
export const Option: Component<TextProps & { value?: string | number; disabled?: boolean; selected?: boolean }>;
export const OptGroup: Component<CommonProps & { label?: string }>;
export const Form: Component<CommonProps & { onSubmit?: Handler<SubmitEvent> }>;
export const Fieldset: Component<CommonProps>;
export const Legend: Component<TextProps>;
export const Image: Component<ImageProps>;
export const Video: Component<MediaProps>;
export const Audio: Component<MediaProps>;
export const Canvas: Component<CommonProps & { width?: number; height?: number }>;
export const Divider: Component<CommonProps>;
export const Card: Component<CommonProps>;
export const Progress: Component<ProgressProps>;
export const Badge: Component<TextProps>;
export const Avatar: Component<AvatarProps>;
export const Spinner: Component<SpinnerProps>;
export const Icon: Component<IconProps>;
export const Navbar: Component<CommonProps>;
export const Sidebar: Component<CommonProps>;
export const Dialog: Component<CommonProps & { open?: Reactive<boolean> }>;
export const Menu: Component<CommonProps>;
export const Tabs: Component<TabsProps>;
export const Svg: Component<SvgProps>;
export const Path: Component<SvgProps>;
export const Circle: Component<SvgProps>;
export const Rect: Component<SvgProps>;
export const Line: Component<SvgProps>;
export const Polyline: Component<SvgProps>;
export const Polygon: Component<SvgProps>;
export const Ellipse: Component<SvgProps>;
export const G: Component<SvgProps>;
export const Defs: Component<SvgProps>;
export const LinearGradient: Component<SvgProps>;
export const RadialGradient: Component<SvgProps>;
export const Stop: Component<SvgProps>;
export const Use: Component<SvgProps>;
export const SvgText: Component<SvgProps>;

// ───────────────────────────── control flow ─────────────────────────────

export function Show<T>(props: {
  when: Reactive<T | undefined | null | false>;
  children: Child | ((value: T) => Child);
  fallback?: Child | (() => Child);
  /** Rebuild whenever the value changes identity, not only when truthiness flips. */
  keyed?: boolean;
}): VNode;
export function For<T>(props: {
  each: Reactive<readonly T[] | undefined | null>;
  key?: (item: T, index: number) => string | number | object;
  children: (item: T, index: number, indexAccessor: Accessor<number>) => Child;
  fallback?: () => Child;
  /** Animate items in/out (the DOM stays until an exit finishes) and, with `move`, glide reordered items (FLIP). */
  animate?: { enter?: TransitionPreset | TransitionSpec; exit?: TransitionPreset | TransitionSpec; move?: boolean; duration?: number; easing?: string };
}): VNode;
export function Index<T>(props: {
  each: Reactive<readonly T[] | undefined | null>;
  children: (item: Accessor<T>, index: number) => Child;
  fallback?: () => Child;
}): VNode;
export interface CaseNode { __match: true }
export function Case(props: { when: Reactive<any>; children: Child | ((value: any) => Child) }): CaseNode;
export function Cond(props: { fallback?: Child | (() => Child); children: CaseNode | CaseNode[] }): VNode;
export function Dynamic(props: { component: Reactive<string | ((props: any) => Child) | null | undefined>; props?: Record<string, any> }): VNode;
export function Waiting(props: {
  for: Resource<any> | Resource<any>[];
  fallback?: Child | (() => Child);
  error?: (error: unknown) => Child;
  children: Child | (() => Child);
}): VNode;
export function ErrorBoundary(props: {
  children: Child | (() => Child);
  fallback?: (error: Accessor<any>, reset: () => void) => Child;
}): VNode;
export function lazy<P = any>(loader: () => Promise<any>, options?: { fallback?: Child | (() => Child) }):
  ((props?: P) => VNode) & { preload(): Promise<unknown> };

// ───────────────────────────── overlays & motion ─────────────────────────────

type TriggerRef = Element | null | undefined | (() => Element | null | undefined);
export function Portal(props: { target?: Element | string | (() => Element); children?: Child | (() => Child) }): VNode;
export function Modal(props: {
  open: Accessor<boolean>; onClose?: () => void; title?: string | (() => string);
  children?: Child | (() => Child); footer?: Child | (() => Child); width?: number | string;
  closeOnOverlay?: boolean; closeOnEscape?: boolean; style?: StyleObject;
}): VNode;
export function Drawer(props: {
  open?: Accessor<boolean>; onClose?: () => void; side?: "left" | "right" | "top" | "bottom"; size?: number;
  children?: Child | (() => Child); style?: StyleObject; closeOnOverlay?: boolean;
}): VNode;
export type Placement = "top" | "bottom" | "left" | "right";
export function Popup(props: { open: Accessor<boolean>; onClose?: () => void; trigger: TriggerRef; placement?: Placement; offset?: number; children?: Child | (() => Child); style?: StyleObject }): VNode;
export function Dropdown(props: {
  open: Accessor<boolean>; onClose?: () => void; trigger: TriggerRef; placement?: Placement;
  items: Array<{ label: string; onClick?: () => void; disabled?: boolean }>;
}): VNode;
export function Tooltip(props: { text: Reactive<string>; trigger?: TriggerRef; placement?: Placement; delay?: number; children?: Child | (() => Child) }): VNode;
export interface Toaster {
  toasts: Accessor<Array<{ id: number; message: string; type: string }>>;
  show(message: string, options?: { type?: "info" | "success" | "error" | "warning"; duration?: number }): number;
  dismiss(id: number): void;
  Toaster(props?: { position?: "top-left" | "top-right" | "bottom-left" | "bottom-right" }): VNode;
}
export function createToaster(): Toaster;

export type TransitionPreset = "fade" | "slide-up" | "slide-down" | "scale";
export interface TransitionSpec { from: Record<string, string | number>; to: Record<string, string | number> }
export function Transition(props: {
  when: Reactive<any>; children: Child | (() => Child);
  enter?: TransitionPreset | TransitionSpec; exit?: TransitionPreset | TransitionSpec;
  duration?: number; easing?: string; appear?: boolean;
}): VNode;

// ───────────────────────────── store ─────────────────────────────

type Updater<T> = T | ((prev: T) => T);
export interface StoreModifier { readonly __novaStoreModifier: true }
export interface SetStoreFunction<T> {
  (patch: Partial<T> | ((prev: T) => Partial<T>) | StoreModifier): void;
  <K1 extends keyof T>(k1: K1, value: Updater<T[K1]> | Partial<T[K1]> | StoreModifier): void;
  <K1 extends keyof T, K2 extends keyof T[K1]>(k1: K1, k2: K2, value: Updater<T[K1][K2]> | Partial<T[K1][K2]> | StoreModifier): void;
  <K1 extends keyof T, K2 extends keyof T[K1], K3 extends keyof T[K1][K2]>(k1: K1, k2: K2, k3: K3, value: Updater<T[K1][K2][K3]> | Partial<T[K1][K2][K3]> | StoreModifier): void;
  (...args: any[]): void;
}
export function createStore<T extends object>(initial: T): [state: T, setState: SetStoreFunction<T>];
export function produce<T>(fn: (draft: T) => void): StoreModifier;
export function reconcile<T>(value: T, options?: { key?: string }): StoreModifier;
export function unwrap<T>(value: T): T;

// ───────────────────────────── head & utils ─────────────────────────────

export function setTitle(title: string): void;
export function Title(props: { text: Reactive<string> }): VNode;
export function Meta(props: { name?: string; property?: string; httpEquiv?: string; charset?: string; content: Reactive<string> }): VNode;

export function createMediaQuery(query: string): Accessor<boolean>;
export function createStorageSignal<T>(key: string, initial: T, options?: { storage?: Storage }): Signal<T>;
export function debounce<A extends any[]>(fn: (...args: A) => void, ms?: number): ((...args: A) => void) & { cancel(): void };
export function throttle<A extends any[]>(fn: (...args: A) => void, ms?: number): ((...args: A) => void) & { cancel(): void };
export function createInterval(fn: () => void, ms: number): () => void;
export function createWindowSize(): Accessor<{ width: number; height: number }>;

// ───────────────────────────── router ─────────────────────────────

export interface RouteLocation {
  pathname: string; search: string; hash: string; fullPath: string; state: unknown;
  query: Record<string, string | string[]>; params: Record<string, string>;
  matches: RouteMatch[]; route: RouteDefinition | null;
}
export interface RouteMatch { route: RouteDefinition; params: Record<string, string>; pathname: string }
export type GuardResult = void | boolean | string | NavigationTarget;
export interface RouteComponentProps<P extends Record<string, string> = Record<string, string>, D = any> {
  /** Reactive: `params.id` re-reads when the URL changes. */
  params: P;
  query: Record<string, string | string[]>;
  route: RouteDefinition;
  router: Router;
  data: Resource<D>;
}
export interface RouteDefinition {
  /** `/users/:id`, `:id?` optional, `*rest` splat, `*` catch-all. Relative inside `children`. */
  path?: string;
  index?: boolean;
  component?: (props: RouteComponentProps<any, any>) => Child;
  children?: RouteDefinition[];
  redirect?: string | NavigationTarget | ((to: RouteLocation) => string | NavigationTarget);
  beforeEnter?: (to: RouteLocation, from: RouteLocation) => GuardResult | Promise<GuardResult>;
  /** `false` leaves the scroll position alone when navigating to this route. */
  scroll?: boolean;
  prefetch?: (ctx: { params: Record<string, string>; query: Record<string, string | string[]>; router: Router }) => any;
  loader?: (ctx: { params: Record<string, string>; query: Record<string, string | string[]>; signal: AbortSignal | undefined; router: Router }) => any;
  title?: string | ((to: RouteLocation) => string);
  [custom: string]: any;
}
export interface NavigationTarget { pathname?: string; query?: Record<string, any>; search?: string; hash?: string }
export interface NavigateOptions { replace?: boolean; state?: unknown; scroll?: boolean }
export interface RouterOptions {
  routes: RouteDefinition[];
  /** "history" (default), "hash" or "memory". */
  mode?: "history" | "hash" | "memory";
  base?: string;
  initialPath?: string;
  beforeEach?: (to: RouteLocation, from: RouteLocation) => GuardResult | Promise<GuardResult>;
  afterEach?: (to: RouteLocation, from: RouteLocation) => void;
  notFound?: (props: { router: Router }) => Child;
  caseSensitive?: boolean;
  scroll?: boolean;
  titleTemplate?: (title: string) => string;
  /** Announce navigations to screen readers (default true). A function returns the message. */
  announce?: boolean | ((to: RouteLocation) => string);
  /** CSS selector of the element to focus after each navigation, e.g. "#main". */
  focus?: string;
}
export interface Router {
  options: RouterOptions;
  mode: string;
  base: string;
  location: Accessor<{ pathname: string; search: string; hash: string; state: unknown; idx: number }>;
  matches: Accessor<RouteMatch[]>;
  route: Accessor<RouteMatch | null>;
  params: Accessor<Record<string, string>>;
  query: Accessor<Record<string, string | string[]>>;
  pending: Accessor<boolean>;
  ready: Accessor<boolean>;
  initialized: Promise<boolean>;
  navigate(to: string | NavigationTarget, options?: NavigateOptions): Promise<boolean>;
  back(): void; forward(): void; go(delta: number): void;
  href(to: string | NavigationTarget): string;
  resolve(to: string | NavigationTarget): string;
  isActive(to: string | NavigationTarget, options?: { end?: boolean }): boolean;
  /** Navigation history (last 50), used by devtools. */
  log: Array<{ time: number; from: string; to: string; result: "ok" | "cancelled" }>;
  /** Starts loading lazy components and `prefetch` hooks of the route for `to`. */
  preload(to: string | NavigationTarget): Promise<void>;
  addLeaveGuard(fn: (to: RouteLocation, from: RouteLocation) => GuardResult | Promise<GuardResult>): () => void;
  dispose(): void;
}
/** `RouteParams<"/users/:id/posts/:pid?/*rest">` is `{ id: string; pid?: string; rest: string }` */
export type RouteParams<P extends string> =
  P extends `${infer A}/${infer B}` ? RouteParams<A> & RouteParams<B>
  : P extends `:${infer Name}?` ? { [K in Name]?: string }
  : P extends `:${infer Name}` ? { [K in Name]: string }
  : P extends `*${infer Name}` ? { [K in (Name extends "" ? "*" : Name)]: string }
  : {};
/** Identity helper that types `params` from the path: route({ path: "/u/:id", component: ({ params }) => ... }) */
export function route<P extends string>(definition: Omit<RouteDefinition, "path" | "component"> & {
  path: P; component?: (props: RouteComponentProps<RouteParams<P> & Record<string, string>, any>) => Child;
}): RouteDefinition;
export function createRouter(options: RouterOptions): Router;
export function Router(options: RouterOptions & { children?: Child | (() => Child) } | { router: Router; children?: Child | (() => Child) }): VNode;
export function Outlet(props?: { fallback?: Child | (() => Child); transition?: TransitionPreset | TransitionSpec | { enter?: TransitionPreset | TransitionSpec; exit?: TransitionPreset | TransitionSpec; duration?: number; easing?: string } }): VNode;
export function Link(props: Omit<AnchorProps, "href"> & {
  to?: Reactive<string | NavigationTarget>; href?: Reactive<string>;
  replace?: boolean; state?: unknown; activeClass?: string; end?: boolean;
  /** "intent" (default): warm lazy routes on hover/focus/touch. */ preload?: "intent" | "render" | "none";
}): VNode;
export function NavLink(props: Parameters<typeof Link>[0]): VNode;
export function Navigate(props: { to: Reactive<string | NavigationTarget>; replace?: boolean; state?: unknown }): VNode;
export const Redirect: typeof Navigate;
export function useRouter(): Router;
export function useParams<P extends Record<string, string> = Record<string, string>>(): P;
export function useParams<Path extends string>(pattern: Path): RouteParams<Path>;
export function useLocation(): { pathname: string; search: string; hash: string; state: unknown };
export function useSearchParams(): [
  query: Record<string, string | string[]>,
  setSearchParams: (update: Record<string, any> | ((current: Record<string, string | string[]>) => Record<string, any>), options?: { replace?: boolean }) => Promise<boolean>,
];
export const useQuery: typeof useSearchParams;
export function useNavigate(): Router["navigate"];
export function useRoute(): Accessor<RouteMatch | undefined>;
export function useMatches(): Accessor<RouteMatch[]>;
export function useLoaderData<D = any>(): Resource<D>;
export function useIsActive(to: Reactive<string | NavigationTarget>, options?: { end?: boolean }): Accessor<boolean>;
export function useBeforeLeave(fn: (to: RouteLocation, from: RouteLocation) => GuardResult | Promise<GuardResult>): void;

// ───────────────────────────── virtual lists ─────────────────────────────

export interface VirtualListController { scrollToIndex(index: number): void; scrollTop: Accessor<number>; range: () => [start: number, end: number] }
export function VirtualList<T>(props: Omit<CommonProps, "children"> & {
  each: Reactive<readonly T[] | undefined | null>;
  /** Fixed row height in px. */
  itemHeight: number;
  /** Viewport height: px, or any CSS size (measured). Default 400. */
  height?: number | string;
  overscan?: number;
  key?: (item: T, index: number) => string | number | object;
  children: (item: T, index: Accessor<number>) => Child;
  controller?: Partial<VirtualListController>;
}): VNode;

// ───────────────────────────── forms ─────────────────────────────

export type Rule<V = any> = (value: V, values: Record<string, any>) => string | false | undefined | void | Promise<string | false | undefined | void>;
export function required(message?: string): Rule;
export function minLength(n: number, message?: string): Rule;
export function maxLength(n: number, message?: string): Rule;
export function pattern(re: RegExp, message?: string): Rule;
export function email(message?: string): Rule;
export function min(n: number, message?: string): Rule;
export function max(n: number, message?: string): Rule;
export function matches(otherField: string, message?: string): Rule;

export interface FormField<V = any> {
  name: string;
  value: Accessor<V>;
  setValue(value: V): void;
  error: Accessor<string | undefined>;
  /** The error, but only once the field was touched or the form submitted. */
  visibleError: Accessor<string | undefined>;
  touched: Accessor<boolean>;
  dirty: Accessor<boolean>;
  validate(): Promise<boolean>;
  /** Spread into an input: `Input({ ...form.field("email").props })` (name, bind, onBlur, aria-invalid, aria-describedby). */
  props: { name: string; bind: [Accessor<V>, (v: V) => void]; onBlur: () => void; "aria-invalid": () => string; "aria-describedby": () => string | undefined };
}
export interface FormOptions<T extends Record<string, any>> {
  initialValues?: T;
  rules?: { [K in keyof T]?: Rule<T[K]>[] } & Record<string, Rule[]>;
  validate?: (values: T) => Partial<Record<keyof T, string>> | Promise<Partial<Record<keyof T, string>>> | void;
  validateOn?: "blur" | "change" | "submit";
  onSubmit?: (values: T, form: FormController<T>) => void | Promise<void>;
}
export interface FormController<T extends Record<string, any>> {
  id: string;
  field<K extends keyof T & string>(name: K): FormField<T[K]>;
  values: Accessor<T>;
  errors: Accessor<Partial<Record<keyof T, string>>>;
  isValid: Accessor<boolean>;
  isDirty: Accessor<boolean>;
  isSubmitting: Accessor<boolean>;
  submitCount: Accessor<number>;
  submitError: Accessor<unknown>;
  setValue<K extends keyof T & string>(name: K, value: T[K]): void;
  setValues(values: Partial<T>): void;
  /** Show errors from elsewhere (e.g. the server). */
  setErrors(errors: Partial<Record<keyof T, string>>): void;
  validate(): Promise<boolean>;
  handleSubmit(event?: Event): Promise<boolean>;
  reset(values?: Partial<T>): void;
  Form(props?: CommonProps): VNode;
  Error(name: keyof T & string, props?: CommonProps): VNode;
}
export function createForm<T extends Record<string, any>>(options?: FormOptions<T>): FormController<T>;

// ───────────────────────────── i18n ─────────────────────────────

export type Messages = { [key: string]: string | ((params: Record<string, any>) => string) | Messages };
export interface I18n {
  locale: Accessor<string>;
  setLocale(locale: string): Promise<void>;
  loading: Accessor<boolean>;
  /** Reactive: re-evaluates when the locale or messages change. Plural objects use `{ one, other, "=0" }` with `params.count`. */
  t(key: string, params?: Record<string, any>, options?: { default?: string }): string;
  n(value: number | bigint, options?: Intl.NumberFormatOptions): string;
  d(value: Date | number | string, options?: Intl.DateTimeFormatOptions): string;
  rt(value: number, unit: Intl.RelativeTimeFormatUnit, options?: Intl.RelativeTimeFormatOptions): string;
  list(items: string[], options?: { type?: "conjunction" | "disjunction" | "unit"; style?: "long" | "short" | "narrow" }): string;
  dir: Accessor<"ltr" | "rtl">;
  addMessages(locale: string, messages: Messages): void;
  locales(): string[];
}
export function createI18n(options?: {
  locale?: string; fallbackLocale?: string; messages?: Record<string, Messages>;
  loaders?: Record<string, () => Promise<Messages | { default: Messages }>>;
  storageKey?: string; missing?: (key: string, locale: string) => void;
}): I18n;

// ───────────────────────────── accessibility ─────────────────────────────

export function announce(message: string, options?: { assertive?: boolean }): void;
export function VisuallyHidden(props?: TextProps): VNode;
export function SkipLink(props?: Omit<AnchorProps, "href"> & { target?: string }): VNode;
export const MenuItem: Component<CommonProps>;

// ───────────────────────────── devtools & inspection ─────────────────────────────

export interface OwnerNode { kind: "scope" | "effect" | "memo"; name?: string; runs: number; sources: number; observers: number; cleanups: number; context: number; boundary: boolean; children: OwnerNode[] }
export function inspectOwner(owner: Owner): OwnerNode;
export function getRoots(): Owner[];
export function getStats(): { effectRuns: number; memoRuns: number; flushes: number };
export function resetStats(): void;
export function inspectApp(router?: Router): { stats: ReturnType<typeof getStats>; roots: OwnerNode[]; router?: any };
/** Floating panel (Ctrl+Shift+D): router state and log, live owner tree, run counters. */
export function devtools(options?: { router?: Router; open?: boolean; hotkey?: boolean; refresh?: number }): {
  open(): void; close(): void; toggle(): void; isOpen: Accessor<boolean>; snapshot(): any; dispose(): void;
};
