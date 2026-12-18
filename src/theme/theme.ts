import {Dimensions} from 'react-native';

const windowDims = Dimensions.get('window');
export const SCREEN_WIDTH = windowDims.width > 0 ? windowDims.width : 1920;
export const SCREEN_HEIGHT = windowDims.height > 0 ? windowDims.height : 1080;

const scale = Math.max(
  0.5,
  Math.min(2.0, Math.min(SCREEN_WIDTH / 1920, SCREEN_HEIGHT / 1080)),
);

/** Scale spatial measurements relative to a 1920x1080 TV baseline (works cleanly on 1080p & 4K). */
export function s(value: number): number {
  return Math.round(value * scale);
}

/** Scale font sizes relative to 1080p TV baseline with a readable minimum. */
export function fs(value: number): number {
  return Math.max(12, Math.round(value * scale));
}

export const COLORS = {
  bg: '#0C0B13',
  bgDeep: '#08070D',
  surface: '#151324',
  surfaceGlass: 'rgba(21, 19, 36, 0.86)',
  surfaceElevated: '#1F1C33',
  surfaceFocused: '#2B2647',
  accent: '#7B5BF5',
  accentBright: '#9B7FFF',
  accentSoft: 'rgba(123, 91, 245, 0.24)',
  accentCyan: '#22B365',
  emerald: '#22B365',
  emeraldSoft: 'rgba(34, 179, 101, 0.18)',
  cyan: '#38BDF8',
  cyanSoft: 'rgba(56, 189, 248, 0.18)',
  gold: '#F5C518',
  goldSoft: 'rgba(245, 197, 24, 0.16)',
  text: '#FFFFFF',
  textSecondary: '#B8B4CF',
  textMuted: '#787396',
  focusBorder: '#FFFFFF',
  border: 'rgba(255, 255, 255, 0.09)',
  borderStrong: 'rgba(255, 255, 255, 0.18)',
  danger: '#EF4444',
  success: '#22C55E',
  warning: '#F59E0B',
} as const;
