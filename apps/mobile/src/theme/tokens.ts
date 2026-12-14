/**
 * Design tokens from docs/ui/mockups/style.css (designs v2, 2026-12-01;
 * business decision 26: orange, white and black only, with orange tints and
 * transparent black for depth).
 */
export const colors = {
  orange: '#F98029',
  deep: '#CF490C',
  white: '#FDFDFD',
  pure: '#FFFFFF',
  ink: '#000000',
  ink2: 'rgba(0,0,0,0.62)',
  ink3: 'rgba(0,0,0,0.42)',
  line: 'rgba(0,0,0,0.08)',
  lineStrong: 'rgba(0,0,0,0.16)',
  tint: '#FFF4EC',
  tint2: '#FFE9D9',
  surface: '#F7F5F3',
  disabled: '#F3DDCD',
  dim: 'rgba(0,0,0,0.45)',
  focusRing: 'rgba(249,128,41,0.14)',
  /** "High in" arrows only (decision 88). */
  up: '#15803D',
} as const;

export const gradients = {
  header: ['#F98029', '#F57A22', '#F0711C'] as const,
  splash: ['#F98029', '#E8661A', '#D24D0E'] as const,
  /** Banner shade: deep → orange → transparent, left to right. */
  bannerShade: ['rgba(207,73,12,0.96)', 'rgba(249,128,41,0.85)', 'rgba(249,128,41,0)'] as const,
  tabOn: ['#FFF4EC', 'rgba(255,244,236,0)'] as const,
  accountTop: ['#FFE9D9', '#FDFDFD'] as const,
};

export const radius = {
  sm: 6,
  md: 9,
  lg: 14,
  xl: 16,
  card: 18,
  sheet: 24,
  pill: 999,
} as const;

export const font = {
  regular: 'Poppins_400Regular',
  medium: 'Poppins_500Medium',
  semibold: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
} as const;
export type FontWeight = keyof typeof font;

export const shadow = {
  card: {
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  soft: {
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  orange: {
    shadowColor: '#CF490C',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
} as const;

export const space = { screen: 16 } as const;
