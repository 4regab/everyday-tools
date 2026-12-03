/* Site settings you may change. This file is read before the page is drawn, so nothing jumps.
   Ads: see ADS.md in the repo root. Keep "enabled" false until an ad network has approved the site. */
window.ET_CONFIG = {
  ads: {
    enabled: false, // true: show the labelled "Advertisement" boxes (reserved size, nothing loaded)
    test: false,    // true: show dashed "Ad space (test)" boxes, so you can see where ads would sit
  },
  contact: {
    email: '',      // leave empty for now. When filled, the Contact page shows a "Send an email" button.
  },
  github: 'https://github.com/4regab/everyday-tools',
};
document.documentElement.dataset.ads = window.ET_CONFIG.ads.test ? 'test' : window.ET_CONFIG.ads.enabled ? 'on' : 'off';
