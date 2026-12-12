import { store } from "../setup";
import "../../src/extensions/overflow";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function quotaError() {
  const err = new Error("quota");
  err.name = "QuotaExceededError";
  return err;
}

function mockPrimaryQuota() {
  const primary = store._area;
  const original = function (this: Storage, key: string, value: string) {
    return Storage.prototype.setItem.call(this, key, value);
  };
  return vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    key: string,
    value: string,
  ) {
    if (this === primary) {
      throw quotaError();
    }
    return original.call(this, key, value);
  });
}

describe("overflow extension", () => {
  beforeEach(() => {
    store.clearAll();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps local storage writable under normal conditions", () => {
    store.set("overflow", 1);
    expect(store.get("overflow")).toBe(1);
  });

  it("redirects writes to overflow storage on quota errors", () => {
    mockPrimaryQuota();
    store.set("of-key", "value");
    expect(store.get("of-key")).toBe("value");
    expect(store._.overflow(store._area)).toBeTruthy();
  });

  it("reads values from overflow storage after quota failure", () => {
    mockPrimaryQuota();
    store.set("shadow", "cached");
    expect(store.get("shadow")).toBe("cached");
  });

  it("clears overflow storage when the primary area is cleared", () => {
    mockPrimaryQuota();
    store.set("temp", "data");
    store.clear();
    expect(store.get("temp")).toBeNull();
    expect(store._.overflow(store._area)).toBeUndefined();
  });

  it("exposes overflow helper on developer tools", () => {
    expect(typeof store._.overflow).toBe("function");
    expect(store._.overflow(store._area)).toBeUndefined();
  });

  it("reads, removes, and indexes overflow storage after quota failures", () => {
    mockPrimaryQuota();
    store.set("overflow-a", "1");
    store.set("overflow-b", "2");

    expect(store.get("overflow-a")).toBe("1");
    expect(store.get("overflow-b")).toBe("2");
    expect(store._.key(store._area, 999)).toBeNull();

    const overflow = store._.overflow(store._area)!;
    expect(store._.key(store._area, store._area.length)).toBe(store._.key(overflow, 0));

    store.remove("overflow-a");
    expect(store.get("overflow-a")).toBeNull();
    expect(store.get("overflow-b")).toBe("2");
  });

  it("rethrows non-quota storage errors", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("disk failure");
    });
    expect(() => store.set("fail", "value")).toThrow("disk failure");
  });

  it("rethrows thrown values that are not objects", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw "string failure";
    });
    expect(() => store.set("fail", "value")).toThrow("string failure");
  });

  it("indexes the primary area first and counts overflow in length", () => {
    store.set("primary", "p");
    mockPrimaryQuota();
    store.set("spill", "s");

    const area = store._area;
    const overflow = store._.overflow(area)!;
    expect(store._.length(area)).toBe(area.length + overflow.length);
    expect(store._.key(area, 0)).toBe("primary");
    expect(store.size()).toBe(2);
  });

  it("reports plain length when there is no overflow", () => {
    store.set("solo", 1);
    expect(store._.length(store._area)).toBe(store._area.length);
  });

  it("does not duplicate keys when an existing key overflows", () => {
    store.set("dup", "old");
    mockPrimaryQuota();
    store.set("dup", "new");

    expect(store.get("dup")).toBe("new");
    expect(store.keys()).toEqual(["dup"]);
    expect(store.size()).toBe(1);
    expect(store.getAll()).toEqual({ dup: "new" });
  });
});
