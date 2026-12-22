import { PropsWithChildren, type ReactElement, useCallback, useEffect, useRef } from 'react';
import {
  Keyboard,
  type KeyboardEvent,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type RefreshControlProps,
  StyleProp,
  StyleSheet,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';
import { colors, layout as layoutTokens } from '../theme/tokens';
import { useResponsiveLayout } from '../theme/responsive';

type ScreenScrollViewProps = PropsWithChildren<{
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  keyboardVerticalOffset?: number;
  refreshControl?: ReactElement<RefreshControlProps>;
}>;

export function ScreenScrollView({
  children,
  contentContainerStyle,
  style,
  keyboardVerticalOffset = 0,
  refreshControl,
}: ScreenScrollViewProps) {
  const layout = useResponsiveLayout();
  const scrollViewRef = useRef<ScrollView>(null);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keyboardTopRef = useRef(layout.height);
  const scrollYRef = useRef(0);

  const clearScheduledScrolls = useCallback(() => {
    if (scrollTimeoutRef.current) {
      clearTimeout(scrollTimeoutRef.current);
      scrollTimeoutRef.current = null;
    }
  }, []);

  const scrollToFocusedInput = useCallback(() => {
    requestAnimationFrame(() => {
      const focusedInput = TextInput.State.currentlyFocusedInput();

      if (!focusedInput) {
        return;
      }

      focusedInput.measureInWindow((_x, y, _width, height) => {
        const inputBottom = y + height;
        const visibleBottom = keyboardTopRef.current - 28;
        const overlap = inputBottom - visibleBottom;

        if (overlap <= 0) {
          return;
        }

        scrollViewRef.current?.scrollTo({
          y: scrollYRef.current + overlap,
          animated: true,
        });
      });
    });
  }, []);

  const scheduleScrollToFocusedInput = useCallback((event?: KeyboardEvent) => {
    if (event?.endCoordinates?.screenY) {
      keyboardTopRef.current = event.endCoordinates.screenY;
    }

    clearScheduledScrolls();
    scrollTimeoutRef.current = setTimeout(() => {
      scrollTimeoutRef.current = null;
      scrollToFocusedInput();
    }, 180);
  }, [clearScheduledScrolls, scrollToFocusedInput]);

  useEffect(() => {
    const keyboardDidShow = Keyboard.addListener('keyboardDidShow', scheduleScrollToFocusedInput);
    const keyboardDidHide = Keyboard.addListener('keyboardDidHide', () => {
      keyboardTopRef.current = layout.height;
      clearScheduledScrolls();
    });

    return () => {
      keyboardDidShow.remove();
      keyboardDidHide.remove();
      clearScheduledScrolls();
    };
  }, [clearScheduledScrolls, layout.height, scheduleScrollToFocusedInput]);

  return (
    <View style={[styles.safe, style]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? undefined : 'height'}
        keyboardVerticalOffset={keyboardVerticalOffset}
      >
        <ScrollView
          ref={scrollViewRef}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          contentContainerStyle={[
            styles.content,
            {
              padding: layout.screenPadding,
              paddingBottom: layout.bottomInset + layoutTokens.screenBottomPadding,
            },
            contentContainerStyle,
          ]}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshControl}
          contentInsetAdjustmentBehavior="automatic"
          onScroll={(event) => {
            scrollYRef.current = event.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: { flexGrow: 1 },
});
