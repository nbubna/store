# Contributing

## Important notes

Please don't edit files in the `dist` subdirectory. It is generated via Vite (`npm run build`), is not tracked in git, and is published to npm only. You'll find source code in the `src` subdirectory!

### Code style

Regarding code style like indentation and whitespace, **follow the conventions you see used in the source already.**

Run `npm run lint` and `npm run format:check` before submitting changes.

## Modifying the code

First, ensure that you have the latest [Node.js](http://nodejs.org/) and [npm](http://npmjs.org/) installed.
Development needs Node.js **22.12 or newer** (Vitest 5 requirement); the published library itself supports Node 20.19+.
`vitest.config.ts` passes `--no-experimental-webstorage` to test workers so Node 25+'s built-in `localStorage` does not shadow jsdom's (works on all platforms, however you run Vitest).
The project uses TypeScript 7 (native compiler) for `npm run typecheck`. `@typescript/typescript6` is installed alongside it because declaration bundling (`unplugin-dts`) still needs the JavaScript compiler API; `npm run typecheck` calls TypeScript 7's `tsc` directly because the TS 6 package also registers a `tsc` bin.

1. Fork and clone the repo.
1. Run `npm install` to install all dependencies.
1. Run `npm run build` to build the library.
1. Run `npm test` to run the Vitest suite.

Assuming that you don't see any red, you're ready to go. Just be sure to run `npm test` after making any changes, to ensure that nothing is broken.

## Submitting pull requests

1. Create a new branch, please don't work in your `master` branch directly.
1. Add failing tests for the change you want to make. Run `npm test` to see the tests fail.
1. Fix stuff.
1. Run `npm test` to see if the tests pass. Repeat steps 2-4 until done.
1. Update the documentation to reflect any changes.
1. Push to your fork and submit a pull request.
