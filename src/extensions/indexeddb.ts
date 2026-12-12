/**
 * Copyright (c) 2026 Nathan Bubna
 * Dual licensed under the MIT and GPL licenses:
 *   http://www.opensource.org/licenses/mit-license.php
 *   http://www.gnu.org/licenses/gpl.html
 *
 * Adds an async IndexedDB-backed store area (`store.idb`) where every
 * storage operation returns a Promise. Falls back to in-memory storage when
 * `indexedDB` is unavailable (e.g. Node or restricted browser contexts).
 *
 * Status: USEFUL
 */
import store from "store2";
import type { DeveloperTools, EachFn, Replacer, Reviver, StoredData, TransactFn } from "../types";

export type IndexedDBStoreAPI = {
  _id: string;
  _ns: string;
  _delim: string;
  _async: true;
  set<T = unknown>(key: string, data: T, overwrite?: boolean | Replacer<T>): Promise<T | null>;
  setAll<T = unknown>(data: StoredData, overwrite?: boolean | Replacer<T>): Promise<StoredData>;
  get<T = unknown>(key: string, alt?: T | Reviver<T>): Promise<T | null>;
  getAll<S extends StoredData = StoredData>(fillObj?: S): Promise<S>;
  has(key: string): Promise<boolean>;
  remove<T = unknown>(key: string, alt?: T | Reviver<T>): Promise<T | null>;
  add<T = unknown>(key: string, data: T, replacer?: Replacer<T>): Promise<T | null>;
  transact<T = unknown>(
    key: string,
    fn: (data: T | null) => T | null | void | Promise<T | null | void>,
    alt?: T | Reviver<T>,
  ): Promise<IndexedDBStore>;
  each<T = unknown>(fn: EachFn<T>, fill?: T): Promise<IndexedDBStore>;
  keys(fillList?: string[]): Promise<string[]>;
  size(): Promise<number>;
  clear(): Promise<IndexedDBStore>;
  namespace(prefix: string, delim?: string): IndexedDBStore;
  namespace(): string;
  config(dbName: string, storeName?: string): IndexedDBStore;
  persist(): Promise<boolean>;
  isFake(force?: boolean): boolean;
  toString(): string;
};

export type IndexedDBStoreFn = {
  <T = unknown>(key: string, data: T): Promise<T | null>;
  <T = unknown>(key: string): Promise<T | null>;
  <T = unknown>(key: string, fn: TransactFn<T>, alt?: T): Promise<IndexedDBStore>;
  (obj: StoredData): Promise<StoredData>;
  (): Promise<StoredData>;
  <T = unknown>(fn: EachFn<T>): Promise<IndexedDBStore>;
  (clear: false): Promise<IndexedDBStore>;
};

export type IndexedDBStore = IndexedDBStoreAPI & IndexedDBStoreFn;

export type IndexedDBHelper = {
  dbName: string;
  storeName: string;
  open(): Promise<IDBDatabase>;
  close(): void;
};

export type IndexedDBDeveloperTools = DeveloperTools & {
  idb: IndexedDBHelper;
};

const _ = store._ as IndexedDBDeveloperTools;

let dbPromise: Promise<IDBDatabase> | null = null;
let fakeForced: boolean | undefined;
let warnedFallback = false;
const fakeItems = new Map<string, string>();

function hasIndexedDB(): boolean {
  return typeof indexedDB !== "undefined" && indexedDB !== null;
}

function useFake(): boolean {
  if (fakeForced !== undefined) {
    return fakeForced;
  }
  if (!hasIndexedDB()) {
    if (!warnedFallback) {
      warnedFallback = true;
      console.error(
        "store2/indexeddb: indexedDB is unavailable; falling back to non-persistent in-memory storage.",
      );
    }
    return true;
  }
  return false;
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    // oxlint-disable-next-line unicorn/prefer-add-event-listener
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

const helper: IndexedDBHelper = (_.idb = {
  dbName: "store2",
  storeName: "store",
  open(): Promise<IDBDatabase> {
    if (!dbPromise) {
      dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(helper.dbName, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(helper.storeName)) {
            db.createObjectStore(helper.storeName);
          }
        };
        req.onsuccess = () => resolve(req.result);
        // oxlint-disable-next-line unicorn/prefer-add-event-listener
        req.onerror = () => {
          dbPromise = null;
          reject(req.error ?? new Error("Failed to open IndexedDB"));
        };
      });
    }
    return dbPromise;
  },
  close(): void {
    if (dbPromise) {
      const current = dbPromise;
      dbPromise = null;
      void current.then((db) => db.close()).catch(() => {});
    }
  },
});

