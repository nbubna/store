import { store } from "../setup";
import "../../src/extensions/quota";
import type { QuotaHandler } from "../../src/extensions/quota";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function quotaExceeded() {
  const err = new Error("quota");
  err.name = "QUOTA_EXCEEDED_ERR";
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
      throw quotaExceeded();
    }
    return original.call(this, key, value);
  });
}

describe("quota extension", () => {
  beforeEach(() => {
    store.clearAll();
    store.quota.fns.length = 0;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    store.quota.fns.length = 0;
  });

  it("registers quota handlers", () => {
    expect(typeof store.quota).toBe("function");
    expect(Array.isArray(store.quota.fns)).toBe(true);
    const handler = vi.fn<QuotaHandler>();
    store.quota(handler);
    expect(store.quota.fns).toContain(handler);
  });

  it("returns an unbind function that removes the handler", () => {
    const handler = vi.fn<QuotaHandler>(() => true);
    const unbind = store.quota(handler);
    expect(typeof unbind).toBe("function");
    expect(store.quota.fns).toContain(handler);

    unbind();
    expect(store.quota.fns).not.toContain(handler);
    // calling unbind again is a safe no-op
    unbind();
    expect(store.quota.fns).toHaveLength(0);
  });

  it("invokes handlers when storage throws quota errors", () => {
    const handler = vi.fn<QuotaHandler>(() => true);
    store.quota(handler);
    mockPrimaryQuota();

    expect(() => store.set("blocked", "value")).not.toThrow();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0]?.[2]).toBe("blocked");
  });

  it("rethrows when no handler suppresses the error", () => {
    store.quota(() => false);
    mockPrimaryQuota();

    expect(() => store.set("fail", "value")).toThrow("quota");
  });

  it("handles firefox quota error names", () => {
    const primary = store._area;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (this === primary) {
        const err = new Error("quota");
        err.name = "NS_ERROR_DOM_QUOTA_REACHED";
        throw err;
      }
      return Storage.prototype.setItem.call(this, key, value);
    });
    store.quota(() => true);

    expect(() => store.set("firefox-quota", "value")).not.toThrow();
  });

  it("stops calling handlers after one returns true", () => {
    const first = vi.fn<QuotaHandler>(() => true);
    const second = vi.fn<QuotaHandler>();
    store.quota(first);
    store.quota(second);
    mockPrimaryQuota();

    store.set("stop", "value");
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it("rethrows errors that are not quota errors without calling handlers", () => {
    const handler = vi.fn<QuotaHandler>();
    store.quota(handler);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("disk failure");
    });
    expect(() => store.set("broken", "value")).toThrow("disk failure");
    expect(handler).not.toHaveBeenCalled();
  });

  it("treats NS_ERROR_DOM_QUOTA_REACHED as a quota error", () => {
    const handler = vi.fn<QuotaHandler>(() => true);
    store.quota(handler);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      const err = new Error("quota");
      err.name = "NS_ERROR_DOM_QUOTA_REACHED";
      throw err;
    });
    expect(() => store.set("ff", "value")).not.toThrow();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("handles the QuotaExceededError that modern browsers throw", () => {
    const handler = vi.fn<QuotaHandler>(() => true);
    store.quota(handler);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(() => store.set("modern", "value")).not.toThrow();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0]?.[2]).toBe("modern");
  });

  it("handles quota errors that are only identifiable by their legacy code", () => {
    const handler = vi.fn<QuotaHandler>(() => true);
    store.quota(handler);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw Object.assign(new Error("quota"), { name: "Error", code: 22 });
    });
    expect(() => store.set("legacy", "value")).not.toThrow();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("rethrows a modern quota error when no handler suppresses it", () => {
    store.quota(() => false);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(() => store.set("unhandled", "value")).toThrow("quota");
  });

  it("uses _.isQuotaError, so extensions can teach it new error shapes", () => {
    const handler = vi.fn<QuotaHandler>(() => true);
    store.quota(handler);
    const original = store._.isQuotaError;
    store._.isQuotaError = (e: unknown) => e === "custom" || original(e);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      throw "custom";
    });
    try {
      expect(() => store.set("taught", "value")).not.toThrow();
      expect(handler).toHaveBeenCalledTimes(1);
    } finally {
      store._.isQuotaError = original;
    }
  });
});
