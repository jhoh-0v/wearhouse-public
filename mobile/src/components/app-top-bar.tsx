import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../state/session-context';
import { colors, fontStyles, spacing } from '../theme/tokens';

export const APP_TOP_BAR_CONTENT_HEIGHT = 58;

export function AppTopBar() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isAuthenticated } = useSession();

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top,
          minHeight: APP_TOP_BAR_CONTENT_HEIGHT + insets.top,
        },
      ]}
    >
      <View style={styles.content}>
        <View style={styles.brandBlock}>
          <Text style={styles.brand}>WearHouse</Text>
          {isAuthenticated ? <Text style={styles.subtitle}>오늘의 스타일</Text> : null}
        </View>

        {isAuthenticated ? (
          <View style={styles.actions}>
            <Pressable
              accessibilityLabel="채팅"
              accessibilityRole="button"
              style={({ pressed }) => [styles.iconButton, pressed && styles.iconButtonPressed]}
              onPress={() => router.push('/chat' as never)}
            >
              <Ionicons name="chatbubble-ellipses-outline" size={24} color="#fff" />
            </Pressable>
            <Pressable
              accessibilityLabel="프로필"
              accessibilityRole="button"
              style={({ pressed }) => [styles.iconButton, pressed && styles.iconButtonPressed]}
              onPress={() => router.push('/profile' as never)}
            >
              <Ionicons name="person-circle-outline" size={27} color="#fff" />
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: colors.text,
  },
  content: {
    height: APP_TOP_BAR_CONTENT_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
  },
  brandBlock: {
    flex: 1,
    minWidth: 0,
  },
  brand: {
    ...fontStyles.bold,
    color: '#fff',
    fontSize: 18,
    lineHeight: 24,
  },
  subtitle: {
    ...fontStyles.bold,
    marginTop: 1,
    color: 'rgba(255,255,255,0.62)',
    fontSize: 11,
    lineHeight: 14,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginRight: -spacing.xs,
  },
  iconButton: {
    width: 42,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.96 }],
  },
});
