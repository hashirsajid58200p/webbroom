import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  formatUBlacklistText,
  parseUBlacklistText,
  STARTER_SPAM_RULES,
} from '@/core/domainFilter';
import { scoreText } from '@/core/slopScorer';
import {
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  exportSettingsJson,
  getLast7DaysCounts,
  getSettings,
  getStats,
  importSettingsJson,
  normalizeHostname,
  saveSettings,
} from '@/core/storage';
import type {
  SensitivityLevel,
  SlopActionMode,
  StatsRecord,
  WebBroomSettings,
} from '@/core/types';
import { BrandMark } from '@/ui/components/BrandMark';
import {
  ArchiveIcon,
  DiscordIcon,
  FlaskIcon,
  GitHubIcon,
  ListFilterIcon,
  ShieldBanIcon,
  ShieldIcon,
  SlidersIcon,
  XIcon,
} from '@/ui/components/Icons';

const SUPPORT_LINKS = {
  patreon: 'https://www.patreon.com/c/HashirSajid',
  x: 'https://x.com/hs58200p',
  discord: 'https://discord.com/users/1348037205976940547',
  github: 'https://github.com/hashirsajid58200p',
} as const;
import { SegmentedControl } from '@/ui/components/SegmentedControl';
import { StatTile } from '@/ui/components/StatTile';
import { ToggleSwitch } from '@/ui/components/ToggleSwitch';
import { PlatformsPanel } from './PlatformsPanel';

type TabId = 'shield' | 'sites' | 'sensitivity' | 'lists' | 'tester' | 'backup';

const TABS: ReadonlyArray<{ id: TabId; label: string }> = [
  { id: 'shield', label: 'Ads & Popups' },
  { id: 'sites', label: 'Platforms' },
  { id: 'sensitivity', label: 'AI Slop' },
  { id: 'lists', label: 'Blocklists' },
  { id: 'tester', label: 'Slop Tester' },
  { id: 'backup', label: 'Backup' },
];

function TabIcon({ id }: { id: TabId }) {
  switch (id) {
    case 'shield':
      return <ShieldBanIcon size={15} />;
    case 'sites':
      return <SlidersIcon size={15} />;
    case 'sensitivity':
      return <ShieldIcon size={15} />;
    case 'lists':
      return <ListFilterIcon size={15} />;
    case 'tester':
      return <FlaskIcon size={15} />;
    case 'backup':
      return <ArchiveIcon size={15} />;
  }
}

