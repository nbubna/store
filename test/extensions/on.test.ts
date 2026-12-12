import { store } from "../setup";
import "../../src/extensions/on";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("on extension", () => {
  beforeEach(() => {
    store.clearAll();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("registers on, off, and once handlers", () => {
    expect(typeof store.on).toBe("function");
    expect(typeof store.off).toBe("function");
    expect(typeof store.once).toBe("function");
  });

  it("delivers parsed storage events for a specific key", () => {
    const events: Array<{ key: string; newValue: unknown; oldValue: unknown }> = [];
    const listener = (e: { key: string; newValue: unknown; oldValue: unknown }) => {
      events.push({ key: e.key, newValue: e.newValue, oldValue: e.oldValue });
    };

    store.on("foo", listener);
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "foo",
        oldValue: JSON.stringify(1),
        newValue: JSON.stringify(2),
        storageArea: localStorage,
      }),
    );
    store.off("foo", listener);

    expect(events).toEqual([{ key: "foo", oldValue: 1, newValue: 2 }]);
  });

  it("filters by namespace and ignores internal test keys", () => {
    const ns = store.namespace("events");
    const received: Array<{ key: string; namespace: string }> = [];
    ns.on("foo", (e: { key: string; namespace: string }) =>
      received.push({ key: e.key, namespace: e.namespace }),
    );

    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "events.foo",
        newValue: JSON.stringify({ a: 1 }),
        storageArea: localStorage,
      }),
    );
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "_-bad-_",
        newValue: JSON.stringify("nope"),
        storageArea: localStorage,
      }),
    );

    expect(received).toEqual([{ key: "foo", namespace: "events" }]);
    ns.clear();
  });

  it("runs once listeners only one time", () => {
    let count = 0;
    const listener = () => {
      count++;
    };
    store.once("once-key", listener);

    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "once-key",
        newValue: JSON.stringify(1),
        storageArea: localStorage,
      }),
    );
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "once-key",
        newValue: JSON.stringify(2),
        storageArea: localStorage,
      }),
    );

    expect(count).toBe(1);
  });

  it("supports listener-only once overload", () => {
    let count = 0;
    store.once(() => {
      count++;
    });
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "any",
        newValue: JSON.stringify(1),
        storageArea: localStorage,
      }),
    );
    expect(count).toBe(1);
  });

  it("exposes event builder on developer tools", () => {
    expect(typeof store._.event).toBe("function");
    const built = store._.event.call(
      store,
      "k",
      new StorageEvent("storage", {
        key: "k",
        newValue: JSON.stringify("v"),
        storageArea: localStorage,
      }),
    );
    expect(built.key).toBe("k");
    expect(built.newValue).toBe("v");
  });

  it("supports listener-only on, off, and once overloads", () => {
    let count = 0;
    const listener = () => {
      count++;
    };

    store.on(listener);
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "any",
        newValue: JSON.stringify(1),
        storageArea: localStorage,
      }),
    );
    store.off(listener);

    store.once(listener);
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "any",
        newValue: JSON.stringify(2),
        storageArea: localStorage,
      }),
    );
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "any",
        newValue: JSON.stringify(3),
        storageArea: localStorage,
      }),
    );

    expect(count).toBe(2);
  });

  it("includes ttl expiry metadata when cache extension is loaded", async () => {
    await import("../../src/extensions/cache");
    store.set("ttl-event", "payload", 60);
    const raw = localStorage.getItem("ttl-event");
    const built = store._.event.call(
      store,
      "ttl-event",
      new StorageEvent("storage", {
        key: "ttl-event",
        newValue: raw,
        storageArea: localStorage,
      }),
    );
    expect(built.expires).toBeDefined();
  });

  it("reads legacy uri and skips expiry metadata for non-ttl values", () => {
    const plain = store._.event.call(
      store,
      "plain",
      new StorageEvent("storage", {
        key: "plain",
        newValue: JSON.stringify("value"),
        storageArea: localStorage,
      }),
    );
    expect(plain.expires).toBeUndefined();

    const withUri = store._.event.call(
      store,
      "plain",
      Object.assign(new StorageEvent("storage", { key: "plain", storageArea: localStorage }), {
        uri: "http://example.test/",
      }),
    );
    expect(withUri.url).toBe("http://example.test/");
  });

  it("registers noop handlers when addEventListener is unavailable", async () => {
    const original = window.addEventListener;
    Object.defineProperty(window, "addEventListener", {
      configurable: true,
      value: undefined,
    });
    vi.resetModules();
    const { store: freshStore } = await import("../setup");
    await import("../../src/extensions/on");
    expect(() => freshStore.on(() => {})).not.toThrow();
    Object.defineProperty(window, "addEventListener", {
      configurable: true,
      value: original,
    });
    vi.resetModules();
    await import("../setup");
    await import("../../src/extensions/on");
  });
});

