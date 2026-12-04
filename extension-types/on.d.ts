import type { DeveloperTools, StoreAPI, StoreBase } from "store2";

export interface StorageEventDetail {
  key: string;
  namespace: string;
  newValue: unknown;
  oldValue: unknown;
  url?: string;
  storageArea?: Storage;
  source?: unknown;
  timeStamp?: number;
  /** The native StorageEvent. Absent for in-tab changes. */
  originalEvent?: StorageEvent;
  /** True for changes made in this tab. Absent or false for native events from other tabs. */
  inTab?: boolean;
  expires?: Date | number;
}

export interface OnOptions {
  /** Also hear about changes made in this tab, not just in other tabs. */
  inTab?: boolean;
}

export interface StoreChangeDetail {
  area: Storage;
  key: string;
  oldValue: string | null;
  newValue: string | null;
}

declare global {
  interface WindowEventMap {
    "store:change": CustomEvent<StoreChangeDetail>;
  }
}

declare module "store2" {
  interface StoreAPI {
    on(key: string, fn: (event: StorageEventDetail) => unknown, opts?: OnOptions): StoreBase;
    on(fn: (event: StorageEventDetail) => unknown, opts?: OnOptions): StoreBase;
    off(key: string, fn: (event: StorageEventDetail) => unknown): StoreBase;
    off(fn: (event: StorageEventDetail) => unknown): StoreBase;
    once(key: string, fn: (event: StorageEventDetail) => unknown, opts?: OnOptions): StoreBase;
    once(fn: (event: StorageEventDetail) => unknown, opts?: OnOptions): StoreBase;
  }

  interface DeveloperTools {
    event(k: string, e: StorageEvent | Partial<StorageEvent>, inTab?: boolean): StorageEventDetail;
    /** Number of in-tab listeners. While it is 0, onWrite and onWriteAll just run the write. */
    watching: number;
    /** Reads (key, fn[, opts]) or (fn[, opts]) arguments. */
    onArgs(
      key: string | ((event: StorageEventDetail) => unknown),
      fn?: ((event: StorageEventDetail) => unknown) | OnOptions,
      opts?: OnOptions,
    ): { key: string; fn: (event: StorageEventDetail) => unknown; opts: OnOptions };
    /** The raw stored string for the key, read through _.get; null if absent (or expired). */
    getLive(area: Storage, key: string): string | null;
    /** [key, raw] for every live entry in the area. */
    getLiveAll(area: Storage): Array<[string, string]>;
    /** Dispatches a 'store:change' event if the values differ; returns whether it did. */
    dispatch(area: Storage, key: string, oldValue: string | null, newValue: string | null): boolean;
    /** Runs the write, then announces any change it made to the key. */
    onWrite<T>(area: Storage, key: string, write: () => T): T;
    /** Runs the write, then announces any change it made to the keys that were present. */
    onWriteAll<T>(area: Storage, write: () => T): T;
    /** An event listener that calls the handler for matching native (or in-tab) events. */
    listener(
      s: StoreBase,
      key: string,
      handler: (event: StorageEventDetail) => unknown,
      inTab?: boolean,
    ): EventListener;
    /** Starts listening for the store and key; does nothing if it already is. */
    listen(
      s: StoreBase,
      key: string,
      handler: (event: StorageEventDetail) => unknown,
      inTab?: boolean,
    ): void;
    /** Stops all listening (native and in-tab) the handler is doing for the key. */
    unlisten(handler: (event: StorageEventDetail) => unknown, key: string): void;
  }
}

/** Side-effect import: enhanced storage event handling, including opt-in in-tab events. */
export {};
