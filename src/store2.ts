/**
 * Copyright (c) 2022, ESHA Research
 * Dual licensed under the MIT and GPL licenses:
 *   http://www.opensource.org/licenses/mit-license.php
 *   http://www.gnu.org/licenses/gpl.html
 */
import type { InternalSupport, StoreAPIInternal } from "./internal";
import type {
  EachFn,
  Replacer,
  Reviver,
  StoredData,
  Store,
  StorageLike,
  FakeStorage,
  FakeStorageCore,
  StorageAPI,
  StoreBase,
  TransactFn,
} from "./types";

export type * from "./types";

const safeStorage = (name: "localStorage" | "sessionStorage"): Storage | undefined => {
  try {
    if (typeof window === "undefined") {
      const desc = Object.getOwnPropertyDescriptor(globalThis, name);
      if (!desc || typeof desc.get === "function") {
        return undefined;
      }
      return desc.value as Storage | undefined;
    }
    return window[name];
  } catch {
    return undefined;
  }
};

const storageAPI = {
  length: 0,
  name: "",
  items: {},
  has(this: FakeStorage, k: string): boolean {
    return Object.hasOwn(this.items, k);
  },
  key(this: FakeStorage, i: number): string | undefined {
    let c = 0;
    for (const k in this.items) {
      if (this.has(k) && i === c++) {
        return k;
      }
    }
    return undefined;
  },
  setItem(this: FakeStorage, k: string, v: string): void {
    if (!this.has(k)) {
      this.length++;
    }
    this.items[k] = v;
  },
  removeItem(this: FakeStorage, k: string): void {
    if (this.has(k)) {
      delete this.items[k];
      this.length--;
    }
  },
  getItem(this: FakeStorage, k: string): string | null {
    return this.has(k) ? this.items[k] : null;
  },
  clear(this: FakeStorage): void {
    for (const k in this.items) {
      this.removeItem(k);
    }
  },
} satisfies FakeStorage;

/** Names browsers have used for "storage is full": modern (spec), old WebKit, and old Firefox. */
const quotaNames = ["QuotaExceededError", "QUOTA_EXCEEDED_ERR", "NS_ERROR_DOM_QUOTA_REACHED"];
/** DOMException codes for the same: the legacy QUOTA_EXCEEDED_ERR (22), and old Firefox's (1014). */
const quotaCodes = [22, 1014];

