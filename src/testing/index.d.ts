// Types for nova/testing
import type { Router, RouterOptions, Child, Component } from "../index";

export interface Queries {
  queryAll(selector: string): any[];
  query(selector: string): any | null;
  getByText(text: string | RegExp, options?: { exact?: boolean; selector?: string }): any;
  queryByText(text: string | RegExp, options?: { exact?: boolean; selector?: string }): any | null;
  queryAllByText(text: string | RegExp, options?: { exact?: boolean; selector?: string }): any[];
  getByRole(role: string, options?: { name?: string | RegExp; exact?: boolean }): any;
  queryByRole(role: string, options?: { name?: string | RegExp; exact?: boolean }): any | null;
  queryAllByRole(role: string, options?: { name?: string | RegExp; exact?: boolean }): any[];
  getByLabelText(text: string | RegExp, options?: { exact?: boolean }): any;
  queryByLabelText(text: string | RegExp, options?: { exact?: boolean }): any | null;
  queryAllByLabelText(text: string | RegExp, options?: { exact?: boolean }): any[];
}
export interface TestHandle extends Queries {
  container: any;
  unmount(): void;
  cleanup(): void;
  flush(ms?: number): Promise<void>;
  waitFor: typeof waitFor;
  fire: typeof fire;
  type: typeof type;
}
export const fire: {
  click(el: any, init?: object): boolean; dblClick(el: any): boolean; input(el: any, value: string): boolean;
  change(el: any, value?: string): boolean; check(el: any, checked?: boolean): boolean;
  keyDown(el: any, key: string, init?: object): boolean; keyUp(el: any, key: string, init?: object): boolean;
  submit(el: any): boolean; focus(el: any): void; blur(el: any): void; mouseEnter(el: any): boolean; scroll(el: any, top?: number): boolean;
};
export function type(el: any, text: string): void;
export function flush(ms?: number): Promise<void>;
export function waitFor<T>(check: () => T | Promise<T>, options?: { timeout?: number; interval?: number }): Promise<T>;
export function renderForTest(ui: () => Child, options?: { container?: any; onError?: (e: unknown) => void }): TestHandle;
export function renderRouter(options: Partial<RouterOptions> & { routes: RouterOptions["routes"] }, wrapper?: () => Child): TestHandle & { router: Router };
export function cleanup(): void;
export function installFakeDom(options?: { url?: string; appId?: string | null }): { window: any; document: any; uninstall(): void };
export class FakeDOM { constructor(html?: string, options?: { url?: string }); window: any }
