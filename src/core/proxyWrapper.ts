/**
 * Wraps a native browser API function using a standard ES6 Proxy `apply` trap.
 *
 * Per ECMAScript spec (`Function.prototype.toString`), a Proxy around a built-in
 * function natively returns `[native code]` for both same-realm and cross-realm
 * checks, preserves `.name` and `.length`, and never modifies `Function.prototype`.
 */
export function wrapNativeFn<T extends (...args: never[]) => unknown>(
  targetFn: T,
  applyHandler: (
    target: T,
    thisArg: unknown,
    argArray: Parameters<T>,
  ) => ReturnType<T>,
  win: Window = window,
): T {
  const ProxyCtor = (win as unknown as { Proxy?: typeof Proxy }).Proxy ?? Proxy;
  return new ProxyCtor(targetFn, {
    apply(target, thisArg, argArray) {
      return applyHandler(target, thisArg, argArray as Parameters<T>);
    },
  });
}
