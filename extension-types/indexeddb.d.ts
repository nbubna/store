import type { EachFn, Replacer, Reviver, StoredData, TransactFn } from "store2";

export interface IndexedDBStoreAPI {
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
}

export interface IndexedDBStoreFn {
  <T = unknown>(key: string, data: T): Promise<T | null>;
  <T = unknown>(key: string): Promise<T | null>;
  <T = unknown>(key: string, fn: TransactFn<T>, alt?: T): Promise<IndexedDBStore>;
  (obj: StoredData): Promise<StoredData>;
  (): Promise<StoredData>;
  <T = unknown>(fn: EachFn<T>): Promise<IndexedDBStore>;
  (clear: false): Promise<IndexedDBStore>;
}

export type IndexedDBStore = IndexedDBStoreAPI & IndexedDBStoreFn;

export interface IndexedDBHelper {
  dbName: string;
  storeName: string;
  open(): Promise<IDBDatabase>;
  close(): void;
}

declare module "store2" {
  interface DeveloperTools {
    idb: IndexedDBHelper;
  }

  interface Store {
    readonly idb: IndexedDBStore;
  }
}

/** Side-effect import (or default export): async IndexedDB-backed store area (`store.idb`). */
declare const idb: IndexedDBStore;
export default idb;
