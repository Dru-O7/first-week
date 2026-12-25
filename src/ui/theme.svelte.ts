// Light or dark. It follows the computer until someone presses the button. public/theme.js sets it before the page is drawn.

type Theme = 'light' | 'dark';
const KEY = 'first-week-theme';
const system = matchMedia('(prefers-color-scheme: dark)');

let now = $state<Theme>(document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'light');

function show(theme: Theme): void {
  now = theme;
  document.documentElement.dataset['theme'] = theme;
}
function chosen(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}
system.addEventListener('change', () => {
  if (!chosen()) show(system.matches ? 'dark' : 'light');
});

export const theme = {
  get dark(): boolean {
    return now === 'dark';
  },
  toggle(): void {
    show(now === 'dark' ? 'light' : 'dark');
    try {
      localStorage.setItem(KEY, now);
    } catch {
      // not saved, but it still works until the page closes
    }
  },
};
