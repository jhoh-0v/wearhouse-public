import { Ionicons } from '@expo/vector-icons';
import { PropsWithChildren, useEffect } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { colors, fontStyles, layout, pressedState, radius, shadows, spacing } from '../theme/tokens';
import { useResponsiveLayout } from '../theme/responsive';
import { useFeedbackToast, type FeedbackToastTone } from '../state/feedback-toast-context';

type CardTone = 'default' | 'inverted' | 'soft';

type SurfaceCardProps = PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  tone?: CardTone;
  padding?: number;
}>;

const toneStyles: Record<CardTone, ViewStyle> = {
  default: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
  },
  inverted: {
    backgroundColor: colors.text,
    borderColor: 'transparent',
  },
  soft: {
    backgroundColor: colors.primarySoft,
    borderColor: 'transparent',
  },
};

export function getPressedStyle(pressed: boolean, disabled = false) {
  if (!pressed || disabled) {
    return null;
  }

  return styles.pressedFeedback;
}

export function SurfaceCard({
  children,
  style,
  tone = 'default',
  padding = spacing.xl,
}: SurfaceCardProps) {
  return (
    <View
      style={[
        styles.surfaceCard,
        toneStyles[tone],
        { padding },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionHeaderCopy}>
        <Text style={styles.sectionTitle} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSubtitle} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {action ? <View style={styles.sectionAction}>{action}</View> : null}
    </View>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  action,
  eyebrow,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  eyebrow?: string;
}) {
  return (
    <View style={styles.screenHeader}>
      <View style={styles.screenHeaderCopy}>
        {eyebrow ? <Text style={styles.screenEyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.screenTitle} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={styles.screenSubtitle} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {action ? <View style={styles.screenHeaderAction}>{action}</View> : null}
    </View>
  );
}

export function InfoBanner({
  title,
  body,
  tone = 'soft',
}: {
  title: string;
  body: string;
  tone?: 'soft' | 'error';
}) {
  const toneStyle = tone === 'error' ? styles.errorBanner : styles.softBanner;
  const titleStyle = tone === 'error' ? styles.errorBannerTitle : styles.softBannerTitle;
  const bodyStyle = tone === 'error' ? styles.errorBannerText : styles.softBannerText;
  const { showToast } = useFeedbackToast();

  useEffect(() => {
    showToast({
      title,
      body,
      tone: tone === 'error' ? 'error' : inferFeedbackToastTone(title, body),
    });
  }, [body, showToast, title, tone]);

  return (
    <View style={[styles.banner, toneStyle]}>
      <Text style={titleStyle}>{title}</Text>
      <Text style={bodyStyle}>{body}</Text>
    </View>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  const { showToast } = useFeedbackToast();

  useEffect(() => {
    showToast({
      title: '다시 확인해 주세요',
      body: message,
      tone: 'error',
    });
  }, [message, showToast]);

  return (
    <View style={[styles.banner, styles.errorBanner, styles.inlineBanner]}>
      <Ionicons name="alert-circle-outline" size={17} color={colors.danger} />
      <Text style={styles.errorBannerInlineText}>{message}</Text>
    </View>
  );
}

function inferFeedbackToastTone(title: string, body: string): FeedbackToastTone {
  const text = `${title} ${body}`;
  if (/완료|성공|저장|추가|올렸|충전|결제|사진/.test(text)) {
    return 'success';
  }

  return 'info';
}

type ActionButtonProps = Omit<PressableProps, 'style'> & {
  title: string;
  loading?: boolean;
  variant?: 'primary' | 'secondary' | 'ghost' | 'ghostOnDark' | 'light' | 'danger';
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  style?: StyleProp<ViewStyle>;
};

const variantStyles: Record<NonNullable<ActionButtonProps['variant']>, ViewStyle> = {
  primary: {
    backgroundColor: colors.text,
  },
  secondary: {
    backgroundColor: colors.primarySoft,
  },
  ghost: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.line,
  },
  ghostOnDark: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.68)',
  },
  light: {
    backgroundColor: '#fff',
  },
  danger: {
    backgroundColor: colors.danger,
  },
};

const variantTextStyles: Record<NonNullable<ActionButtonProps['variant']>, TextStyle> = {
  primary: {
    color: '#fff',
  },
  secondary: {
    color: colors.text,
  },
  ghost: {
    color: colors.text,
  },
  ghostOnDark: {
    color: '#fff',
  },
  light: {
    color: colors.text,
  },
  danger: {
    color: '#fff',
  },
};

