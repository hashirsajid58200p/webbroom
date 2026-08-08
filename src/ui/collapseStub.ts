import { hideElementCleanly, restoreElement } from '@/core/domEngine';
import type { SlopActionMode } from '@/core/types';

export interface SlopUiOptions {
  mode: SlopActionMode;
  signature: string;
  reason: string;
  score: number;
  category: string;
  allowLabel?: string;
  hideContainer?: HTMLElement;
  onShowAnyway?: () => void;
  onAllow?: () => void;
}

const STUB_CSS = `
:host {
  display: block;
  margin: 6px 0;
  color-scheme: light dark;
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --cf-bg: #0D0D10;
  --cf-border: rgba(255, 255, 255, 0.12);
  --cf-text: #D4D4D8;
  --cf-muted: #8B8B96;
  --cf-accent: #22C55E;
  --cf-btn-bg: #16161B;
  --cf-btn-hover: #22222A;
}
@media (prefers-color-scheme: light) {
  :host {
    --cf-bg: #F4F4F6;
    --cf-border: rgba(9, 9, 11, 0.14);
    --cf-text: #18181B;
    --cf-muted: #52525B;
    --cf-accent: #16A34A;
    --cf-btn-bg: #FFFFFF;
    --cf-btn-hover: #E4E4E7;
  }
}
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  column-gap: 12px;
  row-gap: 8px;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid var(--cf-border);
  background: var(--cf-bg);
  color: var(--cf-text);
  font-size: 12px;
  line-height: 1.4;
  box-sizing: border-box;
}
.meta {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--cf-accent);
  flex: 0 0 auto;
}
.brand {
  font-weight: 600;
  letter-spacing: -0.01em;
  flex: 0 0 auto;
}
.sep {
  color: var(--cf-muted);
  flex: 0 0 auto;
}
.reason {
  color: var(--cf-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.score {
  font-variant-numeric: tabular-nums;
  font-size: 11px;
  font-weight: 500;
  color: var(--cf-text);
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid var(--cf-border);
  flex: 0 0 auto;
}
.actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
}
button {
  appearance: none;
  border: 1px solid var(--cf-border);
  background: var(--cf-btn-bg);
  color: var(--cf-text);
  font: inherit;
  font-size: 11.5px;
  font-weight: 500;
  padding: 4px 10px;
  min-height: 26px;
  border-radius: 6px;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
button:hover {
  background: var(--cf-btn-hover);
}
button:focus-visible {
  outline: 2px solid var(--cf-accent);
  outline-offset: 2px;
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid var(--cf-border);
  background: var(--cf-bg);
  color: var(--cf-text);
  font-size: 11px;
  line-height: 1.3;
}
.pill button {
  min-height: 20px;
  padding: 1px 7px;
  font-size: 11px;
}
`;

let sharedSheet: CSSStyleSheet | null = null;

function attachStyles(shadow: ShadowRoot): void {
  try {
    if (
      typeof CSSStyleSheet !== 'undefined' &&
      'adoptedStyleSheets' in shadow &&
      typeof CSSStyleSheet.prototype.replaceSync === 'function'
    ) {
      if (!sharedSheet) {
        sharedSheet = new CSSStyleSheet();
        sharedSheet.replaceSync(STUB_CSS);
      }
      shadow.adoptedStyleSheets = [sharedSheet];
      return;
    }
  } catch {
    // Fall back to inline <style> in environments without constructable stylesheets
  }

  const style = shadow.ownerDocument.createElement('style');
  style.textContent = STUB_CSS;
  shadow.appendChild(style);
}

const linkedUiMap = new WeakMap<HTMLElement, HTMLElement>();

export function clearSlopUiForTarget(target: HTMLElement): void {
  const existingUi = linkedUiMap.get(target);
  if (existingUi) {
    existingUi.remove();
    linkedUiMap.delete(target);
  }
  restoreElement(target);
  delete target.dataset.webbroomSlopMode;
}

export function getLinkedSlopUi(target: HTMLElement): HTMLElement | undefined {
  return linkedUiMap.get(target);
}

