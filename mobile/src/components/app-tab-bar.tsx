import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { CommonActions } from '@react-navigation/native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontStyles, radius } from '../theme/tokens';

const TAB_ICON_BY_ROUTE = {
  home: 'home-outline',
  closet: 'shirt-outline',
  outfits: 'albums-outline',
  community: 'people-outline',
  marketplace: 'bag-handle-outline',
  profile: 'person-outline',
} as const;

const TAB_LABEL_BY_ROUTE = {
  home: '홈',
  closet: '옷장',
  outfits: '코디',
  community: '커뮤니티',
  marketplace: '마켓',
  profile: '프로필',
} as const;

export const APP_TAB_BAR_BASE_HEIGHT = 64;

type AppTabBarProps = BottomTabBarProps & {
  bottomInset: number;
};

export function AppTabBar({
  state,
  descriptors,
  navigation,
  bottomInset,
}: AppTabBarProps) {
  return (
    <View style={styles.shell}>
      <View
        accessibilityRole="tablist"
        style={[
          styles.bar,
          {
            minHeight: APP_TAB_BAR_BASE_HEIGHT + bottomInset,
            paddingBottom: Math.max(8, bottomInset),
          },
        ]}
      >
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const { options } = descriptors[route.key];
          const iconName =
            TAB_ICON_BY_ROUTE[route.name as keyof typeof TAB_ICON_BY_ROUTE] ?? 'ellipse-outline';
          const label =
            TAB_LABEL_BY_ROUTE[route.name as keyof typeof TAB_LABEL_BY_ROUTE] ?? route.name;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!focused && !event.defaultPrevented) {
              navigation.dispatch({
                ...CommonActions.navigate(route.name, route.params),
                target: state.key,
              });
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={focused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel}
              testID={options.tabBarButtonTestID}
              onPress={onPress}
              onLongPress={onLongPress}
              style={[styles.item, focused && styles.itemActive]}
            >
              <Ionicons
                name={iconName}
                size={22}
                color={focused ? colors.text : '#9ca3af'}
              />
              <Text style={[styles.label, focused && styles.labelActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    left: 0,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingTop: 6,
    paddingHorizontal: 6,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: 'rgba(255,255,255,0.96)',
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    marginHorizontal: 1,
    borderRadius: radius.md,
    paddingVertical: 5,
  },
  itemActive: {
    backgroundColor: colors.primarySoft,
  },
  label: {
    ...fontStyles.bold,
    fontSize: 11,
    lineHeight: 14,
    color: '#9ca3af',
  },
  labelActive: {
    color: colors.text,
  },
});