describe("on extension event info", () => {
  it("omits storageArea and falls back to uri when the event lacks them", () => {
    const info = store._.event.call(store, "k", {
      key: "k",
      newValue: JSON.stringify(1),
      oldValue: null,
      storageArea: null,
      uri: "http://example.test/page",
    });
    expect(info.storageArea).toBeUndefined();
    expect(info.url).toBe("http://example.test/page");
    expect(info.newValue).toBe(1);
  });
});

describe("on extension in-tab events", () => {
  type Change = {
    key: string;
    namespace: string;
    oldValue: unknown;
    newValue: unknown;
    inTab?: boolean;
    storageArea?: unknown;
    originalEvent?: unknown;
  };
  type Listener = (e: Change) => unknown;

  // Listeners and their cleanup, so window-level subscriptions never leak between tests.
  const cleanups: Array<() => void> = [];

  function tabOn(key: string, fn: Listener, target: { on: Function; off: Function } = store) {
    target.on(key, fn, { inTab: true });
    cleanups.push(() => target.off(key, fn));
    return fn;
  }

  function expiredRaw(value: unknown, ago = 10): string {
    return `exp@${Math.floor(Date.now() / 1000) - ago};${JSON.stringify(value)}`;
  }

  beforeEach(async () => {
    await import("../../src/extensions/cache");
  });

  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) {
      cleanup();
    }
    vi.restoreAllMocks();
  });

  it("does not announce this tab's writes to listeners that did not opt in", () => {
    const fn = vi.fn<Listener>();
    store.on("k", fn);
    store.set("k", 1);
    expect(fn).not.toHaveBeenCalled();
  });

  it("announces this tab's writes to listeners that opt in", () => {
    const fn = vi.fn<Listener>();
    tabOn("k", fn);
    store.set("k", 1);
    expect(fn).toHaveBeenCalledTimes(1);
    const change = fn.mock.calls[0][0];
    expect(change.key).toBe("k");
    expect(change.newValue).toBe(1);
    expect(change.inTab).toBe(true);
    expect(change.storageArea).toBe(localStorage);
    expect(change.originalEvent).toBeUndefined();
  });

  it("reports absent old and new values the same way native events do", () => {
    const fn = vi.fn<Listener>();
    tabOn("k", fn);
    store.set("k", 1);
    expect(fn.mock.calls[0][0].oldValue).toBe("");
    store.remove("k");
    expect(fn.mock.calls[1][0].newValue).toBe("");
  });

  it("announces removals with the value that was removed", () => {
    store.set("k", { a: 1 });
    const fn = vi.fn<Listener>();
    tabOn("k", fn);
    store.remove("k");
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0][0].oldValue).toEqual({ a: 1 });
  });

  it("announces each key that clear() removes, so a key listener hears about it", () => {
    store.set("a", 1);
    store.set("b", 2);
    const a = vi.fn<Listener>();
    const b = vi.fn<Listener>();
    tabOn("a", a);
    tabOn("b", b);
    store.clear();
    expect(a).toHaveBeenCalledTimes(1);
    expect(a.mock.calls[0][0].oldValue).toBe(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(b.mock.calls[0][0].oldValue).toBe(2);
  });

  it("announces namespaced clear() per key as well", () => {
    const cart = store.namespace("cart");
    cart.set("x", 1);
    const fn = vi.fn<Listener>();
    tabOn("x", fn, cart);
    cart.clear();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0][0].key).toBe("x");
  });

  it("applies the namespace filter to in-tab events", () => {
    const cart = store.namespace("cart");
    const fn = vi.fn<Listener>();
    tabOn("x", fn, cart);
    store.set("x", 1);
    expect(fn).not.toHaveBeenCalled();
    cart.set("x", 2);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0][0].key).toBe("x");
    expect(fn.mock.calls[0][0].namespace).toBe("cart");
  });

  it("applies the storage area filter to in-tab events", () => {
    const fn = vi.fn<Listener>();
    tabOn("k", fn);
    store.session.set("k", 1);
    expect(fn).not.toHaveBeenCalled();
    store.set("k", 2);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0][0].newValue).toBe(2);
  });

  it("does not announce writes that leave the value unchanged", () => {
    store.set("k", 1);
    const fn = vi.fn<Listener>();
    tabOn("k", fn);
    store.set("k", 1);
    store.set("k", 2, false);
    expect(fn).not.toHaveBeenCalled();
  });

  it("does not announce a write that throws", () => {
    const fn = vi.fn<Listener>();
    tabOn("k", fn);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("disk failure");
    });
    expect(() => store.set("k", 1)).toThrow("disk failure");
    expect(fn).not.toHaveBeenCalled();
  });

  it("dispatches a store:change window event with the raw values", () => {
    const seen: CustomEvent[] = [];
    const capture = (e: Event) => seen.push(e as CustomEvent);
    tabOn("k", () => {});
    window.addEventListener("store:change", capture);
    try {
      store.set("k", { a: 1 });
    } finally {
      window.removeEventListener("store:change", capture);
    }
    expect(seen).toHaveLength(1);
    expect(seen[0].detail).toEqual({
      area: localStorage,
      key: "k",
      oldValue: null,
      newValue: JSON.stringify({ a: 1 }),
    });
  });

  it("supports the listener-only overload with the in-tab option", () => {
    const fn = vi.fn<Listener>();
    store.on(fn, { inTab: true });
    cleanups.push(() => store.off(fn));
    store.set("any", 1);
    expect(fn).toHaveBeenCalledTimes(1);
    store.off(fn);
    store.set("any", 2);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("delivers each change once to an opted-in listener, from this tab and from others", () => {
    const native = vi.fn<Listener>();
    const inTab = vi.fn<Listener>();
    store.on("k", native);
    tabOn("k", inTab);
    store.set("k", 1);
    expect(inTab).toHaveBeenCalledTimes(1);
    expect(inTab.mock.calls[0][0].inTab).toBe(true);
    expect(native).not.toHaveBeenCalled();

    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "k",
        oldValue: JSON.stringify(1),
        newValue: JSON.stringify(2),
        storageArea: localStorage,
      }),
    );
    expect(native).toHaveBeenCalledTimes(1);
    expect(native.mock.calls[0][0].inTab).toBe(false);
    // The opted-in listener hears the other tab's change too, once.
    expect(inTab).toHaveBeenCalledTimes(2);
    expect(inTab.mock.calls[1][0].inTab).toBe(false);
    store.off("k", native);
  });

  it("removes in-tab subscriptions with off, and runs once listeners only once", () => {
    const off = vi.fn<Listener>();
    tabOn("k", off);
    store.off("k", off);
    store.set("k", 1);
    expect(off).not.toHaveBeenCalled();

    const once = vi.fn<Listener>();
    store.once("k", once, { inTab: true });
    store.set("k", 2);
    store.set("k", 3);
    expect(once).toHaveBeenCalledTimes(1);
  });

  it("keeps a throwing handler from breaking the write, and reports the error", () => {
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => {
      e.preventDefault();
      errors.push(e.error);
    };
    window.addEventListener("error", onError);
    try {
      tabOn("k", () => {
        throw new Error("handler bug");
      });
      expect(() => store.set("k", 1)).not.toThrow();
      expect(store.get("k")).toBe(1);
      expect(errors).toEqual([new Error("handler bug")]);
    } finally {
      window.removeEventListener("error", onError);
    }
  });

  it("stops when a handler writes the value it already has", () => {
    const fn = vi.fn<Listener>(() => {
      store.set("k", 2);
    });
    tabOn("k", fn);
    store.set("k", 1);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(store.get("k")).toBe(2);
  });

  it("treats an expired entry as absent when it is overwritten", () => {
    localStorage.setItem("k", expiredRaw("old"));
    const fn = vi.fn<Listener>();
    tabOn("k", fn);
    store.set("k", 2);
    expect(fn.mock.calls[0][0].oldValue).toBe("");
    expect(fn.mock.calls[0][0].newValue).toBe(2);
  });

  it("does not announce expired entries that are removed lazily or by flush", () => {
    localStorage.setItem("lazy", expiredRaw("old"));
    localStorage.setItem("swept", expiredRaw("old"));
    const fn = vi.fn<Listener>();
    tabOn("lazy", fn);
    tabOn("swept", fn);
    expect(store.get("lazy")).toBeNull();
    // "lazy" was already removed by the get() above, so only "swept" is left to flush.
    expect(store.flush()).toBe(1);
    expect(fn).not.toHaveBeenCalled();
  });

  it("does no extra storage reads or dispatches while no in-tab listener exists", () => {
    const dispatch = vi.spyOn(window, "dispatchEvent");
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    store.set("quiet", 1);
    expect(dispatch).not.toHaveBeenCalled();
    const readsForSet = getItem.mock.calls.length;

    getItem.mockClear();
    store.get("quiet");
    expect(readsForSet).toBe(getItem.mock.calls.length);
  });

  it("exposes the in-tab flag on the event builder", () => {
    const built = store._.event.call(
      store,
      "k",
      { key: "k", newValue: JSON.stringify(1), oldValue: null, storageArea: localStorage },
      true,
    );
    expect(built.inTab).toBe(true);
    expect(built.originalEvent).toBeUndefined();
  });

  it("announces in-tab changes without the cache extension loaded", async () => {
    vi.resetModules();
    const { store: bare } = await import("../setup");
    await import("../../src/extensions/on");
    const fn = vi.fn<Listener>();
    bare.on("bare", fn, { inTab: true });
    try {
      bare.set("bare", 1);
      expect(fn).toHaveBeenCalledTimes(1);
      expect(fn.mock.calls[0][0].newValue).toBe(1);
      expect(fn.mock.calls[0][0].expires).toBeUndefined();
    } finally {
      bare.off("bare", fn);
      vi.resetModules();
      await import("../setup");
      await import("../../src/extensions/cache");
    }
  });

  it("hears each change once when the same listener is registered twice for a key", () => {
    const fn = vi.fn<Listener>();
    tabOn("k", fn);
    tabOn("k", fn);
    store.set("k", 1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("off removes both the native and the in-tab subscription for a key", () => {
    const fn = vi.fn<Listener>();
    tabOn("k", fn);
    store.off("k", fn);
    store.set("k", 1);
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "k",
        newValue: JSON.stringify(2),
        storageArea: localStorage,
      }),
    );
    expect(fn).not.toHaveBeenCalled();
  });

  it("does nothing when off is called for a listener that was never registered", () => {
    const fn = vi.fn<Listener>();
    expect(() => store.off("never", fn)).not.toThrow();
    expect(() => store.off(fn)).not.toThrow();
  });

  it("marks native events as not made in this tab", () => {
    const fn = vi.fn<Listener>();
    store.on("native", fn);
    cleanups.push(() => store.off("native", fn));
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "native",
        newValue: JSON.stringify(1),
        storageArea: localStorage,
      }),
    );
    expect(fn.mock.calls[0][0].inTab).toBe(false);
    expect(fn.mock.calls[0][0].originalEvent).toBeDefined();
  });

  it("does not announce expired entries that clear() removes", () => {
    localStorage.setItem("stale", expiredRaw("old"));
    store.set("fresh", 1);
    const stale = vi.fn<Listener>();
    const fresh = vi.fn<Listener>();
    tabOn("stale", stale);
    tabOn("fresh", fresh);
    store.clear();
    expect(stale).not.toHaveBeenCalled();
    expect(fresh).toHaveBeenCalledTimes(1);
    expect(fresh.mock.calls[0][0].oldValue).toBe(1);
  });
});