const TESTER_SAMPLES = {
  aiListicle: `In today's fast-paced world, let's delve into why AI workflows are a true game-changer.
Here's why:
1. **Speed:** Unlock the power of instant automation.
2. **Scale:** Revolutionize the way teams collaborate across borders.
3. **Resilience:** It's important to note this stands as a testament to modern leadership.
In conclusion, whether you're a beginner or an expert, read that again.`,
  threadBait: `Stop scrolling. Most people don't realize how easy it is to 10x output.
Thread 🧵 1/12

🚀 Automate every repetitive workflow
✨ Ship faster with zero friction
💡 Build leverage while you sleep
📌 Bookmark this thread before it gets deleted

Comment "SYSTEM" and I'll send you the playbook. Agree? 👇`,
  humanTech: `Ran into an unexpected regression after upgrading Vite — check https://github.com/vitejs/vite/issues/14221 for context.

\`\`\`ts
export function normalizeRoot(p: string) {
  return p.replace(/\\\\/g, '/');
}
\`\`\`

Running \`git bisect --first-parent\` isolated the change in \`src/core/domEngine.ts\`.`,
};

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('sites');
  const [settings, setSettings] = useState<WebBroomSettings>(DEFAULT_SETTINGS);
  const [stats, setStats] = useState<StatsRecord>(DEFAULT_STATS);
  const [savedNotice, setSavedNotice] = useState<string>('');

  const [domainDraft, setDomainDraft] = useState('');
  const [channelInput, setChannelInput] = useState('');
  const [keywordInput, setKeywordInput] = useState('');
  const [allowAuthorInput, setAllowAuthorInput] = useState('');
  const [allowChannelInput, setAllowChannelInput] = useState('');
  const [allowDomainInput, setAllowDomainInput] = useState('');
  const [adAllowInput, setAdAllowInput] = useState('');
  const [trustedRedirectInput, setTrustedRedirectInput] = useState('');

  const [testerText, setTesterText] = useState(TESTER_SAMPLES.aiListicle);
  const [testerContext, setTesterContext] = useState<'post' | 'comment' | 'tweet'>('post');

  const [jsonImportDraft, setJsonImportDraft] = useState('');
  const [ublacklistImportDraft, setUblacklistImportDraft] = useState('');
  const [backupMessage, setBackupMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null,
  );
  const [incognitoAllowed, setIncognitoAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const [loadedSettings, loadedStats] = await Promise.all([
          getSettings(),
          getStats(),
        ]);
        if (!mounted) return;
        setSettings(loadedSettings);
        setStats(loadedStats);
        setDomainDraft(formatUBlacklistText(loadedSettings.sites.google.blockedDomains));

        if (typeof browser.extension?.isAllowedIncognitoAccess === 'function') {
          try {
            const allowed = await browser.extension.isAllowedIncognitoAccess();
            if (mounted) setIncognitoAllowed(Boolean(allowed));
          } catch {
            // Ignore in environments without extension incognito API
          }
        }
      } catch {
        // Use defaults if storage unavailable
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  const persist = useCallback(async (next: WebBroomSettings, notice = 'Saved') => {
    setSettings(next);
    await saveSettings(next);
    setSavedNotice(notice);
  }, []);

  useEffect(() => {
    if (!savedNotice) return;
    const t = setTimeout(() => setSavedNotice(''), 2000);
    return () => clearTimeout(t);
  }, [savedNotice]);

  const parsedDomainDraft = useMemo(() => parseUBlacklistText(domainDraft), [domainDraft]);

  const testerResult = useMemo(
    () =>
      scoreText(testerText, {
        sensitivity: settings.aiSlop.sensitivity,
        context: testerContext,
        flagBotReplies: testerContext === 'comment',
        flagEngagementBait: true,
      }),
    [testerText, settings.aiSlop.sensitivity, testerContext],
  );

  const weekly = useMemo(() => getLast7DaysCounts(stats), [stats]);

  const handleSaveDomainRules = () => {
    const validRules = parsedDomainDraft.rules.map((r) => r.raw);
    void persist(
      {
        ...settings,
        sites: {
          ...settings.sites,
          google: {
            ...settings.sites.google,
            blockedDomains: validRules,
          },
        },
      },
      `Saved ${validRules.length} rules`,
    );
  };

  const addChip = (
    value: string,
    clear: () => void,
    updater: (clean: string) => WebBroomSettings,
  ) => {
    const clean = value.trim();
    if (!clean) return;
    void persist(updater(clean));
    clear();
  };

  return (
    <div className="options-page">
      <header className="options-topbar">
        <div className="options-brand">
          <BrandMark size={24} />
          <h1>WebBroom Settings</h1>
        </div>
        {savedNotice ? (
          <span className="cf-badge cf-badge-active" role="status">
            {savedNotice}
          </span>
        ) : null}
      </header>

      <div className="options-layout">
        <aside className="options-sidebar">
          <nav className="options-rail" role="tablist" aria-label="Settings sections">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                data-testid={`tab-${tab.id}`}
                className="rail-tab"
                onClick={() => setActiveTab(tab.id)}
              >
                <TabIcon id={tab.id} />
                <span>{tab.label}</span>
              </button>
            ))}
          </nav>

          <div className="rail-support" aria-label="Support and social links">
            <a
              href={SUPPORT_LINKS.patreon}
              target="_blank"
              rel="noopener noreferrer"
              className="rail-tip-banner"
              aria-label="Tip me — Support on Patreon"
            >
              <img
                src="/icons/tip-patreon-banner.png"
                alt="Tip me — Support on Patreon"
                width={624}
                height={130}
                className="rail-tip-banner-img"
              />
            </a>
            <div className="rail-follow-block">
              <span className="rail-follow-label">Follow for more</span>
              <div className="rail-social-links">
                <a
                  href={SUPPORT_LINKS.x}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rail-social-btn rail-social-x"
                  aria-label="Follow on X"
                  title="X (@hs58200p)"
                >
                  <XIcon size={13} />
                </a>
                <a
                  href={SUPPORT_LINKS.discord}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rail-social-btn rail-social-discord"
                  aria-label="Connect on Discord"
                  title="Discord"
                >
                  <DiscordIcon size={14} />
                </a>
                <a
                  href={SUPPORT_LINKS.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rail-social-btn rail-social-github"
                  aria-label="Follow on GitHub"
                  title="GitHub"
                >
                  <GitHubIcon size={14} />
                </a>
              </div>
            </div>
          </div>
        </aside>

        <main className="options-main">
          {/* TAB 1: AD & REDIRECT SHIELD */}
          {activeTab === 'shield' ? (
            <>
              <div className="section-header section-header-mascot">
                <img
                  src="/icons/mascot-sweep.png"
                  alt=""
                  width={56}
                  height={56}
                  className="section-mascot"
                />
                <div className="section-header-text">
                  <h2>Universal Ad &amp; Redirect Shield</h2>
                  <p>Blocks ads, popups, and trackers on every website</p>
                </div>
              </div>

              {incognitoAllowed === false ? (
                <div className="status-banner" data-testid="incognito-status">
                  To block ads in Private windows, turn on &quot;Allow in Private Windows&quot; on
                  your browser&apos;s Extensions page.
                </div>
              ) : null}

              <div className="grid-2">
                <section className="options-card">
                  <div className="card-title-row">
                    <div className="card-title-left">
                      <ShieldBanIcon size={16} />
                      <h3>Universal AdBlocker</h3>
                    </div>
                    <ToggleSwitch
                      label=""
                      checked={settings.adBlock.enabled}
                      onChange={(v) =>
                        void persist({ ...settings, adBlock: { ...settings.adBlock, enabled: v } })
                      }
                    />
                  </div>
                  <ToggleSwitch
                    label="Block ads & trackers"
                    description="Stops ads and trackers before they load"
                    checked={settings.adBlock.blockAdsTrackers}
                    disabled={!settings.adBlock.enabled}
                    onChange={(v) =>
                      void persist({
                        ...settings,
                        adBlock: { ...settings.adBlock, blockAdsTrackers: v },
                      })
                    }
                  />
                  <ToggleSwitch
                    label="Block popup & redirect sites"
                    description="Stops known popup and fake redirect links"
                    checked={settings.adBlock.blockPopunderNetworks}
                    disabled={!settings.adBlock.enabled}
                    onChange={(v) =>
                      void persist({
                        ...settings,
                        adBlock: { ...settings.adBlock, blockPopunderNetworks: v },
                      })
                    }
                  />
                  <ToggleSwitch
                    label="Block adblock warnings & nags"
                    description="Stops adblock detectors and cookie prompts"
                    checked={settings.adBlock.blockAnnoyances}
                    disabled={!settings.adBlock.enabled}
                    onChange={(v) =>
                      void persist({
                        ...settings,
                        adBlock: { ...settings.adBlock, blockAnnoyances: v },
                      })
                    }
                  />
                  <ToggleSwitch
                    label="Hide leftover banners"
                    description="Clears ad boxes and floating banners on pages"
                    checked={settings.adBlock.cosmeticFiltering}
                    disabled={!settings.adBlock.enabled}
                    onChange={(v) =>
                      void persist({
                        ...settings,
                        adBlock: { ...settings.adBlock, cosmeticFiltering: v },
                      })
                    }
                  />
                  <ToggleSwitch
                    label='Close "disable adblocker" walls'
                    description="Removes adblock popups so you can keep reading"
                    checked={settings.adBlock.antiAdblockBypass}
                    disabled={!settings.adBlock.enabled}
                    onChange={(v) =>
                      void persist({
                        ...settings,
                        adBlock: { ...settings.adBlock, antiAdblockBypass: v },
                      })
                    }
                  />
                  <ToggleSwitch
                    label="Skip YouTube video ads"
                    description="Skips video ads and hides player overlays"
                    checked={settings.adBlock.youtubeAdSkip}
                    disabled={!settings.adBlock.enabled}
                    onChange={(v) =>
                      void persist({
                        ...settings,
                        adBlock: { ...settings.adBlock, youtubeAdSkip: v },
                      })
                    }
                  />
                </section>

                <section className="options-card">
                  <div className="card-title-row">
                    <div className="card-title-left">
                      <ShieldIcon size={16} />
                      <h3>Anti-Redirect &amp; Click-Hijack</h3>
                    </div>
                    <ToggleSwitch
                      label=""
                      checked={settings.antiRedirect.enabled}
                      onChange={(v) =>
                        void persist({
                          ...settings,
                          antiRedirect: { ...settings.antiRedirect, enabled: v },
                        })
                      }
                    />
                  </div>
                  <ToggleSwitch
                    label="Block surprise tabs"
                    description="Stops hidden popups from opening when you click"
                    checked={settings.antiRedirect.blockPopunders}
                    disabled={!settings.antiRedirect.enabled}
                    onChange={(v) =>
                      void persist({
                        ...settings,
                        antiRedirect: { ...settings.antiRedirect, blockPopunders: v },
                      })
                    }
                  />
                  <ToggleSwitch
                    label="Remove invisible click traps"
                    description="Clears hidden layers placed over video players"
                    checked={settings.antiRedirect.neutralizeOverlays}
                    disabled={!settings.antiRedirect.enabled}
                    onChange={(v) =>
                      void persist({
                        ...settings,
                        antiRedirect: { ...settings.antiRedirect, neutralizeOverlays: v },
                      })
                    }
                  />
                  <ToggleSwitch
                    label="Open direct links"
                    description="Skips tracking jump pages on Google, Facebook, and Reddit"
                    checked={settings.antiRedirect.unwrapRedirectLinks}
                    disabled={!settings.antiRedirect.enabled}
                    onChange={(v) =>
                      void persist({
                        ...settings,
                        antiRedirect: { ...settings.antiRedirect, unwrapRedirectLinks: v },
                      })
                    }
                  />
                  <ToggleSwitch
                    label="Clean link addresses"
                    description="Removes tracking tags from URLs"
                    checked={settings.stripTrackingParams}
                    onChange={(v) => void persist({ ...settings, stripTrackingParams: v })}
                  />
                </section>
              </div>

              <div className="grid-2">
                <section className="options-card">
                  <div className="card-title-row">
                    <h3>AdBlocker Allowlisted Sites</h3>
                  </div>
                  <p className="cf-switch-desc">Pause ad blocking on specific sites</p>
                  <form
                    className="inline-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      addChip(adAllowInput, () => setAdAllowInput(''), (clean) => ({
                        ...settings,
                        adBlock: {
                          ...settings.adBlock,
                          allowlistedSites: Array.from(
                            new Set([
                              ...settings.adBlock.allowlistedSites,
                              normalizeHostname(clean),
                            ]),
                          ).filter(Boolean),
                        },
                      }));
                    }}
                  >
                    <input
                      className="cf-input"
                      placeholder="example.com"
                      value={adAllowInput}
                      onChange={(e) => setAdAllowInput(e.target.value)}
                    />
                    <button type="submit" className="cf-btn">
                      Add
                    </button>
                  </form>
                  <div className="chip-list">
                    {settings.adBlock.allowlistedSites.map((site) => (
                      <span key={site} className="chip">
                        <span>{site}</span>
                        <button
                          type="button"
                          className="chip-remove"
                          aria-label={`Remove ${site}`}
                          onClick={() =>
                            void persist({
                              ...settings,
                              adBlock: {
                                ...settings.adBlock,
                                allowlistedSites: settings.adBlock.allowlistedSites.filter(
                                  (s) => s !== site,
                                ),
                              },
                            })
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </section>

                <section className="options-card">
                  <div className="card-title-row">
                    <h3>Trusted Redirect Sites</h3>
                  </div>
                  <p className="cf-switch-desc">Let specific sites open popups freely</p>
                  <form
                    className="inline-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      addChip(trustedRedirectInput, () => setTrustedRedirectInput(''), (clean) => ({
                        ...settings,
                        antiRedirect: {
                          ...settings.antiRedirect,
                          trustedSites: Array.from(
                            new Set([
                              ...settings.antiRedirect.trustedSites,
                              normalizeHostname(clean),
                            ]),
                          ).filter(Boolean),
                        },
                      }));
                    }}
                  >
                    <input
                      className="cf-input"
                      placeholder="app.example.com"
                      value={trustedRedirectInput}
                      onChange={(e) => setTrustedRedirectInput(e.target.value)}
                    />
                    <button type="submit" className="cf-btn">
                      Add
                    </button>
                  </form>
                  <div className="chip-list">
                    {settings.antiRedirect.trustedSites.map((site) => (
                      <span key={site} className="chip">
                        <span>{site}</span>
                        <button
                          type="button"
                          className="chip-remove"
                          aria-label={`Remove ${site}`}
                          onClick={() =>
                            void persist({
                              ...settings,
                              antiRedirect: {
                                ...settings.antiRedirect,
                                trustedSites: settings.antiRedirect.trustedSites.filter(
                                  (s) => s !== site,
                                ),
                              },
                            })
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </section>
              </div>
            </>
          ) : null}

          {/* TAB 2: ALL 17 PLATFORMS (ICON CARD GRID -> DETAIL VIEW) */}
          {activeTab === 'sites' ? (
            <PlatformsPanel
              settings={settings}
              onPersist={(next, notice) => void persist(next, notice)}
            />
          ) : null}

          {/* TAB 3: OPTIONAL AI SLOP REMOVER */}
          {activeTab === 'sensitivity' ? (
            <>
              <div className="section-header section-header-mascot">
                <img
                  src="/icons/mascot-detective.png"
                  alt=""
                  width={56}
                  height={56}
                  className="section-mascot"
                />
                <div className="section-header-text">
                  <h2>AI Slop Remover (Optional)</h2>
                  <p>Filter out low-effort AI posts, clickbait, and bot replies. Off by default</p>
                </div>
              </div>

              <section className="options-card">
                <ToggleSwitch
                  label="Enable AI Slop Remover"
                  description="Runs locally on your device across 10 platforms"
                  checked={settings.aiSlop.enabled}
                  testId="options-toggle-ai-slop"
                  onChange={(v) =>
                    void persist({
                      ...settings,
                      aiSlop: { ...settings.aiSlop, enabled: v },
                    })
                  }
                />
              </section>

              <div className="grid-2">
                <section className="options-card">
                  <div className="card-title-row">
                    <h3>Action Mode</h3>
                  </div>
                  <p className="cf-switch-desc card-desc">What happens to flagged posts</p>
                  <SegmentedControl<SlopActionMode>
                    label="Action mode"
                    value={settings.aiSlop.mode}
                    options={[
                      { value: 'collapse', label: 'Collapse Stub' },
                      { value: 'hide', label: 'Hard Hide' },
                      { value: 'badge', label: 'Badge Only' },
                    ]}
                    onChange={(mode) =>
                      void persist({
                        ...settings,
                        slopActionMode: mode,
                        aiSlop: { ...settings.aiSlop, mode },
                      })
                    }
                  />
                </section>

                <section className="options-card">
                  <div className="card-title-row">
                    <h3>Detection Sensitivity</h3>
                  </div>
                  <p className="cf-switch-desc card-desc">
                    Code snippets and source links are always kept
                  </p>
                  <SegmentedControl<SensitivityLevel>
                    label="Sensitivity level"
                    value={settings.aiSlop.sensitivity}
                    options={[
                      { value: 'light', label: 'Light' },
                      { value: 'balanced', label: 'Balanced' },
                      { value: 'strict', label: 'Strict' },
                    ]}
                    onChange={(sensitivity) =>
                      void persist({
                        ...settings,
                        sensitivity,
                        aiSlop: { ...settings.aiSlop, sensitivity },
                      })
                    }
                  />
                </section>
              </div>

              <section className="options-card">
                <div className="card-title-row">
                  <h3>Where AI Slop Filtering Applies (when enabled)</h3>
                </div>
                <ToggleSwitch
                  label="YouTube clickbait & AI titles"
                  checked={settings.sites.youtube.filterClickbaitTitles}
                  disabled={!settings.aiSlop.enabled}
                  onChange={(v) =>
                    void persist({
                      ...settings,
                      sites: {
                        ...settings.sites,
                        youtube: { ...settings.sites.youtube, filterClickbaitTitles: v },
                      },
                    })
                  }
                />
                <ToggleSwitch
                  label="Reddit AI slop posts & bot comments"
                  checked={settings.sites.reddit.filterAiSlopPosts && settings.sites.reddit.filterAiSlopComments}
                  disabled={!settings.aiSlop.enabled}
                  onChange={(v) =>
                    void persist({
                      ...settings,
                      sites: {
                        ...settings.sites,
                        reddit: {
                          ...settings.sites.reddit,
                          filterAiSlopPosts: v,
                          filterAiSlopComments: v,
                        },
                      },
                    })
                  }
                />
                <ToggleSwitch
                  label="X / Twitter AI slop, threads & bot replies"
                  checked={settings.sites.x.filterAiSlopTweets}
                  disabled={!settings.aiSlop.enabled}
                  onChange={(v) =>
                    void persist({
                      ...settings,
                      sites: {
                        ...settings.sites,
                        x: {
                          ...settings.sites.x,
                          filterAiSlopTweets: v,
                          filterEngagementBait: v,
                          filterAiReplies: v,
                        },
                      },
                    })
                  }
                />
                <ToggleSwitch
                  label="LinkedIn AI engagement-bait posts"
                  checked={settings.sites.linkedin.filterAiSlopPosts}
                  disabled={!settings.aiSlop.enabled}
                  onChange={(v) =>
                    void persist({
                      ...settings,
                      sites: {
                        ...settings.sites,
                        linkedin: { ...settings.sites.linkedin, filterAiSlopPosts: v },
                      },
                    })
                  }
                />
                <ToggleSwitch
                  label="Threads AI slop & engagement bait"
                  checked={settings.sites.threads.filterAiSlopPosts}
                  disabled={!settings.aiSlop.enabled}
                  onChange={(v) =>
                    void persist({
                      ...settings,
                      sites: {
                        ...settings.sites,
                        threads: { ...settings.sites.threads, filterAiSlopPosts: v },
                      },
                    })
                  }
                />
                <ToggleSwitch
                  label="Pinterest low-signal / AI slop pins"
                  checked={settings.sites.pinterest.filterAiSlopPins}
                  disabled={!settings.aiSlop.enabled}
                  onChange={(v) =>
                    void persist({
                      ...settings,
                      sites: {
                        ...settings.sites,
                        pinterest: { ...settings.sites.pinterest, filterAiSlopPins: v },
                      },
                    })
                  }
                />
                <ToggleSwitch
                  label="Bluesky AI slop & engagement-bait posts"
                  checked={settings.sites.bluesky.filterAiSlopPosts}
                  disabled={!settings.aiSlop.enabled}
                  onChange={(v) =>
                    void persist({
                      ...settings,
                      sites: {
                        ...settings.sites,
                        bluesky: { ...settings.sites.bluesky, filterAiSlopPosts: v },
                      },
                    })
                  }
                />
                <ToggleSwitch
                  label="Quora AI-generated slop answers"
                  checked={settings.sites.quora.filterAiSlopAnswers}
                  disabled={!settings.aiSlop.enabled}
                  onChange={(v) =>
                    void persist({
                      ...settings,
                      sites: {
                        ...settings.sites,
                        quora: { ...settings.sites.quora, filterAiSlopAnswers: v },
                      },
                    })
                  }
                />
                <ToggleSwitch
                  label="Medium AI listicles & slop previews"
                  checked={settings.sites.medium.filterAiSlopPosts}
                  disabled={!settings.aiSlop.enabled}
                  onChange={(v) =>
                    void persist({
                      ...settings,
                      sites: {
                        ...settings.sites,
                        medium: { ...settings.sites.medium, filterAiSlopPosts: v },
                      },
                    })
                  }
                />
                <ToggleSwitch
                  label="Tumblr AI slop posts"
                  checked={settings.sites.tumblr.filterAiSlopPosts}
                  disabled={!settings.aiSlop.enabled}
                  onChange={(v) =>
                    void persist({
                      ...settings,
                      sites: {
                        ...settings.sites,
                        tumblr: { ...settings.sites.tumblr, filterAiSlopPosts: v },
                      },
                    })
                  }
                />
              </section>
            </>
          ) : null}

          {/* TAB 4: LISTS & ALLOWLISTS */}
          {activeTab === 'lists' ? (
            <>
              <div className="section-header section-header-mascot">
                <img
                  src="/icons/mascot-blocklist.png"
                  alt=""
                  width={56}
                  height={56}
                  className="section-mascot"
                />
                <div className="section-header-text">
                  <h2>Blocklists &amp; Allowlists</h2>
                  <p>Block specific sites, channels, or keywords, or keep trusted ones visible</p>
                </div>
              </div>

              <section className="options-card">
                <div className="card-title-row">
                  <h3>Google Blocked Domains</h3>
                  <span className="cf-badge">
                    {parsedDomainDraft.rules.length} custom, {STARTER_SPAM_RULES.length} built-in
                  </span>
                </div>
                <textarea
                  className="cf-textarea mono"
                  value={domainDraft}
                  placeholder="*://*.spam-domain.com/*"
                  onChange={(e) => setDomainDraft(e.target.value)}
                />
                {parsedDomainDraft.invalidLines.length > 0 ? (
                  <div className="status-banner error" style={{ marginTop: '8px' }}>
                    Invalid syntax on line {parsedDomainDraft.invalidLines[0]?.lineNumber}:{' '}
                    {parsedDomainDraft.invalidLines[0]?.error}
                  </div>
                ) : null}
                <div className="actions-row">
                  <button type="button" className="cf-btn cf-btn-primary" onClick={handleSaveDomainRules}>
                    Save domain rules
                  </button>
                </div>
              </section>

              <div className="grid-2">
                <section className="options-card">
                  <div className="card-title-row">
                    <h3>YouTube Blocked Channels</h3>
                  </div>
                  <form
                    className="inline-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      addChip(channelInput, () => setChannelInput(''), (clean) => ({
                        ...settings,
                        sites: {
                          ...settings.sites,
                          youtube: {
                            ...settings.sites.youtube,
                            blockedChannels: Array.from(
                              new Set([...settings.sites.youtube.blockedChannels, clean]),
                            ),
                          },
                        },
                      }));
                    }}
                  >
                    <input
                      className="cf-input"
                      placeholder="Channel name"
                      value={channelInput}
                      onChange={(e) => setChannelInput(e.target.value)}
                    />
                    <button type="submit" className="cf-btn">
                      Add
                    </button>
                  </form>
                  <div className="chip-list">
                    {settings.sites.youtube.blockedChannels.map((ch) => (
                      <span key={ch} className="chip">
                        <span>{ch}</span>
                        <button
                          type="button"
                          className="chip-remove"
                          onClick={() =>
                            void persist({
                              ...settings,
                              sites: {
                                ...settings.sites,
                                youtube: {
                                  ...settings.sites.youtube,
                                  blockedChannels: settings.sites.youtube.blockedChannels.filter(
                                    (c) => c !== ch,
                                  ),
                                },
                              },
                            })
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </section>

                <section className="options-card">
                  <div className="card-title-row">
                    <h3>YouTube Blocked Keywords</h3>
                  </div>
                  <form
                    className="inline-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      addChip(keywordInput, () => setKeywordInput(''), (clean) => ({
                        ...settings,
                        sites: {
                          ...settings.sites,
                          youtube: {
                            ...settings.sites.youtube,
                            blockedKeywords: Array.from(
                              new Set([...settings.sites.youtube.blockedKeywords, clean]),
                            ),
                          },
                        },
                      }));
                    }}
                  >
                    <input
                      className="cf-input"
                      placeholder="Keyword in title"
                      value={keywordInput}
                      onChange={(e) => setKeywordInput(e.target.value)}
                    />
                    <button type="submit" className="cf-btn">
                      Add
                    </button>
                  </form>
                  <div className="chip-list">
                    {settings.sites.youtube.blockedKeywords.map((kw) => (
                      <span key={kw} className="chip">
                        <span>{kw}</span>
                        <button
                          type="button"
                          className="chip-remove"
                          onClick={() =>
                            void persist({
                              ...settings,
                              sites: {
                                ...settings.sites,
                                youtube: {
                                  ...settings.sites.youtube,
                                  blockedKeywords: settings.sites.youtube.blockedKeywords.filter(
                                    (k) => k !== kw,
                                  ),
                                },
                              },
                            })
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </section>
              </div>

              <div className="grid-2">
                <section className="options-card">
                  <div className="card-title-row">
                    <h3>Allowlisted Authors</h3>
                  </div>
                  <form
                    className="inline-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      addChip(allowAuthorInput, () => setAllowAuthorInput(''), (clean) => ({
                        ...settings,
                        allowlist: {
                          ...settings.allowlist,
                          authors: Array.from(
                            new Set([...settings.allowlist.authors, clean.toLowerCase()]),
                          ),
                        },
                      }));
                    }}
                  >
                    <input
                      className="cf-input"
                      placeholder="username or @handle"
                      value={allowAuthorInput}
                      onChange={(e) => setAllowAuthorInput(e.target.value)}
                    />
                    <button type="submit" className="cf-btn">
                      Add
                    </button>
                  </form>
                  <div className="chip-list">
                    {settings.allowlist.authors.map((a) => (
                      <span key={a} className="chip">
                        <span>{a}</span>
                        <button
                          type="button"
                          className="chip-remove"
                          onClick={() =>
                            void persist({
                              ...settings,
                              allowlist: {
                                ...settings.allowlist,
                                authors: settings.allowlist.authors.filter((x) => x !== a),
                              },
                            })
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </section>

                <section className="options-card">
                  <div className="card-title-row">
                    <h3>Allowlisted Channels &amp; Domains</h3>
                  </div>
                  <form
                    className="inline-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      addChip(allowChannelInput, () => setAllowChannelInput(''), (clean) => ({
                        ...settings,
                        allowlist: {
                          ...settings.allowlist,
                          channels: Array.from(
                            new Set([...settings.allowlist.channels, clean.toLowerCase()]),
                          ),
                        },
                      }));
                    }}
                  >
                    <input
                      className="cf-input"
                      placeholder="YouTube channel"
                      value={allowChannelInput}
                      onChange={(e) => setAllowChannelInput(e.target.value)}
                    />
                    <button type="submit" className="cf-btn">
                      Add
                    </button>
                  </form>
                  <form
                    className="inline-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      addChip(allowDomainInput, () => setAllowDomainInput(''), (clean) => ({
                        ...settings,
                        allowlist: {
                          ...settings.allowlist,
                          domains: Array.from(
                            new Set([...settings.allowlist.domains, clean.toLowerCase()]),
                          ),
                        },
                      }));
                    }}
                  >
                    <input
                      className="cf-input"
                      placeholder="example.org"
                      value={allowDomainInput}
                      onChange={(e) => setAllowDomainInput(e.target.value)}
                    />
                    <button type="submit" className="cf-btn">
                      Add
                    </button>
                  </form>
                  <div className="chip-list">
                    {settings.allowlist.channels.map((c) => (
                      <span key={`ch-${c}`} className="chip">
                        <span>ch: {c}</span>
                        <button
                          type="button"
                          className="chip-remove"
                          onClick={() =>
                            void persist({
                              ...settings,
                              allowlist: {
                                ...settings.allowlist,
                                channels: settings.allowlist.channels.filter((x) => x !== c),
                              },
                            })
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    {settings.allowlist.domains.map((d) => (
                      <span key={`dom-${d}`} className="chip">
                        <span>{d}</span>
                        <button
                          type="button"
                          className="chip-remove"
                          onClick={() =>
                            void persist({
                              ...settings,
                              allowlist: {
                                ...settings.allowlist,
                                domains: settings.allowlist.domains.filter((x) => x !== d),
                              },
                            })
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </section>
              </div>
            </>
          ) : null}

          {/* TAB 5: SLOP TESTER */}
          {activeTab === 'tester' ? (
            <>
              <div className="section-header section-header-mascot">
                <img
                  src="/icons/mascot-detective.png"
                  alt=""
                  width={56}
                  height={56}
                  className="section-mascot"
                />
                <div className="section-header-text">
                  <h2>Local AI Slop Scorer Sandbox</h2>
                  <p>Paste any post or comment to see why it gets flagged</p>
                </div>
              </div>

              <section className="options-card">
                <div className="tester-header">
                  <div className="tester-presets">
                    <button
                      type="button"
                      className="cf-btn"
                      onClick={() => {
                        setTesterContext('post');
                        setTesterText(TESTER_SAMPLES.aiListicle);
                      }}
                    >
                      AI Listicle
                    </button>
                    <button
                      type="button"
                      className="cf-btn"
                      onClick={() => {
                        setTesterContext('tweet');
                        setTesterText(TESTER_SAMPLES.threadBait);
                      }}
                    >
                      Thread Bait
                    </button>
                    <button
                      type="button"
                      className="cf-btn"
                      onClick={() => {
                        setTesterContext('post');
                        setTesterText(TESTER_SAMPLES.humanTech);
                      }}
                    >
                      Human Technical
                    </button>
                  </div>
                  <SegmentedControl<'post' | 'comment' | 'tweet'>
                    label="Text context"
                    value={testerContext}
                    options={[
                      { value: 'post', label: 'Post' },
                      { value: 'comment', label: 'Comment' },
                      { value: 'tweet', label: 'Tweet' },
                    ]}
                    onChange={setTesterContext}
                  />
                </div>

                <textarea
                  className="cf-textarea"
                  value={testerText}
                  onChange={(e) => setTesterText(e.target.value)}
                />

                <div className="tester-summary">
                  <div className="cf-stat-tile">
                    <span className="cf-stat-label">Verdict</span>
                    <span
                      className="cf-stat-value"
                      data-testid="slop-tester-verdict"
                      style={{
                        color: testerResult.verdict === 'slop' ? 'var(--warn)' : 'var(--accent)',
                      }}
                    >
                      {testerResult.verdict === 'slop' ? 'SLOP' : 'CLEAN'}
                    </span>
                  </div>
                  <StatTile label="Score" value={`${testerResult.score} / 100`} />
                  <StatTile
                    label={`Threshold (${settings.aiSlop.sensitivity})`}
                    value={String(testerResult.threshold)}
                  />
                </div>

                {testerResult.matches.length > 0 || testerResult.exemptions.length > 0 ? (
                  <table className="signal-table">
                    <thead>
                      <tr>
                        <th>Signal</th>
                        <th>Category</th>
                        <th>Weight</th>
                      </tr>
                    </thead>
                    <tbody>
                      {testerResult.matches.map((m) => (
                        <tr key={m.id}>
                          <td>{m.label}</td>
                          <td>{m.category}</td>
                          <td className="weight-pos">+{m.weight}</td>
                        </tr>
                      ))}
                      {testerResult.exemptions.map((m) => (
                        <tr key={m.id}>
                          <td>{m.label}</td>
                          <td>exemption</td>
                          <td className="weight-neg">{m.weight}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : null}
              </section>
            </>
          ) : null}

          {/* TAB 6: BACKUP & STATS */}
          {activeTab === 'backup' ? (
            <>
              <div className="section-header section-header-mascot">
                <img
                  src="/icons/mascot-shield.png"
                  alt=""
                  width={56}
                  height={56}
                  className="section-mascot"
                />
                <div className="section-header-text">
                  <h2>Backup &amp; Statistics</h2>
                  <p>Export your settings, import a backup, or reset counts</p>
                </div>
              </div>

              <section className="options-card">
                <div className="card-title-row">
                  <h3>Last 7 Days Local Activity</h3>
                  <button
                    type="button"
                    className="cf-btn cf-btn-danger"
                    onClick={() => {
                      void (async () => {
                        await browser.runtime.sendMessage({ type: 'RESET_STATS' });
                        setStats(structuredClone(DEFAULT_STATS));
                        setSavedNotice('Stats reset');
                      })();
                    }}
                  >
                    Reset stats
                  </button>
                </div>
                <div className="stats-6">
                  <StatTile label="Ads & Banners" value={String(weekly.ads)} />
                  <StatTile label="Popups & Redirects" value={String(weekly.redirects)} />
                  <StatTile label="Shorts & Feed Noise" value={String(weekly.shorts)} />
                  <StatTile label="Watched Videos" value={String(weekly.watched)} />
                  <StatTile label="AI Overview & Slop" value={String(weekly.aiSlop + weekly.aiOverview)} />
                  <StatTile label="Spam Domains" value={String(weekly.domains)} />
                </div>
              </section>

              <div className="grid-2">
                <section className="options-card">
                  <div className="card-title-row">
                    <h3>JSON Settings Backup</h3>
                  </div>
                  <div className="actions-row actions-row-spaced">
                    <button
                      type="button"
                      className="cf-btn cf-btn-primary"
                      onClick={() =>
                        downloadTextFile(
                          'webbroom-settings.json',
                          exportSettingsJson(settings),
                          'application/json',
                        )
                      }
                    >
                      Download JSON
                    </button>
                  </div>
                  <textarea
                    className="cf-textarea mono"
                    placeholder="Paste WebBroom JSON settings backup here..."
                    value={jsonImportDraft}
                    onChange={(e) => setJsonImportDraft(e.target.value)}
                  />
                  <div className="actions-row">
                    <button
                      type="button"
                      className="cf-btn"
                      onClick={() => {
                        try {
                          const imported = importSettingsJson(jsonImportDraft);
                          void persist(imported, 'Settings imported');
                          setDomainDraft(formatUBlacklistText(imported.sites.google.blockedDomains));
                          setBackupMessage({ kind: 'ok', text: 'Imported WebBroom settings backup.' });
                        } catch (err) {
                          setBackupMessage({
                            kind: 'error',
                            text: err instanceof Error ? err.message : 'Import failed',
                          });
                        }
                      }}
                    >
                      Import JSON
                    </button>
                  </div>
                </section>

                <section className="options-card">
                  <div className="card-title-row">
                    <h3>Import uBlacklist Rules</h3>
                  </div>
                  <textarea
                    className="cf-textarea mono"
                    placeholder="*://*.example.com/*"
                    value={ublacklistImportDraft}
                    onChange={(e) => setUblacklistImportDraft(e.target.value)}
                  />
                  <div className="actions-row">
                    <button
                      type="button"
                      className="cf-btn"
                      onClick={() => {
                        const parsed = parseUBlacklistText(ublacklistImportDraft);
                        if (parsed.rules.length === 0) {
                          setBackupMessage({ kind: 'error', text: 'No valid uBlacklist rules found.' });
                          return;
                        }
                        const merged = Array.from(
                          new Set([
                            ...settings.sites.google.blockedDomains,
                            ...parsed.rules.map((r) => r.raw),
                          ]),
                        );
                        void persist(
                          {
                            ...settings,
                            sites: {
                              ...settings.sites,
                              google: { ...settings.sites.google, blockedDomains: merged },
                            },
                          },
                          `Merged ${parsed.rules.length} rules`,
                        );
                        setDomainDraft(formatUBlacklistText(merged));
                        setBackupMessage({
                          kind: 'ok',
                          text: `Merged ${parsed.rules.length} uBlacklist rules.`,
                        });
                      }}
                    >
                      Merge into Google blocklist
                    </button>
                  </div>
                </section>
              </div>

              {backupMessage ? (
                <div className={`status-banner ${backupMessage.kind}`} role="status">
                  {backupMessage.text}
                </div>
              ) : null}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}
