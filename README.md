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
- **TypeScript-first** — ships bundled `.d.ts` types for core and every extension subpath.
- **Modular extensions** — opt-in ESM extensions such as `store2/cache`, `store2/on`, and `store2/proxy`, each imported only when you need it.

## Install

```sh
npm install store2
```

Then import it:

```js
import store from "store2";
```

### Other ways to install

- **CDN (script tag)** — loads the core API and sets `window.store`. Extensions need a bundler or an import map.
  ```html
  <!-- jsDelivr -->
  <script src="https://cdn.jsdelivr.net/npm/store2/dist/store2.min.js"></script>
  <!-- or unpkg -->
  <script src="https://unpkg.com/store2/dist/store2.min.js"></script>
  ```
  Unminified build is also available at `dist/store2.js`.
- **CommonJS (`require`)**:
  ```js
  const store = require("store2").default;
  ```
- **NuGet**:
  ```powershell
  Install-Package store2
  ```
  Package page: [nuget.org/packages/store2](https://www.nuget.org/packages/store2/)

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

#### `store2/devalue`

Store rich JavaScript values (`Date`, `Map`, `Set`, `RegExp`, `BigInt`, `undefined`, `NaN`, `Infinity`, circular references, and more) using [devalue](https://github.com/sveltejs/devalue) instead of JSON. Existing JSON data still reads cleanly, and custom `store._.replace` / `store._.revive` functions still take precedence.

```js
import store from "store2";
import "store2/devalue";

store.set("session", {
  startedAt: new Date(),
  roles: new Set(["admin", "editor"]),
  meta: new Map([["theme", "dark"]]),
  count: 42n,
});

const session = store.get("session");
session.startedAt instanceof Date; // true
session.roles.has("admin"); // true
session.meta.get("theme"); // "dark"
```

#### `store2/cache`

Add TTL expiration by passing a lifetime in seconds as the third parameter to `set()`. Expired entries are treated as absent on read, and you can proactively purge them with `flush()` or `flushAll()`.

```js
import store from "store2";
import "store2/cache";

store.set("token", "abc123", 300); // expires in 5 minutes
store.get("token"); // "abc123" (until 5 minutes elapse, then null)

store.flush(); // removes expired entries in this area/namespace; returns count
store.flushAll(); // removes expired entries across all areas
```

Expired entries are also evicted automatically when a write hits the storage quota — import `store2/cache` **before** `store2/overflow` so expired entries are cleared before overflowing.

#### `store2/on`

Enhanced storage event handling (`on`, `once`, `off`) scoped by key, area, or namespace. Native `storage` events only fire in _other_ tabs; pass `{ inTab: true }` to also receive changes made in the current tab.

```js
import store from "store2";
import "store2/on";

const onTheme = (e) => {
  console.log(e.key, e.oldValue, "->", e.newValue, { inTab: e.inTab });
};

store.on("theme", onTheme, { inTab: true });
store.set("theme", "dark"); // triggers onTheme in this tab and other tabs
store.off("theme", onTheme);

// Listen once to any key in a namespace
const cart = store.namespace("cart");
cart.once((e) => console.log("cart changed:", e.key, e.newValue), { inTab: true });
```

In-tab changes dispatch a `store:change` window event (`detail: { area, key, oldValue, newValue }`, raw strings) only while at least one in-tab listener is active.

#### `store2/proxy`

Read, write, and delete stored keys as plain properties, with recursive persistence for nested objects and arrays. Unlike other extensions, import its default export directly:

```js
import store from "store2/proxy";

store.count = 1;
store.count++; // persists 2

store.user = { name: "Ada", prefs: { theme: "dark" } };
store.user.prefs.theme = "light"; // nested mutation persists automatically

delete store.count; // removes "count" from storage
```

#### `store2/cookie`

Uses a single cookie as a full `store2` storage area (`store.cookie`), making it easy to share small state between the browser and a backend server. Supports the entire store API including namespaces.

```js
import store from "store2";
import "store2/cookie";

store.cookie("theme", "dark");
store.cookie.get("theme"); // "dark"
store.cookie.remove("theme");

const prefs = store.cookie.namespace("prefs");
prefs.set("lang", "en");
```

#### `store2/array`

Convenience methods for working with stored arrays without manually reading and writing them back. Includes `push`, `pop`, `indexOf`, and a generic `array(method, key, args?)` helper that delegates to any `Array.prototype` method and persists mutations.

```js
import store from "store2";
import "store2/array";

store.push("recent", "home", "docs"); // 2
store.indexOf("recent", "docs"); // 1
store.pop("recent"); // "docs"

// Call any Array.prototype method by name:
store.array("unshift", "recent", ["intro"]); // ["intro", "home"]
store.array("slice", "recent", [0, 1]); // ["intro"]
```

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
