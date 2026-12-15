# Migrating from store2 2.x to 3.0.0

store2 **3.0.0** is a TypeScript rewrite with first-class types. The core API is unchanged. The breaking changes are how the package is **distributed** (ESM only) and which **Node.js** versions it supports. See the [CHANGELOG](./CHANGELOG.md) for everything else that is new.

## Checklist

- [ ] Run on **Node.js ≥ 22.12.0** (earlier Node versions are no longer supported).
- [ ] Use ESM imports: `import store from 'store2'`. From CommonJS, use `require('store2').default`.
- [ ] Load extensions as side-effect subpath imports: `import 'store2/cache'`. Remove `require('store2/...')` calls and any `dist/` paths.
- [ ] Remove references to `dist/*.cjs`. `main` is now `./dist/store2.mjs`.
- [ ] Replace deprecated extensions: `bind` → `on`, `dot` → `proxy`. Stop using `old`; it is unsupported and will be removed.
- [ ] Optional: try the new extensions, `store2/devalue` and `store2/proxy`.

## Trying the release candidates

Release candidates are published under the `next` dist-tag, so `npm install store2` keeps installing 2.x until 3.0.0 is final:

```sh
npm install store2@next
```

## Imports

| Use case                | 3.0.0                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------ |
| ESM / bundler           | `import store from 'store2'`                                                         |
| TypeScript              | Types ship with the package: `store2` and `store2/<extension>`                       |
| Extension (side effect) | `import 'store2/cache'`                                                              |
| Extension + types       | `import type { ... } from 'store2'` and `import 'store2/on'`                         |
| Node CommonJS           | `require('store2').default`                                                          |
| Browser `<script>`      | `store2.min.js` → `window.store` (core only; extensions need a bundler or importmap) |
| CDN                     | `dist/store2.min.js` on jsDelivr / unpkg (same URLs as before)                       |

Every entry point is listed in `package.json` `exports`; deep imports outside those subpaths are unsupported.

## What changed

| Area         | 2.x                                  | 3.0.0                                                            |
| ------------ | ------------------------------------ | ---------------------------------------------------------------- |
| Distribution | CJS `main`, plus ESM and IIFE builds | **ESM** (`.mjs`) and IIFE (`store2.js`, `store2.min.js`); no CJS |
| Entry        | CJS `main`                           | `main` / `module` → `./dist/store2.mjs`                          |
| Types        | Root `index.d.ts`                    | `./dist/index.d.ts` (rolled up), plus one per extension          |
| Extensions   | `store.*.js` files                   | `store2/<name>` subpaths (`dist/extensions/*.mjs`)               |
| Node.js      | Any                                  | ≥ 22.12.0                                                        |

**Core API: unchanged.** Shortcuts, `set` / `get` / `remove` / `has` / `transact` / `each` / `add`, `getAll` / `setAll` / `keys` / `size` / `clear` / `clearAll`, namespaces and areas, `revive` / `replace`, `isFake`, and falsy alt values all work as before.

## Extensions

The extension subpaths are `array`, `async`, `bind`, `cache`, `cookie`, `cookies`, `deep`, `devalue`, `dom`, `dot`, `indexeddb`, `measure`, `old`, `on`, `onlyreal`, `overflow`, `proxy` and `quota`.

| Extension      | In 3.0.0                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cache`        | Adds `flush()` / `flushAll()`, and evicts expired entries when a write hits the quota. Import it **before** `overflow`.                          |
| `on`           | Adds opt-in in-tab events: `store.on(key, fn, { inTab: true })`.                                                                                 |
| `quota`        | Handlers now run for the `QuotaExceededError` that current browsers throw (before, they never fired) and `quota(fn)` returns an unbind function. |
| `devalue`      | **New.** Serializes rich values with [devalue](https://github.com/sveltejs/devalue) when no custom replacer/reviver is set. Opt-in.              |
| `proxy`        | **New.** Property access instead of function calls. Its default export is a proxied store.                                                       |
| `indexeddb`    | **New.** Async IndexedDB-backed storage area (`store.idb`) with `config()` and opt-in `persist()`.                                               |
| `deep`         | No `eval`; path segments are parsed without it (since 2.14.4).                                                                                   |
| `bind` / `dot` | **Deprecated.** Use `on` / `proxy`.                                                                                                              |
| `old`          | **Deprecated.** Legacy IE/Firefox polyfill; unsupported in 3.x and will be removed. It no longer throws when imported in Node.                   |
| `measure`      | Still experimental.                                                                                                                              |

`store2/proxy` exports `ProxyStore` (`Store & Record<string, unknown>`) for typed dynamic property access.

## Verify your upgrade

1. Install `store2@next` (or 3.0.0) and run your test suite.
2. Confirm every extension import uses a `store2/<name>` subpath.
3. If you use CommonJS, confirm you read `.default`.

## Need 2.x?

Stay on **2.14.4** if you need a bare `require('store2')` without `.default`, or you cannot move to Node.js 22.12 or later.
