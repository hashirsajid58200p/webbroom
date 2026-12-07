import { useCallback, useEffect, useState } from 'react';
import { resolveDisplaySiteName } from '@/core/siteName';
import {
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  getLast7DaysCounts,
  getSettings,
  getStats,
  isFilteringPaused,
  isHostAllowlisted,
  saveSettings,
  setHostProtectionEnabled,
} from '@/core/storage';
import type {
  SessionTabStatus,
  SiteId,
  StatsRecord,
  WebBroomSettings,
} from '@/core/types';
import { detectSiteFromUrl, extractCleanHostname } from '@/core/urlCleaner';
import { BrandMark } from '@/ui/components/BrandMark';
import {
  DiscordIcon,
  GitHubIcon,
  GlobeIcon,
  PauseIcon,
  PlatformIcon,
  PlayIcon,
  PowerIcon,
  SettingsIcon,
  ShieldIcon,
  XIcon,
} from '@/ui/components/Icons';

const SUPPORT_LINKS = {
  patreon: 'https://www.patreon.com/c/HashirSajid',
  x: 'https://x.com/hs58200p',
  discord: 'https://discord.com/users/1348037205976940547',
  github: 'https://github.com/hashirsajid58200p',
} as const;
import { ToggleSwitch } from '@/ui/components/ToggleSwitch';

function isSafeFaviconUrl(url: string | undefined): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url) || /^data:image\//i.test(url);
}

