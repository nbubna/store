/**
 * Copyright (c) 2026 Nathan Bubna
 * Dual licensed under the MIT and GPL licenses:
 *   http://www.opensource.org/licenses/mit-license.php
 *   http://www.gnu.org/licenses/gpl.html
 *
 * Makes it easy to watch for storage events by enhancing the events and
 * allowing binding to particular keys and/or namespaces.
 *
 * // listen to particular key storage events (yes, this is namespace sensitive)
 * store.on('foo', function listenToFoo(e){ console.log('foo was changed:', e); });
 * store.off('foo', listenToFoo);
 *
 * // listen to all storage events (also namespace sensitive)
 * store.on(function storageEvent(e){ console.log('web storage:', e); });
 * store.off(storageEvent);
 *
 * // also hear about changes made in this tab (native storage events only cover other tabs)
 * store.on('foo', function fooChanged(e){ console.log(e.inTab ? 'this tab' : 'another tab'); }, { inTab: true });
 *
 * In-tab changes are announced with a 'store:change' event on window. Its detail is
 * { area, key, oldValue, newValue }, with the raw stored strings. Values are read through _.get, so
 * an entry that an extension (like cache) reports as gone counts as absent, and its removal is not
 * announced.
 *
 * For extensions: the building blocks are on `_`. Wrap your own writes in `_.onWrite(area, key, fn)`
 * (or `_.onWriteAll(area, fn)`) to have them announced, or call `_.dispatch(area, key, old, new)`
 * yourself. `_.getLive`/`_.getLiveAll` read values the way announcements do, `_.watching` is the number
 * of in-tab listeners, and `_.listener`/`_.listen`/`_.unlisten`/`_.onArgs` are what on/off use.
 *
 * Status: USEFUL - useful, if you aren't using IE8 or worse
 */
import store from "store2";
import type { DeveloperTools, ExtensionFn, StorageLike, StoreBase, StoreMetadata } from "../types";
import type { InternalSupport, StoreAPIInternal } from "../internal";
import type { CacheExtensions } from "./cache";

export type StorageEventInfo = {
  key: string;
  namespace: string;
  newValue: unknown;
  oldValue: unknown;
  url?: string;
  storageArea?: StorageLike;
  source?: unknown;
  timeStamp?: number;
  /** The native StorageEvent. Absent for in-tab changes. */
  originalEvent?: StorageEvent;
  /** True for changes made in this tab. Absent or false for native events from other tabs. */
  inTab?: boolean;
  expires?: Date | number;
};

export type OnOptions = {
  /** Also hear about changes made in this tab, not just in other tabs. */
  inTab?: boolean;
};

export type StoreChangeDetail = {
  area: StorageLike;
  key: string;
  oldValue: string | null;
  newValue: string | null;
};

declare global {
  interface WindowEventMap {
    "store:change": CustomEvent<StoreChangeDetail>;
  }
}

/** The parts of a storage change that the listeners read; a native StorageEvent fits too. */
export type ChangeLike = {
  key: string | null;
  newValue: string | null;
  oldValue: string | null;
  storageArea?: StorageLike | null;
  url?: string;
  uri?: string;
  source?: unknown;
  timeStamp?: number;
};

type OnListener = ((e: StorageEventInfo) => unknown) & Record<string, EventListener>;

