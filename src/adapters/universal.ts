import { createEmptyCounts } from '@/core/storage';
import type { WebBroomSettings } from '@/core/types';
import type { AdapterScanResult, SiteAdapter } from './types';

/**
 * Universal fallback adapter for every non-social website (unofficial streaming,
 * news, download portals, blogs, forums, etc.).
 * Works together with `createUniversalAdBlocker` and `mountOverlayAndRedirectShield`
 * mounted by `contentRuntime.ts`.
 */
export function createUniversalAdapter(): SiteAdapter {
  return {
    site: null,
    prepaintCss: '',
    styleId: 'webbroom-prepaint-universal',
    spaEvents: [],
    syncGates(_doc: Document, _settings: WebBroomSettings) {
      // Handled by UniversalAdBlocker + OverlayShield
    },
    scan(_doc: Document, _settings: WebBroomSettings): AdapterScanResult {
      return {
        counts: createEmptyCounts(),
        total: 0,
      };
    },
    reset(_doc: Document) {
      // Handled by UniversalAdBlocker
    },
  };
}
