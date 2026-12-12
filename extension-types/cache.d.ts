import type { DeveloperTools, StoreAPI } from "store2";

declare module "store2" {
  interface DeveloperTools {
    expires(s: string): number | false;
    when(sec?: number): number | Date;
    cache(area: Storage, key: string): string | null | undefined;
    /** Removes expired entries from an area (optionally only keys `owns` accepts); returns the count. */
    flush(area: Storage, owns?: (key: string) => boolean): number;
  }

  interface StoreAPI {
    set<T = unknown>(key: string, data: T, overwrite?: boolean | number): T | null;
    /** Removes expired entries from this store's storage area and namespace; returns the count. */
    flush(): number;
    /** Removes expired entries from every storage area (namespace sensitive); returns the count. */
    flushAll(): number;
  }
}

/** Side-effect import: TTL expiration via numeric `overwrite` on set. */
export {};
