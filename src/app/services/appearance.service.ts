import { Injectable, signal } from '@angular/core';

export type AppearancePreference = 'light' | 'dark' | 'system';
export const APPEARANCE_KEY = 'campus-appearance';

@Injectable({ providedIn: 'root' })
export class AppearanceService {
  readonly preference = signal<AppearancePreference>(this.read());
  private readonly media =
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  constructor() {
    window.addEventListener('campus-appearance-change', () =>
      this.updateAccent(),
    );
    this.media?.addEventListener?.('change', () => {
      if (this.preference() === 'system') this.apply();
    });
    this.apply();
  }

  setPreference(value: AppearancePreference): void {
    this.preference.set(value);
    try {
      localStorage.setItem(APPEARANCE_KEY, value);
    } catch {
      /* almacenamiento no disponible */
    }
    this.apply();
  }

  private read(): AppearancePreference {
    try {
      const value = localStorage.getItem(APPEARANCE_KEY);
      return value === 'dark' || value === 'system' ? value : 'light';
    } catch {
      return 'light';
    }
  }

  private updateAccent(): void {
    const root = document.documentElement;
    const brand = root.style.getPropertyValue('--primary-color') || '#bb292a';
    if (!/^#[0-9a-f]{6}$/i.test(brand)) return;
    const dark = root.dataset['campusTheme'] === 'dark';
    const background = dark ? [32, 43, 59] : [255, 255, 255];
    const rgb = [1, 3, 5].map((i) => parseInt(brand.slice(i, i + 2), 16));
    const luminance = (v: number[]) =>
      v
        .map((c) => {
          const n = c / 255;
          return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
        })
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const bg = luminance(background);
    let candidate = rgb;
    for (let amount = 0; amount <= 100; amount++) {
      candidate = rgb.map((c) =>
        Math.round(c + (((dark ? 255 : 0) - c) * amount) / 100),
      );
      const fg = luminance(candidate);
      if ((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) >= 4.5) break;
    }
    root.style.setProperty(
      '--campus-accent',
      `#${candidate.map((c) => c.toString(16).padStart(2, '0')).join('')}`,
    );
  }

  private apply(): void {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset['campusTheme'] =
      this.preference() === 'system'
        ? this.media?.matches
          ? 'dark'
          : 'light'
        : this.preference();
    window.dispatchEvent(new Event('campus-appearance-change'));
  }
}
