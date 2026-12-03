/* Theme. Runs in the page head before anything is drawn. Light, Dark or System (follows the device).
   The only thing stored is the choice, under the key "et-theme" in localStorage. System means nothing is stored. */
(function () {
  var KEY = 'et-theme', mq = window.matchMedia('(prefers-color-scheme: dark)'), root = document.documentElement;
  function pref() { try { var v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system'; } catch (e) { return 'system'; } }
  function apply() { var p = pref(); root.dataset.themePref = p; root.dataset.theme = p === 'system' ? (mq.matches ? 'dark' : 'light') : p; }
  window.ETTheme = {
    get: pref,
    set: function (p) {
      try { if (p === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, p); } catch (e) { /* storage blocked: the choice lasts until the page closes */ }
      apply();
      if (root.dataset.themePref !== p) { root.dataset.themePref = p; root.dataset.theme = p === 'system' ? (mq.matches ? 'dark' : 'light') : p; }
    },
  };
  // The tool area stays hidden until the page scripts have filled it in (they run before DOMContentLoaded), so nothing moves under the reader.
  root.classList.add('js');
  document.addEventListener('DOMContentLoaded', function () { root.classList.add('ready'); });
  apply();
  if (mq.addEventListener) mq.addEventListener('change', apply);
})();
