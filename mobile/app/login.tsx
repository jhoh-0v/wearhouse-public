import { Link, Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput } from 'react-native';
import { ActionButton, InfoBanner, SurfaceCard } from '../src/components/ui';
import { ScreenScrollView } from '../src/components/screen';
import { getApiErrorMessage } from '../src/services/error-messages';
import { useSession } from '../src/state/session-context';
import { colors, fontStyles, radius, spacing } from '../src/theme/tokens';

export default function LoginScreen() {
  const router = useRouter();
  const { isAuthenticated, isHydrating, loginWithPassword } = useSession();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleLogin = async () => {
    if (!identifier.trim() || !password) {
      setError('아이디 또는 이메일과 비밀번호를 입력해 주세요.');
      return;
    }

    setPending(true);
    setError(null);

    try {
      await loginWithPassword(identifier.trim(), password);
      setPassword('');
      router.replace('/home');
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '로그인하지 못했어요.'));
    } finally {
      setPending(false);
    }
  };

  if (isHydrating) {
    return (
      <ScreenScrollView contentContainerStyle={styles.center}>
        <ActivityIndicator color={colors.text} />
      </ScreenScrollView>
    );
  }

  if (isAuthenticated) {
    return <Redirect href="/home" />;
  }

  return (
    <ScreenScrollView contentContainerStyle={styles.container}>
      <SurfaceCard tone="inverted" style={styles.heroCard}>
        <Text style={styles.eyebrow}>WEARHOUSE</Text>
        <Text style={styles.title}>WearHouse에 로그인</Text>
        <Text style={styles.heroText}>옷장과 마켓을 바로 연결해요.</Text>
      </SurfaceCard>

      <SurfaceCard style={styles.formCard}>
        <Text style={styles.label}>아이디 또는 이메일</Text>
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="default"
          placeholder="아이디 또는 이메일"
          placeholderTextColor={colors.muted}
          value={identifier}
          onChangeText={setIdentifier}
        />

        <Text style={styles.label}>비밀번호</Text>
        <TextInput
          style={styles.input}
          secureTextEntry
          placeholder="비밀번호"
          placeholderTextColor={colors.muted}
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={() => void handleLogin()}
        />

        {error ? <InfoBanner title="로그인 실패" body={error} tone="error" /> : null}

        <ActionButton title="로그인" loading={pending} onPress={() => void handleLogin()} />

        <Link href="/signup" asChild>
          <ActionButton title="가입하기" variant="secondary" style={styles.secondaryButton} />
        </Link>
      </SurfaceCard>
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  center: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  heroCard: {
    marginBottom: spacing.md,
  },
  eyebrow: {
    fontSize: 11,
    ...fontStyles.bold,
    letterSpacing: 1.4,
    color: 'rgba(255,255,255,0.72)',
  },
  title: {
    marginTop: 10,
    fontSize: 26,
    lineHeight: 32,
    ...fontStyles.bold,
    color: '#fff',
  },
  heroText: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.8)',
  },
  formCard: {
    paddingVertical: spacing.xl,
  },
  label: {
    marginBottom: 8,
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.textSoft,
  },
  input: {
    minHeight: 52,
    marginBottom: spacing.md,
    paddingHorizontal: 16,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.line,
    color: colors.text,
    fontSize: 15,
  },
  secondaryButton: {
    marginTop: 12,
  },
});
