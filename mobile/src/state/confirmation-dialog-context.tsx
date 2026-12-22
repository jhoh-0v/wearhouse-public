import { Ionicons } from '@expo/vector-icons';
import { createContext, PropsWithChildren, useCallback, useContext, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, fontStyles, layout, radius, shadows, spacing } from '../theme/tokens';
import { getPressedStyle } from '../components/ui';

export type ConfirmationActionTone = 'primary' | 'secondary' | 'danger';

export type ConfirmationDialogAction<TKey extends string = string> = {
  key: TKey;
  label: string;
  tone?: ConfirmationActionTone;
  cancel?: boolean;
  loading?: boolean;
  disabled?: boolean;
};

export type ConfirmationDialogInput<TKey extends string = string> = {
  title: string;
  body: string;
  icon?: keyof typeof Ionicons.glyphMap;
  tone?: 'default' | 'danger' | 'warning';
  actions: ConfirmationDialogAction<TKey>[];
  cancelKey?: TKey;
  dismissOnBackdrop?: boolean;
};

type ConfirmationDialogState = ConfirmationDialogInput & {
  resolve: (key: string | null) => void;
};

type ConfirmationDialogContextValue = {
  showDialog: <TKey extends string>(input: ConfirmationDialogInput<TKey>) => Promise<TKey | null>;
  showConfirmation: (input: {
    title: string;
    body: string;
    confirmLabel: string;
    cancelLabel?: string;
    destructive?: boolean;
    icon?: keyof typeof Ionicons.glyphMap;
  }) => Promise<boolean>;
};

const ConfirmationDialogContext = createContext<ConfirmationDialogContextValue>({
  showDialog: async () => null,
  showConfirmation: async () => false,
});

function getDialogIcon(tone: ConfirmationDialogState['tone'], icon?: keyof typeof Ionicons.glyphMap) {
  if (icon) {
    return icon;
  }

  if (tone === 'danger') {
    return 'alert-circle-outline';
  }

  if (tone === 'warning') {
    return 'information-circle-outline';
  }

  return 'help-circle-outline';
}

function getDialogToneStyle(tone: ConfirmationDialogState['tone']) {
  if (tone === 'danger') {
    return {
      iconWrap: styles.iconWrapDanger,
      iconColor: colors.danger,
    };
  }

  if (tone === 'warning') {
    return {
      iconWrap: styles.iconWrapWarning,
      iconColor: colors.accent,
    };
  }

  return {
    iconWrap: styles.iconWrapDefault,
    iconColor: colors.text,
  };
}

function getButtonStyle(tone: ConfirmationActionTone | undefined): StyleProp<ViewStyle> {
  if (tone === 'danger') {
    return styles.actionDanger;
  }

  if (tone === 'primary') {
    return styles.actionPrimary;
  }

  return styles.actionSecondary;
}

function getButtonTextStyle(tone: ConfirmationActionTone | undefined) {
  if (tone === 'danger' || tone === 'primary') {
    return styles.actionTextOnDark;
  }

  return styles.actionTextSecondary;
}

