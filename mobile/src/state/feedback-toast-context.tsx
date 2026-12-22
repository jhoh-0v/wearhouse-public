import { Ionicons } from '@expo/vector-icons';
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontStyles, radius, shadows, spacing } from '../theme/tokens';

export type FeedbackToastTone = 'info' | 'success' | 'error';

type FeedbackToastInput = {
  title?: string;
  body: string;
  tone?: FeedbackToastTone;
};

type FeedbackToastState = Required<FeedbackToastInput> & {
  id: number;
};

type FeedbackToastContextValue = {
  showToast: (input: FeedbackToastInput) => void;
  hideToast: () => void;
};

const FeedbackToastContext = createContext<FeedbackToastContextValue>({
  showToast: () => {},
  hideToast: () => {},
});

function getToastIcon(tone: FeedbackToastTone): keyof typeof Ionicons.glyphMap {
  if (tone === 'error') {
    return 'alert-circle-outline';
  }

  if (tone === 'success') {
    return 'checkmark-circle-outline';
  }

  return 'information-circle-outline';
}

function getToastToneStyle(tone: FeedbackToastTone) {
  if (tone === 'error') {
    return {
      container: styles.toastError,
      icon: colors.danger,
    };
  }

  if (tone === 'success') {
    return {
      container: styles.toastSuccess,
      icon: colors.success,
    };
  }

  return {
    container: styles.toastInfo,
    icon: colors.accent,
  };
}

export function FeedbackToastProvider({ children }: PropsWithChildren) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<FeedbackToastState | null>(null);
  const toastIdRef = useRef(0);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hideToast = useCallback(() => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }

    setToast(null);
  }, []);

  const showToast = useCallback((input: FeedbackToastInput) => {
    if (!input.body.trim()) {
      return;
    }

    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
    }

    const tone = input.tone ?? 'info';
    const id = toastIdRef.current + 1;
    toastIdRef.current = id;
    setToast({
      id,
      tone,
      title: input.title?.trim() || (tone === 'error' ? '다시 확인해 주세요' : '알림'),
      body: input.body.trim(),
    });

    dismissTimerRef.current = setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
      dismissTimerRef.current = null;
    }, tone === 'error' ? 4600 : 3200);
  }, []);

  const value = useMemo(() => ({ showToast, hideToast }), [hideToast, showToast]);
  const toneStyle = toast ? getToastToneStyle(toast.tone) : null;

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) {
        clearTimeout(dismissTimerRef.current);
      }
    };
  }, []);

  return (
    <FeedbackToastContext.Provider value={value}>
      {children}
      {toast && toneStyle ? (
        <View pointerEvents="box-none" style={[styles.overlay, { top: insets.top + 66 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="알림 닫기"
            style={[styles.toast, toneStyle.container]}
            onPress={hideToast}
          >
            <View style={styles.toastIconBox}>
              <Ionicons name={getToastIcon(toast.tone)} size={20} color={toneStyle.icon} />
            </View>
            <View style={styles.toastCopy}>
              <Text style={styles.toastTitle} numberOfLines={1}>{toast.title}</Text>
              <Text style={styles.toastBody} numberOfLines={2}>{toast.body}</Text>
            </View>
            <Ionicons name="close" size={16} color={colors.muted} />
          </Pressable>
        </View>
      ) : null}
    </FeedbackToastContext.Provider>
  );
}

export function useFeedbackToast() {
  return useContext(FeedbackToastContext);
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 1000,
    elevation: 1000,
    paddingHorizontal: spacing.lg,
  },
  toast: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...shadows.card,
  },
  toastInfo: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
  },
  toastSuccess: {
    backgroundColor: colors.surface,
    borderColor: 'rgba(16,185,129,0.28)',
  },
  toastError: {
    backgroundColor: '#fff',
    borderColor: 'rgba(239,68,68,0.32)',
  },
  toastIconBox: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastCopy: {
    flex: 1,
    minWidth: 0,
  },
  toastTitle: {
    ...fontStyles.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  toastBody: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
});
