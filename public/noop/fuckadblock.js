/* WebBroom local MV3 FuckAdBlock/BlockAdBlock noop shim */
(() => {
  class NoopAdBlockDetector {
    setOption() {
      return this;
    }
    check() {
      return false;
    }
    emitEvent() {
      return this;
    }
    clearEvent() {
      return this;
    }
    on(detected, fn) {
      if (!detected && typeof fn === 'function') {
        try {
          setTimeout(fn, 1);
        } catch {
          // Ignore callback error
        }
      }
      return this;
    }
    onDetected() {
      return this;
    }
    onNotDetected(fn) {
      return this.on(false, fn);
    }
  }

  const inst = new NoopAdBlockDetector();
  const w = window;
  w.FuckAdBlock = NoopAdBlockDetector;
  w.BlockAdBlock = NoopAdBlockDetector;
  w.SniffAdBlock = NoopAdBlockDetector;
  w.fuckAdBlock = inst;
  w.blockAdBlock = inst;
  w.sniffAdBlock = inst;
})();
