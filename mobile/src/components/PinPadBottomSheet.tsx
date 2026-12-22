import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, fontStyles, radius } from '../theme/tokens';

const PIN_LENGTH = 6;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'blank', '0', 'delete'];

type PinPadBottomSheetProps = {
  visible: boolean;
  title: string;
  subtitle: string;
  value: string;
  loading?: boolean;
  errorText?: string | null;
  helperText?: string;
  supportingContent?: ReactNode;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  onClose: () => void;
};

export function PinPadBottomSheet({
  visible,
  title,
  subtitle,
  value,
  loading = false,
  errorText,
  helperText = 'PIN을 입력해 주세요.',
  supportingContent,
  onChange,
  onSubmit,
  onClose,
}: PinPadBottomSheetProps) {
  const translateY = useRef(new Animated.Value(600)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetScale = useRef(new Animated.Value(0.98)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(translateY, {
        toValue: visible ? 0 : 600,
        damping: 28,
        stiffness: 230,
        mass: 0.9,
        useNativeDriver: true,
      }),
      Animated.spring(sheetScale, {
        toValue: visible ? 1 : 0.98,
        damping: 24,
        stiffness: 220,
        mass: 0.8,
        useNativeDriver: true,
      }),
      Animated.timing(backdropOpacity, {
        toValue: visible ? 1 : 0,
        duration: visible ? 280 : 200,
        useNativeDriver: true,
      }),
    ]).start();
  }, [backdropOpacity, sheetScale, translateY, visible]);

  useLayoutEffect(() => {
    if (Platform.OS !== 'web') {
      LayoutAnimation.configureNext(
        LayoutAnimation.create(
          200,
          LayoutAnimation.Types.easeInEaseOut,
          LayoutAnimation.Properties.opacity
        )
      );
    }
  }, [errorText, loading, value.length]);

  const emitHaptic = () => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync();
    }
  };

  const handleDigit = (digit: string) => {
    if (loading || value.length >= PIN_LENGTH) {
      return;
    }

    emitHaptic();
    const nextValue = `${value}${digit}`;
    onChange(nextValue);

    if (nextValue.length === PIN_LENGTH) {
      onSubmit(nextValue);
    }
  };

  const handleDelete = () => {
    if (loading || value.length === 0) {
      return;
    }

    emitHaptic();
    onChange(value.slice(0, -1));
  };

  const handleClose = () => {
    if (!loading) {
      onClose();
    }
  };

  return (
    <Modal transparent visible={visible} animationType="none" onRequestClose={handleClose}>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        </Animated.View>

        <Animated.View style={[styles.sheet, { transform: [{ translateY }, { scale: sheetScale }] }]}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <View style={styles.titleGroup}>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.subtitle}>{subtitle}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="닫기"
              style={styles.closeButton}
              onPress={handleClose}
              disabled={loading}
            >
              <Ionicons name="close" size={24} color={colors.text} />
            </Pressable>
          </View>

          {supportingContent ? <View style={styles.supportingContent}>{supportingContent}</View> : null}

          <View style={styles.pinDots} accessibilityLabel={`${value.length}자리 입력됨`}>
            {Array.from({ length: PIN_LENGTH }, (_, index) => {
              const filled = index < value.length;

              return <View key={index} style={[styles.dot, filled && styles.dotFilled]} />;
            })}
          </View>

          <View style={styles.statusArea}>
            {loading ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={colors.text} />
                <Text style={styles.loadingText}>확인 중</Text>
              </View>
            ) : errorText ? (
              <Text style={styles.errorText}>{errorText}</Text>
            ) : (
              <Text style={styles.helperText}>{helperText}</Text>
            )}
          </View>

          <View style={styles.keypad}>
            {KEYS.map((key, index) => {
              if (key === 'blank') {
                return <View key={`${key}-${index}`} style={styles.key} />;
              }

              if (key === 'delete') {
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityLabel="한 자리 지우기"
                    style={({ pressed }) => [
                      styles.key,
                      pressed && !loading ? styles.keyPressed : null,
                      loading ? styles.keyDisabled : null,
                    ]}
                    onPress={handleDelete}
                    disabled={loading}
                  >
                    <Ionicons name="backspace-outline" size={28} color={colors.text} />
                  </Pressable>
                );
              }

              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={`${key} 입력`}
                  style={({ pressed }) => [
                    styles.key,
                    pressed && !loading ? styles.keyPressed : null,
                    loading ? styles.keyDisabled : null,
                  ]}
                  onPress={() => handleDigit(key)}
                  disabled={loading}
                >
                  <Text style={styles.keyText}>{key}</Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.44)',
  },
  sheet: {
    width: '100%',
    borderTopLeftRadius: 40,
    borderTopRightRadius: 40,
    backgroundColor: colors.surface,
    paddingTop: 14,
    paddingHorizontal: 32,
    paddingBottom: Platform.OS === 'ios' ? 44 : 36,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: '#D0D0D0',
    marginBottom: 32,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 16,
    marginBottom: 36,
  },
  titleGroup: {
    flex: 1,
  },
  title: {
    fontSize: 38,
    lineHeight: 44,
    ...fontStyles.bold,
    color: colors.text,
  },
  subtitle: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    ...fontStyles.regular,
    color: colors.muted,
  },
  closeButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  pinDots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 18,
    marginBottom: 36,
  },
  supportingContent: {
    marginBottom: 28,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#E8E8E8',
  },
  dotFilled: {
    backgroundColor: colors.text,
  },
  statusArea: {
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 14,
    ...fontStyles.bold,
    color: colors.text,
  },
  helperText: {
    fontSize: 13,
    ...fontStyles.regular,
    color: colors.mutedSoft,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 20,
    ...fontStyles.bold,
    color: colors.danger,
    textAlign: 'center',
  },
  keypad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -8,
  },
  key: {
    width: '33.3333%',
    height: 88,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  keyPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  keyDisabled: {
    opacity: 0.5,
  },
  keyText: {
    fontSize: 38,
    lineHeight: 44,
    ...fontStyles.bold,
    color: colors.text,
  },
});