const _: InternalSupport = {
  version: __STORE2_VERSION__,
  areas: {},
  apis: {},
  nsdelim: ".",
  replace: undefined as Replacer | undefined,
  revive: undefined as Reviver | undefined,

  inherit<S = StorageAPI | StoreAPIInternal, O = StoreBase | FakeStorageCore>(api: S, o: O): S & O {
    for (const p in api) {
      if (!Object.hasOwn(o as object, p)) {
        Object.defineProperty(o, p, Object.getOwnPropertyDescriptor(api, p)!);
      }
    }
    return o as unknown as S & O;
  },

  stringify<T = unknown>(d: unknown, fn?: Replacer<T>) {
    return d === undefined || typeof d === "function"
      ? String(d)
      : JSON.stringify(d, fn || _.replace);
  },

  parse<T = unknown>(s: string, fn?: Reviver<T>): T {
    try {
      return JSON.parse(s, fn || _.revive) as T;
    } catch {
      return s as T;
    }
  },

  fn(name: string, fn: (...args: unknown[]) => unknown) {
    (_.storeAPI as Record<string, unknown>)[name] = fn;
    for (const api in _.apis) {
      _.apis[api][name] = fn;
    }
  },

  isQuotaError(e: unknown) {
    if (typeof e !== "object" || e === null) {
      return false;
    }
    const err = e as { name?: unknown; code?: unknown; toString?: () => string };
    if (quotaNames.includes(err.name as string) || quotaCodes.includes(err.code as number)) {
      return true;
    }
    const text = typeof err.toString === "function" ? err.toString() : "";
    return quotaNames.some((name) => text.includes(name));
  },

  get: (area: StorageLike, key: string) => area.getItem(key),
  set: (area: StorageLike, key: string, value: string) => {
    area.setItem(key, value);
  },
  remove: (area: StorageLike, key: string) => area.removeItem(key),
  key: (area: StorageLike, i: number) => area.key(i) ?? null,
  length: (area: StorageLike) => area.length,
  clear: (area: StorageLike) => area.clear(),

  Store(id: string, area: StorageLike | undefined, namespace = "") {
    const store: StoreAPIInternal & StoreBase = _.inherit<StoreAPIInternal, StoreBase>(
      _.storeAPI,
      function <T = unknown>(
        key?: string | number | Function | false,
        data?: T | TransactFn<T>,
        overwrite?: T | Reviver<T> | boolean | Replacer<T>,
      ): null | undefined | boolean | T | StoreBase | StoredData {
        if (arguments.length === 0) {
          return store.getAll();
        }
        if (typeof data === "function") {
          return store.transact(key as string, data as TransactFn<T>, overwrite as T | Reviver<T>);
        }
        if (data !== undefined) {
          return store.set(key as string, data, overwrite as boolean | Replacer<T>);
        }
        if (typeof key === "string" || typeof key === "number") {
          return store.get(String(key));
        }
        if (typeof key === "function") {
          return store.each(key as EachFn);
        }
        if (!key) {
          return store.clear();
        }
        return store.setAll(key);
      } as StoreBase,
    );

    store._id = id;
    try {
      const testKey = "__store2_test";
      area!.setItem(testKey, "ok");
      store._area = area!;
      area!.removeItem(testKey);
    } catch {
      store._area = _.storage("fake");
    }
    store._ns = namespace;
    if (!_.areas[id]) {
      _.areas[id] = store._area;
    }
    if (!_.apis[store._ns + store._id]) {
      _.apis[store._ns + store._id] = store;
    }
    return store;
  },

  storage: (name: string) => _.inherit(storageAPI, { items: {}, name }),

  storeAPI: {
    area(this: StoreAPIInternal, id: string, area?: StorageLike): StoreAPIInternal {
      let store = this[id] as StoreAPIInternal | undefined;
      if (!store || !store.area) {
        store = _.Store(id, area, this._ns);
        if (!this[id]) {
          this[id] = store;
        }
      }
      return store;
    },

    namespace(
      this: StoreAPIInternal,
      namespace?: string,
      singleArea?: boolean,
      delim?: string,
    ): StoreAPIInternal {
      delim = delim || this._delim || _.nsdelim;
      if (!namespace) {
        return (this._ns
          ? this._ns.substring(0, this._ns.length - delim.length)
          : "") as unknown as StoreAPIInternal;
      }
      const ns = namespace;
      let store = this[ns] as StoreAPIInternal | undefined;
      if (!store || !store.namespace) {
        store = _.Store(this._id, this._area, this._ns + ns + delim);
        store._delim = delim;
        if (!this[ns]) {
          this[ns] = store;
        }
        if (!singleArea) {
          for (const name in _.areas) {
            store.area(name, _.areas[name]);
          }
        }
      }
      return store;
    },

    isFake(this: StoreAPIInternal, force?: boolean): boolean {
      if (force) {
        this._real = this._area;
        this._area = _.storage("fake");
      } else if (force === false) {
        this._area = this._real || this._area;
      }
      return this._area.name === "fake";
    },

    toString(this: StoreAPIInternal): string {
      return `store${this._ns ? `.${this.namespace()}` : ""}[${this._id}]`;
    },

    has(this: StoreAPIInternal, key: string): boolean {
      if (this._area.has) {
        return this._area.has(this._in(key));
      }
      return this._in(key) in this._area;
    },

    size(this: StoreAPIInternal): number {
      return this.keys().length;
    },

    each<T = unknown>(
      this: StoreAPIInternal,
      fn: EachFn<T | null>,
      fill?: T,
    ): StoreAPIInternal | T {
      for (let i = 0, m = _.length(this._area); i < m; i++) {
        const key = this._out(_.key(this._area, i));
        if (key !== undefined) {
          if (fn.call(this, key, this.get(key)!, fill) === false) {
            break;
          }
        }
        if (m > _.length(this._area)) {
          m--;
          i--;
        }
      }
      return fill ?? this;
    },

    keys(this: StoreAPIInternal, fillList?: string[]): string[] {
      return this.each<string[]>((k: string, _v: unknown, list: string[] | undefined) => {
        list!.push(k);
      }, fillList ?? []) as unknown as string[];
    },

    get(this: StoreAPIInternal, key: string, alt?: unknown): unknown {
      let s = _.get(this._area, this._in(key));
      let fn: Reviver | undefined;
      if (typeof alt === "function") {
        fn = alt as Reviver;
        alt = null;
      }
      return s !== null ? _.parse(s, fn) : alt !== null && alt !== undefined ? alt : s;
    },

    getAll(this: StoreAPIInternal, fillObj?: StoredData): StoredData {
      return this.each<StoredData>((k: string, v: unknown, all: StoredData | undefined) => {
        (all as StoredData)[k] = v;
      }, fillObj ?? {}) as unknown as StoredData;
    },

    transact<T = unknown>(
      this: StoreAPIInternal,
      key: string,
      fn: TransactFn<T>,
      alt?: T | Reviver<T>,
    ): StoreAPIInternal {
      const val = this.get(key, alt);
      const ret = fn(val);
      this.set(key, ret === undefined ? val : ret);
      return this;
    },

    set<T = unknown>(
      this: StoreAPIInternal,
      key: string,
      data: T,
      overwrite?: boolean | Replacer<T>,
    ): T | null {
      const d = this.get(key);
      let replacer: Replacer<T> | undefined;
      if (d !== null && d !== undefined && overwrite === false) {
        return data;
      }
      if (typeof overwrite === "function") {
        replacer = overwrite;
        overwrite = undefined;
      }
      return (_.set(this._area, this._in(key), _.stringify<T>(data, replacer), overwrite) ??
        d) as T | null;
    },

    setAll(
      this: StoreAPIInternal,
      data: StoredData,
      overwrite?: boolean | Replacer,
    ): boolean | undefined {
      let changed: boolean | undefined;
      for (const key in data) {
        const val = data[key];
        if (this.set(key, val, overwrite) !== val) {
          changed = true;
        }
      }
      return changed;
    },

    add<T = unknown>(
      this: StoreAPIInternal,
      key: string,
      data: T,
      replacer?: Replacer<T>,
    ): T | T[] {
      let d = this.get<T | T[]>(key);
      let result: T | T[] = data;
      if (Array.isArray(d)) {
        result = d.concat(data);
      } else if (d !== null) {
        const type = typeof d;
        if (type === typeof data && type === "object") {
          for (const k in data as Record<string, unknown>) {
            (d as Record<string, unknown>)[k] = (data as Record<string, unknown>)[k];
          }
          result = d;
        } else {
          // @ts-expect-error - string concatenation or number addition, types be damned
          result = d + data;
        }
      }
      _.set(this._area, this._in(key), _.stringify(result, replacer));
      return result;
    },

    remove<T = unknown>(this: StoreAPIInternal, key: string, alt?: T | Reviver<T>): T | null {
      const d = this.get<T>(key, alt);
      _.remove(this._area, this._in(key));
      return d;
    },

    clear(this: StoreAPIInternal): StoreAPIInternal {
      if (!this._ns) {
        _.clear(this._area);
      } else {
        this.each((k) => {
          _.remove(this._area, this._in(k));
        }, 1);
      }
      return this;
    },

    clearAll(this: StoreAPIInternal): StoreAPIInternal {
      const area = this._area;
      for (const id in _.areas) {
        if (_.areas.hasOwnProperty(id)) {
          this._area = _.areas[id];
          this.clear();
        }
      }
      this._area = area;
      return this;
    },

    _in(this: StoreAPIInternal, k: unknown): string {
      if (typeof k !== "string") {
        k = _.stringify(k);
      }
      return this._ns ? this._ns + k : (k as string);
    },

    _out(this: StoreAPIInternal, k: string | null | undefined): string | undefined {
      return this._ns
        ? k && k.indexOf(this._ns) === 0
          ? k.substring(this._ns.length)
          : undefined
        : (k ?? undefined);
    },
  } as unknown as StoreAPIInternal,

  storageAPI,
};

const store = _.Store("local", safeStorage("localStorage")) as unknown as Store;
store.local = store;
// @ts-expect-error - _ is a read-only property, but here is where we assign it to the store
store._ = _;
store.area("session", safeStorage("sessionStorage"));
store.area("page", _.storage("page"));

if (typeof window !== "undefined") {
  if (window.store) {
    _.conflict = window.store;
  }
  window.store = store;
}

export default store;
