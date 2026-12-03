/* Runs a regular expression for the cheat sheet tester, away from the page. The page stops this worker after 1 second,
   so a slow pattern such as (a+)+$ cannot freeze the tab. No network use. */
self.onmessage = (e) => {
  const { id, pat, flags, text } = e.data;
  try {
    const found = [];
    for (const m of text.matchAll(new RegExp(pat, flags))) { found.push({ id0: m[0], index: m.index, groups: m.slice(1) }); if (found.length >= 200) break; }
    self.postMessage({ id, found });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
