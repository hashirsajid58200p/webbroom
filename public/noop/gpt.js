/* WebBroom local MV3 Google Publisher Tag (GPT) noop shim */
(() => {
  const noop = () => {};
  const chain = () => slot;
  const slot = {
    addService: chain,
    clearCategoryExclusions: chain,
    clearTargeting: chain,
    defineSizeMapping: chain,
    get: () => null,
    getAdUnitPath: () => '',
    getAttributeKeys: () => [],
    getCategoryExclusions: () => [],
    getDomId: () => '',
    getSlotElementId: () => '',
    getTargeting: () => [],
    getTargetingKeys: () => [],
    set: chain,
    setCategoryExclusion: chain,
    setClickUrl: chain,
    setCollapseEmptyDiv: chain,
    setForceSafeFrame: chain,
    setSafeFrameConfig: chain,
    setTargeting: chain,
    updateTargetingFromMap: chain,
  };
  const pubads = {
    addEventListener: noop,
    clear: noop,
    clearCategoryExclusions: noop,
    clearTagForChildDirectedTreatment: noop,
    clearTargeting: noop,
    collapseEmptyDivs: noop,
    defineOutOfPagePassback: () => slot,
    definePassback: () => slot,
    disableInitialLoad: noop,
    display: noop,
    enableAsyncRendering: noop,
    enableLazyLoad: noop,
    enableSingleRequest: noop,
    enableSyncRendering: noop,
    enableVideoAds: noop,
    get: () => null,
    getAttributeKeys: () => [],
    getSlots: () => [],
    getTargeting: () => [],
    getTargetingKeys: () => [],
    isInitialLoadDisabled: () => true,
    refresh: noop,
    removeEventListener: noop,
    set: () => pubads,
    setCategoryExclusion: () => pubads,
    setCentering: noop,
    setCookieOptions: () => pubads,
    setForceSafeFrame: () => pubads,
    setLocation: () => pubads,
    setPrivacySettings: () => pubads,
    setPublisherProvidedId: () => pubads,
    setRequestNonPersonalizedAds: () => pubads,
    setSafeFrameConfig: () => pubads,
    setTagForChildDirectedTreatment: () => pubads,
    setTagForUnderAgeOfConsent: () => pubads,
    setTargeting: () => pubads,
    setVideoContent: () => pubads,
    updateCorrelator: noop,
  };
  const w = window;
  const existingCmd = Array.isArray(w.googletag?.cmd) ? w.googletag.cmd : [];
  const gt = {
    apiReady: true,
    pubadsReady: true,
    cmd: {
      push(fn) {
        if (typeof fn === 'function') {
          try {
            fn();
          } catch {
            // Ignore site callback errors
          }
        }
        return 0;
      },
    },
    companionAds: () => ({ setRefreshUnfilledSlots: noop }),
    content: () => ({ setContent: noop }),
    defineOutOfPageSlot: () => slot,
    defineSlot: () => slot,
    destroySlots: () => true,
    disablePublisherConsole: noop,
    display: noop,
    enableServices: noop,
    getVersion: () => '',
    openConsole: noop,
    pubads: () => pubads,
    setAdIframeTitle: noop,
    sizeMapping: () => ({
      addSize() {
        return this;
      },
      build: () => [],
    }),
  };
  w.googletag = gt;
  for (const fn of existingCmd) {
    gt.cmd.push(fn);
  }
})();
