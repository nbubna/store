import "fake-indexeddb/auto";
import { store } from "../setup";
import idb from "../../src/extensions/indexeddb";
import type { IndexedDBHelper } from "../../src/extensions/indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("indexeddb extension (with fake-indexeddb)", () => {
  beforeEach(async () => {
    idb.isFake(false);
    idb.config("store2", "store");
    await idb.clear();
  });

  afterEach(() => {
    (store._.idb as IndexedDBHelper).close();
    vi.restoreAllMocks();
  });

  it("attaches store.idb and marks it async", () => {
    expect((store as unknown as Record<string, unknown>).idb).toBe(idb);
    expect(idb._async).toBe(true);
    expect(idb.isFake()).toBe(false);
    expect(idb.toString()).toBe("store[idb]");
  });

  it("supports explicit set, get, has, remove, keys, size, and clear", async () => {
    expect(await idb.set("user", { name: "Ada" })).toBeNull();
    expect(await idb.get("user")).toEqual({ name: "Ada" });
    expect(await idb.has("user")).toBe(true);
    expect(await idb.has("missing")).toBe(false);
    expect(await idb.size()).toBe(1);
    expect(await idb.keys()).toEqual(["user"]);

    expect(await idb.remove("user")).toEqual({ name: "Ada" });
    expect(await idb.get("user")).toBeNull();
    expect(await idb.size()).toBe(0);

    await idb.set("a", 1);
    await idb.set("b", 2);
    await idb.clear();
    expect(await idb.size()).toBe(0);
  });

  it("supports overwrite = false, alt fallback, reviver, and replacer", async () => {
    await idb.set("theme", "dark");
    expect(await idb.set("theme", "light", false)).toBe("light");
    expect(await idb.get("theme")).toBe("dark");

    expect(await idb.get("missing", "default")).toBe("default");

    await idb.set("count", 5, (_k, v) => (typeof v === "number" ? v * 2 : v));
    expect(await idb.get("count")).toBe(10);
    expect(await idb.get("count", (_k, v) => (typeof v === "number" ? v + 1 : v))).toBe(11);
  });

  it("supports shorthand calls for set, get, setAll, getAll, transact, each, and clear", async () => {
    await idb("k", "v");
    expect(await idb("k")).toBe("v");

    await idb({ a: 1, b: 2 });
    expect(await idb()).toEqual({ k: "v", a: 1, b: 2 });

    await idb("a", (n: number | null) => (n ?? 0) + 10);
    expect(await idb("a")).toBe(11);

    const seen: string[] = [];
    await idb((key) => {
      seen.push(key);
      if (seen.length === 1) {
        return false;
      }
      return undefined;
    });
    expect(seen).toHaveLength(1);

    await idb(false);
    expect(await idb.size()).toBe(0);
  });

  it("supports add for arrays, objects, and primitives", async () => {
    await idb.set("list", [1]);
    await idb.add("list", [2, 3]);
    expect(await idb.get("list")).toEqual([1, 2, 3]);

    await idb.set("obj", { a: 1 });
    await idb.add("obj", { b: 2 });
    expect(await idb.get("obj")).toEqual({ a: 1, b: 2 });

    await idb.add("fresh", "hello");
    await idb.add("fresh", " world");
    expect(await idb.get("fresh")).toBe("hello world");
  });

  it("supports async and mutating transact callbacks", async () => {
    await idb.set("profile", { name: "Ada" });
    await idb.transact<{ name: string; role?: string }>("profile", async (obj) => {
      await Promise.resolve();
      if (obj) {
        obj.role = "admin";
      }
    });
    expect(await idb.get("profile")).toEqual({ name: "Ada", role: "admin" });
  });

  it("supports isolated namespaces and namespace-scoped clear", async () => {
    const cart = idb.namespace("cart");
    expect(cart.namespace()).toBe("cart");
    expect(cart.toString()).toBe("store.cart[idb]");

    await idb.set("root", true);
    await cart.set("total", 23.25);
    await cart.set("items", ["book"]);

    expect(await cart.get("total")).toBe(23.25);
    expect(await idb.get("cart.total")).toBe(23.25);
    expect((await cart.keys()).toSorted()).toEqual(["items", "total"]);
    expect(await cart.size()).toBe(2);
    expect(await cart.getAll()).toEqual({ total: 23.25, items: ["book"] });

    await cart.clear();
    expect(await cart.size()).toBe(0);
    expect(await idb.get("root")).toBe(true);
  });

  it("supports config(dbName, storeName) and reopens with the new names", async () => {
    const ret = idb.config("custom-db", "custom-store");
    expect(ret).toBe(idb);
    expect((store._.idb as IndexedDBHelper).dbName).toBe("custom-db");
    expect((store._.idb as IndexedDBHelper).storeName).toBe("custom-store");

    await idb.set("k", "v");
    expect(await idb.get("k")).toBe("v");

    await idb.clear();
    idb.config("store2", "store");
  });

  it("supports opt-in persist() via navigator.storage.persist", async () => {
    // When navigator.storage.persist is unavailable
    expect(await idb.persist()).toBe(false);

    // When navigator.storage.persist is available
    const persistMock = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
    Object.defineProperty(navigator, "storage", {
      value: { persist: persistMock },
      configurable: true,
    });
    expect(await idb.persist()).toBe(true);
    expect(persistMock).toHaveBeenCalledTimes(1);
    Object.defineProperty(navigator, "storage", {
      value: undefined,
      configurable: true,
    });
  });

  it("removes the key when set with undefined", async () => {
    await idb.set("temp", "value");
    expect(await idb.set("temp", undefined)).toBe("value");
    expect(await idb.has("temp")).toBe(false);
  });

  it("propagates IndexedDB open and request errors and handles close on failed open", async () => {
    const fakeReq = {
      error: new DOMException("open failed", "InvalidStateError"),
      onsuccess: null as (() => void) | null,
      onerror: null as (() => void) | null,
      onupgradeneeded: null as (() => void) | null,
    };
    const openSpy = vi.spyOn(indexedDB, "open").mockImplementation(() => {
      queueMicrotask(() => fakeReq.onerror?.());
      return fakeReq as unknown as IDBOpenDBRequest;
    });
    (store._.idb as IndexedDBHelper).close();
    const pendingOpen = (store._.idb as IndexedDBHelper).open();
    // close() while the open promise is rejecting exercises the .catch() guard
    (store._.idb as IndexedDBHelper).close();
    await expect(pendingOpen).rejects.toThrow("open failed");

    openSpy.mockRestore();

    // Exercise requestToPromise's onerror handler
    const fakeGetReq = {
      error: new DOMException("read failed", "UnknownError"),
      onsuccess: null as (() => void) | null,
      onerror: null as (() => void) | null,
    };
    vi.spyOn(IDBObjectStore.prototype, "get").mockImplementation(() => {
      queueMicrotask(() => fakeGetReq.onerror?.());
      return fakeGetReq as unknown as IDBRequest<unknown>;
    });
    await expect(idb.get("x")).rejects.toThrow("read failed");
  });
});

