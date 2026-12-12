import { vi } from "vitest";

/**
 * Loads a module while a browser global (`window` or `document`) is undefined, to exercise the
 * Node/SSR code paths that jsdom would otherwise hide. Modules are reset before and after so the
 * fresh copy never leaks into other tests.
 */
export async function importWithout<T>(
  name: "window" | "document",
  load: () => Promise<T>,
): Promise<T> {
  vi.resetModules();
  vi.stubGlobal(name, undefined);
  try {
    return await load();
  } finally {
    vi.unstubAllGlobals();
    vi.resetModules();
  }
}

/** Adds an enumerable property to Object.prototype so `for...in` sees an inherited key. */
export function withInheritedEnumerable<T>(key: string, fn: () => T): T {
  // oxlint-disable-next-line no-extend-native
  Object.defineProperty(Object.prototype, key, {
    value: 1,
    enumerable: true,
    configurable: true,
    writable: true,
  });
  try {
    return fn();
  } finally {
    delete (Object.prototype as unknown as Record<string, unknown>)[key];
  }
}
