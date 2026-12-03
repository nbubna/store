/**
 * Integration smoke test: consume store2 from npm (file: link) as ESM + TypeScript.
 */
import { readFileSync } from "node:fs";
import store from "store2";
import "store2/cache";
import "store2/on";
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
