import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, it, expect } from 'vitest';
import { WEB_COMPAT_POLYFILL_SCRIPT } from './webPolyfills';

interface LegacyContext {
  Object: typeof Object;
  Array: typeof Array;
  Number: typeof Number;
  Math: typeof Math;
  TypeError: typeof TypeError;
  [key: string]: unknown;
}

function runPolyfillsInLegacyContext() {
  const ctx = vm.createContext({}) as LegacyContext;
  vm.runInContext(
    `
      delete Object.hasOwn;
      delete Array.prototype.at;
      delete Array.prototype.findLast;
    `,
    ctx,
  );
  // Confirm they are actually absent before running the polyfill script.
  expect(vm.runInContext('typeof Object.hasOwn', ctx)).toBe('undefined');
  expect(vm.runInContext('typeof Array.prototype.at', ctx)).toBe('undefined');
  expect(vm.runInContext('typeof Array.prototype.findLast', ctx)).toBe('undefined');

  vm.runInContext(WEB_COMPAT_POLYFILL_SCRIPT, ctx);
  return ctx;
}

describe('WEB_COMPAT_POLYFILL_SCRIPT', () => {
  it('installs non-enumerable Object.hasOwn, Array.prototype.at, and Array.prototype.findLast', () => {
    const ctx = runPolyfillsInLegacyContext();

    expect(vm.runInContext('typeof Object.hasOwn', ctx)).toBe('function');
    expect(vm.runInContext('typeof Array.prototype.at', ctx)).toBe('function');
    expect(vm.runInContext('typeof Array.prototype.findLast', ctx)).toBe('function');

    // Non-enumerable so for..in and Object.keys on arrays/Object stay clean.
    expect(vm.runInContext("Object.getOwnPropertyDescriptor(Object, 'hasOwn').enumerable", ctx)).toBe(false);
    expect(vm.runInContext("Object.getOwnPropertyDescriptor(Array.prototype, 'at').enumerable", ctx)).toBe(false);
    expect(vm.runInContext("Object.getOwnPropertyDescriptor(Array.prototype, 'findLast').enumerable", ctx)).toBe(false);
    expect(
      vm.runInContext(
        '(function(){ var keys = []; for (var k in [10, 20]) keys.push(k); return keys; })()',
        ctx,
      ),
    ).toEqual(['0', '1']);
  });

  it('polyfills Object.hasOwn for plain and null-prototype objects', () => {
    const ctx = runPolyfillsInLegacyContext();

    expect(vm.runInContext("Object.hasOwn({ a: 1 }, 'a')", ctx)).toBe(true);
    expect(vm.runInContext("Object.hasOwn({ a: 1 }, 'toString')", ctx)).toBe(false);
    expect(
      vm.runInContext("var o = Object.create(null); o.x = 42; Object.hasOwn(o, 'x')", ctx),
    ).toBe(true);
  });

  it('polyfills Array.prototype.at per ES2022 spec', () => {
    const ctx = runPolyfillsInLegacyContext();

    expect(vm.runInContext('[10, 20, 30].at(0)', ctx)).toBe(10);
    expect(vm.runInContext('[10, 20, 30].at(-1)', ctx)).toBe(30);
    expect(vm.runInContext('[10, 20, 30].at(-3)', ctx)).toBe(10);
    expect(vm.runInContext('[10, 20, 30].at(3)', ctx)).toBeUndefined();
    expect(vm.runInContext('[10, 20, 30].at(-4)', ctx)).toBeUndefined();
    // Truncation toward zero
    expect(vm.runInContext('[10, 20, 30].at(1.9)', ctx)).toBe(20);
    expect(vm.runInContext('[10, 20, 30].at(-1.9)', ctx)).toBe(30);
    // NaN / undefined coerce to 0; Infinity / -Infinity are out of bounds
    expect(vm.runInContext('[10, 20, 30].at(NaN)', ctx)).toBe(10);
    expect(vm.runInContext('[10, 20, 30].at(undefined)', ctx)).toBe(10);
    expect(vm.runInContext('[10, 20, 30].at(Infinity)', ctx)).toBeUndefined();
    expect(vm.runInContext('[10, 20, 30].at(-Infinity)', ctx)).toBeUndefined();
    expect(vm.runInContext('[].at(0)', ctx)).toBeUndefined();
    expect(vm.runInContext('[].at(-1)', ctx)).toBeUndefined();
  });

  it('polyfills Array.prototype.findLast per ES2023 spec', () => {
    const ctx = runPolyfillsInLegacyContext();

    // Finds the last matching item in reverse order with (value, index, array)
    expect(
      vm.runInContext(
        `
          (function() {
            var seen = [];
            var arr = [5, 12, 8, 130, 44];
            var found = arr.findLast(function(v, i, a) {
              seen.push([v, i, a === arr]);
              return v > 10;
            });
            return { found: found, seen: seen };
          })()
        `,
        ctx,
      ),
    ).toEqual({
      found: 44,
      seen: [[44, 4, true]],
    });

    // Reverse traversal + no match returns undefined
    expect(
      vm.runInContext(
        `
          (function() {
            var indices = [];
            var res = [1, 2, 3].findLast(function(_, i) {
              indices.push(i);
              return false;
            });
            return { res: res, indices: indices };
          })()
        `,
        ctx,
      ),
    ).toEqual({ res: undefined, indices: [2, 1, 0] });

    // Respects thisArg
    expect(
      vm.runInContext(
        '[1, 5, 10].findLast(function(v) { return v < this.max; }, { max: 8 })',
        ctx,
      ),
    ).toBe(5);

    // Visits sparse holes as undefined
    expect(
      vm.runInContext(
        `
          (function() {
            var visited = [];
            // eslint-disable-next-line no-sparse-arrays
            var sparse = [1, , 3];
            var res = sparse.findLast(function(v, i) {
              visited.push([i, v]);
              return v === undefined;
            });
            return { res: res, visited: visited };
          })()
        `,
        ctx,
      ),
    ).toEqual({
      res: undefined,
      visited: [
        [2, 3],
        [1, undefined],
      ],
    });

    // Empty array
    expect(vm.runInContext('[].findLast(function() { return true; })', ctx)).toBeUndefined();

    // Non-function predicate throws a realm TypeError
    expect(
      vm.runInContext(
        '(function(){ try { [1, 2].findLast(null); return null; } catch (e) { return { isTypeError: e instanceof TypeError, message: e.message }; } })()',
        ctx,
      ),
    ).toEqual({ isTypeError: true, message: 'null is not a function' });
  });

  it('does not overwrite existing native implementations', () => {
    const ctx = vm.createContext({}) as LegacyContext;
    vm.runInContext(
      `
        var origHasOwn = Object.hasOwn;
        var origAt = Array.prototype.at;
        var origFindLast = Array.prototype.findLast;
      `,
      ctx,
    );

    vm.runInContext(WEB_COMPAT_POLYFILL_SCRIPT, ctx);

    expect(vm.runInContext('Object.hasOwn === origHasOwn', ctx)).toBe(true);
    expect(vm.runInContext('Array.prototype.at === origAt', ctx)).toBe(true);
    expect(vm.runInContext('Array.prototype.findLast === origFindLast', ctx)).toBe(true);
  });

  it('is mirrored verbatim inside apps/mobile/public/index.html', () => {
    const htmlPath = path.resolve(__dirname, '../../public/index.html');
    const html = fs.readFileSync(htmlPath, 'utf8');
    expect(html).toContain(WEB_COMPAT_POLYFILL_SCRIPT);
  });
});
