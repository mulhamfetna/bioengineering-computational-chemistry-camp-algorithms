const STORAGE_KEY = 'bioex-theme';

export function getTheme() {
  const paramTheme = new URLSearchParams(window.location.search).get('theme');
  if (paramTheme === 'light' || paramTheme === 'dark') return paramTheme;
  const saved = window.localStorage.getItem(STORAGE_KEY);
  return saved === 'dark' ? 'dark' : 'light';
}

export function applyTheme(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', normalized);
  window.localStorage.setItem(STORAGE_KEY, normalized);

  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.textContent = normalized === 'dark' ? '☀ Light Mode' : '🌙 Dark Mode';
    btn.setAttribute('aria-pressed', String(normalized === 'dark'));
  });

  // Sync embedded Reveal.js background iframes
  document.querySelectorAll('iframe').forEach((frame) => {
    try {
      frame.contentWindow?.postMessage({ type: 'bioex-theme', theme: normalized }, '*');
    } catch {
      // ignore cross-frame access issues
    }
  });

  window.dispatchEvent(new CustomEvent('bioex-theme-change', { detail: { theme: normalized } }));
  return normalized;
}

export function initThemeToggle() {
  const initial = applyTheme(getTheme());

  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = getTheme() === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });
  });

  window.addEventListener('message', (ev) => {
    if (ev.data && ev.data.type === 'bioex-theme') {
      applyTheme(ev.data.theme);
    }
  });

  window.addEventListener('storage', (ev) => {
    if (ev.key === STORAGE_KEY && ev.newValue) {
      applyTheme(ev.newValue);
    }
  });

  return initial;
}

export function getThemePalette() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return dark
    ? {
        dark: true,
        bgCanvas: '#080e19',
        bgCard: '#1a2840',
        bg3d: '#080e19',
        grid: 'rgba(192, 208, 224, 0.16)',
        axis: 'rgba(192, 208, 224, 0.36)',
        text: '#eef4fb',
        muted: '#9eb0c7',
        teal: '#38b2ac',
        tealSoft: 'rgba(40, 136, 136, 0.24)',
        purple: '#a78bfa',
        purpleSoft: 'rgba(104, 72, 152, 0.28)',
        navy: '#93c5fd',
        amber: '#f59e0b',
        emerald: '#10b981',
        rose: '#f43f5e',
        receptorColor: '#64748b',
      }
    : {
        dark: false,
        bgCanvas: '#f3f6fa',
        bgCard: '#e8eff7',
        bg3d: '#f8fafd',
        grid: 'rgba(24, 56, 88, 0.12)',
        axis: 'rgba(24, 56, 88, 0.32)',
        text: '#18283c',
        muted: '#485058',
        teal: '#288888',
        tealSoft: 'rgba(40, 136, 136, 0.14)',
        purple: '#684898',
        purpleSoft: 'rgba(104, 72, 152, 0.14)',
        navy: '#183858',
        amber: '#b45309',
        emerald: '#047857',
        rose: '#be123c',
        receptorColor: '#94a3b8',
      };
}