describe("on extension utilities on _", () => {
  type Info = {
    key: string;
    namespace: string;
    oldValue: unknown;
    newValue: unknown;
    inTab?: boolean;
  };
  type Handler = (e: Info) => unknown;

  const _ = store._;
  const cleanups: Array<() => void> = [];

  function expiredRaw(value: unknown): string {
    return `exp@${Math.floor(Date.now() / 1000) - 10};${JSON.stringify(value)}`;
  }

  /** Registers an in-tab listener the way store.on does, and remembers how to undo it. */
  function watch(key: string, fn: Handler) {
    _.listen(store, key, fn, true);
    cleanups.push(() => _.unlisten(fn, key));
  }

  function storageEvent(init: StorageEventInit) {
    return new StorageEvent("storage", { storageArea: localStorage, ...init });
  }

  function change(detail: { area: unknown; key: string; oldValue: unknown; newValue: unknown }) {
    return new CustomEvent("store:change", { detail });
  }

  beforeEach(async () => {
    await import("../../src/extensions/cache");
  });

  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) {
      cleanup();
    }
    vi.restoreAllMocks();
  });

  describe("_.onArgs", () => {
    const fn = (() => {}) as unknown as Handler;

    it("reads (key, fn)", () => {
      expect(_.onArgs("k", fn)).toEqual({ key: "k", fn, opts: {} });
    });

    it("reads (key, fn, opts)", () => {
      expect(_.onArgs("k", fn, { inTab: true })).toEqual({ key: "k", fn, opts: { inTab: true } });
    });

    it("reads (fn) as a listener for every key", () => {
      expect(_.onArgs(fn)).toEqual({ key: "", fn, opts: {} });
    });

    it("reads (fn, opts)", () => {
      expect(_.onArgs(fn, { inTab: true })).toEqual({ key: "", fn, opts: { inTab: true } });
    });
  });

  describe("_.dispatch", () => {
    function captureChanges() {
      const seen: CustomEvent[] = [];
      const capture = (e: Event) => seen.push(e as CustomEvent);
      window.addEventListener("store:change", capture);
      cleanups.push(() => window.removeEventListener("store:change", capture));
      return seen;
    }

    it("dispatches a store:change event and returns true when the values differ", () => {
      const seen = captureChanges();
      expect(_.dispatch(localStorage, "k", "1", "2")).toBe(true);
      expect(seen).toHaveLength(1);
      expect(seen[0].detail).toEqual({
        area: localStorage,
        key: "k",
        oldValue: "1",
        newValue: "2",
      });
    });

    it("announces additions and removals, where one side is null", () => {
      const seen = captureChanges();
      expect(_.dispatch(localStorage, "k", null, "1")).toBe(true);
      expect(_.dispatch(localStorage, "k", "1", null)).toBe(true);
      expect(seen).toHaveLength(2);
    });

    it("dispatches nothing and returns false when the values are the same", () => {
      const seen = captureChanges();
      expect(_.dispatch(localStorage, "k", "1", "1")).toBe(false);
      expect(_.dispatch(localStorage, "k", null, null)).toBe(false);
      expect(seen).toHaveLength(0);
    });

    it("works for extensions that write storage themselves", () => {
      const fn = vi.fn<Handler>();
      watch("custom", fn);
      localStorage.setItem("custom", JSON.stringify("direct"));
      _.dispatch(localStorage, "custom", null, JSON.stringify("direct"));
      expect(fn).toHaveBeenCalledTimes(1);
      expect(fn.mock.calls[0][0].newValue).toBe("direct");
      expect(fn.mock.calls[0][0].inTab).toBe(true);
    });
  });

  describe("_.getLive", () => {
    it("returns the raw stored string, or null when there is none", () => {
      localStorage.setItem("k", JSON.stringify({ a: 1 }));
      expect(_.getLive(localStorage, "k")).toBe('{"a":1}');
      expect(_.getLive(localStorage, "missing")).toBeNull();
    });

    it("reads through _.get, so extensions that hook it are honored", () => {
      const get = vi.spyOn(_, "get").mockReturnValue("hooked");
      expect(_.getLive(localStorage, "anything")).toBe("hooked");
      expect(get).toHaveBeenCalledWith(localStorage, "anything");
    });

    it("treats an expired entry as absent and removes it without announcing", () => {
      const fn = vi.fn<Handler>();
      watch("stale", fn);
      localStorage.setItem("stale", expiredRaw("old"));
      expect(_.getLive(localStorage, "stale")).toBeNull();
      expect(localStorage.getItem("stale")).toBeNull();
      expect(fn).not.toHaveBeenCalled();
    });

    it("keeps announcing normally after a read that throws", () => {
      const fn = vi.fn<Handler>();
      watch("k", fn);
      vi.spyOn(_, "get").mockImplementationOnce(() => {
        throw new Error("read failed");
      });
      expect(() => _.getLive(localStorage, "k")).toThrow("read failed");
      store.set("k", 1);
      expect(fn).toHaveBeenCalledTimes(1);
    });
  });

  describe("_.getLiveAll", () => {
    it("returns every live key with its raw value", () => {
      store.set("a", 1);
      store.set("b", "two");
      const all = _.getLiveAll(localStorage);
      expect(all.toSorted()).toEqual([
        ["a", "1"],
        ["b", '"two"'],
      ]);
    });

    it("skips, and removes, expired entries, even a run of them", () => {
      for (let i = 0; i < 5; i++) {
        localStorage.setItem(`stale${i}`, expiredRaw(i));
      }
      store.set("fresh", 1);
      expect(_.getLiveAll(localStorage)).toEqual([["fresh", "1"]]);
      expect(localStorage.length).toBe(1);
    });

    it("returns an empty list for an empty area", () => {
      expect(_.getLiveAll(_.storage("empty"))).toEqual([]);
    });

    it("walks the area through _.length, _.key and _.getLive", () => {
      store.set("a", 1);
      const length = vi.spyOn(_, "length");
      const key = vi.spyOn(_, "key");
      const live = vi.spyOn(_, "getLive");
      _.getLiveAll(localStorage);
      expect(length).toHaveBeenCalledWith(localStorage);
      expect(key).toHaveBeenCalledWith(localStorage, 0);
      expect(live).toHaveBeenCalledWith(localStorage, "a");
    });
  });

  describe("_.onWrite", () => {
    it("just runs the write, with no extra reads, while nobody is watching", () => {
      expect(_.watching).toBe(0);
      const live = vi.spyOn(_, "getLive");
      const announce = vi.spyOn(_, "dispatch");
      expect(_.onWrite(localStorage, "k", () => "result")).toBe("result");
      expect(live).not.toHaveBeenCalled();
      expect(announce).not.toHaveBeenCalled();
    });

    it("announces the change a write makes to the key, and returns the write's result", () => {
      watch("other", () => {});
      const announce = vi.spyOn(_, "dispatch");
      const result = _.onWrite(localStorage, "k", () => {
        localStorage.setItem("k", JSON.stringify(1));
        return "done";
      });
      expect(result).toBe("done");
      expect(announce).toHaveBeenCalledWith(localStorage, "k", null, "1");
    });

    it("announces nothing when the write leaves the value as it was", () => {
      localStorage.setItem("k", JSON.stringify(1));
      const fn = vi.fn<Handler>();
      watch("k", fn);
      _.onWrite(localStorage, "k", () => localStorage.setItem("k", JSON.stringify(1)));
      expect(fn).not.toHaveBeenCalled();
    });

    it("lets a failing write throw without announcing anything", () => {
      const fn = vi.fn<Handler>();
      watch("k", fn);
      expect(() =>
        _.onWrite(localStorage, "k", () => {
          throw new Error("write failed");
        }),
      ).toThrow("write failed");
      expect(fn).not.toHaveBeenCalled();
    });

    it("reads and announces through _.getLive and _.dispatch, so extensions can hook them", () => {
      watch("other", () => {});
      const live = vi.spyOn(_, "getLive");
      const announce = vi.spyOn(_, "dispatch").mockReturnValue(false);
      _.onWrite(localStorage, "k", () => localStorage.setItem("k", JSON.stringify(1)));
      expect(live).toHaveBeenCalledTimes(2);
      expect(announce).toHaveBeenCalledTimes(1);
    });

    it("is quiet while _.getLive is reading, so lazy expiry does not announce", () => {
      const fn = vi.fn<Handler>();
      watch("stale", fn);
      localStorage.setItem("stale", expiredRaw("old"));
      const announce = vi.spyOn(_, "dispatch");
      store.get("stale");
      expect(announce).not.toHaveBeenCalledWith(localStorage, "stale", expect.anything(), null);
      expect(fn).not.toHaveBeenCalled();
    });
  });

  describe("_.onWriteAll", () => {
    it("just runs the write while nobody is watching", () => {
      const liveAll = vi.spyOn(_, "getLiveAll");
      expect(_.onWriteAll(localStorage, () => "result")).toBe("result");
      expect(liveAll).not.toHaveBeenCalled();
    });

    it("announces the change to every key that was present, and returns the result", () => {
      store.set("a", 1);
      store.set("b", 2);
      watch("a", () => {});
      const announce = vi.spyOn(_, "dispatch");
      const result = _.onWriteAll(localStorage, () => {
        localStorage.clear();
        return "cleared";
      });
      expect(result).toBe("cleared");
      expect(announce).toHaveBeenCalledTimes(2);
      expect(announce).toHaveBeenCalledWith(localStorage, "a", "1", null);
      expect(announce).toHaveBeenCalledWith(localStorage, "b", "2", null);
    });

    it("does not announce keys whose value the write left alone, or expired ones", () => {
      localStorage.setItem("stale", expiredRaw("old"));
      store.set("kept", 1);
      const fn = vi.fn<Handler>();
      watch("kept", fn);
      watch("stale", fn);
      _.onWriteAll(localStorage, () => {});
      expect(fn).not.toHaveBeenCalled();
    });
  });

  describe("_.listener", () => {
    it("handles a native storage event for a matching key", () => {
      const fn = vi.fn<Handler>(() => "handled");
      const listener = _.listener(store, "k", fn, false);
      const returned = listener(
        storageEvent({ key: "k", oldValue: JSON.stringify(1), newValue: JSON.stringify(2) }),
      );
      expect(returned).toBe("handled");
      expect(fn).toHaveBeenCalledTimes(1);
      expect(fn.mock.calls[0][0]).toMatchObject({
        key: "k",
        oldValue: 1,
        newValue: 2,
        inTab: false,
      });
    });

    it("runs the handler with the store as this", () => {
      const fn = vi.fn<Handler>();
      const ns = store.namespace("scope");
      _.listener(ns, "k", fn, false)(storageEvent({ key: "scope.k", newValue: JSON.stringify(1) }));
      expect(fn.mock.contexts[0]).toBe(ns);
    });

    it("ignores other keys, other namespaces, other areas and internal test keys", () => {
      const fn = vi.fn<Handler>();
      const ns = store.namespace("scope");
      const listener = _.listener(ns, "k", fn, false);
      listener(storageEvent({ key: "scope.other", newValue: "1" }));
      listener(storageEvent({ key: "k", newValue: "1" }));
      listener(storageEvent({ key: "scope.k", newValue: "1", storageArea: sessionStorage }));
      _.listener(store, "", fn, false)(storageEvent({ key: "_-bad-_", newValue: "1" }));
      expect(fn).not.toHaveBeenCalled();
    });

    it("handles every key when the key is empty", () => {
      const fn = vi.fn<Handler>();
      const listener = _.listener(store, "", fn, false);
      listener(storageEvent({ key: "a", newValue: "1" }));
      listener(storageEvent({ key: "b", newValue: "2" }));
      expect(fn).toHaveBeenCalledTimes(2);
    });

    it("handles a store:change event, reading its detail", () => {
      const fn = vi.fn<Handler>();
      _.listener(
        store,
        "k",
        fn,
        true,
      )(change({ area: localStorage, key: "k", oldValue: null, newValue: JSON.stringify(5) }));
      expect(fn).toHaveBeenCalledTimes(1);
      const info = fn.mock.calls[0][0] as Info & { originalEvent?: unknown; storageArea?: unknown };
      expect(info).toMatchObject({ key: "k", newValue: 5, inTab: true });
      expect(info.storageArea).toBe(localStorage);
      expect(info.originalEvent).toBeUndefined();
    });

    it("ignores a store:change event for another area", () => {
      const fn = vi.fn<Handler>();
      _.listener(
        store,
        "k",
        fn,
        true,
      )(change({ area: sessionStorage, key: "k", oldValue: null, newValue: "1" }));
      expect(fn).not.toHaveBeenCalled();
    });
  });

  describe("_.listen and _.unlisten", () => {
    it("listen registers a native listener only, unless told it is in-tab", () => {
      const fn = vi.fn<Handler>();
      _.listen(store, "k", fn, false);
      cleanups.push(() => _.unlisten(fn, "k"));
      expect(_.watching).toBe(0);
      window.dispatchEvent(storageEvent({ key: "k", newValue: JSON.stringify(1) }));
      store.set("k", 2);
      expect(fn).toHaveBeenCalledTimes(1);
      expect(fn.mock.calls[0][0].inTab).toBe(false);
    });

    it("listen with in-tab registers a store:change listener and counts it in _.watching", () => {
      const fn = vi.fn<Handler>();
      watch("k", fn);
      expect(_.watching).toBe(1);
      store.set("k", 1);
      expect(fn).toHaveBeenCalledTimes(1);
      expect(fn.mock.calls[0][0].inTab).toBe(true);
    });

    it("registering the same listener for the same key and source again does nothing", () => {
      const fn = vi.fn<Handler>();
      watch("k", fn);
      _.listen(store, "k", fn, true);
      expect(_.watching).toBe(1);
      store.set("k", 1);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it("keeps native and in-tab subscriptions for the same listener and key apart", () => {
      const fn = vi.fn<Handler>();
      _.listen(store, "k", fn, false);
      watch("k", fn);
      expect(_.watching).toBe(1);
      _.unlisten(fn, "k");
      expect(_.watching).toBe(0);
      store.set("k", 1);
      window.dispatchEvent(storageEvent({ key: "k", newValue: JSON.stringify(2) }));
      expect(fn).not.toHaveBeenCalled();
    });

    it("tells apart the same listener on different keys", () => {
      const fn = vi.fn<Handler>();
      watch("a", fn);
      watch("b", fn);
      expect(_.watching).toBe(2);
      _.unlisten(fn, "a");
      expect(_.watching).toBe(1);
      store.set("a", 1);
      store.set("b", 1);
      expect(fn).toHaveBeenCalledTimes(1);
      expect(fn.mock.calls[0][0].key).toBe("b");
    });

    it("unlisten does nothing for a listener that was never registered", () => {
      expect(() => _.unlisten(() => {}, "never")).not.toThrow();
      expect(_.watching).toBe(0);
    });

    it("unlisten is safe to repeat", () => {
      const fn = vi.fn<Handler>();
      watch("k", fn);
      _.unlisten(fn, "k");
      _.unlisten(fn, "k");
      expect(_.watching).toBe(0);
    });
  });
});
