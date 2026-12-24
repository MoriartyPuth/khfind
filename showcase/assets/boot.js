// Runs in <head>, before anything is drawn, so the page never flashes the wrong colours.
(function () {
  const root = document.documentElement, a = SITE.accent;
  SITE.themeKey = SITE.name.toLowerCase().replace(/\s+/g, '-') + '-theme';
  try { const t = localStorage.getItem(SITE.themeKey); if (t) root.dataset.theme = t; } catch (e) {}
  const light = `--accent:${a.light};--accent-ink:${a.onLight}`, dark = `--accent:${a.dark};--accent-ink:${a.onDark}`;
  const style = document.createElement('style');
  style.textContent = `:root{${light}}@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){${dark}}}:root[data-theme="dark"]{${dark}}`;
  document.head.append(style);
})();
