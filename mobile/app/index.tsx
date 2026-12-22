import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSession } from '../src/state/session-context';
import { colors } from '../src/theme/tokens';

export default function Index() {
  const { isAuthenticated, isHydrating } = useSession();

  if (isHydrating) {
    return (
      <View style={styles.safe}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  }

  return <Redirect href={isAuthenticated ? '/home' : '/login'} />;
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
});
