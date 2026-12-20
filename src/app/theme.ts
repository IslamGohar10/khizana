export type ThemeMode = 'light' | 'dark' | 'auto';
const KEY = 'khizana-theme';

// localStorage may be blocked (sandboxed pages, some private modes): fall back to 'auto' rather than crash.
export function loadTheme(): ThemeMode {
  try {
    return (localStorage.getItem(KEY) as ThemeMode | null) ?? 'auto';
  } catch {
    return 'auto';
  }
}

export function applyTheme(mode: ThemeMode) {
  document.documentElement.dataset.theme = mode;
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    // الإعداد لن يُحفظ، لكن الموقع يعمل
  }
}
