import { store } from "../setup";
import "../../src/extensions/cookies";
import { importWithout, withInheritedEnumerable } from "../helpers/import-without-global";
import { beforeEach, describe, expect, it } from "vitest";

describe("cookies extension", () => {
  beforeEach(() => {
    store.clearAll();
    document.cookie.split(";").forEach((part) => {
      const name = part.split("=")[0]?.trim();
      if (name) {
        document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:01 GMT;path=/`;
      }
    });
  });

  it("exposes a per-key cookie store area", () => {
    expect(store.cookies).toBeTruthy();
    store.cookies.set("user", "test");
    expect(store.cookies.get("user")).toBe("test");
  });

  it("stores each value in its own cookie", () => {
    store.cookies.set("a", "1");
    store.cookies.set("b", "2");
    expect(document.cookie).toContain("a=");
    expect(document.cookie).toContain("b=");
  });

  it("removes individual cookies", () => {
    store.cookies.set("gone", "yes");
    store.cookies.remove("gone");
    expect(store.cookies.get("gone")).toBeNull();
  });

  it("clears all managed cookies", () => {
    store.cookies.set("one", "1");
    store.cookies.set("two", "2");
    store.cookies.clear();
    expect(store.cookies.get("one")).toBeNull();
    expect(store.cookies.get("two")).toBeNull();
  });

  it("exposes helper read/write/all methods", () => {
    const C = store._.cookies;
    C.write("helper", "value");
    expect(C.read("helper")).toBe("value");
    expect(C.all().helper).toBe("value");
    C.remove("helper");
    expect(C.read("helper")).toBeNull();
  });

  it("exposes low-level cookies area storage methods", () => {
    const area = store._.cookies.area;
    area.setItem("one", JSON.stringify("1"));
    area.setItem("two", JSON.stringify("2"));
    expect(area.key(0)).toBe("one");
    expect(area.key(9)).toBeUndefined();
    expect(area.has("one")).toBe(true);
    expect(area.length).toBe(2);
    area.clear();
    expect(area.length).toBe(0);
  });
});

describe("cookies extension edge cases", () => {
  it("counts only own cookies when the object prototype is polluted", () => {
    store.cookies.set("own", "1");
    withInheritedEnumerable("inheritedCookie", () => {
      expect(store.cookies.size()).toBe(1);
    });
  });

  it("loads without document and does not register the cookies area", async () => {
    await importWithout("document", async () => {
      await import("../../src/extensions/cookies");
      const fresh = (await import("../../src/store2")).default;
      expect((fresh as unknown as Record<string, unknown>).cookies).toBeUndefined();
    });
  });

  it("escapes regex characters in cookie keys", () => {
    store.cookies.set("axb", "2");
    store.cookies.set("a.b", "1");
    expect(store.cookies.get("a.b")).toBe("1");
    expect(store.cookies.get("axb")).toBe("2");
  });

  it("handles cookies with malformed percent-encoding without throwing", () => {
    document.cookie = "bad=100%; path=/";
    expect(() => store.cookies.keys()).not.toThrow();
    expect(store.cookies.keys()).toContain("bad");
    expect(store._.cookies.read("bad")).toBe("100%");
    expect(store._.cookies.all().bad).toBe("100%");
  });

  it("does not wipe unrelated cookies on un-namespaced store.clearAll()", () => {
    document.cookie = "csrf=abc; path=/";
    store.set("localKey", "1");
    store.clearAll();
    expect(store.get("localKey")).toBeNull();
    expect(document.cookie).toContain("csrf=abc");
  });
});
