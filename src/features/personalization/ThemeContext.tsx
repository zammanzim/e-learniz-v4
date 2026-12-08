import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { AccentKey, AppLocale, DensityKey, FontKey, ThemeMode, ThemePreferences } from '@/types/database';
import { translate, type DictKey } from '@/lib/i18n';

const STORAGE_KEY = 'elearniz_v4_prefs';

const DEFAULT_PREFS: ThemePreferences = {
  mode: 'auto',
  accent: 'blue',
  font: 'jakarta',
  density: 'comfortable',
  locale: 'id',
};

interface ThemeContextValue {
  prefs: ThemePreferences;
  resolvedDark: boolean;
  setMode: (mode: ThemeMode) => void;
  setAccent: (accent: AccentKey) => void;
  setFont: (font: FontKey) => void;
  setDensity: (density: DensityKey) => void;
  setLocale: (locale: AppLocale) => void;
  resetPrefs: () => void;
  t: (key: DictKey) => string;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readInitialPrefs(): ThemePreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<ThemePreferences>;
    return {
      mode: parsed.mode || DEFAULT_PREFS.mode,
      accent: parsed.accent || DEFAULT_PREFS.accent,
      font: parsed.font || DEFAULT_PREFS.font,
      density: parsed.density || DEFAULT_PREFS.density,
      locale: parsed.locale || DEFAULT_PREFS.locale,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<ThemePreferences>(readInitialPrefs);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedDark = prefs.mode === 'dark' || (prefs.mode === 'auto' && systemDark);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedDark);
    root.dataset.accent = prefs.accent;
    root.dataset.font = prefs.font;
    root.dataset.density = prefs.density;
    root.lang = prefs.locale;

    const meta = document.getElementById('metaThemeColor');
    if (meta) {
      meta.setAttribute('content', resolvedDark ? '#09090b' : '#f8fafc');
    }

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage quota errors
    }
  }, [prefs, resolvedDark]);

  const setMode = useCallback((mode: ThemeMode) => setPrefs((p) => ({ ...p, mode })), []);
  const setAccent = useCallback((accent: AccentKey) => setPrefs((p) => ({ ...p, accent })), []);
  const setFont = useCallback((font: FontKey) => setPrefs((p) => ({ ...p, font })), []);
  const setDensity = useCallback((density: DensityKey) => setPrefs((p) => ({ ...p, density })), []);
  const setLocale = useCallback((locale: AppLocale) => setPrefs((p) => ({ ...p, locale })), []);
  const resetPrefs = useCallback(() => setPrefs(DEFAULT_PREFS), []);

  const t = useCallback((key: DictKey) => translate(prefs.locale, key), [prefs.locale]);

  const value = useMemo(
    () => ({
      prefs,
      resolvedDark,
      setMode,
      setAccent,
      setFont,
      setDensity,
      setLocale,
      resetPrefs,
      t,
    }),
    [prefs, resolvedDark, setMode, setAccent, setFont, setDensity, setLocale, resetPrefs, t],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme wajib dipakai di dalam ThemeProvider');
  return ctx;
}
