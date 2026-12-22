import { Platform } from 'react-native';

export const colors = {
  bg: '#f6f7f9',
  bg2: '#eef1f5',
  surface: '#ffffff',
  surfaceSoft: '#f8fafc',
  surfaceMuted: '#edf1f5',
  text: '#111827',
  textSoft: '#374151',
  muted: '#6b7280',
  mutedSoft: '#9ca3af',
  line: '#e1e6ee',
  primary: '#111827',
  primarySoft: '#edf1f5',
  accent: '#2563eb',
  accentSoft: '#e7efff',
  danger: '#dc2626',
  success: '#059669',
  badgeDark: '#1b1f24',
  badgeLight: '#f3f5f7',
};

export const radius = {
  xl: 16,
  lg: 12,
  md: 8,
  sm: 6,
  pill: 999,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  xxl: 32,
};

export const typography = {
  fontFamily: Platform.select({
    ios: 'System',
    android: 'sans-serif',
    default: 'system-ui',
  }),
  fontFamilyBold: Platform.select({
    ios: 'System',
    android: 'sans-serif-medium',
    default: 'system-ui',
  }),
};

export const fontStyles = {
  regular: {
    fontFamily: typography.fontFamily,
    fontWeight: 'normal' as const,
  },
  bold: {
    fontFamily: typography.fontFamilyBold,
    fontWeight: 'normal' as const,
  },
};

export const layout = {
  screenBottomPadding: 32,
  screenSectionGap: 22,
  listItemGap: 10,
  compactControlHeight: 34,
  inputHeight: 44,
  iconButtonSize: 44,
  touchTarget: 44,
  cardBorderWidth: 1,
  cardRadius: radius.md,
  screenHeaderMinHeight: 72,
  bottomSheetRadius: 24,
  bottomSheetHandleWidth: 42,
  bottomSheetHandleHeight: 4,
  fabBottomOffset: 24,
};

export const pressedState = {
  opacity: 0.78,
  scale: 0.985,
};

function createShadow({
  boxShadow,
  shadowColor,
  shadowOffset,
  shadowOpacity,
  shadowRadius,
  elevation,
}: {
  boxShadow: string;
  shadowColor: string;
  shadowOffset: { width: number; height: number };
  shadowOpacity: number;
  shadowRadius: number;
  elevation: number;
}) {
  if (Platform.OS === 'web') {
    return { boxShadow };
  }

  return {
    shadowColor,
    shadowOffset,
    shadowOpacity,
    shadowRadius,
    elevation,
  };
}

export const shadows = {
  card: createShadow({
    boxShadow: '0px 8px 18px rgba(15, 23, 42, 0.06)',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 18,
    elevation: 4,
  }),
  soft: createShadow({
    boxShadow: '0px 4px 12px rgba(15, 23, 42, 0.05)',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  }),
  float: createShadow({
    boxShadow: '0px 14px 28px rgba(15, 23, 42, 0.12)',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.12,
    shadowRadius: 28,
    elevation: 7,
  }),
  fab: createShadow({
    boxShadow: '0px 12px 22px rgba(15, 23, 42, 0.16)',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 22,
    elevation: 8,
  }),
  primary: createShadow({
    boxShadow: '0px 10px 18px rgba(15, 23, 42, 0.12)',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 18,
    elevation: 5,
  }),
};