export function ActionButton({
  title,
  loading,
  variant = 'primary',
  icon,
  iconColor,
  disabled,
  style,
  ...props
}: ActionButtonProps) {
  const flattenedStyle = StyleSheet.flatten(style);

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.actionButton,
        variantStyles[variant],
        flattenedStyle,
        getPressedStyle(pressed, disabled || loading),
        disabled && styles.buttonDisabled,
      ]}
      {...props}
    >
      {loading ? (
        <ActivityIndicator
          color={variant === 'primary' || variant === 'danger' || variant === 'ghostOnDark' ? '#fff' : colors.text}
        />
      ) : (
        <>
          {icon ? (
            <Ionicons
              name={icon}
              size={18}
              color={iconColor ?? variantTextStyles[variant].color}
            />
          ) : null}
          <Text style={[styles.actionButtonText, variantTextStyles[variant]]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  size = layout.iconButtonSize,
  iconSize = 20,
  tone = 'surface',
  disabled,
  style,
  ...props
}: Omit<PressableProps, 'style'> & {
  icon: keyof typeof Ionicons.glyphMap;
  size?: number;
  iconSize?: number;
  tone?: 'surface' | 'soft' | 'dark';
  style?: StyleProp<ViewStyle>;
}) {
  const toneStyle =
    tone === 'dark' ? styles.iconButtonDark : tone === 'soft' ? styles.iconButtonSoft : styles.iconButtonSurface;
  const iconColor = tone === 'dark' ? '#fff' : colors.text;

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      style={({ pressed }) => [
        styles.iconButton,
        toneStyle,
        { width: size, height: size, borderRadius: size / 2 },
        style,
        getPressedStyle(pressed, Boolean(disabled)),
        disabled && styles.buttonDisabled,
      ]}
      {...props}
    >
      <Ionicons name={icon} size={iconSize} color={iconColor} />
    </Pressable>
  );
}

export function BackButton({
  style,
  accessibilityLabel = '이전 화면으로 돌아가기',
  ...props
}: Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <IconButton
      icon="chevron-back"
      size={layout.iconButtonSize + 4}
      iconSize={20}
      accessibilityLabel={accessibilityLabel}
      style={[styles.backButton, style]}
      {...props}
    />
  );
}

