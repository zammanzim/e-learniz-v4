import { Check, Globe, Monitor, Moon, Palette, RotateCcw, SlidersHorizontal, Sun, Type } from 'lucide-react';
import { useTheme } from './ThemeContext';
import { Button } from '@/components/ui/Primitives';
import type { AccentKey, AppLocale, DensityKey, FontKey, ThemeMode } from '@/types/database';

const ACCENT_OPTIONS: Array<{ key: AccentKey; label: string; hex: string }> = [
  { key: 'blue', label: 'Ocean Blue', hex: '#2563eb' },
  { key: 'indigo', label: 'Royal Indigo', hex: '#4f46e5' },
  { key: 'violet', label: 'Iris Violet', hex: '#7c3aed' },
  { key: 'emerald', label: 'Emerald Mint', hex: '#059669' },
  { key: 'cyan', label: 'Sky Cyan', hex: '#0284c7' },
  { key: 'amber', label: 'Warm Amber', hex: '#d97706' },
  { key: 'rose', label: 'Coral Rose', hex: '#e11d48' },
];

const FONT_OPTIONS: Array<{ key: FontKey; label: string; sample: string }> = [
  { key: 'jakarta', label: 'Plus Jakarta Sans', sample: 'Modern & Bersih (Default)' },
  { key: 'inter', label: 'Inter', sample: 'Tajam & Produktif' },
  { key: 'lexend', label: 'Lexend', sample: 'Nyaman Baca Panjang' },
  { key: 'mono', label: 'JetBrains Mono', sample: 'Gaya Developer / Kode' },
];

export function PersonalizationPage() {
  const { prefs, setMode, setAccent, setFont, setDensity, setLocale, resetPrefs } = useTheme();

  const modes: Array<{ key: ThemeMode; label: string; desc: string; icon: typeof Sun }> = [
    { key: 'light', label: 'Terang', desc: 'Permukaan bersih di siang hari', icon: Sun },
    { key: 'dark', label: 'Gelap', desc: 'Nyaman di mata & hemat baterai', icon: Moon },
    { key: 'auto', label: 'Otomatis', desc: 'Ikuti pengaturan perangkat', icon: Monitor },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-fg-primary">Tampilan & Bahasa</h1>
          <p className="text-sm text-fg-muted mt-0.5">
            Sesuaikan tema warna, tipografi, kerapatan antarmuka, dan bahasa aplikasi.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={resetPrefs}>
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Default
        </Button>
      </div>

      {/* Mode Tema */}
      <section className="rounded-2xl border border-border-line bg-bg-surface p-5 space-y-3.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-fg-primary">
          <Monitor className="h-4 w-4 text-accent" />
          <span>Mode Warna</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {modes.map((m) => {
            const Icon = m.icon;
            const active = prefs.mode === m.key;
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => setMode(m.key)}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                  active
                    ? 'border-accent bg-accent-soft/60 ring-1 ring-accent'
                    : 'border-border-line hover:bg-bg-subtle'
                }`}
              >
                <div
                  className={`p-2 rounded-lg ${
                    active ? 'bg-accent text-white' : 'bg-bg-subtle text-fg-secondary'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-fg-primary">{m.label}</div>
                  <div className="text-xs text-fg-muted mt-0.5">{m.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Warna Aksen */}
      <section className="rounded-2xl border border-border-line bg-bg-surface p-5 space-y-3.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-fg-primary">
          <Palette className="h-4 w-4 text-accent" />
          <span>Warna Aksen</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {ACCENT_OPTIONS.map((item) => {
            const active = prefs.accent === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setAccent(item.key)}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                  active
                    ? 'border-accent bg-accent-soft/50 font-semibold'
                    : 'border-border-line hover:bg-bg-subtle'
                }`}
              >
                <span
                  className="h-5 w-5 rounded-full flex items-center justify-center shrink-0 text-white"
                  style={{ backgroundColor: item.hex }}
                >
                  {active && <Check className="h-3 w-3" />}
                </span>
                <span className="text-xs text-fg-primary truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Tipografi */}
      <section className="rounded-2xl border border-border-line bg-bg-surface p-5 space-y-3.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-fg-primary">
          <Type className="h-4 w-4 text-accent" />
          <span>Jenis Huruf (Font)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {FONT_OPTIONS.map((f) => {
            const active = prefs.font === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setFont(f.key)}
                className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition-all cursor-pointer ${
                  active
                    ? 'border-accent bg-accent-soft/50 ring-1 ring-accent'
                    : 'border-border-line hover:bg-bg-subtle'
                }`}
              >
                <div>
                  <div className="text-sm font-semibold text-fg-primary">{f.label}</div>
                  <div className="text-xs text-fg-muted mt-0.5">{f.sample}</div>
                </div>
                {active && <Check className="h-4 w-4 text-accent shrink-0" />}
              </button>
            );
          })}
        </div>
      </section>

      {/* Kerapatan & Bahasa */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-border-line bg-bg-surface p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-fg-primary">
            <SlidersHorizontal className="h-4 w-4 text-accent" />
            <span>Kerapatan Antarmuka</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { key: 'comfortable', label: 'Lega (Default)' },
                { key: 'compact', label: 'Ringkas' },
              ] as Array<{ key: DensityKey; label: string }>
            ).map((d) => (
              <button
                key={d.key}
                type="button"
                onClick={() => setDensity(d.key)}
                className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  prefs.density === d.key
                    ? 'border-accent bg-accent text-accent-fg'
                    : 'border-border-line text-fg-secondary hover:bg-bg-subtle'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-border-line bg-bg-surface p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-fg-primary">
            <Globe className="h-4 w-4 text-accent" />
            <span>Bahasa Antarmuka</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { key: 'id', label: 'Bahasa Indonesia' },
                { key: 'en', label: 'English' },
              ] as Array<{ key: AppLocale; label: string }>
            ).map((l) => (
              <button
                key={l.key}
                type="button"
                onClick={() => setLocale(l.key)}
                className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  prefs.locale === l.key
                    ? 'border-accent bg-accent text-accent-fg'
                    : 'border-border-line text-fg-secondary hover:bg-bg-subtle'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
