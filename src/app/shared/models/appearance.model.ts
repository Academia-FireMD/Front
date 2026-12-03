export type CampusTheme = 'light' | 'dark';
export type AppearancePreference = CampusTheme | 'system';

export interface ProfileAppearance {
  aparienciaCampus: AppearancePreference;
}

export function isAppearancePreference(
  value: unknown,
): value is AppearancePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}
