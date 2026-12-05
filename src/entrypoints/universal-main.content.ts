import { installAntiAdblockDefuser } from '@/core/antiAdblockDefuser';
import { installMainWorldRedirectGuard } from '@/core/mainWorldGuard';
import { installYouTubeAdDefuser } from '@/core/youtubeAdDefuser';

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  allFrames: true,
  matchAboutBlank: true,
  runAt: 'document_start',
  world: 'MAIN',
  main() {
    installMainWorldRedirectGuard(window);
    installAntiAdblockDefuser(window);
    installYouTubeAdDefuser(window);
  },
});