export function SearchField({
  value,
  onChangeText,
  placeholder,
  icon = 'search-outline',
  accessibilityLabel,
  clearAccessibilityLabel,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  icon?: keyof typeof Ionicons.glyphMap;
  accessibilityLabel?: string;
  clearAccessibilityLabel?: string;
}) {
  const hasValue = value.trim().length > 0;

  return (
    <View style={styles.searchFieldWrap}>
      <Ionicons name={icon} size={18} color={colors.muted} />
      <TextInput
        style={styles.searchFieldInput}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        accessibilityLabel={accessibilityLabel ?? placeholder}
      />
      {hasValue ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={clearAccessibilityLabel ?? '검색어 지우기'}
          hitSlop={8}
          style={({ pressed }) => [styles.searchFieldClearButton, getPressedStyle(pressed)]}
          onPress={() => onChangeText('')}
        >
          <Ionicons name="close" size={14} color={colors.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function FilterChip({
  label,
  active = false,
  onPress,
  style,
}: {
  label: string;
  active?: boolean;
  onPress?: PressableProps['onPress'];
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={active ? { selected: true } : undefined}
      style={({ pressed }) => [
        styles.filterChip,
        active && styles.filterChipActive,
        style,
        getPressedStyle(pressed),
      ]}
      onPress={onPress}
    >
      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{label}</Text>
    </Pressable>
  );
}

export function SkeletonBlock({
  width = '100%',
  height,
  radius: blockRadius = radius.sm,
  style,
}: {
  width?: ViewStyle['width'];
  height: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        styles.skeletonBlock,
        {
          width,
          height,
          borderRadius: blockRadius,
        },
        style,
      ]}
    />
  );
}

export function GridSkeleton({
  count = 9,
  columns = 3,
  itemWidth,
  imageRatio = 1.28,
  dense = false,
}: {
  count?: number;
  columns?: number;
  itemWidth: number;
  imageRatio?: number;
  dense?: boolean;
}) {
  const gap = dense ? 2 : spacing.sm;

  return (
    <View style={[styles.skeletonGrid, { gap }]}>
      {Array.from({ length: count }).map((_, index) => (
        <View key={index} style={[dense ? styles.skeletonGridDenseItem : styles.skeletonGridItem, { width: itemWidth }]}>
          <SkeletonBlock height={itemWidth * imageRatio} radius={dense ? radius.sm : radius.md} />
          {!dense ? (
            <>
              <SkeletonBlock width="88%" height={12} radius={6} style={styles.skeletonPrimaryLine} />
              <SkeletonBlock width={columns === 3 ? '58%' : '46%'} height={11} radius={6} style={styles.skeletonSecondaryLine} />
            </>
          ) : null}
        </View>
      ))}
    </View>
  );
}

export function ImageFallback({
  label = '사진을 준비 중이에요',
  icon = 'image-outline',
  tone = 'default',
  style,
}: {
  label?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  tone?: 'default' | 'closet' | 'outfit' | 'market' | 'post';
  style?: StyleProp<ViewStyle>;
}) {
  const toneStyle =
    tone === 'closet'
      ? styles.imageFallbackCloset
      : tone === 'outfit'
        ? styles.imageFallbackOutfit
        : tone === 'market'
          ? styles.imageFallbackMarket
          : tone === 'post'
            ? styles.imageFallbackPost
            : null;

  return (
    <View style={[styles.imageFallback, toneStyle, style]}>
      <Ionicons name={icon} size={24} color={colors.textSoft} />
      {label ? <Text style={styles.imageFallbackText}>{label}</Text> : null}
    </View>
  );
}

export function FloatingActionButton({
  icon = 'add',
  label,
  style,
  disabled,
  ...props
}: Omit<PressableProps, 'style'> & {
  icon?: keyof typeof Ionicons.glyphMap;
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      style={({ pressed }) => [
        styles.floatingActionButton,
        label && styles.floatingActionButtonWithLabel,
        style,
        getPressedStyle(pressed, Boolean(disabled)),
        disabled && styles.buttonDisabled,
      ]}
      {...props}
    >
      <Ionicons name={icon} size={22} color="#fff" />
      {label ? <Text style={styles.floatingActionButtonText}>{label}</Text> : null}
    </Pressable>
  );
}

export function EmptyState({
  title,
  subtitle,
  icon = 'information-circle-outline',
  compact = false,
  actionLabel,
  onAction,
}: {
  title: string;
  subtitle: string;
  icon?: keyof typeof Ionicons.glyphMap;
  compact?: boolean;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <SurfaceCard style={[styles.emptyStateCard, compact && styles.emptyStateCardCompact]}>
      <View style={styles.emptyStateIconWrap}>
        <Ionicons name={icon} size={24} color={colors.text} />
      </View>
      <Text style={styles.emptyStateTitle} numberOfLines={2}>{title}</Text>
      <Text style={styles.emptyStateText} numberOfLines={3}>{subtitle}</Text>
      {actionLabel && onAction ? (
        <ActionButton
          title={actionLabel}
          variant="primary"
          style={styles.emptyStateAction}
          onPress={onAction}
        />
      ) : null}
    </SurfaceCard>
  );
}

export function StatusPill({
  label,
  tone = 'default',
}: {
  label: string;
  tone?: 'default' | 'success' | 'warning' | 'danger';
}) {
  const toneStyle =
    tone === 'success'
      ? styles.successPill
      : tone === 'warning'
        ? styles.warningPill
        : tone === 'danger'
          ? styles.dangerPill
          : styles.defaultPill;

  return (
    <View style={[styles.statusPill, toneStyle]}>
      <Text style={styles.statusPillText}>{label}</Text>
    </View>
  );
}

export function BottomActionBar({
  children,
  style,
}: PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
}>) {
  const responsiveLayout = useResponsiveLayout();

  return (
    <KeyboardAvoidingView
      pointerEvents="box-none"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.bottomActionBarWrap, style]}
    >
      <View style={[styles.bottomActionBar, { paddingBottom: Math.max(responsiveLayout.bottomInset, spacing.md) }]}>
        {children}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  surfaceCard: {
    borderRadius: layout.cardRadius,
    borderWidth: layout.cardBorderWidth,
    ...shadows.card,
  },
  pressedFeedback: {
    opacity: pressedState.opacity,
    transform: [{ scale: pressedState.scale }],
  },
  sectionHeader: {
    marginBottom: spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: spacing.md,
  },
  sectionHeaderCopy: {
    flex: 1,
  },
  sectionTitle: {
    ...fontStyles.bold,
    fontSize: 18,
    color: colors.text,
  },
  sectionSubtitle: {
    ...fontStyles.regular,
    marginTop: 4,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  sectionAction: {
    alignItems: 'flex-end',
  },
  screenHeader: {
    minHeight: layout.screenHeaderMinHeight,
    marginBottom: spacing.lg,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  screenHeaderCopy: { flex: 1, minWidth: 0 },
  screenEyebrow: {
    ...fontStyles.bold,
    marginBottom: 5,
    fontSize: 11,
    lineHeight: 14,
    color: colors.accent,
  },
  screenTitle: {
    ...fontStyles.bold,
    fontSize: 25,
    lineHeight: 31,
    color: colors.text,
  },
  screenSubtitle: {
    ...fontStyles.regular,
    marginTop: 5,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  screenHeaderAction: {
    alignItems: 'flex-end',
  },
  banner: {
    padding: spacing.lg,
    borderRadius: layout.cardRadius,
    marginBottom: spacing.lg,
  },
  softBanner: {
    backgroundColor: colors.primarySoft,
  },
  errorBanner: {
    backgroundColor: '#fdecec',
  },
  softBannerTitle: {
    ...fontStyles.bold,
    fontSize: 13,
    color: colors.text,
  },
  softBannerText: {
    ...fontStyles.regular,
    marginTop: 6,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  errorBannerTitle: {
    ...fontStyles.bold,
    fontSize: 13,
    color: colors.danger,
  },
  errorBannerText: {
    ...fontStyles.regular,
    marginTop: 6,
    fontSize: 12,
    lineHeight: 18,
    color: colors.danger,
  },
  inlineBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  errorBannerInlineText: {
    ...fontStyles.regular,
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: colors.danger,
  },
  actionButton: {
    minHeight: layout.touchTarget,
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  actionButtonText: {
    ...fontStyles.bold,
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 18,
    textAlign: 'center',
  },
  buttonPressed: {
    opacity: 0.85,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  searchFieldWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 14,
    minHeight: layout.inputHeight + 2,
  },
  searchFieldInput: {
    ...fontStyles.regular,
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    color: colors.text,
  },
  searchFieldClearButton: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
  filterChip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    minHeight: layout.compactControlHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  filterChipText: {
    ...fontStyles.bold,
    fontSize: 12,
    color: colors.text,
  },
  filterChipTextActive: {
    color: '#fff',
  },
  iconButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonSurface: {
    backgroundColor: colors.surface,
  },
  iconButtonSoft: {
    backgroundColor: colors.primarySoft,
  },
  iconButtonDark: {
    backgroundColor: colors.text,
  },
  backButton: {
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.soft,
  },
  skeletonBlock: {
    backgroundColor: colors.surfaceMuted,
  },
  skeletonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
  },
  skeletonPrimaryLine: {
    marginTop: spacing.sm,
  },
  skeletonGridItem: {},
  skeletonGridDenseItem: {
    overflow: 'hidden',
  },
  skeletonSecondaryLine: {
    marginTop: spacing.xs,
    backgroundColor: colors.primarySoft,
  },
  imageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceSoft,
  },
  imageFallbackCloset: {
    backgroundColor: '#f7f8fb',
  },
  imageFallbackOutfit: {
    backgroundColor: '#eef1f5',
  },
  imageFallbackMarket: {
    backgroundColor: '#f8fafc',
  },
  imageFallbackPost: {
    backgroundColor: '#f3f5f7',
  },
  imageFallbackText: {
    ...fontStyles.bold,
    fontSize: 11,
    lineHeight: 15,
    color: colors.textSoft,
  },
  floatingActionButton: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.lg,
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.fab,
  },
  floatingActionButtonWithLabel: {
    width: 'auto',
    minWidth: 54,
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
  },
  floatingActionButtonText: {
    ...fontStyles.bold,
    fontSize: 13,
    lineHeight: 17,
    color: '#fff',
  },
  emptyStateCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 34,
    paddingHorizontal: spacing.xl,
    gap: 0,
    minHeight: 190,
  },
  emptyStateCardCompact: {
    paddingVertical: spacing.xl,
  },
  emptyStateIconWrap: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  emptyStateTitle: {
    ...fontStyles.bold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
    textAlign: 'center',
  },
  emptyStateText: {
    ...fontStyles.regular,
    marginTop: 6,
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
    textAlign: 'center',
  },
  emptyStateAction: {
    marginTop: spacing.lg,
    minWidth: 152,
  },
  statusPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  defaultPill: {
    backgroundColor: colors.primarySoft,
  },
  successPill: {
    backgroundColor: '#e9f8ee',
  },
  warningPill: {
    backgroundColor: '#fff5dd',
  },
  dangerPill: {
    backgroundColor: '#fdecec',
  },
  statusPillText: {
    ...fontStyles.bold,
    fontSize: 12,
    color: colors.text,
    lineHeight: 16,
  },
  bottomActionBarWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  bottomActionBar: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: 'rgba(255,255,255,0.96)',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: spacing.sm,
    ...shadows.float,
  },
});
