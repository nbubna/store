/**
 * Integration smoke test: consume store2 from npm (file: link) as ESM + TypeScript.
 */
import { readFileSync } from "node:fs";
import store from "store2";
import "store2/cache";
import "store2/on";
import "store2/quota";
import "store2/cookie";
import "store2/cookies";
import proxyStore from "store2/proxy";
import type { Store } from "store2";

type CacheStore = Store & {
  set<T>(key: string, data: T, overwrite?: boolean | number): T | null;
};

const cacheStore: CacheStore = store;

cacheStore.set("npm-esm", { ok: true });
const payload = cacheStore.get<{ ok: boolean }>("npm-esm");
if (payload?.ok !== true) {
  throw new Error("store2 ESM import failed");
}

cacheStore.set("ttl-key", "value", 60);
if (cacheStore.get("ttl-key") !== "value") {
  throw new Error("store2/cache extension failed");
}

// The published declarations for newer APIs must typecheck for consumers, not just inside this
// repo. This needs a browser, so it is typechecked here but never called.
export function typeSurface() {
  const onChange = (e: { key: string; inTab?: boolean; originalEvent?: StorageEvent }) => {
    void [e.key, e.inTab, e.originalEvent];
  };
  store.on("typed", onChange, { inTab: true });
  store.once("typed", onChange, { inTab: true });
  store.off("typed", onChange);
  window.addEventListener("store:change", (e) => {
    const { area, key, oldValue, newValue } = e.detail;
    void [area, key, oldValue, newValue];
  });
  const live: string | null = store._.getLive(localStorage, "typed");
  const dispatched: boolean = store._.dispatch(localStorage, "typed", live, null);
  const written: number = store._.onWrite(localStorage, "typed", () => 1);
  void [dispatched, written];
  void [store.cookie.get("typed"), store.cookies.get("typed")];
}

// These work in plain Node too (fake storage).
const flushed: number = store.flush();
const flushedEverywhere: number = store.flushAll();
store.quota((_error, _area, key) => key === "never");
if (flushed !== 0 || flushedEverywhere !== 0) {
  throw new Error("store2/cache flush failed");
}
if (!store._.isQuotaError(new DOMException("full", "QuotaExceededError"))) {
  throw new Error("store._.isQuotaError failed");
}

proxyStore.demo = "proxy";
if (proxyStore.get("demo") !== "proxy") {
  throw new Error("store2/proxy default export failed");
}

// Every published extension must be importable in plain Node (no window/document), e.g. for SSR.
const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as {
  exports: Record<string, unknown>;
};
const subpaths = Object.keys(pkg.exports).filter((key) => key !== ".");
const failures: string[] = [];
for (const subpath of subpaths) {
  try {
    await import(`store2/${subpath.slice(2)}`);
  } catch (error) {
    failures.push(`${subpath}: ${(error as Error).message}`);
  }
}
if (failures.length > 0 || subpaths.length === 0) {
  throw new Error(`Extension import failures in Node:\n${failures.join("\n")}`);
}

console.log(`npm-esm integration OK (${subpaths.length} extensions import cleanly in Node)`);