function buildStubHost(
  doc: Document,
  options: SlopUiOptions,
  target: HTMLElement,
): HTMLElement {
  const host = doc.createElement('div');
  host.setAttribute('data-webbroom-ui', options.mode === 'badge' ? 'badge' : 'stub');
  host.setAttribute('data-webbroom-for', options.signature);
  host.setAttribute('role', 'region');
  host.setAttribute('aria-label', `WebBroom filter notice: ${options.reason}`);

  const shadow = host.attachShadow({ mode: 'open', delegatesFocus: true });
  attachStyles(shadow);

  if (options.mode === 'badge') {
    const pill = doc.createElement('div');
    pill.className = 'pill';

    const dot = doc.createElement('span');
    dot.className = 'dot';
    dot.setAttribute('aria-hidden', 'true');

    const brand = doc.createElement('span');
    brand.className = 'brand';
    brand.textContent = 'WebBroom';

    const sep = doc.createElement('span');
    sep.className = 'sep';
    sep.textContent = '·';

    const reason = doc.createElement('span');
    reason.className = 'reason';
    reason.textContent = options.reason;

    const score = doc.createElement('span');
    score.className = 'score';
    score.textContent = `${options.score}/100`;

    pill.append(dot, brand, sep, reason, score);

    if (options.allowLabel && options.onAllow) {
      const allowBtn = doc.createElement('button');
      allowBtn.type = 'button';
      allowBtn.dataset.action = 'allow';
      allowBtn.textContent = options.allowLabel;
      allowBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        clearSlopUiForTarget(target);
        options.onAllow?.();
      });
      pill.appendChild(allowBtn);
    }

    shadow.appendChild(pill);
    return host;
  }

  const bar = doc.createElement('div');
  bar.className = 'bar';

  const meta = doc.createElement('div');
  meta.className = 'meta';

  const dot = doc.createElement('span');
  dot.className = 'dot';
  dot.setAttribute('aria-hidden', 'true');

  const brand = doc.createElement('span');
  brand.className = 'brand';
  brand.textContent = 'WebBroom';

  const sep = doc.createElement('span');
  sep.className = 'sep';
  sep.textContent = '·';

  const reason = doc.createElement('span');
  reason.className = 'reason';
  reason.textContent = options.reason;

  const score = doc.createElement('span');
  score.className = 'score';
  score.textContent = `${options.score}/100`;

  meta.append(dot, brand, sep, reason, score);

  const actions = doc.createElement('div');
  actions.className = 'actions';

  const showBtn = doc.createElement('button');
  showBtn.type = 'button';
  showBtn.dataset.action = 'show';
  showBtn.textContent = 'Show anyway';
  showBtn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    clearSlopUiForTarget(target);
    options.onShowAnyway?.();
  });
  actions.appendChild(showBtn);

  if (options.allowLabel && options.onAllow) {
    const allowBtn = doc.createElement('button');
    allowBtn.type = 'button';
    allowBtn.dataset.action = 'allow';
    allowBtn.textContent = options.allowLabel;
    allowBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      clearSlopUiForTarget(target);
      options.onAllow?.();
    });
    actions.appendChild(allowBtn);
  }

  bar.append(meta, actions);
  shadow.appendChild(bar);
  return host;
}

/**
 * Applies the selected non-destructive slop mode (`collapse` | `hide` | `badge`) to `target`.
 */
export function applySlopAction(
  target: HTMLElement,
  options: SlopUiOptions,
): void {
  const doc = target.ownerDocument;
  const existingUi = linkedUiMap.get(target);

  // Idempotent guard: already applied with same mode & signature
  if (
    target.dataset.webbroomSlopMode === options.mode &&
    target.dataset.webbroomSignature === options.signature
  ) {
    if (options.mode === 'hide' && target.dataset.webbroomHidden) {
      return;
    }
    if (existingUi && existingUi.isConnected) {
      return;
    }
  }

  clearSlopUiForTarget(target);
  target.dataset.webbroomSlopMode = options.mode;
  target.dataset.webbroomSignature = options.signature;

  if (options.mode === 'hide') {
    const container = options.hideContainer ?? target;
    hideElementCleanly(container, options.reason, options.category);
    return;
  }

  const host = buildStubHost(doc, options, target);
  if (options.mode === 'collapse') {
    hideElementCleanly(target, options.reason, options.category);
    target.insertAdjacentElement('beforebegin', host);
  } else {
    target.insertAdjacentElement('beforebegin', host);
  }
  linkedUiMap.set(target, host);
}
