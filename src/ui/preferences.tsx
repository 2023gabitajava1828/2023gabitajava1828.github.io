import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Language = 'fa' | 'en';
export type Theme = 'system' | 'light' | 'dark' | 'amoled' | 'contrast-light' | 'contrast-dark';
export interface Preferences {
  language: Language;
  theme: Theme;
  style: 'classic' | 'minimal' | 'noir' | 'cinematic';
  accent: 'garnet' | 'violet' | 'teal' | 'amber';
  fontScale: number;
  dense: boolean;
  reduceMotion: boolean;
  sound: boolean;
  volume: number;
  digits: 'fa' | 'en';
}
const initial: Preferences = {
  language: 'fa',
  theme: 'system',
  style: 'classic',
  accent: 'garnet',
  fontScale: 1,
  dense: false,
  reduceMotion: false,
  sound: false,
  volume: 0.4,
  digits: 'fa',
};
function load(): Preferences {
  try {
    const p = JSON.parse(localStorage.getItem('mafia-display-preferences') || 'null');
    if (!p || typeof p !== 'object') return initial;
    return {
      language: p.language === 'en' ? 'en' : 'fa',
      theme: ['system', 'light', 'dark', 'amoled', 'contrast-light', 'contrast-dark'].includes(p.theme)
        ? p.theme
        : 'system',
      style: ['classic', 'minimal', 'noir', 'cinematic'].includes(p.style) ? p.style : 'classic',
      accent: ['garnet', 'violet', 'teal', 'amber'].includes(p.accent) ? p.accent : 'garnet',
      fontScale: [1, 1.15, 1.3].includes(p.fontScale) ? p.fontScale : 1,
      dense: p.dense === true,
      reduceMotion: p.reduceMotion === true,
      sound: p.sound === true,
      volume: typeof p.volume === 'number' && p.volume >= 0 && p.volume <= 1 ? p.volume : 0.4,
      digits: p.digits === 'en' ? 'en' : 'fa',
    };
  } catch {
    return initial;
  }
}
interface PrefContext {
  prefs: Preferences;
  setPrefs: (change: Partial<Preferences>) => void;
  t: (fa: string, en: string) => string;
  n: (value: number) => string;
  date: (value: string) => string;
}
const Context = createContext<PrefContext | null>(null);
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, update] = useState(load);
  useEffect(() => {
    try {
      localStorage.setItem('mafia-display-preferences', JSON.stringify(prefs));
    } catch {
      /* Noncritical preferences never become a substitute for game storage. */
    }
    const root = document.documentElement;
    root.lang = prefs.language;
    root.dir = prefs.language === 'fa' ? 'rtl' : 'ltr';
    document.title = prefs.language === 'fa' ? 'مافیابازی | همراه گرداننده' : 'Mafia Play | Moderator companion';
    root.dataset.style = prefs.style;
    root.dataset.accent = prefs.accent;
    root.dataset.dense = String(prefs.dense);
    root.dataset.motion = prefs.reduceMotion ? 'reduced' : 'normal';
    root.style.fontSize = `${16 * prefs.fontScale}px`;
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () =>
      (root.dataset.theme = prefs.theme === 'system' ? (media.matches ? 'dark' : 'light') : prefs.theme);
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [prefs]);
  const value = useMemo(
    () => ({
      prefs,
      setPrefs: (change: Partial<Preferences>) => update((p) => ({ ...p, ...change })),
      t: (fa: string, en: string) => (prefs.language === 'fa' ? fa : en),
      n: (value: number) =>
        new Intl.NumberFormat(prefs.digits === 'fa' ? 'fa-IR' : 'en-US', { useGrouping: false }).format(
          value,
        ),
      date: (value: string) =>
        new Intl.DateTimeFormat(prefs.language === 'fa' ? 'fa-IR' : 'en-US', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(value)),
    }),
    [prefs],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function usePrefs() {
  const c = useContext(Context);
  if (!c) throw new Error('Missing PreferencesProvider');
  return c;
}