export type OnExtensions = {
  on(this: StoreBase, key: string, fn: OnListener, opts?: OnOptions): StoreBase;
  on(this: StoreBase, fn: OnListener, opts?: OnOptions): StoreBase;
  off(this: StoreBase, key: string, fn: OnListener): StoreBase;
  off(this: StoreBase, fn: OnListener): StoreBase;
  once(this: StoreBase, key: string, fn: OnListener, opts?: OnOptions): StoreBase;
  once(this: StoreBase, fn: OnListener, opts?: OnOptions): StoreBase;
  event(this: StoreBase, k: string, e: ChangeLike, inTab?: boolean): StorageEventInfo;
  /** Number of in-tab listeners. While it is 0, onWrite and onWriteAll just run the write. */
  watching: number;
  /** Reads (key, fn[, opts]) or (fn[, opts]) arguments. */
  onArgs(
    key: string | OnListener,
    fn?: OnListener | OnOptions,
    opts?: OnOptions,
  ): { key: string; fn: OnListener; opts: OnOptions };
  /** The raw stored string for the key, read through _.get; null if absent (or expired). */
  getLive(area: StorageLike, key: string): string | null;
  /** [key, raw] for every live entry in the area. */
  getLiveAll(area: StorageLike): Array<[string, string]>;
  /** Dispatches a 'store:change' event if the values differ; returns whether it did. */
  dispatch(
    area: StorageLike,
    key: string,
    oldValue: string | null,
    newValue: string | null,
  ): boolean;
  /** Runs the write, then announces any change it made to the key. */
  onWrite<T>(area: StorageLike, key: string, write: () => T): T;
  /** Runs the write, then announces any change it made to the keys that were present. */
  onWriteAll<T>(area: StorageLike, write: () => T): T;
  /** An event listener that calls the handler for matching native (or in-tab) events. */
  listener(s: StoreBase, key: string, handler: OnListener, inTab?: boolean): EventListener;
  /** Starts listening for the store and key; does nothing if it already is. */
  listen(s: StoreBase, key: string, handler: OnListener, inTab?: boolean): void;
  /** Stops all listening (native and in-tab) the handler is doing for the key. */
  unlisten(handler: OnListener, key: string): void;
};

export type OnDeveloperTools = DeveloperTools &
  OnExtensions &
  Partial<Pick<CacheExtensions, "cache" | "expires" | "when">>;

type OnStore = StoreBase & StoreMetadata & Pick<StoreAPIInternal, "_out">;

type OnBoundStore = OnStore & Pick<OnExtensions, "on" | "off">;

const _ = store._ as unknown as OnDeveloperTools & InternalSupport;

/** Unsubscribe functions, per handler, keyed by source ("native" or "tab") and key. */
const subscriptions = new WeakMap<object, Map<string, () => void>>();

/**
 * How many in-tab listeners are registered (see _.listen). onWrite and onWriteAll check this, so a
 * page that never asks for in-tab events pays nothing for them: writes just run.
 */
_.watching = 0;

/**
 * Sorts out the two ways on/off/once can be called, (key, fn[, opts]) or (fn[, opts]), into one
 * shape. The key is '' when the listener is for every key. Extensions that add their own
 * listener-style methods can reuse this to accept the same arguments.
 *   _.onArgs('foo', fn, { inTab: true }) // { key: 'foo', fn, opts: { inTab: true } }
 *   _.onArgs(fn)                         // { key: '', fn, opts: {} }
 */
_.onArgs = function (key: string | OnListener, fn?: OnListener | OnOptions, opts?: OnOptions) {
  if (typeof key === "function") {
    return { key: "", fn: key, opts: (fn as OnOptions | undefined) ?? {} };
  }
  return { key, fn: fn as OnListener, opts: opts ?? {} };
};

let reading = false;
/**
 * Reads the current raw (unparsed) string for a key, the way announcements should see it. It goes
 * through _.get, so an extension that hides entries (like cache, for an expired one) makes them
 * read as null. Anything removed because of the read, like lazy expiry, is not announced, since
 * the value was already gone as far as anyone could tell.
 */
_.getLive = function (area: StorageLike, key: string) {
  const outer = reading;
  reading = true;
  try {
    return _.get(area, key);
  } finally {
    reading = outer;
  }
};

/**
 * Snapshot of every live entry in an area as [key, rawValue] pairs, read with _.getLive. Entries
 * that read as absent (expired) are left out. Used by trackAll to know what a bulk write removed.
 */
_.getLiveAll = function (area: StorageLike) {
  const all: Array<[string, string]> = [];
  for (let i = 0, m = _.length(area); i < m; i++) {
    const key = _.key(area, i)!;
    const value = _.getLive(area, key);
    if (value !== null) {
      all.push([key, value]);
    }
    // reading can remove expired entries, which shifts the keys after them
    if (m > _.length(area)) {
      m--;
      i--;
    }
  }
  return all;
};

