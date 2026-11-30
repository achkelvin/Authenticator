import { Platform, useColorScheme } from 'react-native';

export interface Theme {
  dark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textDim: string;
  accent: string;
  onAccent: string;
  accentSoft: string;
  danger: string;
  dangerSoft: string;
  warn: string;
  /** Strength meter steps, weakest to strongest. */
  strength: readonly [string, string, string, string];
}

const dark: Theme = {
  dark: true,
  bg: '#0C0E13',
  surface: '#151921',
  surfaceAlt: '#1D222D',
  border: '#282E3B',
  text: '#F1F3F7',
  textDim: '#98A1B3',
  accent: '#4ADE9C',
  onAccent: '#04261A',
  accentSoft: 'rgba(74, 222, 156, 0.14)',
  danger: '#FF7373',
  dangerSoft: 'rgba(255, 115, 115, 0.14)',
  warn: '#F6C453',
  strength: ['#FF7373', '#F6C453', '#7BD88F', '#4ADE9C'],
};

const light: Theme = {
  dark: false,
  bg: '#F4F5F8',
  surface: '#FFFFFF',
  surfaceAlt: '#ECEEF3',
  border: '#DDE1E9',
  text: '#11141B',
  textDim: '#5B6474',
  accent: '#0B8F63',
  onAccent: '#FFFFFF',
  accentSoft: 'rgba(11, 143, 99, 0.10)',
  danger: '#CC3A3A',
  dangerSoft: 'rgba(204, 58, 58, 0.09)',
  warn: '#A96A00',
  strength: ['#CC3A3A', '#C98A00', '#3D9A57', '#0B8F63'],
};

export function useTheme(): Theme {
  return useColorScheme() === 'light' ? light : dark;
}

export const mono = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
});

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

/** Stable colour for an account avatar, picked from its name. */
const AVATAR_COLORS = ['#5B8DEF', '#E5697E', '#F0A04B', '#4FB8A8', '#9B7FE6', '#D9739F', '#6FB35A'];

export function avatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}
