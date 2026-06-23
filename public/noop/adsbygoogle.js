/* WebBroom local MV3 AdSense noop shim (prevents anti-adblock onerror traps) */
(() => {
  const w = window;
  if (!Array.isArray(w.adsbygoogle)) {
    w.adsbygoogle = [];
  }
  w.adsbygoogle.loaded = true;
  w.adsbygoogle.push = function () {
    return 0;
  };
  w.google_ad_block = false;
  if (typeof w.google_ad_client === 'undefined') {
    w.google_ad_client = 'ca-pub-0000000000000000';
  }
})();
