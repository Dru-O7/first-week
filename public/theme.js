// Runs before the page is drawn, so it never flashes in the wrong colours.
(() => {
  let theme = null;
  try {
    theme = localStorage.getItem('first-week-theme');
  } catch {
    // private windows may not allow it
  }
  document.documentElement.dataset.theme = theme === 'dark' || theme === 'light' ? theme : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
})();
