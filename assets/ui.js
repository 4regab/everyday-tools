/* UI SDK (vercel-labs/ui, web components build, copied to vendor/ui-sdk/). Starts the behaviors this site uses:
   segmented control (theme switch, hub category filter), tabs and collapsible (disclosure). Tabs and collapsible load only on pages that use them. */
import '../vendor/ui-sdk/web/segmented-control.js';
if (document.querySelector('ui-tabs')) import('../vendor/ui-sdk/web/tabs.js');
if (document.querySelector('ui-collapsible')) import('../vendor/ui-sdk/web/collapsible.js');

const sw = document.getElementById('theme-switch');
if (sw && window.ETTheme) sw.addEventListener('valuechange', (e) => window.ETTheme.set(e.detail.value));