/**
 * Tells this tab's in-tab listeners about a change by dispatching a 'store:change' CustomEvent on
 * window, with detail { area, key, oldValue, newValue } (raw strings, null for absent). Does
 * nothing and returns false if the values are the same. Call this from extensions that write
 * storage by themselves (not through _.set/_.remove/_.clear), or wrap the write with _.onWrite.
 */
_.dispatch = function (
  area: StorageLike,
  key: string,
  oldValue: string | null,
  newValue: string | null,
) {
  if (oldValue === newValue) {
    return false;
  }
  window.dispatchEvent(
    new CustomEvent("store:change", { detail: { area, key, oldValue, newValue } }),
  );
  return true;
};

/**
 * Runs a write to a single key and announces the change it made, if any, comparing the key's
 * live value before and after. Returns whatever the write returns. If the write throws, nothing
 * is announced. Skips the reads entirely when no one is listening, and stays quiet while _.getLive
 * is reading so lazy expiry is not announced. This is how _.set and _.remove are announced.
 *   _.onWrite(area, 'foo', () => myStorage.setItem('foo', 'bar'));
 */
_.onWrite = function <T>(area: StorageLike, key: string, write: () => T) {
  if (!_.watching || reading) {
    return write();
  }
  const before = _.getLive(area, key);
  const result = write();
  _.dispatch(area, key, before, _.getLive(area, key));
  return result;
};

/**
 * Like _.onWrite, but for writes that can change many keys at once (clear, bulk loads). It
 * snapshots the live entries first, then announces every one that is now different (usually
 * removed). Keys that were added by the write are not announced. This is how _.clear is
 * announced.
 */
_.onWriteAll = function <T>(area: StorageLike, write: () => T) {
  if (!_.watching || reading) {
    return write();
  }
  const before = _.getLiveAll(area);
  const result = write();
  for (const [key, value] of before) {
    _.dispatch(area, key, value, _.getLive(area, key));
  }
  return result;
};

/**
 * Builds the DOM event listener behind store.on: it takes a native 'storage' event, or a
 * 'store:change' one if inTab is true, and calls the handler (with the store as `this`) with an
 * enhanced event from _.event. Events for other keys, other namespaces, other storage areas, or
 * store2's own internal test key are ignored. An empty key means every key in the store. Returns
 * the handler's return value so it works with the handler's own cancel conventions.
 */
_.listener = function (s: StoreBase, key: string, handler: OnListener, inTab?: boolean) {
  const target = s as OnStore;
  return function (ev: Event) {
    let e: ChangeLike = ev as unknown as ChangeLike;
    if (inTab) {
      const d = (ev as CustomEvent<StoreChangeDetail>).detail;
      e = { key: d.key, newValue: d.newValue, oldValue: d.oldValue, storageArea: d.area };
    }
    const k = target._out(e.key);
    if (
      k &&
      (k === key || (!key && k !== "_-bad-_")) &&
      (!e.storageArea || e.storageArea === target._area)
    ) {
      return handler.call(target, _.event.call(target, k, e, inTab));
    }
    return undefined;
  };
};

/**
 * Registers a listener on window for the store and key: native 'storage' events (other tabs) or,
 * if inTab is true, 'store:change' events (this tab). Registering the same handler for the same
 * key and kind again does nothing, like addEventListener. Native and in-tab registrations are
 * tracked separately, and the in-tab ones count towards _.watching.
 */
_.listen = function (s: StoreBase, key: string, handler: OnListener, inTab?: boolean) {
  const slot = (inTab ? "tab:" : "native:") + key;
  let map = subscriptions.get(handler);
  if (!map) {
    map = new Map();
    subscriptions.set(handler, map);
  }
  if (map.has(slot)) {
    return;
  }
  const type = inTab ? "store:change" : "storage";
  const listener = _.listener(s, key, handler, inTab);
  window.addEventListener(type, listener, false);
  if (inTab) {
    _.watching++;
  }
  map.set(slot, () => {
    window.removeEventListener(type, listener);
    if (inTab) {
      _.watching--;
    }
  });
};

