/**
 * Copyright (c) 2026 Nathan Bubna
 * Dual licensed under the MIT and GPL licenses:
 *   http://www.opensource.org/licenses/mit-license.php
 *   http://www.gnu.org/licenses/gpl.html
 *
 * Allows use of a number as 'overwrite' param on set calls to give time in seconds after
 * which the value should not be retrievable again (an expiration time).
 *
 * Expired entries are dropped when they are read. To drop them all at once:
 *
 *   store.flush();             // expired entries in this area (and namespace); returns the count
 *   store.session.flush();     // ...in sessionStorage
 *   store.cart.flush();        // ...only for keys in the 'cart' namespace
 *   store.flushAll();          // ...in every storage area (still namespace sensitive)
 *
 * When a write hits the storage quota, expired entries (in any namespace of that area) are
 * evicted and the write is retried once. Import this extension before 'overflow', which would
 * otherwise divert the write to fake storage before anything gets a chance to be evicted.
 * (In that order, flush() leaves entries already diverted to overflow alone; flushAll() clears them.)
 *
 * For extensions: `_.flush(area[, owns])` is the area-level primitive behind the methods above,
 * and `_.cache(area, key)` checks (and removes, via `_.remove`) a single key.
 *
 * Status: USEFUL - useful, needs testing
 */
import store from "store2";
import type { DeveloperTools, Reviver, StorageLike, StoreBase, StoreMetadata } from "../types";
import type { InternalSupport, StoreAPIInternal } from "../internal";

export type CacheExtensions = {
  expires(s: string): number | false;
  when(sec?: number): Date | number;
  cache(area: StorageLike, key: string): string | null | undefined;
  flush(area: StorageLike, owns?: (key: string) => boolean): number;
};

export type CacheDeveloperTools = DeveloperTools & CacheExtensions & InternalSupport;

type CacheStore = StoreBase & StoreMetadata & Pick<StoreAPIInternal, "_out">;

const _ = store._ as CacheDeveloperTools;

const prefix = "exp@",
  suffix = ";",
  parse = _.parse,
  _get = _.get,
  _set = _.set;

_.parse = function (s: string, fn?: Reviver) {
  if (s && s.indexOf(prefix) === 0) {
    s = s.substring(s.indexOf(suffix) + 1);
  }
  return parse(s, fn);
} as InternalSupport["parse"];

_.expires = function (s: string) {
  if (s && s.indexOf(prefix) === 0) {
    return parseInt(s.substring(prefix.length, s.indexOf(suffix)), 10);
  }
  return false;
};

_.when = function (sec?: number) {
  const now = Math.floor(new Date().getTime() / 1000);
  return sec ? new Date((now + sec) * 1000) : now;
};

_.cache = function (area: StorageLike, key: string) {
  const s = _get(area, key),
    sec = _.expires(s ?? "");
  if (sec && (_.when() as number) >= sec) {
    _.remove(area, key);
    return undefined;
  }
  return s;
};

_.get = function (area: StorageLike, key: string) {
  const s = _.cache(area, key);
  return s === undefined ? null : s;
};

/**
 * Removes expired entries from the area, optionally only those whose key `owns` accepts, and
 * returns how many were removed. Like `store.each`, it goes through `_.length`, `_.key` and
 * (via `_.cache`) `_.remove`, so extensions that wrap those see every key and every removal.
 */
_.flush = function (area: StorageLike, owns?: (key: string) => boolean) {
  let flushed = 0;
  for (let i = 0, m = _.length(area); i < m; i++) {
    const key = _.key(area, i);
    if (typeof key === "string" && (!owns || owns(key)) && _.cache(area, key) === undefined) {
      flushed++;
    }
    if (m > _.length(area)) {
      m--;
      i--;
    }
  }
  return flushed;
};

const quotaErrors = ["QuotaExceededError", "QUOTA_EXCEEDED_ERR", "NS_ERROR_DOM_QUOTA_REACHED"];

_.set = function (area: StorageLike, key: string, string: string, sec?: unknown) {
  if (sec) {
    string = prefix + ((_.when() as number) + (sec as number)) + suffix + string;
  }
  try {
    _set(area, key, string);
  } catch (e) {
    // Out of space: free what expired, then try once more. A second failure is the caller's.
    const name = (e as { name?: string } | null)?.name;
    if (!quotaErrors.includes(name ?? "") || _.flush(area) === 0) {
      throw e;
    }
    _set(area, key, string);
  }
  return undefined;
};

/** Removes expired entries from this store's storage area (and namespace); returns the count. */
_.fn("flush", function (this: StoreBase) {
  const api = this as CacheStore;
  return _.flush(api._area, (key) => api._out(key) !== undefined);
});

/** Like `flush`, but across every registered storage area (still namespace sensitive). */
_.fn("flushAll", function (this: StoreBase) {
  const api = this as CacheStore;
  let flushed = 0;
  for (const area of Object.values(_.areas)) {
    flushed += _.flush(area, (key) => api._out(key) !== undefined);
  }
  return flushed;
});
