/* The ONE place for an ad network's code. This file is loaded only when ads are switched on in assets/config.js
   (enabled: true, test: false). While ads are off (the default) nothing loads it. Read ADS.md first.

   There is no ad network code here yet, on purpose.

   Each ad box on a page is an empty <div class="ad-box"> inside a <div data-ad-slot="banner|rectangle">.
   The box already has its fixed size (320x100 or 728x90 on the home page, 300x250 on tool pages), so a late ad cannot move the page.
   Your network's code goes below. It must:
     1. wait for the visitor's consent first, where the law needs it (EU and UK visitors);
     2. only fill the .ad-box elements, never add anything above, between or over the tool;
     3. never run on the contact, privacy, about or licenses pages (they have no ad boxes, so there is nothing to fill). */
(function () {
  'use strict';
  const boxes = document.querySelectorAll('[data-ad-slot] > .ad-box');
  if (!boxes.length) return;

  // PASTE THE AD NETWORK CODE HERE (after the consent step).
})();
