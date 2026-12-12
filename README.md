# store2

A feature-filled and friendly way to use `localStorage` and `sessionStorage` — with automatic JSON serialization, namespacing, storage areas, and modular extensions.

[![CI](https://github.com/nbubna/store/actions/workflows/ci.yml/badge.svg)](https://github.com/nbubna/store/actions/workflows/ci.yml)
[![npm version](https://badge.fury.io/js/store2.svg)](https://badge.fury.io/js/store2)
[![npm downloads](https://img.shields.io/npm/dm/store2.svg?maxAge=2592000)](https://www.npmjs.com/package/store2)

## Highlights

- **Simple, expressive API** — shorthand `store(key, value)` or explicit `store.set()`, `store.get()`, `store.transact()`, `store.each()`, and more.
- **Automatic JSON** — objects, arrays, numbers, and booleans go in and come back typed (or use `store2/devalue` for `Date`, `Map`, `Set`, `BigInt`, etc.).
- **Multiple storage areas** — `store.local` (`localStorage`), `store.session` (`sessionStorage`), `store.page` (in-memory until reload), plus custom areas.
- **Namespaces** — isolate keys by feature or page (`store.namespace("cart")`).
- **Safe fallback** — automatically falls back to in-memory storage when `localStorage`/`sessionStorage` are unavailable.
- **TypeScript-first & modular** — ships bundled `.d.ts` types and opt-in ESM extensions (`store2/cache`, `store2/on`, `store2/proxy`, etc.).

## Install

```sh
npm install store2
```

> **ESM only · Node ≥ 22.12.0** — `import store from "store2"`. Upgrading from 2.x? See [MIGRATION-v3.md](./MIGRATION-v3.md).

<details>
<summary>Other delivery options (CDN / script tag, CommonJS, NuGet)</summary>

- **CDN / `<script>` tag** (core only; attaches `window.store` — extensions are ESM-only and require a bundler or import map):
  ```html
  <!-- jsDelivr -->
  <script src="https://cdn.jsdelivr.net/npm/store2/dist/store2.min.js"></script>
  <!-- or unpkg -->
  <script src="https://unpkg.com/store2/dist/store2.min.js"></script>
  ```
  Unminified build is also available at `dist/store2.js`.
- **Node CommonJS** (Node ≥ 22.12.0 via [`require(esm)`](https://nodejs.org/api/modules.html#loading-ecmascript-modules-using-require)):
  ```js
  const store = require("store2").default;
  ```
- **NuGet**:
  ```powershell
  Install-Package store2
  ```
  Package page: [nuget.org/packages/store2](https://www.nuget.org/packages/store2/)

</details>

## Quick Start

```js
import store from "store2";

// Shorthand API
store("count", 1); // set
store("count"); // get -> 1
store({ a: 1, b: 2 }); // setAll
store(); // getAll -> { count: 1, a: 1, b: 2 }

// Explicit API (with optional params)
store.set("user", { name: "Ada", role: "admin" });
store.set("theme", "dark", false); // skip if "theme" already exists
store.get("user"); // { name: "Ada", role: "admin" }
store.get("missing", "fallback"); // returns "fallback" when key isn't set

// sessionStorage
store.session("token", "abc123");
store.session.get("token"); // "abc123"

// Namespaces
const cart = store.namespace("cart");
cart("total", 23.25); // shorthand set -> stored as "cart.total"
cart.set("items", ["book"], false); // longhand set with overwrite = false
cart("total"); // shorthand get -> 23.25
store.cart.getAll(); // { total: 23.25, items: ["book"] }
```

## API Reference

### Shorthand

Calling `store(...)` directly dispatches to the most common operations:

| Call                        | Equivalent                      | Description                                      |
| --------------------------- | ------------------------------- | ------------------------------------------------ |
| `store(key, data)`          | `store.set(key, data)`          | Store value under `key`                          |
| `store(key)`                | `store.get(key)`                | Retrieve parsed value for `key`                  |
| `store(key, fn, alt?)`      | `store.transact(key, fn, alt?)` | Run transaction on value at `key`                |
| `store({ a: 1, b: 2 })`     | `store.setAll({ a: 1, b: 2 })`  | Store all key/value pairs                        |
| `store()`                   | `store.getAll()`                | Get all stored key/value pairs as an object      |
| `store((key, data) => ...)` | `store.each(fn)`                | Iterate over all entries; return `false` to stop |
| `store(false)`              | `store.clear()`                 | Clear all items in this area/namespace           |

### Core Methods

| Method                             | Description                                                                                                               | Returns                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `store.set(key, data, overwrite?)` | Store `data` under `key`. Pass `false` for `overwrite` to skip if `key` already exists, or pass a JSON replacer function. | Previous value (or unused new value if `overwrite === false` and key existed) |
| `store.setAll(data, overwrite?)`   | Store all key/value pairs in `data`. Supports `overwrite` (`false` or replacer).                                          | `undefined` / `boolean`                                                       |
| `store.get(key, alt?)`             | Get parsed value for `key`. Pass `alt` as a fallback value or a JSON reviver function.                                    | Stored value, `alt`, or `null`                                                |
| `store.getAll(fillObj?)`           | Get all stored key/value pairs as an object.                                                                              | Object of key/value pairs                                                     |
| `store.transact(key, fn, alt?)`    | Read `key` (or `alt`), pass it to `fn`, and save the return value (or the mutated original if `fn` returns `undefined`).  | `store`                                                                       |
| `store.has(key)`                   | Check whether `key` exists.                                                                                               | `boolean`                                                                     |
| `store.remove(key, alt?)`          | Remove `key` and return its previous value (or `alt` if absent).                                                          | Removed value, `alt`, or `null`                                               |
| `store.add(key, data, replacer?)`  | Concatenate, merge, or add `data` into the existing value at `key`.                                                       | Previous value                                                                |
| `store.each(fn, fill?)`            | Call `fn(key, value, fill?)` for each entry. Return `false` to exit early.                                                | `store`                                                                       |
| `store.keys(fillList?)`            | List all keys in this area/namespace.                                                                                     | `string[]`                                                                    |
| `store.size()`                     | Count of stored keys (not byte length).                                                                                   | `number`                                                                      |
| `store.clear()`                    | Clear all keys in this area/namespace.                                                                                    | `store`                                                                       |
| `store.clearAll()`                 | Clear all areas (still namespace-sensitive).                                                                              | `store`                                                                       |

> **Note on `fillObj`, `fillList`, and `fill`:** `getAll(fillObj)` and `keys(fillList)` optionally accept an existing object/array to populate instead of creating a new one (via `each`'s optional third `fill` argument). Most users will never need these parameters.

#### `transact` example

If the callback returns `undefined`, `transact` persists the mutated object automatically:

```js
store.transact("profile", (obj) => {
  obj.changed = "newValue"; // persisted automatically
});
```

#### `each` example

Return `false` from the callback to stop iterating early:

```js
store.each((key, value) => {
  console.log(key, "->", value);
  if (key === "stopLoop") {
    return false;
  }
});
```

### Storage Areas

By default, `store` uses `localStorage` (`store.local === store`). The same full API is available on:

- `store.local` — `localStorage`
- `store.session` — `sessionStorage`
- `store.page` — in-memory storage that lasts until page reload

```js
store.session("addMeTo", "sessionStorage");
store.page("until", "reload");
```

You can also register a custom storage area with `store.area(name, customStorageObject)`, where `customStorageObject` implements the Web [Storage interface](https://developer.mozilla.org/en-US/docs/Web/API/Storage).

### Namespaces

Use `store.namespace(prefix)` to create an isolated store that automatically prefixes and strips keys:

```js
const cart = store.namespace("cart");
cart("total", 23.25); // stores in localStorage as "cart.total"
store("cart.total") === cart("total"); // true
store.cart.getAll(); // { total: 23.25 }
cart.session("group", "toys"); // stores in sessionStorage as "cart.group"
```

The namespaced store is also attached as `store[namespace]` (e.g. `store.cart`) when it doesn't conflict with an existing API method.

For advanced use cases, `store.namespace(prefix, singleArea?, delim?)` can scope the namespace to only the current area and use a custom delimiter:

```js
const sub = store.page.namespace("subpage", true, ":");
```

### Revivers & Replacers

- **Revivers (parsing):** Any retrieval method accepting `alt` (`get`, `remove`, `transact`) also accepts a [`JSON.parse` reviver](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/parse) function. Set `store._.revive` to apply a reviver globally to `get`, `getAll`, `remove`, and `transact`.
- **Replacers (stringifying):** Any setter accepting `overwrite` (`set`, `setAll`, `add`) also accepts a [`JSON.stringify` replacer](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify) function. Set `store._.replace` to apply a replacer globally to `set`, `setAll`, `add`, and `transact`.

```js
// Replacer: serialize Set instances as arrays (or omit private keys)
const replacer = (key, value) => (value instanceof Set ? [...value] : value);
store.set("tags", new Set(["js", "storage"]), replacer);

// Reviver: restore ISO date strings as Date objects
const isoDate = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;
const reviver = (key, value) =>
  typeof value === "string" && isoDate.test(value) ? new Date(value) : value;
store.get("event", reviver);

// Or configure globally for all calls:
store._.replace = replacer;
store._.revive = reviver;
```

## TypeScript

`store2` ships with bundled TypeScript declarations for core and every extension subpath. Side-effect extension imports automatically augment the `Store` interface:

```ts
import store from "store2";
import "store2/cache";

store.set("key", { count: 1 }, 60);
store.flush(); // typed via module augmentation
```

For `store2/proxy`, the default export is typed as `ProxyStore` (`Store & Record<string, unknown>`):

```ts
import store from "store2/proxy";
store.greeting = "hello";
```

## Extensions

Extensions are optional and loaded via ESM subpath imports (most are side-effect imports loaded after `"store2"`):

```js
import store from "store2";
import "store2/cache";
import "store2/on";
```

> **Note:** `store2/proxy` is an exception — import its default export directly (`import store from "store2/proxy"`) to get the proxied store.

### Recommended

- **`store2/devalue`** — Store rich values (`Date`, `Map`, `Set`, `undefined`, `BigInt`, circular references, etc.) using [devalue](https://github.com/sveltejs/devalue) instead of JSON. Existing JSON data still reads cleanly. Custom `store._.replace`/`store._.revive` functions take precedence.
- **`store2/cache`** — Pass a TTL in seconds as the third parameter on `set()`:
  ```js
  import "store2/cache";
  store.set("session", data, 300); // expires in 5 minutes
  store.flush(); // removes expired entries in this area/namespace and returns count
  store.flushAll(); // flushes all areas
  ```
  Expired entries are also evicted automatically when a write hits the storage quota (import `store2/cache` before `store2/overflow` so eviction runs first).
- **`store2/on`** — Enhanced storage event handling (per key, per namespace, etc.). Native `storage` events only fire in _other_ tabs; pass `{ inTab: true }` to also receive changes from the current tab:
  ```js
  import "store2/on";
  store.on("theme", (e) => console.log(e.inTab, e.newValue), { inTab: true });
  ```
  In-tab changes dispatch a `store:change` window event (`detail: { area, key, oldValue, newValue }`, raw strings) only while an in-tab listener is active.
- **`store2/proxy`** — Read, write, and delete stored keys as properties, with recursive persistence for nested objects and arrays:
  ```js
  import store from "store2/proxy";
  store.count = 1;
  store.count++;
  delete store.count;
  ```
- **`store2/cookie`** — Single cookie as a storage area (`store.cookie("num", 1)`) for easy backend sharing.
- **`store2/array`** — Array helpers for stored data (e.g. `store.push(key, v1, v2)`).

### Niche

- **`store2/overflow`** — Fall back to in-memory fake storage on quota errors (overflow values do not persist across page reloads).
- **`store2/dom`** — Declarative, persistent DOM element content via `store`.
- **`store2/quota`** — Register callbacks to handle (or cancel) quota errors; `store.quota(fn)` returns an unbind function. Import `store2/quota` **before** `store2/overflow` if using both so handlers run before overflow catches the error.
- **`store2/cookies`** — Use the store API to read and write every cookie the page can access, one cookie per key (`store.cookies.get("user")`). Unlike `store2/cookie`, keys are not bundled into a single cookie, so it sees and manages cookies set by the server or other scripts too.
- **`store2/indexeddb`** — Async IndexedDB-backed storage area (`store.idb`) where all operations return Promises, with `config(dbName, storeName?)`, opt-in `persist()`, and automatic in-memory fallback when `indexedDB` is unavailable.
- **`store2/onlyreal`** — When only fake storage is available, silently fail instead of falling back to in-memory storage.

### Experimental

- **`store2/deep`** — Retrieve nested properties from stored objects (e.g. `store.get("key.property")`).
- **`store2/async`** — Adds `store.async` to each store and namespace, returning Promises for all operations.
- **`store2/measure`** — Measure storage space used and available (work in progress).

<details>
<summary>Deprecated extensions</summary>

- **`store2/dot`** — Deprecated; use `store2/proxy` instead. Creates property accessors for keys.
- **`store2/bind`** — Deprecated; use `store2/on` instead. Older event support.
- **`store2/old`** — Deprecated and unsupported in 3.x; will be removed in a future major release. Legacy `localStorage`/`sessionStorage` polyfills for ancient IE/Firefox.

</details>

### Writing Your Own Extension

Use `store._` to access internal helpers, and `store._.fn(name, fn)` to add a method to every `store` instance (`store`, `store.session`, and all existing and future namespaces):

```js
import store from "store2";

const _ = store._;

_.fn("falsy", function (key) {
  return !this.get(key);
});

_.fn("truthy", function (key) {
  return !this.falsy(key);
});
```

Usage:

```js
store("foo", 1);
store.falsy("foo"); // false

store.session("bar", "one");
store.session.truthy("bar"); // true

const widget = store.namespace("widget");
widget.falsy("state"); // true
```

Extensions compose through `store._`. Import any extension you depend on first to use its helpers — for example, `store2/cache` exposes `_.flush(area, owns?)`:

```js
import store from "store2";
import "store2/cache";

store._.flush(localStorage); // removes all expired entries, returns count
store._.flush(localStorage, (key) => key.startsWith("cart.")); // only "cart." namespace
```

Other useful helpers on `store._`:

- `_.isQuotaError(e)` (core) — detects "storage is full" errors across browsers.
- `_.dispatch(area, key, oldValue, newValue)` and `_.onWrite(area, key, write)` (`store2/on`) — announce extension writes to `{ inTab: true }` listeners.
- Wrap `_.get`, `_.set`, `_.remove`, `_.key`, `_.length`, or `_.clear` rather than touching `localStorage` directly so your extension composes cleanly with `cache`, `overflow`, and `on`.

Contributions are welcome!

## Fallback & Testing (`isFake`)

If `localStorage` or `sessionStorage` is unavailable, `store2` automatically falls back to an in-memory fake storage so calls never throw (data will not persist across reloads).

Use `store.isFake([force])` to check whether fake storage is active, or force temporary fake storage during tests:

```js
store.isFake(); // true if using in-memory fallback
store.isFake(true); // force fake storage (great for tests)
store.isFake(false); // restore real storage
```

## Release History & Migration

- See [CHANGELOG.md](https://github.com/nbubna/store/blob/develop/CHANGELOG.md) for release notes.
- See [MIGRATION-v3.md](./MIGRATION-v3.md) if upgrading from 2.x.

## License

MIT