export function App() {
  const [settings, setSettings] = useState<WebBroomSettings>(DEFAULT_SETTINGS);
  const [stats, setStats] = useState<StatsRecord>(DEFAULT_STATS);
  const [activeSite, setActiveSite] = useState<SiteId | null>(null);
  const [activeHost, setActiveHost] = useState<string>('');
  const [activeTabTitle, setActiveTabTitle] = useState<string>('');
  const [activeFavicon, setActiveFavicon] = useState<string>('');
  const [faviconFailed, setFaviconFailed] = useState<boolean>(false);
  const [sessionStatus, setSessionStatus] = useState<SessionTabStatus | null>(null);
  const [hasAllSitesPerm, setHasAllSitesPerm] = useState<boolean>(true);
  const [now, setNow] = useState(() => Date.now());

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

        if (browser.permissions?.contains) {
          try {
            const granted = await browser.permissions.contains({
              origins: ['http://*/*', 'https://*/*'],
            });
            if (mounted) setHasAllSitesPerm(granted);
          } catch {
            // Ignore in environments without permissions API
          }
        }

        const tabs = await browser.tabs.query({ active: true, currentWindow: true });
        const activeTab = tabs[0];
        if (activeTab?.url) {
          setActiveSite(detectSiteFromUrl(activeTab.url));
          setActiveHost(extractCleanHostname(activeTab.url));
        }
        if (activeTab?.title) {
          setActiveTabTitle(activeTab.title);
        }
        if (activeTab?.favIconUrl && isSafeFaviconUrl(activeTab.favIconUrl)) {
          setActiveFavicon(activeTab.favIconUrl);
          setFaviconFailed(false);
        }

        if (typeof activeTab?.id === 'number') {
          const resp = (await browser.runtime.sendMessage({
            type: 'GET_TAB_STATUS',
            tabId: activeTab.id,
          })) as { ok?: boolean; status?: SessionTabStatus | null } | undefined;
          if (mounted && resp?.ok && resp.status) {
            setSessionStatus(resp.status);
            if (!activeTab.url) {
              if (resp.status.site) setActiveSite(resp.status.site);
              if (resp.status.hostname) setActiveHost(resp.status.hostname);
            }
          }
        }
      } catch {
        // Fallback cleanly to defaults if browser APIs are unavailable
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  const persist = useCallback(async (next: WebBroomSettings) => {
    setSettings(next);
    await saveSettings(next);
  }, []);

  const paused = isFilteringPaused(settings, now);
  const remainingMinutes =
    settings.pause.pausedUntil && settings.pause.pausedUntil > now
      ? Math.max(1, Math.ceil((settings.pause.pausedUntil - now) / 60_000))
      : null;

  const isHostAllowed = activeHost
    ? isHostAllowlisted(activeHost, settings.adBlock.allowlistedSites)
    : false;

  const isCurrentSiteEnabled = activeSite
    ? !paused && settings.sites[activeSite].enabled && !isHostAllowed
    : activeHost
      ? !paused && settings.adBlock.enabled && !isHostAllowed
      : !paused && settings.globalEnabled;

  const adsAndPopupsOn = settings.adBlock.enabled || settings.antiRedirect.enabled;

  const handlePause15m = () => {
    const ts = Date.now();
    setNow(ts);
    void persist({
      ...settings,
      globalEnabled: true,
      pause: {
        pausedUntil: ts + 15 * 60_000,
        pausedIndefinitely: false,
      },
    });
  };

  const handleResume = () => {
    setNow(Date.now());
    void persist({
      ...settings,
      globalEnabled: true,
      pause: {
        pausedUntil: null,
        pausedIndefinitely: false,
      },
    });
  };

  const handleGrantAllSites = () => {
    if (!browser.permissions?.request) return;
    void (async () => {
      try {
        const granted = await browser.permissions.request({
          origins: ['http://*/*', 'https://*/*'],
        });
        setHasAllSitesPerm(granted);
      } catch {
        // User declined permission
      }
    })();
  };

  const handleCurrentSitePower = (enable: boolean) => {
    const baseSettings: WebBroomSettings =
      enable && (!settings.adBlock.enabled || !settings.antiRedirect.enabled)
        ? {
            ...settings,
            adBlock: { ...settings.adBlock, enabled: true },
            antiRedirect: { ...settings.antiRedirect, enabled: true },
          }
        : settings;

    if (activeSite) {
      let next: WebBroomSettings = {
        ...baseSettings,
        sites: {
          ...baseSettings.sites,
          [activeSite]: {
            ...baseSettings.sites[activeSite],
            enabled: enable,
          },
        },
      };
      if (activeHost) {
        next = setHostProtectionEnabled(next, activeHost, enable);
      }
      void persist(next);
      return;
    }

    if (activeHost) {
      void persist(setHostProtectionEnabled(baseSettings, activeHost, enable));
      return;
    }

    void persist({
      ...baseSettings,
      globalEnabled: enable,
      pause: { pausedUntil: null, pausedIndefinitely: false },
    });
  };

  const handleAdsPopupsToggle = (enabled: boolean) => {
    void persist({
      ...settings,
      adBlock: {
        ...settings.adBlock,
        enabled,
      },
      antiRedirect: {
        ...settings.antiRedirect,
        enabled,
      },
    });
  };

  const openOptions = () => {
    if (typeof browser.runtime.openOptionsPage === 'function') {
      void browser.runtime.openOptionsPage();
    }
  };

  const weekly = getLast7DaysCounts(stats);
  const tabBlockedCount = sessionStatus?.total ?? 0;
  const displaySiteName = resolveDisplaySiteName({
    site: activeSite,
    hostname: activeHost,
    metaSiteName: sessionStatus?.siteName,
    tabTitle: activeTabTitle,
  });
  const showHostSubtitle =
    Boolean(activeHost) && activeHost.toLowerCase() !== displaySiteName.toLowerCase();
  const showSiteFavicon = !activeSite && Boolean(activeFavicon) && !faviconFailed;

  const statusText = paused
    ? remainingMinutes
      ? `Paused for ${remainingMinutes}m`
      : 'Paused'
    : isCurrentSiteEnabled
      ? tabBlockedCount > 0
        ? `${tabBlockedCount} blocked on this page`
        : 'Protection is on'
      : 'Off on this site';

  return (
    <div className="popup-shell">
      <header className="popup-header">
        <div className="popup-brand">
          <BrandMark size={20} />
          <h1>WebBroom</h1>
        </div>
        <div className="popup-header-actions">
          {paused ? (
            <button
              type="button"
              className="cf-btn cf-btn-primary"
              data-testid="resume-btn"
              onClick={handleResume}
            >
              <PlayIcon size={12} />
              <span>Resume</span>
            </button>
          ) : (
            <button
              type="button"
              className="cf-btn cf-btn-ghost"
              data-testid="pause-15m-btn"
              onClick={handlePause15m}
            >
              <PauseIcon size={12} />
              <span>Pause 15m</span>
            </button>
          )}
          <button
            type="button"
            className="cf-btn cf-btn-ghost cf-btn-icon"
            aria-label="Open settings"
            onClick={openOptions}
          >
            <SettingsIcon size={15} />
          </button>
        </div>
      </header>

      {paused ? (
        <div className="pause-notice" role="status">
          <span className="pause-notice-left">
            <img
              src="/icons/mascot-sleeping.png"
              alt=""
              width={32}
              height={32}
              className="pause-mascot"
            />
            <span>{remainingMinutes ? `Paused for ${remainingMinutes}m` : 'Paused'}</span>
          </span>
        </div>
      ) : null}

      {!hasAllSitesPerm ? (
        <div className="perm-notice" role="alert">
          <span>Allow access to block ads on websites</span>
          <button
            type="button"
            className="cf-btn cf-btn-primary"
            onClick={handleGrantAllSites}
          >
            Allow
          </button>
        </div>
      ) : null}

      {/* Centered Hero Card — Aligned Site Heading + Tactile Circular Power Button */}
      <section
        className="active-site-card"
        data-active={isCurrentSiteEnabled ? 'true' : 'false'}
        data-testid="active-site-hero"
        aria-label="Current site"
      >
        <div className="active-site-head">
          <div className="active-site-heading">
            <span className="active-site-icon">
              {activeSite ? (
                <PlatformIcon site={activeSite} size={17} />
              ) : showSiteFavicon ? (
                <img
                  src={activeFavicon}
                  alt=""
                  width={17}
                  height={17}
                  className="active-site-favicon"
                  onError={() => setFaviconFailed(true)}
                />
              ) : activeHost ? (
                <GlobeIcon size={17} />
              ) : (
                <ShieldIcon size={17} />
              )}
            </span>
            <h2 className="active-site-name" data-testid="active-site-name">
              {displaySiteName}
            </h2>
          </div>
          {showHostSubtitle ? (
            <span className="active-site-host">{activeHost}</span>
          ) : null}
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={isCurrentSiteEnabled}
          aria-label={`Toggle WebBroom on ${displaySiteName}`}
          disabled={paused}
          data-testid="active-site-power"
          data-active={isCurrentSiteEnabled ? 'true' : 'false'}
          className="power-btn"
          onClick={() => handleCurrentSitePower(!isCurrentSiteEnabled)}
        >
          <PowerIcon size={28} />
        </button>

        <span className="active-site-status" data-testid="session-count">
          {!paused && !isCurrentSiteEnabled ? (
            <img
              src="/icons/mascot-sleeping.png"
              alt=""
              width={22}
              height={22}
              className="status-mascot"
            />
          ) : null}
          <span>{statusText}</span>
        </span>
      </section>

      {/* Single Clean Controls Card */}
      <main className="controls-card" aria-label="Controls">
        <ToggleSwitch
          label="Block ads & popups"
          checked={adsAndPopupsOn}
          disabled={paused || isHostAllowed}
          testId="toggle-adblock"
          onChange={handleAdsPopupsToggle}
        />

        {activeSite === 'youtube' ? (
          <>
            <ToggleSwitch
              label="Hide Shorts"
              checked={settings.sites.youtube.hideShorts}
              disabled={!isCurrentSiteEnabled}
              testId="toggle-yt-shorts"
              onChange={(v) =>
                void persist({
                  ...settings,
                  sites: {
                    ...settings.sites,
                    youtube: {
                      ...settings.sites.youtube,
                      hideShorts: v,
                      redirectShorts: v,
                    },
                  },
                })
              }
            />
            <ToggleSwitch
              label="Hide watched videos"
              checked={settings.sites.youtube.hideWatchedHome}
              disabled={!isCurrentSiteEnabled}
              onChange={(v) =>
                void persist({
                  ...settings,
                  sites: {
                    ...settings.sites,
                    youtube: {
                      ...settings.sites.youtube,
                      hideWatchedHome: v,
                      hideWatchedSearch: v,
                    },
                  },
                })
              }
            />
          </>
        ) : null}

        {activeSite === 'google' ? (
          <>
            <ToggleSwitch
              label="Hide AI Overview"
              checked={settings.sites.google.hideAiOverview}
              disabled={!isCurrentSiteEnabled}
              testId="toggle-google-aio"
              onChange={(v) =>
                void persist({
                  ...settings,
                  sites: {
                    ...settings.sites,
                    google: { ...settings.sites.google, hideAiOverview: v },
                  },
                })
              }
            />
            <ToggleSwitch
              label="Hide Sponsored"
              checked={settings.sites.google.hideSponsored}
              disabled={!isCurrentSiteEnabled}
              onChange={(v) =>
                void persist({
                  ...settings,
                  sites: {
                    ...settings.sites,
                    google: { ...settings.sites.google, hideSponsored: v },
                  },
                })
              }
            />
          </>
        ) : null}

        {activeSite === 'instagram' ? (
          <>
            <ToggleSwitch
              label="Hide Reels"
              checked={settings.sites.instagram.hideReels}
              disabled={!isCurrentSiteEnabled}
              onChange={(v) =>
                void persist({
                  ...settings,
                  sites: {
                    ...settings.sites,
                    instagram: {
                      ...settings.sites.instagram,
                      hideReels: v,
                      redirectReels: v,
                    },
                  },
                })
              }
            />
            <ToggleSwitch
              label="Hide Suggested"
              checked={settings.sites.instagram.hideSuggested}
              disabled={!isCurrentSiteEnabled}
              onChange={(v) =>
                void persist({
                  ...settings,
                  sites: {
                    ...settings.sites,
                    instagram: { ...settings.sites.instagram, hideSuggested: v },
                  },
                })
              }
            />
          </>
        ) : null}

        {activeSite === 'facebook' ? (
          <>
            <ToggleSwitch
              label="Hide Reels"
              checked={settings.sites.facebook.hideReels}
              disabled={!isCurrentSiteEnabled}
              onChange={(v) =>
                void persist({
                  ...settings,
                  sites: {
                    ...settings.sites,
                    facebook: { ...settings.sites.facebook, hideReels: v },
                  },
                })
              }
            />
            <ToggleSwitch
              label="Hide Stories"
              checked={settings.sites.facebook.hideStories}
              disabled={!isCurrentSiteEnabled}
              onChange={(v) =>
                void persist({
                  ...settings,
                  sites: {
                    ...settings.sites,
                    facebook: { ...settings.sites.facebook, hideStories: v },
                  },
                })
              }
            />
          </>
        ) : null}

        {activeSite === 'reddit' ? (
          <ToggleSwitch
            label="Hide Promoted"
            checked={settings.sites.reddit.hidePromoted}
            disabled={!isCurrentSiteEnabled}
            onChange={(v) =>
              void persist({
                ...settings,
                sites: {
                  ...settings.sites,
                  reddit: { ...settings.sites.reddit, hidePromoted: v },
                },
              })
            }
          />
        ) : null}

        {activeSite === 'x' ? (
          <ToggleSwitch
            label="Hide sidebar clutter"
            checked={settings.sites.x.hideWhoToFollow && settings.sites.x.hideWhatsHappening}
            disabled={!isCurrentSiteEnabled}
            onChange={(v) =>
              void persist({
                ...settings,
                sites: {
                  ...settings.sites,
                  x: {
                    ...settings.sites.x,
                    hideWhoToFollow: v,
                    hideWhatsHappening: v,
                  },
                },
              })
            }
          />
        ) : null}

        {activeSite === 'linkedin' ? (
          <ToggleSwitch
            label="Hide Suggested & News"
            checked={settings.sites.linkedin.hideSuggested && settings.sites.linkedin.hideSidebarClutter}
            disabled={!isCurrentSiteEnabled}
            onChange={(v) =>
              void persist({
                ...settings,
                sites: {
                  ...settings.sites,
                  linkedin: {
                    ...settings.sites.linkedin,
                    hideSuggested: v,
                    hideSidebarClutter: v,
                  },
                },
              })
            }
          />
        ) : null}

        {activeSite === 'tiktok' ? (
          <ToggleSwitch
            label="Hide LIVE cards"
            checked={settings.sites.tiktok.hideLiveCards}
            disabled={!isCurrentSiteEnabled}
            onChange={(v) =>
              void persist({
                ...settings,
                sites: {
                  ...settings.sites,
                  tiktok: { ...settings.sites.tiktok, hideLiveCards: v },
                },
              })
            }
          />
        ) : null}

        {activeSite === 'threads' ? (
          <ToggleSwitch
            label="Hide Suggested"
            checked={settings.sites.threads.hideSuggested}
            disabled={!isCurrentSiteEnabled}
            onChange={(v) =>
              void persist({
                ...settings,
                sites: {
                  ...settings.sites,
                  threads: { ...settings.sites.threads, hideSuggested: v },
                },
              })
            }
          />
        ) : null}

        {activeSite === 'twitch' ? (
          <ToggleSwitch
            label="Hide recommended sidebar"
            checked={settings.sites.twitch.hideSidebarClutter}
            disabled={!isCurrentSiteEnabled}
            onChange={(v) =>
              void persist({
                ...settings,
                sites: {
                  ...settings.sites,
                  twitch: { ...settings.sites.twitch, hideSidebarClutter: v },
                },
              })
            }
          />
        ) : null}

        {activeSite === 'pinterest' ? (
          <ToggleSwitch
            label="Hide shopping pins"
            checked={settings.sites.pinterest.hideShoppingClutter}
            disabled={!isCurrentSiteEnabled}
            onChange={(v) =>
              void persist({
                ...settings,
                sites: {
                  ...settings.sites,
                  pinterest: { ...settings.sites.pinterest, hideShoppingClutter: v },
                },
              })
            }
          />
        ) : null}

        {activeSite === 'bluesky' ? (
          <ToggleSwitch
            label="Hide Suggested & Trending"
            checked={settings.sites.bluesky.hideSuggested}
            disabled={!isCurrentSiteEnabled}
            onChange={(v) =>
              void persist({
                ...settings,
                sites: {
                  ...settings.sites,
                  bluesky: { ...settings.sites.bluesky, hideSuggested: v },
                },
              })
            }
          />
        ) : null}

        {activeSite === 'quora' ? (
          <ToggleSwitch
            label="Hide Sponsored & Login nags"
            checked={settings.sites.quora.hideSponsored && settings.sites.quora.hideLoginNags}
            disabled={!isCurrentSiteEnabled}
            onChange={(v) =>
              void persist({
                ...settings,
                sites: {
                  ...settings.sites,
                  quora: { ...settings.sites.quora, hideSponsored: v, hideLoginNags: v },
                },
              })
            }
          />
        ) : null}

        {activeSite === 'bing' ? (
          <ToggleSwitch
            label="Hide Copilot AI & Ads"
            checked={settings.sites.bing.hideCopilotAi && settings.sites.bing.hideSponsored}
            disabled={!isCurrentSiteEnabled}
            onChange={(v) =>
              void persist({
                ...settings,
                sites: {
                  ...settings.sites,
                  bing: { ...settings.sites.bing, hideCopilotAi: v, hideSponsored: v },
                },
              })
            }
          />
        ) : null}

        {activeSite === 'duckduckgo' ? (
          <ToggleSwitch
            label="Hide AI Assist & Ads"
            checked={settings.sites.duckduckgo.hideAiAssist && settings.sites.duckduckgo.hideSponsored}
            disabled={!isCurrentSiteEnabled}
            onChange={(v) =>
              void persist({
                ...settings,
                sites: {
                  ...settings.sites,
                  duckduckgo: {
                    ...settings.sites.duckduckgo,
                    hideAiAssist: v,
                    hideSponsored: v,
                  },
                },
              })
            }
          />
        ) : null}

        {activeSite === 'medium' ? (
          <ToggleSwitch
            label="Hide membership nags"
            checked={settings.sites.medium.hideMembershipNags}
            disabled={!isCurrentSiteEnabled}
            onChange={(v) =>
              void persist({
                ...settings,
                sites: {
                  ...settings.sites,
                  medium: { ...settings.sites.medium, hideMembershipNags: v },
                },
              })
            }
          />
        ) : null}

        {activeSite === 'tumblr' ? (
          <ToggleSwitch
            label="Hide Sponsored & Blaze"
            checked={settings.sites.tumblr.hideSponsored}
            disabled={!isCurrentSiteEnabled}
            onChange={(v) =>
              void persist({
                ...settings,
                sites: {
                  ...settings.sites,
                  tumblr: { ...settings.sites.tumblr, hideSponsored: v },
                },
              })
            }
          />
        ) : null}

        <ToggleSwitch
          label="Filter AI slop"
          checked={settings.aiSlop.enabled}
          disabled={paused}
          testId="toggle-ai-slop"
          onChange={(enabled) =>
            void persist({
              ...settings,
              aiSlop: { ...settings.aiSlop, enabled },
            })
          }
        />
      </main>

      <section aria-label="Last 7 days">
        <div className="stats-bar">
          <div className="stats-cell">
            <span className="stats-cell-value">{weekly.ads + weekly.redirects}</span>
            <span className="stats-cell-label">Ads &amp; Popups</span>
          </div>
          <div className="stats-cell">
            <span className="stats-cell-value">
              {weekly.shorts + weekly.watched + weekly.domains}
            </span>
            <span className="stats-cell-label">Feed Cleaned</span>
          </div>
          <div className="stats-cell">
            <span className="stats-cell-value">{weekly.aiSlop + weekly.aiOverview}</span>
            <span className="stats-cell-label">AI Slop</span>
          </div>
        </div>
      </section>

      <footer className="popup-support-footer" aria-label="Support and social links">
        <a
          href={SUPPORT_LINKS.patreon}
          target="_blank"
          rel="noopener noreferrer"
          className="tip-banner-link"
          aria-label="Tip me — Support on Patreon"
          data-testid="link-patreon"
        >
          <img
            src="/icons/tip-patreon-banner.png"
            alt="Tip me — Support on Patreon"
            width={624}
            height={130}
            className="tip-banner-img"
          />
        </a>

        <div className="follow-row">
          <span className="follow-label">Follow for more</span>
          <div className="follow-links">
            <a
              href={SUPPORT_LINKS.x}
              target="_blank"
              rel="noopener noreferrer"
              className="social-icon-link social-x"
              aria-label="Follow on X"
              title="X (@hs58200p)"
              data-testid="link-x"
            >
              <XIcon size={13} />
            </a>
            <a
              href={SUPPORT_LINKS.discord}
              target="_blank"
              rel="noopener noreferrer"
              className="social-icon-link social-discord"
              aria-label="Connect on Discord"
              title="Discord"
              data-testid="link-discord"
            >
              <DiscordIcon size={14} />
            </a>
            <a
              href={SUPPORT_LINKS.github}
              target="_blank"
              rel="noopener noreferrer"
              className="social-icon-link social-github"
              aria-label="Follow on GitHub"
              title="GitHub"
              data-testid="link-github"
            >
              <GitHubIcon size={14} />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
