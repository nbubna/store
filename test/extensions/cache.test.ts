import { store } from "../setup";
import "../../src/extensions/cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Raw storage value for an entry whose ttl ended `ago` seconds in the past. */
function expired(value: unknown, ago = 10): string {
  return `exp@${Math.floor(Date.now() / 1000) - ago};${JSON.stringify(value)}`;
}

/** Raw storage value for an entry that is still live. */
function live(value: unknown, ahead = 600): string {
  return `exp@${Math.floor(Date.now() / 1000) + ahead};${JSON.stringify(value)}`;
}

describe("cache extension", () => {
  beforeEach(() => {
    store.clearAll();
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stores ttl metadata in raw storage", () => {
    store.set("ttl", "ok", 60);
    expect(store.has("ttl")).toBe(true);
    const raw = localStorage.getItem("ttl");
    expect(raw?.startsWith("exp@")).toBe(true);
    expect(raw?.includes(";")).toBe(true);
  });

  it("returns parsed values while ttl is active", () => {
    store.set("fresh", { a: 1 }, 120);
    expect(store.get("fresh")).toEqual({ a: 1 });
  });

  it("expires values after ttl elapses", () => {
    store.set("time", "in", 100);
    expect(store.get("time")).toBe("in");

    vi.useFakeTimers();
    store.set("time", "out", 0.001);
    vi.advanceTimersByTime(2);
    expect(store.get("time")).toBeNull();
    vi.useRealTimers();
  });

  it("strips ttl prefix during parse", () => {
    const raw = `exp@${Math.floor(Date.now() / 1000) + 60};${JSON.stringify("payload")}`;
    expect(store._.parse(raw)).toBe("payload");
  });

  it("exposes cache helpers on developer tools", () => {
    expect(typeof store._.expires).toBe("function");
    expect(typeof store._.when).toBe("function");
    expect(typeof store._.cache).toBe("function");
    expect(store._.expires("exp@123;value")).toBe(123);
  });

  describe("_.cache", () => {
    it("returns the raw stored string while the ttl is active, ttl metadata included", () => {
      const raw = live("v");
      localStorage.setItem("k", raw);
      expect(store._.cache(localStorage, "k")).toBe(raw);
    });

    it("returns the raw stored string for entries without a ttl", () => {
      localStorage.setItem("k", JSON.stringify("v"));
      expect(store._.cache(localStorage, "k")).toBe('"v"');
    });

    it("returns null for a missing key", () => {
      expect(store._.cache(localStorage, "missing")).toBeNull();
    });

    it("returns undefined and removes the entry once it has expired", () => {
      localStorage.setItem("k", expired("v"));
      expect(store._.cache(localStorage, "k")).toBeUndefined();
      expect(localStorage.getItem("k")).toBeNull();
    });

    it("removes expired entries through _.remove so extensions can see the removal", () => {
      const remove = vi.spyOn(store._, "remove");
      localStorage.setItem("k", expired("v"));
      store._.cache(localStorage, "k");
      expect(remove).toHaveBeenCalledWith(localStorage, "k");
    });
  });

  describe("_.flush", () => {
    it("removes the expired entries from an area and returns how many it removed", () => {
      localStorage.setItem("stale", expired(1));
      localStorage.setItem("fresh", live(2));
      localStorage.setItem("plain", JSON.stringify(3));
      expect(store._.flush(localStorage)).toBe(1);
      expect(localStorage.getItem("stale")).toBeNull();
      expect(localStorage.getItem("fresh")).not.toBeNull();
      expect(localStorage.getItem("plain")).not.toBeNull();
    });

    it("works on any Storage-like area, such as fake storage", () => {
      const area = store._.storage("scratch");
      area.setItem("stale", expired(1));
      area.setItem("fresh", live(2));
      expect(store._.flush(area)).toBe(1);
      expect(area.length).toBe(1);
      expect(area.getItem("fresh")).not.toBeNull();
    });

    it("returns 0 for an empty area", () => {
      expect(store._.flush(store._.storage("empty"))).toBe(0);
    });

    it("removes every entry in a run of consecutive expired entries", () => {
      const area = store._.storage("run");
      for (let i = 0; i < 6; i++) {
        area.setItem(`stale${i}`, expired(i));
      }
      area.setItem("fresh", live("kept"));
      expect(store._.flush(area)).toBe(6);
      expect(area.length).toBe(1);
    });

    it("only considers keys the optional filter accepts", () => {
      localStorage.setItem("mine.stale", expired(1));
      localStorage.setItem("theirs.stale", expired(2));
      const accepted: string[] = [];
      const flushed = store._.flush(localStorage, (key) => {
        accepted.push(key);
        return key.startsWith("mine.");
      });
      expect(flushed).toBe(1);
      expect(accepted.toSorted()).toEqual(["mine.stale", "theirs.stale"]);
      expect(localStorage.getItem("mine.stale")).toBeNull();
      expect(localStorage.getItem("theirs.stale")).not.toBeNull();
    });

    it("does not consult the filter for slots that report no key", () => {
      localStorage.setItem("stale", expired(1));
      vi.spyOn(store._, "key").mockReturnValueOnce(null);
      const filter = vi.fn<(key: string) => boolean>(() => true);
      expect(store._.flush(localStorage, filter)).toBe(0);
      expect(filter).not.toHaveBeenCalled();
      expect(localStorage.getItem("stale")).not.toBeNull();
    });

    it("goes through the overridable core utilities, so extensions can hook in", () => {
      localStorage.setItem("stale", expired(1));
      localStorage.setItem("fresh", live(2));
      const length = vi.spyOn(store._, "length");
      const key = vi.spyOn(store._, "key");
      const remove = vi.spyOn(store._, "remove");

      expect(store._.flush(localStorage)).toBe(1);

      expect(length).toHaveBeenCalledWith(localStorage);
      expect(key).toHaveBeenCalledWith(localStorage, 0);
      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove).toHaveBeenCalledWith(localStorage, "stale");
    });
  });

  describe("flush", () => {
    it("is added only once the extension is imported", async () => {
      vi.resetModules();
      try {
        const { default: fresh } = await import("store2");
        const early = fresh.namespace("early");
        expect(fresh.flush).toBeUndefined();
        expect(fresh.flushAll).toBeUndefined();
        expect(early.flush).toBeUndefined();

        await import("../../src/extensions/cache");
        expect(typeof fresh.flush).toBe("function");
        expect(typeof fresh.flushAll).toBe("function");
        expect(typeof fresh.session.flush).toBe("function");
        expect(typeof early.flush).toBe("function");
        expect(typeof fresh.namespace("late").flush).toBe("function");
      } finally {
        vi.resetModules();
      }
    });

    it("removes expired entries and returns how many it removed", () => {
      localStorage.setItem("stale", expired("old"));
      localStorage.setItem("also-stale", expired("older", 3600));
      expect(store.flush()).toBe(2);
      expect(localStorage.getItem("stale")).toBeNull();
      expect(localStorage.getItem("also-stale")).toBeNull();
    });

    it("keeps live ttl entries and entries without a ttl", () => {
      localStorage.setItem("stale", expired("old"));
      localStorage.setItem("fresh", live("new"));
      store.set("plain", { a: 1 });
      expect(store.flush()).toBe(1);
      expect(store.get("fresh")).toBe("new");
      expect(store.get("plain")).toEqual({ a: 1 });
      expect(store.keys().toSorted()).toEqual(["fresh", "plain"]);
    });

    it("returns 0 and changes nothing when nothing has expired", () => {
      store.set("a", 1);
      store.set("b", 2, 60);
      expect(store.flush()).toBe(0);
      expect(store.keys().toSorted()).toEqual(["a", "b"]);
    });

    it("returns 0 for an empty area", () => {
      expect(store.flush()).toBe(0);
    });

    it("removes every entry in a run of consecutive expired entries", () => {
      for (let i = 0; i < 8; i++) {
        localStorage.setItem(`stale${i}`, expired(i));
      }
      localStorage.setItem("fresh", live("kept"));
      expect(store.flush()).toBe(8);
      expect(localStorage.length).toBe(1);
      expect(store.get("fresh")).toBe("kept");
    });

    it("treats an entry that expires right now as expired", () => {
      localStorage.setItem("edge", expired("now", 0));
      expect(store.flush()).toBe(1);
      expect(localStorage.getItem("edge")).toBeNull();
    });

    it("ignores entries whose ttl metadata is malformed", () => {
      localStorage.setItem("odd", `exp@soon;${JSON.stringify("x")}`);
      expect(store.flush()).toBe(0);
      expect(localStorage.getItem("odd")).not.toBeNull();
    });

    it("only flushes the storage area it is called on", () => {
      localStorage.setItem("stale", expired("local"));
      sessionStorage.setItem("stale", expired("session"));
      expect(store.session.flush()).toBe(1);
      expect(sessionStorage.getItem("stale")).toBeNull();
      expect(localStorage.getItem("stale")).not.toBeNull();

      expect(store.local.flush()).toBe(1);
      expect(localStorage.getItem("stale")).toBeNull();
    });

    it("works on the in-memory page area", () => {
      store.page._area.setItem("stale", expired("page"));
      store.page._area.setItem("fresh", live("page"));
      expect(store.page.flush()).toBe(1);
      expect(store.page.keys()).toEqual(["fresh"]);
    });

    it("only flushes keys inside the namespace it is called on", () => {
      localStorage.setItem("cart.old", expired("cart"));
      localStorage.setItem("cart.new", live("cart"));
      localStorage.setItem("other.old", expired("other"));
      localStorage.setItem("bare", expired("bare"));

      const cart = store.namespace("cart");
      expect(cart.flush()).toBe(1);
      expect(localStorage.getItem("cart.old")).toBeNull();
      expect(localStorage.getItem("cart.new")).not.toBeNull();
      expect(localStorage.getItem("other.old")).not.toBeNull();
      expect(localStorage.getItem("bare")).not.toBeNull();
    });

    it("flushes the whole area, namespaces included, when called on the root store", () => {
      localStorage.setItem("cart.old", expired("cart"));
      localStorage.setItem("bare", expired("bare"));
      expect(store.flush()).toBe(2);
      expect(localStorage.length).toBe(0);
    });

    it("flushes a namespace within its own storage area", () => {
      localStorage.setItem("cart.old", expired("local"));
      sessionStorage.setItem("cart.old", expired("session"));
      expect(store.namespace("cart").session.flush()).toBe(1);
      expect(sessionStorage.getItem("cart.old")).toBeNull();
      expect(localStorage.getItem("cart.old")).not.toBeNull();
    });

    it("flushAll flushes every storage area and returns the combined count", () => {
      localStorage.setItem("a", expired(1));
      sessionStorage.setItem("b", expired(2));
      store.page._area.setItem("c", expired(3));
      localStorage.setItem("kept", live(4));

      expect(store.flushAll()).toBe(3);
      expect(localStorage.getItem("a")).toBeNull();
      expect(sessionStorage.getItem("b")).toBeNull();
      expect(store.page.keys()).toEqual([]);
      expect(store.get("kept")).toBe(4);
    });

    it("flushAll stays within the namespace it is called on", () => {
      localStorage.setItem("cart.a", expired(1));
      localStorage.setItem("other", expired(2));
      sessionStorage.setItem("cart.b", expired(3));
      sessionStorage.setItem("other", expired(4));

      expect(store.namespace("cart").flushAll()).toBe(2);
      expect(localStorage.getItem("cart.a")).toBeNull();
      expect(sessionStorage.getItem("cart.b")).toBeNull();
      expect(localStorage.getItem("other")).not.toBeNull();
      expect(sessionStorage.getItem("other")).not.toBeNull();
    });

    it("leaves the called-on store pointed at its own area after flushAll", () => {
      store.session.flushAll();
      store.session.set("where", "session");
      expect(sessionStorage.getItem("where")).not.toBeNull();
      expect(localStorage.getItem("where")).toBeNull();
    });
  });

  describe("quota errors", () => {
    const quotaErrors: Array<[string, () => Error]> = [
      [
        "QuotaExceededError (modern browsers)",
        () => new DOMException("full", "QuotaExceededError"),
      ],
      [
        "QUOTA_EXCEEDED_ERR (legacy)",
        () => Object.assign(new Error("full"), { name: "QUOTA_EXCEEDED_ERR" }),
      ],
      [
        "NS_ERROR_DOM_QUOTA_REACHED (legacy Firefox)",
        () => Object.assign(new Error("full"), { name: "NS_ERROR_DOM_QUOTA_REACHED" }),
      ],
    ];

    /** Makes the first `setItem` on `area` fail (or every one, when `always` is set). */
    function failSetItemOn(area: Storage, error: () => Error, always = false) {
      // oxlint-disable-next-line typescript/unbound-method
      const nativeSetItem = Storage.prototype.setItem;
      const calls = { attempts: 0 };
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
        this: Storage,
        key: string,
        value: string,
      ) {
        if (this === area) {
          calls.attempts++;
          if (always || calls.attempts === 1) {
            throw error();
          }
        }
        return nativeSetItem.call(this, key, value);
      });
      return calls;
    }

    it.each(quotaErrors)(
      "evicts other expired entries, then retries the write once: %s",
      (_name, error) => {
        localStorage.setItem("stale", expired("old"));
        localStorage.setItem("keep", live("kept"));
        store.set("plain", 1);
        const calls = failSetItemOn(store._area as Storage, error);

        store.set("fresh", "value", 60);

        expect(localStorage.getItem("stale")).toBeNull();
        expect(store.get("keep")).toBe("kept");
        expect(store.get("plain")).toBe(1);
        expect(store.get("fresh")).toBe("value");
        expect(calls.attempts).toBe(2);
      },
    );

    it("writes the ttl prefix once when it retries after evicting", () => {
      localStorage.setItem("stale", expired("old"));
      failSetItemOn(store._area as Storage, quotaErrors[0][1]);

      store.set("fresh", "value", 60);

      const raw = localStorage.getItem("fresh")!;
      expect(raw.split("exp@").length - 1).toBe(1);
      expect(store._.expires(raw)).toBeGreaterThan(Math.floor(Date.now() / 1000));
      expect(store.get("fresh")).toBe("value");
    });

    it("retries values that have no ttl too", () => {
      localStorage.setItem("stale", expired("old"));
      failSetItemOn(store._area as Storage, quotaErrors[0][1]);

      store.set("plain", { a: 1 });

      expect(store.get("plain")).toEqual({ a: 1 });
      expect(localStorage.getItem("stale")).toBeNull();
    });

    it("evicts expired entries from other namespaces in the same area", () => {
      localStorage.setItem("other.stale", expired("old"));
      failSetItemOn(store._area as Storage, quotaErrors[0][1]);

      store.namespace("cart").set("item", 1);

      expect(localStorage.getItem("other.stale")).toBeNull();
      expect(store.get("cart.item")).toBe(1);
    });

    it("rethrows the quota error when nothing expired can be evicted, without retrying", () => {
      localStorage.setItem("fresh", live("still-valid"));
      store.set("plain", 1);
      const calls = failSetItemOn(store._area as Storage, quotaErrors[0][1], true);

      expect(() => store.set("blocked", "v")).toThrow("full");
      expect(calls.attempts).toBe(1);
      expect(localStorage.getItem("fresh")).not.toBeNull();
    });

    it("rethrows when the retry after evicting also hits the quota", () => {
      localStorage.setItem("stale", expired("old"));
      const calls = failSetItemOn(store._area as Storage, quotaErrors[0][1], true);

      expect(() => store.set("blocked", "v")).toThrow("full");
      expect(calls.attempts).toBe(2);
      expect(localStorage.getItem("stale")).toBeNull();
    });

    it("rethrows quota errors on an empty area", () => {
      failSetItemOn(store._area as Storage, quotaErrors[1][1], true);
      expect(() => store.set("blocked", "v")).toThrow("full");
    });

    it("does not evict anything for errors that are not quota errors", () => {
      localStorage.setItem("stale", expired("old"));
      failSetItemOn(store._area as Storage, () => new Error("disk failure"), true);

      expect(() => store.set("broken", "v")).toThrow("disk failure");
      expect(localStorage.getItem("stale")).not.toBeNull();
    });

    it("rethrows thrown values that are not error objects", () => {
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw "quota";
      });
      expect(() => store.set("odd", "v")).toThrow("quota");
    });
  });
});
