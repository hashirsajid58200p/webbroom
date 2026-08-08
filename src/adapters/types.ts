import type { CategoryCounts, WebBroomSettings, SiteId } from '@/core/types';

export interface AdapterCallbacks {
  onAllowAuthor?: (author: string) => void;
  onAllowChannel?: (channel: string) => void;
  onAllowDomain?: (domain: string) => void;
  onBlockChannel?: (channel: string) => void;
  onBlockDomain?: (domain: string) => void;
  onRedirect?: (url: string) => void;
  onRequestRescan?: () => void;
}

export interface AdapterScanResult {
  counts: CategoryCounts;
  total: number;
}

export interface SiteAdapter {
  readonly site: SiteId | null;
  readonly prepaintCss: string;
  readonly styleId: string;
  readonly spaEvents: string[];
  syncGates: (doc: Document, settings: WebBroomSettings) => void;
  scan: (doc: Document, settings: WebBroomSettings) => AdapterScanResult;
  reset: (doc: Document) => void;
  handleNavigation?: (doc: Document, settings: WebBroomSettings) => void;
}
