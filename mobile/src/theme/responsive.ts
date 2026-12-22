import { Platform, useWindowDimensions, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type ResponsiveLayout = {
  width: number;
  height: number;
  bottomInset: number;
  isCompact: boolean;
  isRegular: boolean;
  isRoomy: boolean;
  screenPadding: number;
  cardPadding: number;
  gridGap: number;
  gridCardStyle: ViewStyle;
  imageHeight: number;
  heroTitleStyle: TextStyle;
  androidTextStyle: TextStyle;
};

export function useResponsiveLayout(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const isCompact = width <= 370;
  const isRegular = width > 370 && width < 400;
  const isRoomy = width >= 400;

  const screenPadding = isCompact ? 14 : isRegular ? 18 : 20;
  const cardPadding = isCompact ? 18 : 24;
  const gridGap = isCompact ? 10 : 14;

  return {
    width,
    height,
    bottomInset: insets.bottom,
    isCompact,
    isRegular,
    isRoomy,
    screenPadding,
    cardPadding,
    gridGap,
    gridCardStyle: {
      width: isCompact ? '100%' : '48%',
    },
    imageHeight: isCompact ? 198 : isRegular ? 214 : 224,
    heroTitleStyle: {
      fontSize: isCompact ? 23 : 26,
      lineHeight: isCompact ? 29 : 32,
    },
    androidTextStyle: Platform.OS === 'android' ? { includeFontPadding: false } : {},
  };
}

export function responsiveHeaderStyle(layout: ResponsiveLayout): ViewStyle {
  if (!layout.isCompact) {
    return {};
  }

  return {
    flexDirection: 'column',
    alignItems: 'stretch',
  };
}

export function responsiveHeaderActionsStyle(layout: ResponsiveLayout): ViewStyle {
  if (!layout.isCompact) {
    return {};
  }

  return {
    justifyContent: 'flex-start',
    alignSelf: 'stretch',
  };
}
