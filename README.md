A feature-filled and friendly way to take advantage of localStorage and sessionStorage
(JSON, namespacing, extensions, etc).

Download: [store2.min.js on jsDelivr][jsdelivr] · [unpkg][unpkg]  
[NPM][npm]: `npm install store2`  
[NuGet][]: `Install-Package store2`

> **ESM only:** `import store from 'store2'`. Node **≥ 22.12.0** (`require('store2')` works via [`require(esm)`](https://nodejs.org/api/modules.html#loading-ecmascript-modules-using-require) as `require('store2').default`). Script tags: `store2.js` / `store2.min.js`. See [MIGRATION-v3.md](./MIGRATION-v3.md) if upgrading from older releases.

[NuGet]: http://nuget.org/packages/store2/
[jsdelivr]: https://cdn.jsdelivr.net/npm/store2/dist/store2.min.js
[unpkg]: https://unpkg.com/store2/dist/store2.min.js
[npm]: https://npmjs.org/package/store2

[![CI](https://github.com/nbubna/store/actions/workflows/ci.yml/badge.svg)](https://github.com/nbubna/store/actions/workflows/ci.yml)
[![npm version](https://badge.fury.io/js/store2.svg)](https://badge.fury.io/js/store2)
[![npm](https://img.shields.io/npm/dm/store2.svg?maxAge=2592000)](https://www.npmjs.com/package/store2)

## Documentation

The main store function can handle `set`, `get`, `transact`, `setAll`, `getAll`, `each`, and `clear`
actions directly. Respectively, these are called like so:

```javascript
store(key, data);                 // sets stringified data under key
store(key);                       // gets and parses data stored under key
store(key, fn[, alt]);            // run transaction function on/with data stored under key
store({key: data, key2: data2});  // sets all key/data pairs in the object
store();                          // gets all stored key/data pairs as an object
store((key, data)=>{ });          // calls function for each key/data in storage, return false to exit
store(false);                     // clears all items from storage
```

Parameters in [brackets] are optional. There are also more explicit and versatile functions available:

```javascript
store.set(key, data[, overwrite]); // === store(key, data);
store.setAll(data[, overwrite]);   // === store({key: data, key2: data});
store.get(key[, alt]);             // === store(key);
store.getAll([fillObj]);           // === store();
store.transact(key, fn[, alt]);    // === store(key, fn[, alt]);
store.clear();                     // === store(false);
store.has(key);                    // returns true or false
store.remove(key[, alt]);          // removes key and its data, then returns the data or alt, if none
store.each(fn[, fill]);            // === store(fn); optional call arg will be 3rd fn arg (e.g. for gathering values)
store.add(key, data[, replacer]);  // concats, merges, or adds new value into existing one
store.keys([fillList]);            // returns array of keys
store.size();                      // number of keys, not length of data
store.clearAll();                  // clears *ALL* areas (but still namespace sensitive)
```

Passing in `false` for the optional overwrite parameters will cause `set` actions to be skipped
if the storage already has a value for that key. All `set` action methods return the previous value
for that key, by default. If overwrite is `false` and there is a previous value, the unused new
value will be returned.

Functions passed to `transact` will receive the current value for that key as an argument or
a passed alternate if there is none. When the passed function is completed, transact will save the returned value
under the specified key. If the function returns `undefined`, the original value will be saved.
This makes it easy for transact functions to change internal properties in a persistent way:

```javascript
store.transact(key, function (obj) {
  obj.changed = "newValue"; // this change will be persisted
});
```

Functions passed to `each` will receive the key as first argument and current value as the second; if a `fill` parameter is specified, it's value will be the third argument for every call (few should ever
need a `fill` parameter). If the function returns `false` at any point during the iteration, the
loop will exit early and not continue on to the next key/value pair.

```javascript
store.each(function (key, value) {
  console.log(key, "->", value);
  if (key === "stopLoop") {
    return false; // this will cause each to stop calling this function
  }
});
```

All retrieval functions which take an optional `alt` parameter can also use that parameter to specify a "reviver" function. These receive each key and value (yes, nested ones too) as arguments and allow you to provide an alternate means of parsing that string. This is particularly useful for rich objects like `Date` types. See [MDN's JSON.parse docs](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/parse) for more information and examples. Alternately, you can set a global reviver to the `store._.revive` property to handle all `get`, `getAll`, `remove`, and `transact` calls.

Likewise, setter functions which take an optional `overwrite` parameter can also use that parameter to accept a "replacer" function that receives each key and value (yes, nested ones too) as arguments and allow you to provide an alternate means of stringifying the values. This is particularly useful for rich objects like `Map` or `Set`. See [MDN's JSON.stringify docs](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify) for more information and examples. Alternately, you can set a global replacer to the `store._.replace` property to handle all `set`, `setAll`, `add`, and `transact` calls.

For `getAll` and `keys`, there is the option to pass in the object or list, respectively,
that you want the results to be added to. This is instead of an empty list.
There are only a few special cases where you are likely to need or want this,
in general, most users should ignore these optional parameters.
These both use the second, optional argument `each` function,
which is also a niche feature. The `value` argument is passed as
the second arg to the callback function (in place of the data associated with the current key)
and is returned at the end. Again, most users should not need this feature.
All of these use the browser's localStorage (aka "local"). Using sessionStorage merely requires
calling the same functions on `store.session`:

```javascript
store.session("addMeTo", "sessionStorage");
store.local({ lots: "of", data: "altogether" }); // store.local === store :)
```

There is also a store API automatically available for keeping non-persistent information,
meant only to last until page reload.

```javascript
store.page("until", "reload");
```

All the specific `get`, `set`, etc. functions are available on `store.session`, `store.local`, and `store.page`, as well as any other storage facility registered via `store.area(name, customStorageObject)` by an extension, where customStorageObject must implement the [Storage interface][storage].

[storage]: http://dev.w3.org/html5/webstorage/#the-storage-interface

If you want to put stored data from different pages or areas of your site into separate namespaces,
the `store.namespace(ns)` function is your friend:

```javascript
var cart = store.namespace("cart");
cart("total", 23.25); // stores in localStorage as 'cart.total'
console.log(store("cart.total") == cart("total")); // logs true
console.log(store.cart.getAll()); // logs {total: 23.25}
cart.session("group", "toys"); // stores in sessionStorage as 'cart.group'
```

The namespace provides the same exact API as `store` but silently adds/removes the namespace prefix as needed.
It also makes the namespaced API accessible directly via `store[namespace]` (e.g. `store.cart`) as long as it
does not conflict with an existing part of the store API.

The 'namespace' function is one of three "extra" functions that are also part of the "store API":

```javascript
store.namespace(prefix); // returns a new store API that prefixes all key-based functions
store.isFake([force]); // test or set whether localStorage/sessionStorage or an in-memory, 'fake' storage is used
```

`store.namespace` can also take extra params to only create the namespace in the called-on storage area, and
to pass in an alternate namespace delimiter for advanced use-cases (e.g. `store.page.namespace("subpage", true, ":")`).

If localStorage or sessionStorage are unavailable, they will be faked to prevent errors,
but data stored will NOT persist beyond the life of the current document/page.
The `store2/old` extension (deprecated) once added persistent backing for ancient IE/Firefox browsers and is no longer supported in 3.x.

`isFake(true|false)` is particularly useful to force use of a temporary, fake storage in testing situations,
to prevent cluttering actual storage.

## Extensions

Extensions are optional and loaded via ESM subpath imports after the core module:

```javascript
import store from "store2";
import "store2/cache";
import "store2/on";
```

Contributions are welcome!

### Useful

- `store2/devalue` - Store rich values (`Date`, `Map`, `Set`, `undefined`, `BigInt`, circular references, etc.) using [devalue](https://github.com/sveltejs/devalue) instead of JSON. Existing JSON data is still read correctly. Opt-in; custom `store._.replace`/`store._.revive` functions take precedence.
- `store2/cache` - To make data expire, pass a number of seconds as the overwrite (third) param on `set()` calls. Call `store.flush()` to remove expired entries now (works per area and namespace, e.g. `store.session.flush()` or `store.cart.flush()`; `store.flushAll()` covers every area) and get the count back. Expired entries are also evicted automatically when a write hits the storage quota; import `store2/cache` before `store2/overflow` so that happens first.
- `store2/on` - Superior storage event handling (per key, per namespace, etc). Native storage events only fire in _other_ tabs; add `{ inTab: true }` to also hear this tab's own changes, e.g. `store.on('foo', fn, { inTab: true })`. Each change arrives once, with `e.inTab` set to tell them apart. Changes are announced with a `store:change` window event (detail: `{ area, key, oldValue, newValue }`, raw strings), which is only dispatched while an in-tab listener exists.
- `store2/proxy` - Get/set via properties, not functions (e.g. `store.foo = 1`, `store.foo++`, `delete store.foo`)
- `store2/dom` - Declarative, persistent DOM element content via store.
- `store2/onlyreal` - When only fake storage is available, silently fail instead of faking it.
- `store2/array` - Easy, powerful array functions for any and all data (e.g. `store.push(key, v1, v2)`).
- `store2/cookie` - Support for a single cookie as a storage area: `store.cookie('num',1)` to make sharing with backend easier.

### Experiments

- `store2/cookies` - Support managing all cookies separately as a storage area with the store API (e.g. `store.cookies.get('user')`)
- `store2/overflow` - Fall back to fake storage on quota errors
- `store2/quota` - Register callbacks to handle (and even cancel) quota errors
- `store2/measure` - Experimental extension for measuring space used and available (needs work)
- `store2/deep` - Allow retrieval of properties from within stored objects (e.g. `store.get('key.property')`)
- `store2/async` - Adds `store.async` duplicate to each store and namespace that performs functions asynchronously and returns a Promise that resolves when complete.

### Deprecated

- `store2/dot` - Creates accessors for keys (e.g. `store.foo == store.get('foo')`)
- `store2/bind` - Older event support
- `store2/old` - **Deprecated.** Legacy localStorage/sessionStorage polyfills for ancient IE/Firefox; will be removed in a future major release

#### Write Your Own Extension

To write your own extension, you can use or carefully override internal functions exposed as `store._`.
In particular, the `store._.fn(fnName, fn)` method is available to automatically add your new function
to every instance of the `store` interface (e.g. `store`, `store.session`
and all existing and future namespaces). Take care using this, as it will override existing methods.
Here is a simple example:

```javascript
(function (_) {
  _.fn("falsy", function (key) {
    return !this.get(key);
  });
  _.fn("truthy", function (key) {
    return !this.falsy(key);
  });
})(store._);
```

This extension would be used like so:

```javascript
store("foo", 1);
store.falsy("foo"); // returns false

store.session("bar", "one");
store.session.truthy("bar"); // return true;

const widgetStore = store.namespace("widget");
widgetStore.falsy("state"); // returns true
```

Extensions are meant to build on each other, so the helpers they add to `store._` are fair game for yours too, as long as you import the extension first. For example, `store2/cache` adds `_.flush(area[, owns])`, which removes the expired entries from a storage area and returns how many it removed. `owns` is an optional filter on the raw key, which is how `store.flush()` limits itself to one namespace:

```javascript
import "store2/cache";

store._.flush(localStorage); // removes every expired entry in localStorage, returns the count
store._.flush(localStorage, (key) => key.startsWith("cart.")); // only the "cart." namespace
```

Other helpers worth knowing about: `_.isQuotaError(e)` (core) recognizes "storage is full" errors in any browser; `store2/on` adds `_.dispatch(area, key, oldValue, newValue)` and `_.onWrite(area, key, write)` so that writes your extension makes can be announced to `{ inTab: true }` listeners. To change how storage is read or written, wrap `_.get`, `_.set`, `_.remove`, `_.key`, `_.length` or `_.clear` (the cache, overflow and on extensions all do) rather than touching `localStorage` directly, and your extension will compose with the others.

## Release History

See [CHANGELOG.md](https://github.com/nbubna/store/blob/develop/CHANGELOG.md) for what changed in each release, and [MIGRATION-v3.md](./MIGRATION-v3.md) if you are upgrading from 2.x.