describe("indexeddb extension (in-memory fallback)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("falls back to in-memory storage when forced fake without logging an error", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    idb.isFake(true);
    await idb.clear();

    expect(idb.isFake()).toBe(true);
    await idb.set("offline", { ok: true });
    expect(await idb.get("offline")).toEqual({ ok: true });
    expect(await idb.keys()).toEqual(["offline"]);
    await idb.remove("offline");
    expect(await idb.has("offline")).toBe(false);
    expect(errSpy).not.toHaveBeenCalled();

    idb.isFake(false);
  });

  it("uses real indexedDB by default without calling isFake(false)", async () => {
    vi.resetModules();
    const freshIdb = (await import("../../src/extensions/indexeddb")).default;
    expect(freshIdb.isFake()).toBe(false);
    await freshIdb.set("default-idb", 123);
    expect(await freshIdb.get("default-idb")).toBe(123);
    await freshIdb.clear();
  });

  it("logs a console.error once when indexedDB is unavailable and fallback kicks in", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.resetModules();
    vi.stubGlobal("indexedDB", undefined);

    const freshIdb = (await import("../../src/extensions/indexeddb")).default;
    expect(freshIdb.isFake()).toBe(true);
    await freshIdb.set("a", 1);
    await freshIdb.set("b", 2);
    expect(await freshIdb.get("a")).toBe(1);
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy.mock.calls[0]?.[0]).toContain("store2/indexeddb");
  });
});
