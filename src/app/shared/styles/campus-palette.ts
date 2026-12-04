import { CampusTheme } from '../models/appearance.model';
import { CampusBrandColors } from '../models/app-config.model';

export const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const CAMPUS_PRIMARY = '#bb292a';
export const CAMPUS_DARK_GROUND = '#151e2b';
export const CAMPUS_DARK_SURFACE = '#202b3b';

function rgb(hex: string): number[] {
  return [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
}

function mix(color: string, target: string, amount: number): string {
  const end = rgb(target);
  const channels = rgb(color).map((value, index) =>
    Math.round(value + (end[index] - value) * amount)
      .toString(16)
      .padStart(2, '0'),
  );
  return '#' + channels.join('');
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((value) => {
    const channel = value / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function readableText(hex: string): string {
  return contrastRatio(hex, '#ffffff') < contrastRatio(hex, '#000000')
    ? '#000000'
    : '#ffffff';
}

function colorOn(color: string, background: string, minimum: number): string {
  const target = readableText(background);
  for (let amount = 0; amount < 100; amount++) {
    const candidate = mix(color, target, amount / 100);
    if (contrastRatio(candidate, background) >= minimum) return candidate;
  }
  return target;
}

function surfaceTokens(
  background: string,
  primary: string,
  secondary: string,
  theme: CampusTheme,
): Record<string, string> {
  const mainText = theme === 'dark' ? '#f1f5f9' : '#2c2c2c';
  const secondaryText = theme === 'dark' ? '#c1ccda' : '#555f6e';
  return {
    scheme: readableText(background) === '#ffffff' ? 'dark' : 'light',
    text: colorOn(mainText, background, 4.5),
    muted: colorOn(secondaryText, background, 4.5),
    accent: colorOn(primary, background, 4.5),
    'secondary-accent': colorOn(secondary, background, 4.5),
    border: colorOn(
      mix(background, readableText(background), 0.25),
      background,
      3,
    ),
    'primary-border': colorOn(primary, background, 3),
    'secondary-border': colorOn(secondary, background, 3),
  };
}

function hexOr(value: string | null | undefined, fallback: string): string {
  return value && HEX_COLOR.test(value) ? value : fallback;
}

export function campusPalette(config: CampusBrandColors, theme: CampusTheme) {
  const dark = theme === 'dark';
  const lightPrimary = hexOr(config.primaryColor, CAMPUS_PRIMARY);
  const lightSecondary = hexOr(config.secondaryColor, '#004e89');
  const primary = dark
    ? hexOr(config.darkPrimaryColor, lightPrimary)
    : lightPrimary;
  const secondary = dark
    ? hexOr(config.darkSecondaryColor, lightSecondary)
    : lightSecondary;
  const ground = dark
    ? hexOr(config.darkBackgroundColor, CAMPUS_DARK_GROUND)
    : '#f8f9fa';
  const card = dark
    ? hexOr(config.darkSurfaceColor, CAMPUS_DARK_SURFACE)
    : '#ffffff';
  const towardText = readableText(card);
  const overlay = dark ? mix(card, towardText, 0.04) : card;
  const hover = dark ? mix(card, towardText, 0.1) : '#e9ecef';
  const active = mix(primary, readableText(primary), 0.15);
  const navigation = dark ? card : primary;
  const group = mix(navigation, '#000000', 0.2);
  const selected = mix(
    navigation,
    dark ? readableText(navigation) : '#ffffff',
    0.3,
  );
  const css: Record<string, string> = {
    '--primary-color': primary,
    '--primary-color-text': readableText(primary),
    '--primary-color-darker': active,
    '--campus-primary-active-text': readableText(active),
    '--secondary-color': secondary,
    '--secondary-color-text': readableText(secondary),
    '--surface-ground': ground,
    '--surface-card': card,
    '--surface-section': card,
    '--surface-overlay': overlay,
    '--surface-hover': hover,
    '--surface-a': card,
    '--surface-b': ground,
    '--surface-c': hover,
    '--surface-d': colorOn(card, card, 3),
    '--surface-e': card,
    '--surface-f': overlay,
    '--campus-auth-logo':
      readableText(card) === '#ffffff'
        ? 'url("/white_logo.png")'
        : 'url("/black_logo.png")',
    '--campus-navigation-group': group,
    '--campus-navigation-group-text': readableText(group),
    '--campus-navigation-selected': selected,
    // El menú claro original usa blanco sobre el rojo aclarado de la academia.
    '--campus-navigation-selected-text':
      !dark && primary.toLowerCase() === CAMPUS_PRIMARY
        ? '#ffffff'
        : readableText(selected),
    '--campus-navigation-hover-text': colorOn(
      mix(primary, '#000000', 0.2),
      hover,
      4.5,
    ),
    '--campus-navigation-logo':
      readableText(navigation) === '#ffffff'
        ? 'url("/white_logo.png")'
        : 'url("/black_logo.png")',
    '--p-primary-color': primary,
    '--p-primary-contrast-color': readableText(primary),
    '--p-primary-hover-color': secondary,
    '--p-primary-active-color': active,
  };

  const surfaces = { ground, card, overlay, hover };
  for (const [name, background] of Object.entries(surfaces)) {
    const tokens = surfaceTokens(background, primary, secondary, theme);
    for (const [token, color] of Object.entries(tokens)) {
      css[`--campus-${name}-${token}`] = color;
    }
  }

  if (dark) {
    for (const [shade, amount] of Object.entries({
      0: 0,
      50: 0.04,
      100: 0.07,
      200: 0.1,
      300: 0.18,
      400: 0.36,
      500: 0.54,
      600: 0.68,
      700: 0.8,
      800: 0.9,
      900: 0.97,
    })) {
      css[`--surface-${shade}`] = mix(card, towardText, amount);
    }
  }

  return { css, primary, secondary };
}