async function rawGet(key: string): Promise<string | null> {
  if (useFake()) {
    return fakeItems.has(key) ? (fakeItems.get(key) ?? null) : null;
  }
  const db = await helper.open();
  const tx = db.transaction(helper.storeName, "readonly");
  const result = await requestToPromise<string | undefined>(
    tx.objectStore(helper.storeName).get(key),
  );
  return result === undefined ? null : result;
}

async function rawSet(key: string, value: string): Promise<void> {
  if (useFake()) {
    fakeItems.set(key, value);
    return;
  }
  const db = await helper.open();
  const tx = db.transaction(helper.storeName, "readwrite");
  await requestToPromise(tx.objectStore(helper.storeName).put(value, key));
}

async function rawRemove(key: string): Promise<void> {
  if (useFake()) {
    fakeItems.delete(key);
    return;
  }
  const db = await helper.open();
  const tx = db.transaction(helper.storeName, "readwrite");
  await requestToPromise(tx.objectStore(helper.storeName).delete(key));
}

async function rawKeys(): Promise<string[]> {
  if (useFake()) {
    return Array.from(fakeItems.keys());
  }
  const db = await helper.open();
  const tx = db.transaction(helper.storeName, "readonly");
  const keys = await requestToPromise(tx.objectStore(helper.storeName).getAllKeys());
  return keys.map(String);
}

async function rawClear(): Promise<void> {
  if (useFake()) {
    fakeItems.clear();
    return;
  }
  const db = await helper.open();
  const tx = db.transaction(helper.storeName, "readwrite");
  await requestToPromise(tx.objectStore(helper.storeName).clear());
}

