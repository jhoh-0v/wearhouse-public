import { Redirect, Tabs, usePathname, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import {
  PanGestureHandler,
  State,
  type PanGestureHandlerGestureEvent,
} from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTabBar, APP_TAB_BAR_BASE_HEIGHT } from '../../src/components/app-tab-bar';
import {
  getAuthenticatedUserDashboard,
  getChatRooms,
  getClothingItems,
  getMarketplaceItems,
  getOutfits,
  getPosts,
} from '../../src/services/api';
import { useSession } from '../../src/state/session-context';
import { colors } from '../../src/theme/tokens';

const SWIPE_TABS = [
  { name: 'home', href: '/home' },
  { name: 'closet', href: '/closet' },
  { name: 'outfits', href: '/outfits' },
  { name: 'community', href: '/community' },
  { name: 'marketplace', href: '/marketplace' },
] as const;

const SWIPE_DISTANCE_THRESHOLD = Platform.OS === 'ios' ? 76 : 86;
const SWIPE_VELOCITY_THRESHOLD = Platform.OS === 'ios' ? 520 : 620;

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();
  const { accessToken, isAuthenticated, isHydrating } = useSession();
  const prefetchedTokenRef = useRef<string | null>(null);
  const bottomInset = insets.bottom;
  const sceneBottomPadding = APP_TAB_BAR_BASE_HEIGHT + bottomInset;
  const activeSwipeTabIndex = SWIPE_TABS.findIndex((tab) => pathname === tab.href);

  useEffect(() => {
    if (!isAuthenticated || !accessToken) {
      prefetchedTokenRef.current = null;
      return;
    }

    if (prefetchedTokenRef.current === accessToken) {
      return;
    }

    prefetchedTokenRef.current = accessToken;
    void Promise.allSettled([
      getAuthenticatedUserDashboard(accessToken),
      getClothingItems(accessToken, { page: 1, page_size: 12 }),
      getOutfits(accessToken, { page: 1, page_size: 12 }),
      getPosts(accessToken, { page: 1, page_size: 20, status: 'active', sort: 'latest' }),
      getMarketplaceItems(accessToken, { page: 1, page_size: 20, status: 'active' }),
      getChatRooms(accessToken, { page: 1, page_size: 20 }),
    ]);
  }, [accessToken, isAuthenticated]);

  const handleTabSwipe = useCallback((event: PanGestureHandlerGestureEvent) => {
    if (event.nativeEvent.state !== State.END || activeSwipeTabIndex < 0) {
      return;
    }

    const { translationX, velocityX } = event.nativeEvent;
    const isIntentionalSwipe =
      Math.abs(translationX) >= SWIPE_DISTANCE_THRESHOLD ||
      Math.abs(velocityX) >= SWIPE_VELOCITY_THRESHOLD;

    if (!isIntentionalSwipe) {
      return;
    }

    const nextIndex = translationX < 0 ? activeSwipeTabIndex + 1 : activeSwipeTabIndex - 1;
    const nextTab = SWIPE_TABS[nextIndex];

    if (!nextTab) {
      return;
    }

    router.replace(nextTab.href as never);
  }, [activeSwipeTabIndex, router]);

  if (isHydrating) {
    return (
      <View style={styles.safe}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return <Redirect href="/login" />;
  }

  return (
    <PanGestureHandler
      activeOffsetX={[-64, 64]}
      failOffsetY={[-18, 18]}
      enableTrackpadTwoFingerGesture
      onHandlerStateChange={handleTabSwipe}
    >
      <View style={styles.swipeRoot}>
        <Tabs
          tabBar={(props) => <AppTabBar {...props} bottomInset={bottomInset} />}
          screenOptions={{
            headerShown: false,
            sceneStyle: {
              paddingBottom: sceneBottomPadding,
            },
          }}
        >
          <Tabs.Screen name="home" options={{ title: '홈' }} />
          <Tabs.Screen name="closet" options={{ title: '옷장' }} />
          <Tabs.Screen name="outfits" options={{ title: '코디' }} />
          <Tabs.Screen name="community" options={{ title: '커뮤니티' }} />
          <Tabs.Screen name="marketplace" options={{ title: '마켓' }} />
          <Tabs.Screen name="profile" options={{ title: '프로필' }} />
        </Tabs>
      </View>
    </PanGestureHandler>
  );
}

const styles = StyleSheet.create({
  swipeRoot: {
    flex: 1,
  },
  safe: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
});
