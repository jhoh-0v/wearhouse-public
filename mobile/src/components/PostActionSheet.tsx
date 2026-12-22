import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, fontStyles, layout, radius, spacing } from '../theme/tokens';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type PostActionItem = {
  id: string;
  label: string;
  description?: string;
  icon: IconName;
  destructive?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

type PostActionSheetProps = {
  visible: boolean;
  title: string;
  subtitle?: string;
  actions: PostActionItem[];
  onClose: () => void;
};

export function PostActionSheet({
  visible,
  title,
  subtitle,
  actions,
  onClose,
}: PostActionSheetProps) {
  const [rendered, setRendered] = useState(visible);
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetProgress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setRendered(true);
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 180,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sheetProgress, {
          toValue: 1,
          duration: 220,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
      return;
    }

    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 140,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(sheetProgress, {
        toValue: 0,
        duration: 160,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setRendered(false);
      }
    });
  }, [backdropOpacity, sheetProgress, visible]);

  if (!rendered) {
    return null;
  }

  const sheetTranslateY = sheetProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [28, 0],
  });

  return (
    <Modal transparent visible={rendered} animationType="none" onRequestClose={onClose}>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheet,
            {
              opacity: sheetProgress,
              transform: [{ translateY: sheetTranslateY }],
            },
          ]}
        >
          <View style={styles.handle} />
          <ScrollView showsVerticalScrollIndicator={false}>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}

            <View style={styles.actionList}>
              {actions.map((action) => {
                const actionColor = action.destructive ? colors.danger : colors.text;

                return (
                  <Pressable
                    key={action.id}
                    style={({ pressed }) => [
                      styles.actionRow,
                      pressed && !action.disabled && styles.actionRowPressed,
                      action.disabled && styles.actionRowDisabled,
                    ]}
                    disabled={action.disabled}
                    onPress={() => {
                      onClose();
                      action.onPress();
                    }}
                  >
                    <View style={styles.actionIcon}>
                      <Ionicons name={action.icon} size={20} color={actionColor} />
                    </View>
                    <View style={styles.actionCopy}>
                      <Text style={[styles.actionLabel, action.destructive && styles.actionLabelDanger]}>
                        {action.label}
                      </Text>
                      {action.description ? (
                        <Text style={styles.actionDescription} numberOfLines={1}>{action.description}</Text>
                      ) : null}
                    </View>
                    <Ionicons name="chevron-forward" size={17} color={colors.textSoft} />
                  </Pressable>
                );
              })}
            </View>

            <Pressable style={styles.cancelButton} onPress={onClose}>
              <Text style={styles.cancelText}>취소</Text>
            </Pressable>
          </ScrollView>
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
    backgroundColor: 'rgba(15, 23, 42, 0.38)',
  },
  sheet: {
    maxHeight: '82%',
    borderTopLeftRadius: layout.bottomSheetRadius,
    borderTopRightRadius: layout.bottomSheetRadius,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
  },
  handle: {
    alignSelf: 'center',
    width: layout.bottomSheetHandleWidth,
    height: layout.bottomSheetHandleHeight,
    borderRadius: layout.bottomSheetHandleHeight / 2,
    backgroundColor: colors.line,
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  subtitle: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  actionList: {
    marginTop: spacing.lg,
    gap: 0,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
  },
  actionRow: {
    minHeight: 58,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  actionRowPressed: {
    opacity: 0.78,
  },
  actionRowDisabled: {
    opacity: 0.45,
  },
  actionIcon: {
    width: 28,
    alignItems: 'center',
  },
  actionCopy: {
    flex: 1,
    minWidth: 0,
  },
  actionLabel: {
    fontSize: 14,
    ...fontStyles.bold,
    color: colors.text,
  },
  actionDescription: {
    marginTop: 3,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  actionLabelDanger: {
    color: colors.danger,
  },
  cancelButton: {
    minHeight: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.text,
    marginTop: spacing.lg,
  },
  cancelText: {
    fontSize: 14,
    ...fontStyles.bold,
    color: '#fff',
  },
});
