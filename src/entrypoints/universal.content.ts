import { mountContentAdapter } from '@/core/contentRuntime';
import { createAdapterForSite } from '@/core/platformRegistry';
import { detectSiteFromUrl } from '@/core/urlCleaner';

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  allFrames: true,
  matchAboutBlank: true,
  runAt: 'document_start',
  main() {
    const isTopFrame = window === window.top;
    const site = isTopFrame ? detectSiteFromUrl(window.location.href) : null;
    mountContentAdapter((callbacks) => createAdapterForSite(site, callbacks));
  },
});
