# Changelog

All notable changes to store2. Upgrading from 2.x? See [MIGRATION-v3.md](./MIGRATION-v3.md).

## 3.0.0-rc2 - 2026-12-14

Second release candidate for 3.0.0, published under the `next` dist-tag (`npm install store2@next`).

### Added

- **`store2/indexeddb`** (new): async IndexedDB-backed storage area (`store.idb`) where all operations return Promises, with `config(dbName, storeName?)`, opt-in `persist()` (via `navigator.storage.persist()`), and automatic in-memory fallback with a one-time `console.error` when `indexedDB` is unavailable.

### Changed

- **Zero runtime dependencies**: moved `devalue` to `devDependencies` (it is already bundled into `dist/extensions/devalue.mjs`, so `import "store2/devalue"` works out of the box without installing `devalue` separately).
- **`store2/quota`**: `store.quota(fn)` now returns an unbind function to remove the registered handler.
- Documentation site + interactive Playground published at [nbubna.github.io/store](https://nbubna.github.io/store/).

### Fixed

- Avoid triggering Node 25+/26 lazy `localStorage`/`sessionStorage` getters on import in headless Node environments ([#131](https://github.com/nbubna/store/issues/131)).
- **`store2/overflow`**: deduplicated keys across primary and overflow storage in `key()` and `length()`.
- **`store2/cookies`**: escaped regex metacharacters in cookie key matching, handled malformed percent-encoding gracefully, and prevented un-namespaced `clearAll()` from wiping unrelated page cookies.

## 3.0.0-rc1 - 2026-12-09

First release candidate for 3.0.0, published under the `next` dist-tag (`npm install store2@next`). `npm install store2` still installs 2.14.4.

### Breaking changes

- **ESM-only distribution** (`.mjs`). Script tags use the `store2.js` / `store2.min.js` IIFE builds, which expose the core only. `require('store2')` works through `require(esm)` as `require('store2').default`. The `dist/*.cjs` bundles are gone.
- **Node.js ≥ 22.12.0** (the first Node 22 release where `require(esm)` works without a flag).
- Extensions load as side-effect imports from typed subpaths, for example `import 'store2/cache'`. Deep imports are unsupported.

### Added

- **`store2/devalue`** (new): rich serialization (`Date`, `Map`, `Set`, `undefined`, `BigInt`, circular references) via [devalue](https://github.com/sveltejs/devalue). Opt-in; existing JSON data still reads correctly.
- **`store2/proxy`** (new): property-access wrapper with recursive object/array commit.
- **`store2/cache`: `flush()` and `flushAll()`**. `store.flush()` removes expired entries from the store's storage area and namespace (`store.session.flush()`, `store.cart.flush()`) and returns how many it removed; `store.flushAll()` covers every area. They are only added when the extension is imported. `_.flush(area[, owns])` is the underlying utility.
- **`store2/cache`: expired entries are evicted when a write hits the storage quota**, and the write is retried once. Import `store2/cache` before `store2/overflow` so eviction happens first.
- **`store2/on`: in-tab events.** Native storage events only fire in _other_ tabs. `store.on(key, fn, { inTab: true })` (also `once`) now also hears this tab's own changes, including `clear()` (one removal event per key). Each change arrives once, with `e.inTab` to tell the sources apart; `e.originalEvent` is only present for native events. Expiry and lazy removal of cache entries are not announced.
- **`store:change` window event**, `CustomEvent` with detail `{ area, key, oldValue, newValue }` (raw strings). It is only dispatched while an in-tab listener exists.
- **New utilities on `store._`** for extension authors: `_.getLive`, `_.getLiveAll`, `_.dispatch`, `_.onWrite`, `_.onWriteAll`, `_.watching`, `_.onArgs`, `_.listener`, `_.listen`, `_.unlisten` (from `store2/on`); `_.flush` (from `store2/cache`); and core `_.isQuotaError(e)`.

### Changed

- TypeScript source with rolled-up types at `store2` and `store2/<extension>`; Vite build; Vitest suite with enforced coverage thresholds; type-aware `oxlint` and `oxfmt` in CI (Linux on Node 22/24/26, plus Windows).
- Quota error detection is shared: `store2/quota`, `store2/cache` and `store2/overflow` all use `_.isQuotaError`, which you can wrap to recognize other backends.
- `store2/deep` keeps eval-free path parsing (from 2.14.4).
- `store2/old` can be imported in Node without throwing.

### Fixed

- `store2/quota` handlers now run for the `QuotaExceededError` that current browsers throw. Before, only the legacy `QUOTA_EXCEEDED_ERR` and `NS_ERROR_DOM_QUOTA_REACHED` names matched, so handlers never fired.
- Types: `Store` is now an interface, so the `declare module "store2"` additions from `store2/quota`, `store2/cookie` and `store2/cookies` (`store.quota`, `store.cookie`, `store.cookies`) actually apply to consumers. They were silently ignored before.
- `store2/cache` removes expired entries through `_.remove`, so other extensions (like overflow) see the removal.

### Deprecated

- `store2/bind` (use `store2/on`) and `store2/dot` (use `store2/proxy`).
- `store2/old`, the legacy IE/Firefox storage polyfill. It is unsupported in 3.x and will be removed in a future major release.

## Earlier releases

- 2024-12-26 [v2.14.4][] (public) - Remove use of eval from store.deep.js
- 2024-02-14 [v2.14.3][] (public) - Cut license options to just MIT, also removed Bower and Component support since those are long dead.
- 2022-07-18 [v2.14.2][] (public) - Fix typo in `index.d.ts` typings.
- 2022-07-14 [v2.14.1][] (public) - Fix change to `set` that broke store.cache.js, and allow namespace delimiter to be passed to `namespace(name, thisAreaOnly, delim)` for a single namespace, to avoid conflicts.
- 2022-05-11 [v2.14.0][] (public) - Allow namespace delimiter to be changed via store._.nsdelim
- 2022-03-14 [v2.13.2][] (public) - Restore missing TS declaration of store.area(id[, area])
- 2021-12-16 [v2.13.1][] (public) - Add `store.set(key, value, replacerFn)`, `store._replace`, and `isFake([force])` to support stringifying rich types and easier testing. And cookie-based extensions for using store backed by a single 'store' cookie or store API for all cookies.
- 2020-08-12 [v2.12.0][] (public) - PRs for better Storage typing, better testKey, and dev dependency updates.
- 2020-05-11 [v2.11.2][] (public) - Fix missing TS declaration of new page scope storage.
- 2020-04-14 [v2.11.1][] (public) - Fix falsey alt value support in `store.get(key, alt)`
- 2020-03-23 [v2.11.0][] (public) - Add `store.get(key, reviveFn)` and ```store._.revive`` to support parsing for rich types (e.g. Date)
- 2019-09-27 [v2.10.0][] (public) - Add `store.page` to provide page scope storage to complement local and session scope storage. (Issue #69)
- 2019-08-21 [v2.9.0][] (public) - Add store.remove(key, alt) to match behavior of store.get(key, alt) (Issue #68)
- 2019-07-23 [v2.8.0][] (public) - Add `store(fn)` shortcut for `store.each`, copy properties when inheriting, and make `store.each(fn, fill)` always send fill as 3rd arg instead of replacing values.
- 2018-11-15 [v2.7.1][] (public) - Add `add(key, data)` for common case of saving a combination of existing and new data. Fix issue #60.
- 2018-01-23 [v2.6.0][] (public) - Support `each(fn,value)`, `getAll(fillObj)`, and `keys(fillList)` to support some advanced/corner cases
- 2018-01-18 [v2.5.11][] (public) - Add `index.d.ts` in root to provide TypeScript support
- 2017-08-09 [v2.5.2][] (public) - Fix `clear()` in fake storage (thx to Martin Kluska)
- 2017-01-09 [v2.5.0][] (public) - Update for issue #34; new extensions (array, dot, and deep); only expose global in non-AMD/CommonJS environments (PR #35)
- 2017-01-04 [v2.4.0][] (public) - Add store.transact(key, fn[, alt])
- 2015-10-27 [v2.3.2][] (public) - Add source map
- 2015-05-22 [v2.3.0][] (public) - Use fake storage for Safari private mode (instead of letting quota exceptions go)
- 2015-05-08 [v2.2.2][] (public) - Always expose global to allow extensions to always work.
- 2015-05-05 [v2.2.1][] (public) - node.js compatibility
- 2015-02-02 [v2.2.0][] (public) - Change store.cache.js to use seconds, not minutes.
- 2014-03-10 [v2.1.6][] (public) - AMD support and Component improvements
- 2013-05-30 [v2.1.2][] (public) - Component support (old component.json is now bower.json)
- 2013-04-30 [v2.1.1][] (public) - Browserify (and friends) support (module.exports = store)
- 2013-04-20 [v2.1.0][] (public) - Drops flawed/confusing/unused key(i) method, fixes extension problems.
- 2013-04-09 [v2.0.3][] (public) - First GitHub release
- 2010-05-25 v1.0 (internal release)
- 2010-02-10 v0.1 (extraction from esha.js)

[v2.14.4]: https://github.com/nbubna/store/tree/2.14.4
[v2.14.3]: https://github.com/nbubna/store/tree/2.14.3
[v2.14.2]: https://github.com/nbubna/store/tree/2.14.2
[v2.14.1]: https://github.com/nbubna/store/tree/2.14.1
[v2.14.0]: https://github.com/nbubna/store/tree/2.14.0
[v2.13.2]: https://github.com/nbubna/store/tree/2.13.2
[v2.13.1]: https://github.com/nbubna/store/tree/2.13.1
[v2.12.0]: https://github.com/nbubna/store/tree/2.12.0
[v2.11.2]: https://github.com/nbubna/store/tree/2.11.2
[v2.11.1]: https://github.com/nbubna/store/tree/2.11.1
[v2.11.0]: https://github.com/nbubna/store/tree/2.11.0
[v2.10.0]: https://github.com/nbubna/store/tree/2.10.0
[v2.9.0]: https://github.com/nbubna/store/tree/2.9.0
[v2.8.0]: https://github.com/nbubna/store/tree/2.8.0
[v2.7.1]: https://github.com/nbubna/store/tree/2.7.1
[v2.6.0]: https://github.com/nbubna/store/tree/2.6.0
[v2.5.11]: https://github.com/nbubna/store/tree/2.5.11
[v2.5.2]: https://github.com/nbubna/store/tree/2.5.2
[v2.5.0]: https://github.com/nbubna/store/tree/2.5.0
[v2.4.0]: https://github.com/nbubna/store/tree/2.4.0
[v2.3.2]: https://github.com/nbubna/store/tree/2.3.2
[v2.3.0]: https://github.com/nbubna/store/tree/2.3.0
[v2.2.2]: https://github.com/nbubna/store/tree/2.2.2
[v2.2.1]: https://github.com/nbubna/store/tree/2.2.1
[v2.2.0]: https://github.com/nbubna/store/tree/2.2.0
[v2.1.6]: https://github.com/nbubna/store/tree/2.1.6
[v2.1.2]: https://github.com/nbubna/store/tree/2.1.2
[v2.1.1]: https://github.com/nbubna/store/tree/2.1.1
[v2.1.0]: https://github.com/nbubna/store/tree/2.1.0
[v2.0.3]: https://github.com/nbubna/store/tree/2.0.3