/**
 * Undoes _.listen for the handler and key, both native and in-tab. Safe for handlers that were
 * never registered, and safe to repeat.
 */
_.unlisten = function (handler: OnListener, key: string) {
  const map = subscriptions.get(handler);
  if (map) {
    for (const slot of ["native:" + key, "tab:" + key]) {
      map.get(slot)?.();
      map.delete(slot);
    }
  }
};

/** store.on: listens for storage events in other tabs, and in this one with { inTab: true }. */
_.on = function (
  this: StoreBase,
  key: string | OnListener,
  fn?: OnListener | OnOptions,
  opts?: OnOptions,
) {
  const args = _.onArgs(key, fn, opts);
  _.listen(this, args.key, args.fn, false);
  if (args.opts.inTab) {
    _.listen(this, args.key, args.fn, true);
  }
  return this;
};

/** store.off: stops listening (native and in-tab) for the handler and key it was given. */
_.off = function (this: StoreBase, key: string | OnListener, fn?: OnListener) {
  const args = _.onArgs(key, fn);
  _.unlisten(args.fn, args.key);
  return this;
};

/** store.once: like store.on, but the handler removes itself the first time it is called. */
_.once = function (
  this: StoreBase,
  key: string | OnListener,
  fn?: OnListener | OnOptions,
  opts?: OnOptions,
) {
  const args = _.onArgs(key, fn, opts);
  const s = this as OnBoundStore;
  const listener = function (this: StoreBase, ...rest: unknown[]) {
    s.off(args.key, listener);
    return args.fn.apply(this, rest as [StorageEventInfo]);
  } as unknown as OnListener;
  return s.on(args.key, listener, args.opts);
};

/**
 * Turns a storage change into the event handlers receive: the key without its namespace, parsed
 * values, and, if the cache extension is loaded, an `expires` date. The change can be a native
 * StorageEvent or anything shaped like one (inTab events pass a plain object). `inTab` marks
 * changes made in this tab; the native event is kept as `originalEvent` only for those from
 * other tabs.
 */
_.event = function (this: StoreBase, k: string, e: ChangeLike, inTab?: boolean) {
  const event: StorageEventInfo = {
    key: k,
    namespace: this.namespace(),
    newValue: _.parse(e.newValue ?? ""),
    oldValue: _.parse(e.oldValue ?? ""),
    url: e.url || e.uri,
    storageArea: e.storageArea ?? undefined,
    source: e.source,
    timeStamp: e.timeStamp,
    inTab: inTab === true,
  };
  if (inTab !== true) {
    event.originalEvent = e as StorageEvent;
  }
  if (_.cache) {
    const min = _.expires!((e.newValue || e.oldValue) ?? "");
    if (min) {
      event.expires = _.when!(min);
    }
  }
  return event;
};

// Write wrappers: announce this tab's changes to in-tab listeners. They wrap the core utilities,
// so every store method that writes (set, add, transact, setAll, remove, clear, ...) is covered.

/**
 * The wrappers below make this tab's own writes announceable. They wrap whatever _.set,
 * _.remove and _.clear are right now (so extensions imported earlier are included), and use
 * _.onWrite/_.onWriteAll rather than doing anything themselves.
 */
const _set = _.set,
  _remove = _.remove,
  _clear = _.clear;

_.set = function (area: StorageLike, key: string, string: string, overwrite?: unknown) {
  return _.onWrite(area, key, () => _set(area, key, string, overwrite));
};

_.remove = function (area: StorageLike, key: string) {
  return _.onWrite(area, key, () => _remove(area, key));
};

_.clear = function (area: StorageLike) {
  return _.onWriteAll(area, () => _clear(area));
};

const old = typeof window !== "undefined" && window.addEventListener ? null : function () {};
_.fn("on", (old ?? _.on) as ExtensionFn);
_.fn("off", (old ?? _.off) as ExtensionFn);
_.fn("once", (old ?? _.once) as ExtensionFn);
