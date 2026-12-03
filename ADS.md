# Ads: ready, but OFF

The site has places for ads. They cost nothing while ads are off: no box, no gap, no script, no request. No ad network code is in this repo.

## Where the ad boxes are

| Box | Size | Where | Shown on |
| --- | --- | --- | --- |
| `data-ad-slot="banner"` | 728x90 on wide screens, 320x100 on phones | Under the page header | Home page only |
| `data-ad-slot="rectangle"` | 300x250 | After the tool and its result, before "How it works" | Every tool page |

Rules the layout already follows: the box has a fixed size, so the page never jumps. No ad sits between inputs and results, inside tabs, over the page, sticky, or in a popup. Ads never print. The contact, privacy, about and licenses pages have no ad box at all.

## Turn the boxes on (no ad network yet)

All switches are in one file: `assets/config.js`.

- See where ads would sit: set `ads.test` to `true`. You get dashed boxes that say "Ad space (test)". Nothing is loaded.
- Show the labelled boxes: set `ads.enabled` to `true` and `ads.test` to `false`. You get a quiet box with the word "Advertisement". It is still empty until you add a network.
- Turn everything off again: both `false`. This is the default.

Push the change to the branch that GitHub Pages publishes. Raise the cache number in `sw.js` (`const CACHE = ...`) so visitors get the new file.

## Before real ads (do these first)

1. **Your own account.** Sign up with an ad network (for example Google AdSense) in your own name. Do not use anyone else's account.
2. **Approval.** The network must approve the site. Most networks want real pages, a privacy page and a contact page. This site has all three.
3. **Consent banner for visitors in the EU and the UK.** The law there needs a "yes" from the visitor before ad cookies or ad scripts run. Use a consent tool the ad network supports (AdSense works with Google's certified consent tools). Do not start the ad code until the visitor says yes. This repo has no consent banner now, and you cannot show real ads to EU and UK visitors without one.
4. **Privacy page text.** `privacy/index.html` says there are no ads. Change it before the first ad shows. It must say that ad networks can see which pages a visitor opens and may use cookies, and how to opt out. The line "If ads are added later" is the place to start.
5. **Keep the footer promise true.** The footer says: "Your files and text never leave your device." That stays true only if ad code can never read a tool's files or text. Ad boxes sit outside every tool, and the ad code may only fill the `.ad-box` elements.

## Paste the ad network's code (one place)

Put it in `assets/ads.js`, below the line that says `PASTE THE AD NETWORK CODE HERE`.

- That file loads only when `ads.enabled` is `true` and `ads.test` is `false`. While ads are off, no page asks for it.
- The ad boxes are empty `<div class="ad-box">` elements inside the slot divs. Fill those. Do not add ad code to any other file or page.
- The network gives you a loader script and a small tag per box. Create the tag inside the `.ad-box` elements from `ads.js`, using the box size (300x250, 320x100 or 728x90).
- Run the code only after the visitor has agreed (see step 3).

## What must change in the checks when real ads load scripts

The checks today fail on any request to another website. That is right while ads are off. When a real network loads, update these on purpose, and only for the network's own hosts:

- `tools/check.mjs`: the "nothing loads from another host" scan flags web addresses in `.js` files. `assets/ads.js` will now hold the network's address. Allow that one file and that one address, nothing else.
- `tools/e2e.py`: the test fails on any request to a host other than the one tested. Add the network's hosts to an allowlist, and apply it only when `ads.enabled` is `true`. Keep the strict rule for every run with ads off, and keep the strict rule on the contact, privacy and about pages.
- `sw.js` (the offline copy): it only saves files from this site, so ad scripts are never saved. Keep it that way. Never list an ad file in `PRECACHE`, and never save a response from another host.
- The privacy page and the footer: the footer promise is about files and text and stays as it is. The privacy page must also say that ad networks may see page visits.
- The page-weight and layout-shift checks: measure again with the real ad code. A late ad must not move the page (layout shift under 0.01).

## Check it

- `node tools/check.mjs` fails if ads are not off by default, or if an ad box is in the wrong place.
- Set `ads.test` to `true` on a copy of the site and look at each page. The boxes should sit where this file says.