function createIndexedDBStore(ns = "", delim?: string): IndexedDBStore {
  const effectiveDelim = delim ?? _.nsdelim;

  function toRawKey(k: unknown): string {
    const key = typeof k === "string" ? k : _.stringify(k);
    return ns ? ns + key : key;
  }

  function fromRawKey(k: string): string | undefined {
    if (!ns) {
      return k;
    }
    return k.startsWith(ns) ? k.slice(ns.length) : undefined;
  }

  const fn = function indexeddbStore(...args: unknown[]): Promise<unknown> {
    const length = args.length;
    if (length === 0) {
      return api.getAll();
    }
    const first = args[0];
    if (first === false) {
      return api.clear();
    }
    if (typeof first === "function") {
      return api.each(first as EachFn);
    }
    if (length === 1) {
      if (first !== null && typeof first === "object") {
        return api.setAll(first as StoredData);
      }
      return api.get(first as string);
    }
    if (typeof args[1] === "function") {
      return api.transact(first as string, args[1] as TransactFn, args[2] as Reviver | undefined);
    }
    return api.set(first as string, args[1], args[2] as boolean | Replacer);
  };

  const api: IndexedDBStoreAPI = {
    _id: "idb",
    _ns: ns,
    _delim: effectiveDelim,
    _async: true,

    async set<T = unknown>(
      key: string,
      data: T,
      overwrite?: boolean | Replacer<T>,
    ): Promise<T | null> {
      const rawKey = toRawKey(key);
      const prevRaw = await rawGet(rawKey);
      const prev = prevRaw !== null ? (_.parse(prevRaw) as T) : null;
      if (overwrite === false && prevRaw !== null) {
        return data;
      }
      if (data === undefined) {
        await rawRemove(rawKey);
      } else {
        const replacer = typeof overwrite === "function" ? (overwrite as Replacer) : undefined;
        await rawSet(rawKey, _.stringify(data, replacer));
      }
      return prev;
    },

    async setAll<T = unknown>(
      data: StoredData,
      overwrite?: boolean | Replacer<T>,
    ): Promise<StoredData> {
      const changed: StoredData = {};
      for (const k in data) {
        if (Object.hasOwn(data, k)) {
          const val = data[k];
          const prev = await api.set(k, val, overwrite as boolean | Replacer | undefined);
          if (prev !== val) {
            changed[k] = prev;
          }
        }
      }
      return changed;
    },

    async get<T = unknown>(key: string, alt?: T | Reviver<T>): Promise<T | null> {
      const raw = await rawGet(toRawKey(key));
      if (raw !== null) {
        const reviver = typeof alt === "function" ? (alt as Reviver) : undefined;
        return _.parse(raw, reviver) as T;
      }
      return typeof alt === "function" || alt === undefined ? null : alt;
    },

    async getAll<S extends StoredData = StoredData>(fillObj?: S): Promise<S> {
      const result: StoredData = fillObj ?? {};
      await api.each((k, v) => {
        result[k] = v;
      });
      return result as S;
    },

    async has(key: string): Promise<boolean> {
      return (await rawGet(toRawKey(key))) !== null;
    },

    async remove<T = unknown>(key: string, alt?: T | Reviver<T>): Promise<T | null> {
      const prev = await api.get(key, alt);
      await rawRemove(toRawKey(key));
      return prev;
    },

    async add<T = unknown>(key: string, data: T, replacer?: Replacer<T>): Promise<T | null> {
      const existing = await api.get(key);
      if (existing === null) {
        return api.set(key, data, replacer);
      }
      let next: unknown;
      if (Array.isArray(existing)) {
        next = existing.concat(data);
      } else if (typeof existing === "object" && typeof data === "object" && data !== null) {
        next = Object.assign({}, existing, data);
      } else {
        next = (existing as string) + (data as string);
      }
      return api.set(key, next as T, replacer);
    },

    async transact<T = unknown>(
      key: string,
      txFn: (data: T | null) => T | null | void | Promise<T | null | void>,
      alt?: T | Reviver<T>,
    ): Promise<IndexedDBStore> {
      const val = await api.get<T>(key, alt);
      const ret = await txFn(val);
      await api.set(key, ret === undefined ? val : ret);
      return indexeddbStore;
    },

    async each<T = unknown>(eachFn: EachFn<T>, fill?: T): Promise<IndexedDBStore> {
      const allKeys = await rawKeys();
      for (const rawKey of allKeys) {
        const k = fromRawKey(rawKey);
        if (k !== undefined) {
          const val = fill !== undefined ? fill : ((await api.get<T>(k)) as T);
          if (eachFn.call(indexeddbStore, k, val, fill) === false) {
            break;
          }
        }
      }
      return indexeddbStore;
    },

    async keys(fillList?: string[]): Promise<string[]> {
      const list = fillList ?? [];
      const allKeys = await rawKeys();
      for (const rawKey of allKeys) {
        const k = fromRawKey(rawKey);
        if (k !== undefined) {
          list.push(k);
        }
      }
      return list;
    },

    async size(): Promise<number> {
      return (await api.keys()).length;
    },

    async clear(): Promise<IndexedDBStore> {
      if (!ns) {
        await rawClear();
      } else {
        const allKeys = await rawKeys();
        for (const rawKey of allKeys) {
          if (fromRawKey(rawKey) !== undefined) {
            await rawRemove(rawKey);
          }
        }
      }
      return indexeddbStore;
    },

    namespace: function (prefix?: string, customDelim?: string): IndexedDBStore | string {
      if (!prefix) {
        return ns ? ns.slice(0, -effectiveDelim.length) : "";
      }
      const d = customDelim ?? effectiveDelim;
      const child = createIndexedDBStore(ns + prefix + d, d);
      if (!(prefix in indexeddbStore)) {
        (indexeddbStore as unknown as Record<string, unknown>)[prefix] = child;
      }
      return child;
    } as IndexedDBStoreAPI["namespace"],

    config(dbName: string, storeName?: string): IndexedDBStore {
      helper.close();
      helper.dbName = dbName;
      if (storeName !== undefined) {
        helper.storeName = storeName;
      }
      return indexeddbStore;
    },

    async persist(): Promise<boolean> {
      if (
        typeof navigator !== "undefined" &&
        navigator.storage &&
        typeof navigator.storage.persist === "function"
      ) {
        return navigator.storage.persist();
      }
      return false;
    },

    isFake(force?: boolean): boolean {
      if (force !== undefined) {
        fakeForced = force;
      }
      return fakeForced !== undefined ? fakeForced : !hasIndexedDB();
    },

    toString(): string {
      return "store" + (ns ? "." + ns.slice(0, -effectiveDelim.length) : "") + "[idb]";
    },
  };

  const indexeddbStore = Object.assign(fn, api) as IndexedDBStore;
  return indexeddbStore;
}

const idbStore = createIndexedDBStore();
(store as unknown as Record<string, unknown>).idb = idbStore;

export default idbStore;
