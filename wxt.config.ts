import { defineConfig } from 'wxt';

export const UNIVERSAL_HOST_PERMISSIONS = [
  'http://*/*',
  'https://*/*',
] as const;

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifest: ({ browser }) => ({
    name: 'WebBroom – Ad Blocker & Feed Cleaner',
    short_name: 'WebBroom',
    description:
      'Block ads, popups, redirects & trackers on every site and clean cluttered feeds across 17 platforms locally. Zero tracking.',
    homepage_url: 'https://github.com/hashirsajid58200p/webbroom',
    version: '1.0.0',
    incognito: 'spanning',
    permissions: ['storage', 'declarativeNetRequest', 'activeTab'],
    host_permissions: [...UNIVERSAL_HOST_PERMISSIONS],
    declarative_net_request: {
      rule_resources: [
        {
          id: 'ads_trackers',
          enabled: true,
          path: 'rules/ads-trackers.json',
        },
        {
          id: 'popunder_redirects',
          enabled: true,
          path: 'rules/popunder-redirects.json',
        },
        {
          id: 'annoyances_streaming',
          enabled: true,
          path: 'rules/annoyances-streaming.json',
        },
      ],
    },
    web_accessible_resources: [
      {
        resources: ['noop/*.js', 'noop/*.gif'],
        matches: ['http://*/*', 'https://*/*'],
      },
    ],
    icons: {
      16: 'icons/icon-16.png',
      32: 'icons/icon-32.png',
      48: 'icons/icon-48.png',
      96: 'icons/icon-96.png',
      128: 'icons/icon-128.png',
    },
    action: {
      default_title: 'WebBroom',
      default_icon: {
        16: 'icons/icon-16.png',
        32: 'icons/icon-32.png',
        48: 'icons/icon-48.png',
        96: 'icons/icon-96.png',
        128: 'icons/icon-128.png',
      },
    },
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'webbroom@hashirsajid58200p.github.io',
              strict_min_version: '140.0',
              data_collection_permissions: {
                required: ['none'],
              },
            },
            gecko_android: {
              strict_min_version: '142.0',
            },
          },
        }
      : {}),
  }),
});
