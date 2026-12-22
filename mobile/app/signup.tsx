import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ActionButton, InfoBanner, SurfaceCard } from '../src/components/ui';
import { ScreenScrollView } from '../src/components/screen';
import { signup } from '../src/services/api';
import { getApiErrorMessage } from '../src/services/error-messages';
import { useSession } from '../src/state/session-context';
import { useResponsiveLayout } from '../src/theme/responsive';
import { colors, fontStyles, radius, spacing } from '../src/theme/tokens';

const DIRECT_EMAIL_DOMAIN = 'direct';
const PASSWORD_RULE_MESSAGE =
  '비밀번호는 8~72자, 영문과 숫자를 포함해야 해요. 이메일이나 아이디와 같을 수 없어요.';
const EMAIL_DOMAIN_OPTIONS = [
  { label: '선택', value: '' },
  { label: 'naver.com', value: 'naver.com' },
  { label: 'gmail.com', value: 'gmail.com' },
  { label: 'daum.net', value: 'daum.net' },
  { label: 'kakao.com', value: 'kakao.com' },
  { label: 'hanmail.net', value: 'hanmail.net' },
  { label: 'nate.com', value: 'nate.com' },
  { label: '직접 입력', value: DIRECT_EMAIL_DOMAIN },
];

export default function SignupScreen() {
  const { loginWithPassword } = useSession();
  const layout = useResponsiveLayout();
  const [emailLocalPart, setEmailLocalPart] = useState('');
  const [emailDomain, setEmailDomain] = useState('');
  const [customEmailDomain, setCustomEmailDomain] = useState('');
  const [emailDomainOpen, setEmailDomainOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedEmailDomainLabel =
    EMAIL_DOMAIN_OPTIONS.find((option) => option.value === emailDomain)?.label ?? '선택';
  const resolvedEmailDomain =
    emailDomain === DIRECT_EMAIL_DOMAIN ? customEmailDomain.trim() : emailDomain;
  const email = emailLocalPart.trim() && resolvedEmailDomain
    ? `${emailLocalPart.trim()}@${resolvedEmailDomain}`
    : '';

  useEffect(() => {
    const backAction = () => {
      router.replace('/login');
      return true;
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => backHandler.remove();
  }, []);

  const handleSubmit = async () => {
    if (
      !emailLocalPart.trim() ||
      !resolvedEmailDomain ||
      !username.trim() ||
      !displayName.trim() ||
      !password.trim() ||
      !passwordConfirmation.trim()
    ) {
      setError('필수 항목을 모두 입력해 주세요.');
      return;
    }

    if (password !== passwordConfirmation) {
      setError('비밀번호와 비밀번호 확인이 일치하지 않아요.');
      return;
    }

    if (
      password.length < 8 ||
      password.length > 72 ||
      !/[A-Za-z]/.test(password) ||
      !/\d/.test(password) ||
      password === email ||
      password === username.trim()
    ) {
      setError(PASSWORD_RULE_MESSAGE);
      return;
    }

    setPending(true);
    setError(null);

    try {
      await signup({
        email,
        username: username.trim(),
        display_name: displayName.trim(),
        password,
      });
      await loginWithPassword(email, password);
      router.replace('/profile');
    } catch (error) {
      setError(getApiErrorMessage(error, '계정을 만들지 못했어요.'));
    } finally {
      setPending(false);
    }
  };

  return (
    <ScreenScrollView>
      <SurfaceCard tone="inverted" style={styles.heroCard}>
        <Text style={[styles.title, layout.heroTitleStyle, layout.androidTextStyle]}>
          회원가입
        </Text>
        <Text style={styles.heroText}>계정을 만들고 WearHouse를 시작해요.</Text>
      </SurfaceCard>

      <SurfaceCard style={[styles.card, { padding: layout.cardPadding }]}>
        <TextInput
          style={styles.input}
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          placeholder="아이디"
          placeholderTextColor={colors.muted}
        />
        <TextInput
          style={styles.input}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="비밀번호 (8자 이상, 영문/숫자 포함)"
          placeholderTextColor={colors.muted}
        />
        <TextInput
          style={styles.input}
          value={passwordConfirmation}
          onChangeText={setPasswordConfirmation}
          secureTextEntry
          placeholder="비밀번호 확인"
          placeholderTextColor={colors.muted}
        />
        <TextInput
          style={styles.input}
          value={displayName}
          onChangeText={setDisplayName}
          placeholder="이름"
          placeholderTextColor={colors.muted}
        />
        <View style={styles.emailGroup}>
          <View style={styles.emailRow}>
            <TextInput
              style={[styles.input, styles.emailLocalInput]}
              value={emailLocalPart}
              onChangeText={setEmailLocalPart}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              placeholder="이메일"
              placeholderTextColor={colors.muted}
            />
            <Text style={styles.atSign}>@</Text>
            <Pressable
              accessibilityRole="button"
              style={styles.domainSelect}
              onPress={() => setEmailDomainOpen((isOpen) => !isOpen)}
            >
              <Text
                style={[
                  styles.domainSelectText,
                  !emailDomain && styles.domainSelectPlaceholder,
                ]}
                numberOfLines={1}
              >
                {selectedEmailDomainLabel}
              </Text>
              <Ionicons
                name={emailDomainOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={colors.muted}
              />
            </Pressable>
          </View>

          {emailDomainOpen ? (
            <View style={styles.domainMenu}>
              {EMAIL_DOMAIN_OPTIONS.map((option) => (
                <Pressable
                  key={option.value || 'empty'}
                  accessibilityRole="button"
                  style={[
                    styles.domainOption,
                    emailDomain === option.value && styles.domainOptionActive,
                  ]}
                  onPress={() => {
                    setEmailDomain(option.value);
                    setEmailDomainOpen(false);
                  }}
                >
                  <Text
                    style={[
                      styles.domainOptionText,
                      emailDomain === option.value && styles.domainOptionTextActive,
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          {emailDomain === DIRECT_EMAIL_DOMAIN ? (
            <TextInput
              style={styles.input}
              value={customEmailDomain}
              onChangeText={setCustomEmailDomain}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="도메인 직접 입력"
              placeholderTextColor={colors.muted}
            />
          ) : null}
        </View>

        {error ? <InfoBanner title="가입할 수 없어요" body={error} tone="error" /> : null}

        <ActionButton title="가입하기" loading={pending} onPress={() => void handleSubmit()} />
      </SurfaceCard>
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  backButton: {
    width: 42,
    height: 42,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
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
    marginTop: 10,
    fontSize: 13,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.8)',
  },
  card: {
    paddingVertical: spacing.xl,
  },
  input: {
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 16,
    marginBottom: 12,
    backgroundColor: colors.bg,
    color: colors.text,
  },
  emailGroup: {
    marginBottom: 12,
  },
  emailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  emailLocalInput: {
    flex: 1,
    marginBottom: 0,
  },
  atSign: {
    fontSize: 16,
    ...fontStyles.bold,
    color: colors.textSoft,
  },
  domainSelect: {
    minHeight: 50,
    width: 142,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    backgroundColor: colors.bg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  domainSelectText: {
    flex: 1,
    fontSize: 13,
    ...fontStyles.bold,
    color: colors.text,
  },
  domainSelectPlaceholder: {
    color: colors.muted,
  },
  domainMenu: {
    marginTop: 8,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  domainOption: {
    minHeight: 42,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  domainOptionActive: {
    backgroundColor: colors.primarySoft,
  },
  domainOptionText: {
    fontSize: 13,
    ...fontStyles.bold,
    color: colors.text,
  },
  domainOptionTextActive: {
    color: colors.text,
  },
  noteCard: {
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  noteTitle: {
    fontSize: 13,
    ...fontStyles.bold,
    color: colors.text,
  },
  noteText: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
});
