import { Stack, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppTopBar } from '../src/components/app-top-bar';
import { CommunityFeedProvider } from '../src/state/community-feed-context';
import { ConfirmationDialogProvider } from '../src/state/confirmation-dialog-context';
import { FeedbackToastProvider } from '../src/state/feedback-toast-context';
import { SessionProvider, useSession } from '../src/state/session-context';
import { colors } from '../src/theme/tokens';

const AUTH_ENTRY_PATHS = new Set(['/', '/login', '/signup']);

function SessionRouteGuard() {
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated, isHydrating } = useSession();

  useEffect(() => {
    if (isHydrating || isAuthenticated || AUTH_ENTRY_PATHS.has(pathname)) {
      return;
    }

    router.replace('/login');
  }, [isAuthenticated, isHydrating, pathname, router]);

  return null;
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.gestureRoot}>
      <SafeAreaProvider>
        <StatusBar style="light" backgroundColor={colors.text} />
        <SessionProvider>
          <SessionRouteGuard />
          <CommunityFeedProvider>
            <FeedbackToastProvider>
              <ConfirmationDialogProvider>
                <View style={styles.root}>
                  <AppTopBar />
                  <View style={styles.scene}>
                    <Stack screenOptions={{ headerShown: false }}>
                      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                      <Stack.Screen name="login" options={{ headerShown: false }} />
                      <Stack.Screen name="signup" options={{ headerShown: false }} />
                      <Stack.Screen name="closet-create" options={{ headerShown: false }} />
                      <Stack.Screen name="closet-upload" options={{ headerShown: false }} />
                      <Stack.Screen name="closet/[id]" options={{ headerShown: false }} />
                      <Stack.Screen name="outfit-create" options={{ headerShown: false }} />
                      <Stack.Screen name="post-create" options={{ headerShown: false }} />
                      <Stack.Screen name="post/[id]" options={{ headerShown: false }} />
                      <Stack.Screen name="community-library" options={{ headerShown: false }} />
                      <Stack.Screen name="media" options={{ headerShown: false }} />
                      <Stack.Screen name="marketplace-create" options={{ headerShown: false }} />
                      <Stack.Screen name="marketplace/[id]" options={{ headerShown: false }} />
                      <Stack.Screen name="chat/index" options={{ headerShown: false }} />
                      <Stack.Screen name="chat/[id]" options={{ headerShown: false }} />
                      <Stack.Screen name="recommend" options={{ headerShown: false }} />
                      <Stack.Screen name="recommendation-result" options={{ headerShown: false }} />
                      <Stack.Screen name="recommendation-history" options={{ headerShown: false }} />
                      <Stack.Screen name="payment-history" options={{ headerShown: false }} />
                      <Stack.Screen name="virtual-fitting" options={{ headerShown: false }} />
                      <Stack.Screen name="virtual-fitting-result" options={{ headerShown: false }} />
                    </Stack>
                  </View>
                </View>
              </ConfirmationDialogProvider>
            </FeedbackToastProvider>
          </CommunityFeedProvider>
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  gestureRoot: {
    flex: 1,
  },
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  scene: {
    flex: 1,
  },
});
