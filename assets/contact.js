/* Contact page. Fills in the GitHub "new issue" links (title and body come from the address and from the browser name),
   and shows a "Send an email" button only when contact.email is set in assets/config.js.
   Nothing is sent from here. The person reads the issue on GitHub and chooses whether to post it. */
(function () {
  'use strict';
  const cfg = window.ET_CONFIG || {};
  const NEW = (cfg.github || 'https://github.com/4regab/everyday-tools') + '/issues/new';
  const $ = (id) => document.getElementById(id);

  // Browser name and main version from the user agent text. Order matters: Edge, Opera and Chrome on iOS also say "Chrome" or "Safari".
  function browser() {
    const ua = navigator.userAgent;
    const found = [['Edge', /Edg(?:e|A|iOS)?\/(\d+)/], ['Opera', /OPR\/(\d+)/], ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/(\d+).*Safari/]]
      .find(([, re]) => re.test(ua));
    return found ? found[0] + ' ' + ua.match(found[1])[1] : 'unknown browser';
  }
  const link = (title, body) => NEW + '?' + new URLSearchParams({ title, body }).toString();

  window.ET.ready.then((data) => {
    const slug = new URLSearchParams(location.search).get('tool');
    const tool = data && data.tools.find((t) => t.slug === slug); // only a tool from our own list is used
    const name = tool ? tool.title : '';
    if (tool) $('report-tool').textContent = 'You are reporting: ' + tool.title + '.';
    const note = 'Please do not paste private files, passwords or personal details.';
    $('go-report').href = link(
      name ? 'Problem: ' + name : 'Problem: ',
      ['**Tool:** ' + (name || '(which tool?)'), '**Browser:** ' + browser(), '', '**What happened?**', '', '', '**What did you expect?**', '', '', '**How can we repeat it?**', '1. ', '', note].join('\n'));
    $('go-suggest').href = link(
      'Tool idea: ',
      ['**What job should the tool do?**', '', '', '**What would you type or pick?**', '', '', '**What do you want back?**', '', '', note].join('\n'));
    $('go-business').href = link(
      'Business',
      ['**Who are you, and what would you like to talk about?**', '', '', 'We will answer on this issue. ' + note].join('\n'));
  });

  // The address is put together here, only when the button is pressed, so it is not written in the page for scrapers to read.
  const mail = (cfg.contact && cfg.contact.email || '').trim();
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) {
    const b = $('go-email');
    b.hidden = false;
    b.addEventListener('click', () => { const [user, host] = mail.split('@'); location.href = 'mailto:' + user + '@' + host + '?subject=' + encodeURIComponent('Everyday Tools'); });
  }
})();