export function ConfirmationDialogProvider({ children }: PropsWithChildren) {
  const [dialog, setDialog] = useState<ConfirmationDialogState | null>(null);
  const activeResolveRef = useRef<((key: string | null) => void) | null>(null);

  const closeDialog = useCallback((key: string | null) => {
    const resolve = activeResolveRef.current;
    activeResolveRef.current = null;
    setDialog(null);
    resolve?.(key);
  }, []);

  const showDialog = useCallback(<TKey extends string,>(input: ConfirmationDialogInput<TKey>) => {
    if (activeResolveRef.current) {
      activeResolveRef.current(input.cancelKey ?? null);
    }

    return new Promise<TKey | null>((resolve) => {
      activeResolveRef.current = resolve as (key: string | null) => void;
      setDialog({
        ...input,
        tone: input.tone ?? 'default',
        dismissOnBackdrop: input.dismissOnBackdrop ?? input.tone !== 'danger',
        resolve: (key) => resolve(key as TKey | null),
      });
    });
  }, []);

  const showConfirmation = useCallback(
    async ({
      title,
      body,
      confirmLabel,
      cancelLabel = '취소',
      destructive = false,
      icon,
    }: {
      title: string;
      body: string;
      confirmLabel: string;
      cancelLabel?: string;
      destructive?: boolean;
      icon?: keyof typeof Ionicons.glyphMap;
    }) => {
      const result = await showDialog<'cancel' | 'confirm'>({
        title,
        body,
        icon,
        tone: destructive ? 'danger' : 'default',
        cancelKey: 'cancel',
        dismissOnBackdrop: !destructive,
        actions: [
          { key: 'cancel', label: cancelLabel, tone: 'secondary', cancel: true },
          { key: 'confirm', label: confirmLabel, tone: destructive ? 'danger' : 'primary' },
        ],
      });

      return result === 'confirm';
    },
    [showDialog]
  );

  const value = useMemo(() => ({ showDialog, showConfirmation }), [showDialog, showConfirmation]);
  const toneStyle = dialog ? getDialogToneStyle(dialog.tone) : null;
  const cancelKey = dialog?.cancelKey ?? dialog?.actions.find((action) => action.cancel)?.key ?? null;

  const handleCancel = () => closeDialog(cancelKey);
  const handleBackdropPress = () => {
    if (dialog?.dismissOnBackdrop) {
      handleCancel();
    }
  };

  return (
    <ConfirmationDialogContext.Provider value={value}>
      {children}
      {dialog && toneStyle ? (
        <Modal transparent visible animationType="fade" onRequestClose={handleCancel}>
          <View style={styles.overlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={handleBackdropPress} />
            <View style={styles.dialog}>
              <View style={[styles.iconWrap, toneStyle.iconWrap]}>
                <Ionicons name={getDialogIcon(dialog.tone, dialog.icon)} size={24} color={toneStyle.iconColor} />
              </View>
              <Text style={styles.title}>{dialog.title}</Text>
              <Text style={styles.body}>{dialog.body}</Text>
              <View style={[styles.actions, dialog.actions.length > 2 && styles.actionsStacked]}>
                {dialog.actions.map((action) => (
                  <Pressable
                    key={action.key}
                    accessibilityRole="button"
                    accessibilityLabel={action.label}
                    disabled={action.disabled || action.loading}
                    style={({ pressed }) => [
                      styles.action,
                      getButtonStyle(action.tone),
                      dialog.actions.length > 2 && styles.actionStacked,
                      getPressedStyle(pressed, action.disabled || action.loading),
                      (action.disabled || action.loading) && styles.actionDisabled,
                    ]}
                    onPress={() => closeDialog(action.key)}
                  >
                    {action.loading ? (
                      <ActivityIndicator
                        size="small"
                        color={action.tone === 'secondary' ? colors.text : '#fff'}
                      />
                    ) : (
                      <Text style={[styles.actionText, getButtonTextStyle(action.tone)]} numberOfLines={1}>
                        {action.label}
                      </Text>
                    )}
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </ConfirmationDialogContext.Provider>
  );
}

export function useConfirmationDialog() {
  return useContext(ConfirmationDialogContext);
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(17, 24, 39, 0.48)',
    padding: spacing.xl,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: spacing.xl,
    ...shadows.float,
  },
  iconWrap: {
    width: 46,
    height: 46,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  iconWrapDefault: {
    backgroundColor: colors.primarySoft,
  },
  iconWrapDanger: {
    backgroundColor: '#fdecec',
  },
  iconWrapWarning: {
    backgroundColor: colors.accentSoft,
  },
  title: {
    ...fontStyles.bold,
    fontSize: 19,
    lineHeight: 25,
    color: colors.text,
  },
  body: {
    ...fontStyles.regular,
    marginTop: spacing.sm,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xl,
  },
  actionsStacked: {
    flexDirection: 'column',
  },
  action: {
    flex: 1,
    minHeight: layout.touchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  actionStacked: {
    flex: 0,
  },
  actionPrimary: {
    backgroundColor: colors.text,
  },
  actionSecondary: {
    backgroundColor: colors.primarySoft,
  },
  actionDanger: {
    backgroundColor: colors.danger,
  },
  actionDisabled: {
    opacity: 0.58,
  },
  actionText: {
    ...fontStyles.bold,
    fontSize: 14,
    lineHeight: Platform.OS === 'android' ? 18 : 17,
  },
  actionTextOnDark: {
    color: '#fff',
  },
  actionTextSecondary: {
    color: colors.text,
  },
});
