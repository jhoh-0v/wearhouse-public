import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  KeyboardAvoidingView,
  Modal,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PinPadBottomSheet } from '../../src/components/PinPadBottomSheet';
import { ScreenScrollView } from '../../src/components/screen';
import { ActionButton, InfoBanner, SurfaceCard } from '../../src/components/ui';
import {
  ApiError,
  deleteAuthenticatedUser,
  getAuthenticatedUser,
  getAuthenticatedUserDashboard,
  getPaymentPinStatus,
  getMarketplaceItems,
  rechargeWallet,
  resolveBackendMediaUrl,
  setPaymentPin,
  updateAuthenticatedUser,
  uploadProfileImage,
} from '../../src/services/api';
import { formatCurrencyAmount } from '../../src/services/display-formatters';
import { getApiErrorMessage } from '../../src/services/error-messages';
import { buildUploadImageAsset, imagePickerUploadOptions } from '../../src/services/image-upload';
import type {
  AgeGroup,
  DecimalAmount,
  Gender,
  UploadImageAsset,
  UserDashboard,
  UserProfile,
} from '../../src/services/types';
import { useSession } from '../../src/state/session-context';
import { useConfirmationDialog } from '../../src/state/confirmation-dialog-context';
import { useResponsiveLayout } from '../../src/theme/responsive';
import { colors, fontStyles, layout as layoutTokens, radius, shadows, spacing } from '../../src/theme/tokens';

type SupportedGender = Extract<Gender, 'male' | 'female'>;
type ProfileEditSection = 'body' | 'profile';
type PinSetupStep = 'current' | 'create' | 'confirm';

function getPinFlowTitle(configured: boolean | null) {
  return configured ? 'PIN 변경' : 'PIN 설정';
}

function getPinSetupSubtitle(step: PinSetupStep) {
  switch (step) {
    case 'current':
      return '현재 PIN으로 본인 확인을 해요.';
    case 'create':
      return '앞으로 결제할 때 쓸 6자리예요.';
    case 'confirm':
      return '방금 입력한 PIN을 한 번 더 입력해요.';
  }
}

function getPinStepLabel(step: PinSetupStep) {
  switch (step) {
    case 'current':
      return '현재 PIN 확인';
    case 'create':
      return '새 PIN 입력';
    case 'confirm':
      return '새 PIN 확인';
  }
}

function getPinHelperText(step: PinSetupStep) {
  switch (step) {
    case 'current':
      return '기존 PIN을 입력하면 다음 단계로 넘어가요.';
    case 'create':
      return '6자리를 입력하면 자동으로 다음 단계로 넘어가요.';
    case 'confirm':
      return '처음 입력한 PIN과 같으면 저장돼요.';
  }
}

function getPinStepNumber(step: PinSetupStep, configured: boolean | null) {
  if (!configured) {
    return step === 'confirm' ? 2 : 1;
  }

  switch (step) {
    case 'current':
      return 1;
    case 'create':
      return 2;
    case 'confirm':
      return 3;
  }
}

function getPinMenuTitle(configured: boolean | null) {
  if (configured === true) {
    return '결제 PIN 변경';
  }

  if (configured === false) {
    return '결제 PIN 설정';
  }

  return '결제 PIN';
}

function getPinMenuSubtitle(configured: boolean | null) {
  if (configured === true) {
    return '현재 PIN 확인 후 변경해요.';
  }

  if (configured === false) {
    return '6자리 PIN으로 결제를 보호해요.';
  }

  return 'PIN 상태를 확인할게요.';
}

function getPinStatusLabel(configured: boolean | null) {
  if (configured === true) {
    return '설정됨';
  }

  if (configured === false) {
    return '미설정';
  }

  return '불러오는 중';
}

async function getVisibleUserMarketplaceItemCount(accessToken: string, userId: string) {
  const [activeResponse, soldResponse] = await Promise.all([
    getMarketplaceItems(accessToken, {
      page: 1,
      page_size: 1,
      seller_user_id: userId,
      status: 'active',
    }),
    getMarketplaceItems(accessToken, {
      page: 1,
      page_size: 1,
      seller_user_id: userId,
      status: 'sold',
    }),
  ]);

  return activeResponse.pagination.total_items + soldResponse.pagination.total_items;
}

const AGE_GROUP_OPTIONS: { label: string; value: AgeGroup }[] = [
  { label: '10대', value: 'teen' },
  { label: '20대', value: 'twenties' },
  { label: '30대', value: 'thirties' },
  { label: '40대', value: 'forties' },
  { label: '50대 이상', value: 'fifties_plus' },
];

const GENDER_OPTIONS: { label: string; value: SupportedGender }[] = [
  { label: '남성', value: 'male' },
  { label: '여성', value: 'female' },
];

const RECHARGE_AMOUNT_OPTIONS = ['10000', '30000', '50000', '100000'];

const PIN_SECURITY_NOTES = [
  'PIN은 안전하게 확인되며 화면에 저장되지 않아요.',
  '결제 전용 PIN이라 로그인 비밀번호와 분리해서 관리돼요.',
];

function normalizeGenderForPicker(value: Gender): SupportedGender {
  return value === 'female' ? 'female' : 'male';
}

function isIntegerWithinRange(value: string, min: number, max: number) {
  if (!/^\d+$/.test(value)) {
    return false;
  }

  const numeric = Number(value);
  return Number.isInteger(numeric) && numeric >= min && numeric <= max;
}

function getRenderableProfileImage(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  if (value.startsWith('file://') || value.startsWith('data:image/')) {
    return value;
  }

  return resolveBackendMediaUrl(value);
}

function formatWonAmount(value: DecimalAmount | null | undefined) {
  if (value == null) {
    return '0원';
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return '0원';
    }

    return formatCurrencyAmount(value, 'KRW');
  }

  const normalized = value.trim();

  if (!normalized) {
    return '0원';
  }

  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return '0원';
  }

  const [wholePart, fractionPart = ''] = normalized.split('.');
  const sign = wholePart.startsWith('-') ? '-' : '';
  const unsignedWhole = wholePart.replace(/^-/, '');
  const normalizedWhole = unsignedWhole.replace(/^0+(?=\d)/, '') || '0';
  const formattedWhole = `${sign}${normalizedWhole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;

  if (!fractionPart) {
    return `${formattedWhole}원`;
  }

  const trimmedFraction = fractionPart.replace(/0+$/, '');
  return trimmedFraction ? `${formattedWhole}.${trimmedFraction}원` : `${formattedWhole}원`;
}

function getFiniteAmountNumber(value: DecimalAmount | null | undefined) {
  if (value == null) {
    return 0;
  }

  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function getGenderLabel(value: Gender | null | undefined) {
  if (value === 'female') {
    return '여성';
  }

  if (value === 'male') {
    return '남성';
  }

  return '미입력';
}

function getAgeGroupLabel(value: AgeGroup | null | undefined) {
  return AGE_GROUP_OPTIONS.find((option) => option.value === value)?.label ?? '미입력';
}

function getBodyInfoLabel(value: string | number | null | undefined, unit: string) {
  if (value == null || value === '') {
    return '미입력';
  }

  return `${value}${unit}`;
}

function normalizeRechargeAmount(value: string) {
  return value.replace(/\D/g, '');
}

function formatRechargeAmountInput(value: string) {
  const normalized = normalizeRechargeAmount(value);

  if (!normalized) {
    return '';
  }

  return normalized.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function isPositiveDecimal(value: string) {
  return /^\d+(\.\d+)?$/.test(value) && Number(value) > 0;
}

function addRechargeAmount(currentAmount: string, amountToAdd: string) {
  const currentNumericAmount = isPositiveDecimal(currentAmount) ? Number(currentAmount) : 0;
  const nextNumericAmount = currentNumericAmount + Number(amountToAdd);

  return Number.isFinite(nextNumericAmount) ? String(nextNumericAmount) : currentAmount;
}

function RechargeAmountButton({
  amount,
  disabled,
  onPress,
}: {
  amount: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const pressScale = useRef(new Animated.Value(1)).current;

  const animatePress = (toValue: number) => {
    Animated.spring(pressScale, {
      toValue,
      damping: 16,
      stiffness: 360,
      mass: 0.55,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Animated.View style={[styles.rechargeAmountChipMotion, { transform: [{ scale: pressScale }] }]}>
      <Pressable
        style={({ pressed }) => [
          styles.rechargeAmountChip,
          pressed && styles.rechargeAmountChipPressed,
          disabled && styles.rechargeAmountChipDisabled,
        ]}
        onPress={onPress}
        onPressIn={() => animatePress(0.94)}
        onPressOut={() => animatePress(1)}
        disabled={disabled}
      >
        <Text style={styles.rechargeAmountText}>+{formatWonAmount(amount)}</Text>
      </Pressable>
    </Animated.View>
  );
}

function RechargeBottomSheet({
  visible,
  amount,
  currentBalance,
  loading,
  onAmountChange,
  onSubmit,
  onClose,
}: {
  visible: boolean;
  amount: string;
  currentBalance: DecimalAmount | null | undefined;
  loading: boolean;
  onAmountChange: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const normalizedAmount = normalizeRechargeAmount(amount);
  const rechargeAmountNumber = isPositiveDecimal(normalizedAmount) ? Number(normalizedAmount) : 0;
  const projectedBalance = getFiniteAmountNumber(currentBalance) + rechargeAmountNumber;
  const hasAmount = rechargeAmountNumber > 0;

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.rechargeRoot}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.rechargeBackdrop} onPress={loading ? undefined : onClose} />
        <View style={styles.rechargeSheet}>
          <View style={styles.rechargeHandle} />
          <View style={styles.rechargeHeader}>
            <View style={styles.rechargeBrandMark}>
              <Ionicons name="card-outline" size={22} color="#fff" />
            </View>
            <View style={styles.rechargeHeaderCopy}>
              <Text style={styles.rechargeTitle}>WH Pay</Text>
              <Text style={styles.rechargeSubtitle}>충전 금액을 확인할게요.</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="충전 창 닫기"
              style={styles.rechargeCloseButton}
              onPress={onClose}
              disabled={loading}
            >
              <Ionicons name="close" size={22} color={colors.text} />
            </Pressable>
          </View>

          <View style={styles.rechargeSummaryCard}>
            <View style={styles.rechargeSummaryTopRow}>
              <Text style={styles.rechargeSummaryLabel}>충전 금액</Text>
              <Pressable
                style={styles.rechargeResetButton}
                onPress={() => onAmountChange('')}
                disabled={loading || !amount.trim()}
              >
                <Text style={styles.rechargeResetText}>초기화</Text>
              </Pressable>
            </View>
            <Text style={styles.rechargeSummaryAmount}>{formatWonAmount(normalizedAmount || '0')}</Text>
            <View style={styles.rechargeBalanceRows}>
              <View style={styles.rechargeBalanceRow}>
                <Text style={styles.rechargeBalanceLabel}>현재 잔액</Text>
                <Text style={styles.rechargeBalanceValue}>{formatWonAmount(currentBalance)}</Text>
              </View>
              <View style={styles.rechargeBalanceRow}>
                <Text style={styles.rechargeBalanceLabel}>충전 후</Text>
                <Text style={styles.rechargeBalanceValue}>{formatWonAmount(projectedBalance)}</Text>
              </View>
            </View>
          </View>

          <View style={styles.rechargeAmountGrid}>
            {RECHARGE_AMOUNT_OPTIONS.map((option) => (
              <RechargeAmountButton
                key={option}
                amount={option}
                onPress={() => onAmountChange(addRechargeAmount(normalizedAmount, option))}
                disabled={loading}
              />
            ))}
          </View>

          <Text style={styles.rechargeInputLabel}>직접 입력</Text>
          <TextInput
            style={styles.rechargeInput}
            value={formatRechargeAmountInput(amount)}
            onChangeText={(value) => onAmountChange(normalizeRechargeAmount(value))}
            keyboardType="number-pad"
            placeholder="충전 금액"
            placeholderTextColor={colors.muted}
            editable={!loading}
          />

          <View style={styles.rechargeMetaRows}>
            <View style={styles.rechargeMetaRow}>
              <Text style={styles.rechargeMetaLabel}>결제</Text>
              <Text style={styles.rechargeMetaValue}>WH Pay</Text>
            </View>
          </View>

          <ActionButton
            title={loading ? '충전 중' : '충전하기'}
            loading={loading}
            onPress={onSubmit}
            disabled={!hasAmount}
            style={styles.rechargeSubmitButton}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export default function ProfileScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ whPayAction?: string }>();
  const navigation = useNavigation();
  const layout = useResponsiveLayout();
  const isFocused = useIsFocused();
  const { accessToken, isAuthenticated, isHydrating, logout, setSessionUser } = useSession();
  const { showConfirmation, showDialog } = useConfirmationDialog();
  const clearMessageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handledWhPayActionRef = useRef<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [dashboard, setDashboard] = useState<UserDashboard | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [savePending, setSavePending] = useState(false);
  const [profileImagePending, setProfileImagePending] = useState(false);
  const [rechargePending, setRechargePending] = useState(false);
  const [rechargeSheetVisible, setRechargeSheetVisible] = useState(false);
  const [rechargeAmount, setRechargeAmount] = useState('');
  const [pinSetupPending, setPinSetupPending] = useState(false);
  const [paymentPinConfigured, setPaymentPinConfigured] = useState<boolean | null>(null);
  const [withdrawPending, setWithdrawPending] = useState(false);
  const [editingSection, setEditingSection] = useState<ProfileEditSection | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [gender, setGender] = useState<SupportedGender>('male');
  const [ageGroup, setAgeGroup] = useState<AgeGroup>('twenties');
  const [heightCm, setHeightCm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [selectedProfileImage, setSelectedProfileImage] = useState<UploadImageAsset | null>(null);
  const [uploadedPreviewUri, setUploadedPreviewUri] = useState<string | null>(null);
  const [pinSetupVisible, setPinSetupVisible] = useState(false);
  const [pinSetupStep, setPinSetupStep] = useState<PinSetupStep>('create');
  const [pinSetupCurrent, setPinSetupCurrent] = useState('');
  const [pinSetupDraft, setPinSetupDraft] = useState('');
  const [pinSetupErrorText, setPinSetupErrorText] = useState<string | null>(null);
  const [pinInputValue, setPinInputValue] = useState('');

  const showTemporaryMessage = useCallback((message: string) => {
    setProfileMessage(message);

    if (clearMessageTimerRef.current) {
      clearTimeout(clearMessageTimerRef.current);
    }

    clearMessageTimerRef.current = setTimeout(() => {
      setProfileMessage(null);
      clearMessageTimerRef.current = null;
    }, 3000);
  }, []);

  const resetPinSetupSheet = useCallback(() => {
    setPinSetupVisible(false);
    setPinSetupStep('create');
    setPinSetupCurrent('');
    setPinSetupDraft('');
    setPinSetupErrorText(null);
    setPinInputValue('');
  }, []);

  const startPinSetup = useCallback((step: PinSetupStep) => {
    setProfileError(null);
    setProfileMessage(null);
    setPinSetupStep(step);
    setPinSetupCurrent('');
    setPinSetupDraft('');
    setPinSetupErrorText(null);
    setPinInputValue('');
    setPinSetupVisible(true);
  }, []);

  const hasInProgressPinSetup = useCallback(() => {
    const firstStep = paymentPinConfigured ? 'current' : 'create';
    return Boolean(pinInputValue || pinSetupCurrent || pinSetupDraft || pinSetupStep !== firstStep);
  }, [paymentPinConfigured, pinInputValue, pinSetupCurrent, pinSetupDraft, pinSetupStep]);

  const handleClosePinSetupSheet = useCallback(async () => {
    if (pinSetupPending) {
      return;
    }

    if (!hasInProgressPinSetup()) {
      resetPinSetupSheet();
      return;
    }

    const confirmed = await showConfirmation({
      title: `${getPinFlowTitle(paymentPinConfigured)}을 중단할까요?`,
      body: '입력 중인 PIN은 저장되지 않아요.',
      confirmLabel: '중단',
      destructive: true,
      icon: 'close-circle-outline',
    });

    if (confirmed) {
      resetPinSetupSheet();
    }
  }, [
    hasInProgressPinSetup,
    paymentPinConfigured,
    pinSetupPending,
    resetPinSetupSheet,
    showConfirmation,
  ]);

  const openPinSetupSheet = useCallback(async () => {
    if (!accessToken) {
      setProfileError('로그인 후 설정해요.');
      return;
    }

    setProfileError(null);

    if (paymentPinConfigured !== null) {
      startPinSetup(paymentPinConfigured ? 'current' : 'create');
      return;
    }

    setPinSetupPending(true);
    try {
      const response = await getPaymentPinStatus(accessToken);
      setPaymentPinConfigured(response.data.configured);
      startPinSetup(response.data.configured ? 'current' : 'create');
    } catch (nextError) {
      setProfileError(getApiErrorMessage(nextError, 'PIN 상태를 불러오지 못했어요.'));
    } finally {
      setPinSetupPending(false);
    }
  }, [accessToken, paymentPinConfigured, startPinSetup]);

  useEffect(() => {
    return () => {
      if (clearMessageTimerRef.current) {
        clearTimeout(clearMessageTimerRef.current);
      }
    };
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!accessToken) {
      setProfile(null);
      setDashboard(null);
      setProfileError(null);
      setProfileMessage(null);
      setSelectedProfileImage(null);
      setUploadedPreviewUri(null);
      setPaymentPinConfigured(null);
      setProfileLoading(false);
      return;
    }

    setProfileLoading(true);
    setProfileError(null);

    try {
      const [profileResponse, dashboardResponse, pinStatusResponse] = await Promise.all([
        getAuthenticatedUser(accessToken),
        getAuthenticatedUserDashboard(accessToken),
        getPaymentPinStatus(accessToken),
      ]);
      const visibleMarketplaceItemCount = await getVisibleUserMarketplaceItemCount(
        accessToken,
        profileResponse.data.id
      );

      setProfile(profileResponse.data);
      setPaymentPinConfigured(pinStatusResponse.data.configured);
      setDashboard({
        ...dashboardResponse.data,
        marketplace_item_count: visibleMarketplaceItemCount,
      });
      setSessionUser(profileResponse.data);
      setDisplayName(profileResponse.data.display_name);
      setGender(normalizeGenderForPicker(profileResponse.data.gender));
      setAgeGroup(profileResponse.data.age_group);
      setHeightCm(profileResponse.data.height_cm == null ? '' : String(profileResponse.data.height_cm));
      setWeightKg(profileResponse.data.weight_kg == null ? '' : String(profileResponse.data.weight_kg));
    } catch (nextError) {
      setProfileError(getApiErrorMessage(nextError, '프로필을 불러오지 못했어요.'));
    } finally {
      setProfileLoading(false);
    }
  }, [accessToken, setSessionUser]);

  useEffect(() => {
    if (!isFocused) {
      return;
    }
    void refreshProfile();
  }, [isFocused, refreshProfile]);

  useEffect(() => {
    if (!isFocused || !isAuthenticated || !profile || profileLoading) {
      return;
    }

    const action = Array.isArray(params.whPayAction) ? params.whPayAction[0] : params.whPayAction;
    if (action !== 'recharge' && action !== 'pin') {
      return;
    }

    const actionKey = `${profile.id}:${action}`;
    if (handledWhPayActionRef.current === actionKey) {
      return;
    }

    handledWhPayActionRef.current = actionKey;

    if (action === 'recharge') {
      setRechargeSheetVisible(true);
      return;
    }

    void openPinSetupSheet();
  }, [isAuthenticated, isFocused, openPinSetupSheet, params.whPayAction, profile, profileLoading]);

  const pickProfileImageAsset = async () => {
    setProfileError(null);
    setProfileMessage(null);

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      setProfileError('사진 접근 권한이 필요해요.');
      return null;
    }

    const result = await ImagePicker.launchImageLibraryAsync(imagePickerUploadOptions);

    if (result.canceled || result.assets.length === 0) {
      return null;
    }

    return buildUploadImageAsset(result.assets[0], 'profile-image');
  };

  const handleChooseProfileImage = async () => {
    if (!accessToken) {
      setProfileError('로그인이 필요해요.');
      return;
    }

    const nextProfileImage = await pickProfileImageAsset();

    if (!nextProfileImage) {
      return;
    }

    setSelectedProfileImage(nextProfileImage);
    setProfileImagePending(true);
    setProfileError(null);
    setProfileMessage(null);

    try {
      const response = await uploadProfileImage(accessToken, nextProfileImage);
      setProfile(response.data);
      setSessionUser(response.data);
      setUploadedPreviewUri(nextProfileImage.uri);
      setSelectedProfileImage(null);
      showTemporaryMessage('사진을 저장했어요.');
    } catch (nextError) {
      setProfileError(getApiErrorMessage(nextError, '사진이 저장되지 않았어요.'));
    } finally {
      setProfileImagePending(false);
    }
  };

  const handleSave = useCallback(async () => {
    if (!accessToken) return false;

    setSavePending(true);
    setProfileError(null);
    setProfileMessage(null);

    try {
      const normalizedDisplayName = displayName.trim();

      if (!normalizedDisplayName) {
        setProfileError('이름을 입력해 주세요.');
        return false;
      }
      if (heightCm && !isIntegerWithinRange(heightCm, 150, 200)) {
        setProfileError('키는 150-200cm로 입력해 주세요.');
        return false;
      }
      if (weightKg && !isIntegerWithinRange(weightKg, 30, 150)) {
        setProfileError('몸무게는 30-150kg로 입력해 주세요.');
        return false;
      }

      const response = await updateAuthenticatedUser(accessToken, {
        display_name: normalizedDisplayName,
        gender,
        age_group: ageGroup,
        height_cm: heightCm ? Number(heightCm) : null,
        weight_kg: weightKg ? Number(weightKg) : null,
      });

      setProfile(response.data);
      setSessionUser(response.data);
      setDisplayName(response.data.display_name);
      setHeightCm(response.data.height_cm == null ? '' : String(response.data.height_cm));
      setWeightKg(response.data.weight_kg == null ? '' : String(response.data.weight_kg));
      setEditingSection(null);
      showTemporaryMessage('저장했어요.');
      return true;
    } catch (nextError) {
      setProfileError(getApiErrorMessage(nextError, '프로필이 저장되지 않았어요.'));
      return false;
    } finally {
      setSavePending(false);
    }
  }, [accessToken, ageGroup, displayName, gender, heightCm, setSessionUser, showTemporaryMessage, weightKg]);

  const handleSaveRef = useRef(handleSave);
  const editingSectionRef = useRef<ProfileEditSection | null>(editingSection);
  const hasUnsavedProfileChangesRef = useRef(false);
  const showDialogRef = useRef(showDialog);

  useEffect(() => {
    handleSaveRef.current = handleSave;
    editingSectionRef.current = editingSection;
    showDialogRef.current = showDialog;
  }, [editingSection, handleSave, showDialog]);

  useEffect(() => {
    const promptSave = async (onProceed?: () => void) => {
      const result = await showDialogRef.current<'cancel' | 'discard' | 'save'>({
        title: '변경사항을 저장할까요?',
        body: '저장하지 않고 나가면 지금 수정한 프로필 내용이 사라져요.',
        icon: 'create-outline',
        cancelKey: 'cancel',
        actions: [
          { key: 'save', label: '저장하고 나가기', tone: 'primary' },
          { key: 'discard', label: '저장 안 함', tone: 'danger' },
          { key: 'cancel', label: '계속 수정', tone: 'secondary', cancel: true },
        ],
      });

      if (result === 'discard') {
        setSelectedProfileImage(null);
        setEditingSection(null);
        onProceed?.();
        return;
      }

      if (result === 'save') {
        const saved = await handleSaveRef.current();
        if (saved) {
          setSelectedProfileImage(null);
          onProceed?.();
        }
      }
    };

    const backAction = () => {
      if (editingSectionRef.current) {
        if (!hasUnsavedProfileChangesRef.current) {
          setEditingSection(null);
          return true;
        }

        void promptSave();
        return true;
      }
      return false;
    };
    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);

    const unsubscribeBeforeRemove = navigation.addListener('beforeRemove', (e) => {
      if (!editingSectionRef.current) return;
      if (!hasUnsavedProfileChangesRef.current) {
        setEditingSection(null);
        return;
      }

      e.preventDefault();
      void promptSave(() => {
        navigation.dispatch(e.data.action);
      });
    });

    return () => {
      backHandler.remove();
      unsubscribeBeforeRemove();
    };
  }, [navigation]);

  const handleStartEdit = (section: ProfileEditSection) => {
    setProfileError(null);
    setProfileMessage(null);
    setSelectedProfileImage(null);
    setEditingSection((current) => (current === section ? null : section));
  };

  const handleRechargeWallet = async () => {
    if (!accessToken) {
      setProfileError('로그인 후 충전해요.');
      return;
    }
    if (!isPositiveDecimal(rechargeAmount)) {
      setProfileError('금액을 확인해 주세요.');
      return;
    }
    setRechargePending(true);
    setProfileError(null);
    setProfileMessage(null);

    try {
      const response = await rechargeWallet(accessToken, { amount: rechargeAmount });
      setProfile((current) =>
        current ? { ...current, virtual_balance: response.data.virtual_balance } : current
      );
      setRechargeSheetVisible(false);
      setRechargeAmount('');
      showTemporaryMessage(`${formatWonAmount(rechargeAmount)}을 충전했어요.`);
    } catch (nextError) {
      setProfileError(getApiErrorMessage(nextError, 'WH Pay 충전이 완료되지 않았어요.'));
    } finally {
      setRechargePending(false);
    }
  };

  const handleSubmitPaymentPin = async (value: string) => {
    if (!accessToken) {
      setProfileError('로그인 후 설정해요.');
      resetPinSetupSheet();
      return;
    }
    setPinSetupErrorText(null);

    if (pinSetupStep === 'current') {
      setPinSetupCurrent(value);
      setPinSetupStep('create');
      setPinInputValue('');
      return;
    }

    if (pinSetupStep === 'create') {
      setPinSetupDraft(value);
      setPinSetupStep('confirm');
      setPinInputValue('');
      return;
    }
    if (value !== pinSetupDraft) {
      setPinSetupErrorText('처음 입력한 PIN과 달라요. 다시 입력해 주세요.');
      setPinSetupStep('create');
      setPinSetupDraft('');
      setPinInputValue('');
      return;
    }

    setPinSetupPending(true);
    setProfileError(null);
    setProfileMessage(null);

    try {
      const response = await setPaymentPin(accessToken, {
        ...(pinSetupCurrent ? { current_payment_pin: pinSetupCurrent } : {}),
        payment_pin: value,
      });
      setProfile(response.data);
      setSessionUser(response.data);
      setPaymentPinConfigured(true);
      showTemporaryMessage(pinSetupCurrent ? 'PIN을 변경했어요.' : 'PIN을 설정했어요.');
      resetPinSetupSheet();
    } catch (nextError) {
      if (nextError instanceof ApiError && nextError.code === 'PAYMENT_PIN_INVALID') {
        setPinSetupCurrent('');
        setPinSetupDraft('');
        setPinSetupStep('current');
        setPinInputValue('');
        setPinSetupErrorText('현재 PIN이 맞지 않아요. 다시 입력해 주세요.');
      } else {
        setPinSetupErrorText(getApiErrorMessage(nextError, 'PIN이 저장되지 않았어요.'));
      }
    } finally {
      setPinSetupPending(false);
    }
  };

  const handleLogout = () => {
    void (async () => {
      const confirmed = await showConfirmation({
        title: '로그아웃할까요?',
        body: '현재 기기에서 WearHouse 계정 연결이 해제돼요.',
        confirmLabel: '로그아웃',
        icon: 'log-out-outline',
      });

      if (confirmed) {
        logout();
        router.replace('/login');
      }
    })();
  };

  const handleDeleteAccount = () => {
    if (!accessToken) {
      setProfileError('로그인 후 탈퇴를 진행해요.');
      return;
    }

    void (async () => {
      const confirmed = await showConfirmation({
        title: '회원탈퇴할까요?',
        body: '탈퇴하면 이 계정으로 다시 로그인할 수 없어요.',
        confirmLabel: '탈퇴',
        destructive: true,
        icon: 'person-remove-outline',
      });

      if (!confirmed) {
        return;
      }

      setWithdrawPending(true);
      setProfileError(null);

      try {
        await deleteAuthenticatedUser(accessToken);
        logout();
        router.replace('/login');
      } catch (nextError) {
        setProfileError(getApiErrorMessage(nextError, '회원 탈퇴가 완료되지 않았어요.'));
      } finally {
        setWithdrawPending(false);
      }
    })();
  };

  const activeProfileImageUrl =
    selectedProfileImage?.uri ?? uploadedPreviewUri ?? getRenderableProfileImage(profile?.profile_image_url) ?? null;
  const dashboardMetrics = [
    {
      icon: 'shirt-outline' as const,
      label: '옷장',
      value: dashboard?.clothing_item_count ?? 0,
      caption: '등록한 의상',
    },
    {
      icon: 'albums-outline' as const,
      label: '코디',
      value: dashboard?.outfit_count ?? 0,
      caption: '저장한 룩',
    },
    {
      icon: 'chatbubbles-outline' as const,
      label: '커뮤니티',
      value: dashboard?.post_count ?? 0,
      caption: '작성한 글',
    },
    {
      icon: 'heart-outline' as const,
      label: '반응',
      value: dashboard?.received_like_count ?? 0,
      caption: '받은 좋아요',
    },
    {
      icon: 'pricetag-outline' as const,
      label: '마켓',
      value: dashboard?.marketplace_item_count ?? 0,
      caption: '판매/완료 상품',
    },
  ];
  const profileHighlights = [
    { label: '성별', value: getGenderLabel(profile?.gender) },
    { label: '연령대', value: getAgeGroupLabel(profile?.age_group) },
  ];
  const bodyInfoItems = [
    { label: '키', value: getBodyInfoLabel(profile?.height_cm, 'cm') },
    { label: '몸무게', value: getBodyInfoLabel(profile?.weight_kg, 'kg') },
  ];
  const isEditing = editingSection !== null;
  const isBodyEditing = editingSection === 'body';
  const isProfileEditing = editingSection === 'profile';
  const hasUnsavedProfileChanges = profile
    ? Boolean(selectedProfileImage) ||
      displayName.trim() !== profile.display_name ||
      gender !== normalizeGenderForPicker(profile.gender) ||
      ageGroup !== profile.age_group ||
      heightCm !== (profile.height_cm == null ? '' : String(profile.height_cm)) ||
      weightKg !== (profile.weight_kg == null ? '' : String(profile.weight_kg))
    : false;
  const showInitialProfileLoading = isHydrating || (profileLoading && !profile);

  hasUnsavedProfileChangesRef.current = hasUnsavedProfileChanges;

  if (showInitialProfileLoading) {
    return (
      <ScreenScrollView contentContainerStyle={styles.centerState}>
        <ActivityIndicator color={colors.text} />
        <Text style={styles.centerText}>불러오는 중</Text>
      </ScreenScrollView>
    );
  }

  if (!isAuthenticated) {
    return (
      <ScreenScrollView contentContainerStyle={styles.centerState}>
        <Text style={styles.centerText}>로그인이 필요해요</Text>
        <ActionButton title="로그인" onPress={() => router.replace('/login')} style={styles.inlineActionButton} />
      </ScreenScrollView>
    );
  }

  return (
    <ScreenScrollView
      contentContainerStyle={styles.screenContent}
      refreshControl={(
        <RefreshControl
          refreshing={profileLoading}
          onRefresh={() => {
            if (!isEditing) {
              void refreshProfile();
            }
          }}
          enabled={!isEditing}
          tintColor={colors.text}
          colors={[colors.text]}
        />
      )}
    >
      <SurfaceCard style={styles.profileCard} padding={layout.cardPadding}>
        <View style={styles.profileTopRow}>
          <View style={styles.avatarContainer}>
            {activeProfileImageUrl ? (
              <Image source={{ uri: activeProfileImageUrl }} style={styles.profilePhotoImage} />
            ) : (
              <View style={styles.profilePhoto}>
                <Text style={styles.profilePhotoPlaceholder}>사진</Text>
              </View>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="프로필 사진 변경"
              style={styles.avatarEditButton}
              onPress={() => void handleChooseProfileImage()}
              disabled={profileImagePending}
            >
              {profileImagePending ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="camera" size={16} color="#fff" />
              )}
            </Pressable>
          </View>

          <View style={styles.profileCopy}>
            <View style={styles.profileNameRow}>
              <View style={styles.profileNameCopy}>
                <Text style={styles.profileEyebrow}>MY WEARHOUSE</Text>
                <Text style={styles.name} numberOfLines={1}>
                  {(isProfileEditing ? displayName : profile?.display_name)?.trim() || '사용자'}
                </Text>
              </View>
              {isProfileEditing ? (
                <Pressable
                  style={[styles.smallSaveButton, savePending && styles.smallActionButtonDisabled]}
                  onPress={() => void handleSave()}
                  disabled={savePending}
                >
                  {savePending ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.smallSaveButtonText}>저장</Text>
                  )}
                </Pressable>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="기본 프로필 설정"
                  style={[styles.profileSettingsButton, isEditing && styles.smallActionButtonDisabled]}
                  onPress={() => handleStartEdit('profile')}
                  disabled={isEditing}
                >
                  <Ionicons name="settings-outline" size={18} color={colors.text} />
                </Pressable>
              )}
            </View>
            <Text style={styles.sub} numberOfLines={1}>@{profile?.username ?? 'user'}</Text>
            <Text style={styles.profileEmail} numberOfLines={1}>{profile?.email ?? '이메일 미입력'}</Text>
            <View style={styles.profileBadgeRow}>
              {profileHighlights.map((item) => (
                <View key={item.label} style={styles.profileBadge}>
                  <Text style={styles.profileBadgeText}>{item.label} · {item.value}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        {isProfileEditing ? (
          <View style={styles.profileSettingsPanel}>
            <Text style={styles.helperLabel}>이름</Text>
            <TextInput
              style={styles.input}
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="이름"
              placeholderTextColor={colors.muted}
            />

            <Text style={styles.helperLabel}>성별</Text>
            <View style={styles.chipWrap}>
              {GENDER_OPTIONS.map((option) => (
                <Pressable
                  key={option.value}
                  style={[styles.chip, gender === option.value && styles.chipActive]}
                  onPress={() => setGender(option.value)}
                >
                  <Text style={[styles.chipText, gender === option.value && styles.chipTextActive]}>
                    {option.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.helperLabel}>연령대</Text>
            <View style={styles.chipWrap}>
              {AGE_GROUP_OPTIONS.map((option) => (
                <Pressable
                  key={option.value}
                  style={[styles.chip, ageGroup === option.value && styles.chipActive]}
                  onPress={() => setAgeGroup(option.value)}
                >
                  <Text style={[styles.chipText, ageGroup === option.value && styles.chipTextActive]}>
                    {option.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.readonlyProfileList}>
              <View style={styles.readonlyProfileRow}>
                <Text style={styles.readonlyProfileLabel}>아이디</Text>
                <Text style={styles.readonlyProfileValue} numberOfLines={1}>{profile?.username ?? 'user'}</Text>
              </View>
              <View style={styles.readonlyProfileRow}>
                <Text style={styles.readonlyProfileLabel}>이메일</Text>
                <Text style={styles.readonlyProfileValue} numberOfLines={1}>{profile?.email ?? '-'}</Text>
              </View>
            </View>
          </View>
        ) : null}
      </SurfaceCard>

      {profileMessage ? <InfoBanner title="완료" body={profileMessage} /> : null}
      {profileError ? <InfoBanner title="다시 확인해 주세요" body={profileError} tone="error" /> : null}

      {!isProfileEditing ? (
        <SurfaceCard style={styles.bodyInfoCard} padding={layout.cardPadding}>
          <View style={styles.sectionTitleRow}>
            <View style={styles.sectionTitleBlock}>
              <Text style={styles.sectionEyebrow}>BODY PROFILE</Text>
              <Text style={styles.sectionTitle}>신체 정보</Text>
              <Text style={styles.sectionDescription}>추천과 피팅에 참고할 기본 정보예요.</Text>
            </View>
            {isBodyEditing ? (
              <Pressable
                style={[styles.smallSaveButton, savePending && styles.smallActionButtonDisabled]}
                onPress={() => void handleSave()}
                disabled={savePending}
              >
                {savePending ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.smallSaveButtonText}>저장</Text>
                )}
              </Pressable>
            ) : (
              <Pressable style={styles.smallEditButton} onPress={() => handleStartEdit('body')} disabled={isEditing}>
                <Ionicons name="create-outline" size={16} color={colors.text} />
              </Pressable>
            )}
          </View>

          {isBodyEditing ? (
            <View style={[styles.row, layout.isCompact && styles.stackRow]}>
              <View style={styles.selectorGroup}>
                <Text style={styles.helperLabel}>키</Text>
                <TextInput
                  style={styles.input}
                  value={heightCm}
                  onChangeText={setHeightCm}
                  placeholder="cm"
                  placeholderTextColor={colors.muted}
                  keyboardType="number-pad"
                />
              </View>

              <View style={styles.selectorGroup}>
                <Text style={styles.helperLabel}>몸무게</Text>
                <TextInput
                  style={styles.input}
                  value={weightKg}
                  onChangeText={setWeightKg}
                  placeholder="kg"
                  placeholderTextColor={colors.muted}
                  keyboardType="number-pad"
                />
              </View>
            </View>
          ) : (
            <View style={styles.bodyInfoGrid}>
              {bodyInfoItems.map((item) => (
                <View key={item.label} style={styles.bodyInfoMetric}>
                  <Text style={styles.bodyInfoLabel}>{item.label}</Text>
                  <Text style={styles.bodyInfoValue}>{item.value}</Text>
                </View>
              ))}
            </View>
          )}
        </SurfaceCard>
      ) : null}

      {!isEditing ? (
        <>
          <SurfaceCard style={styles.menuSection} padding={0}>
            <Text style={styles.menuSectionTitle}>계정</Text>
            <Pressable style={styles.menuRow} onPress={() => router.push('/chat')}>
              <View style={styles.menuIconBox}>
                <Ionicons name="chatbubble-outline" size={18} color={colors.text} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>채팅</Text>
                <Text style={styles.menuSubtitle}>거래 대화를 이어서 관리해요.</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
            <Pressable style={styles.menuRow} onPress={() => router.push('/recommendation-history')}>
              <View style={styles.menuIconBox}>
                <Ionicons name="sparkles-outline" size={18} color={colors.text} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>추천 기록</Text>
                <Text style={styles.menuSubtitle}>지난 추천 결과를 다시 봐요.</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          </SurfaceCard>

          <SurfaceCard style={styles.menuSection} padding={0}>
            <Text style={styles.menuSectionTitle}>커뮤니티 관리</Text>
            <Pressable
              style={styles.menuRow}
              onPress={() => router.push({ pathname: '/community-library', params: { view: 'mine' } } as never)}
            >
              <View style={styles.menuIconBox}>
                <Ionicons name="grid-outline" size={18} color={colors.text} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>내 게시글</Text>
                <Text style={styles.menuSubtitle}>내가 올린 스타일을 다시 봐요.</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
            <Pressable
              style={styles.menuRow}
              onPress={() => router.push({ pathname: '/community-library', params: { view: 'saved' } } as never)}
            >
              <View style={styles.menuIconBox}>
                <Ionicons name="bookmark-outline" size={18} color={colors.text} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>저장한 게시글</Text>
                <Text style={styles.menuSubtitle}>저장한 스타일을 다시 봐요.</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
            <Pressable
              style={styles.menuRow}
              onPress={() => router.push({ pathname: '/community-library', params: { view: 'liked' } } as never)}
            >
              <View style={styles.menuIconBox}>
                <Ionicons name="heart-outline" size={18} color={colors.text} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>좋아요한 게시글</Text>
                <Text style={styles.menuSubtitle}>마음에 든 룩을 다시 봐요.</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
            <Pressable
              style={styles.menuRow}
              onPress={() => router.push({ pathname: '/community-library', params: { view: 'hidden' } } as never)}
            >
              <View style={styles.menuIconBox}>
                <Ionicons name="eye-off-outline" size={18} color={colors.text} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>숨긴 게시글</Text>
                <Text style={styles.menuSubtitle}>숨긴 글을 다시 관리해요.</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
            <Pressable
              style={styles.menuRow}
              onPress={() => router.push({ pathname: '/community-library', params: { view: 'blocked' } } as never)}
            >
              <View style={styles.menuIconBox}>
                <Ionicons name="ban-outline" size={18} color={colors.text} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>차단한 사용자</Text>
                <Text style={styles.menuSubtitle}>차단한 계정을 관리해요.</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          </SurfaceCard>

          <SurfaceCard style={styles.menuSection} padding={0}>
            <Text style={styles.menuSectionTitle}>결제</Text>
            <Pressable style={styles.menuRow} onPress={() => setRechargeSheetVisible(true)}>
              <View style={styles.menuIconBoxDark}>
                <Ionicons name="card-outline" size={18} color="#fff" />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>WH Pay</Text>
                <Text style={styles.menuSubtitle}>현재 잔액 {formatWonAmount(profile?.virtual_balance)}</Text>
              </View>
              <Text style={styles.menuActionText}>충전</Text>
            </Pressable>
            <Pressable
              style={styles.menuRow}
              onPress={() => void openPinSetupSheet()}
              disabled={pinSetupPending}
            >
              <View style={styles.menuIconBox}>
                <Ionicons name="keypad-outline" size={18} color={colors.text} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>{getPinMenuTitle(paymentPinConfigured)}</Text>
                <Text style={styles.menuSubtitle}>{getPinMenuSubtitle(paymentPinConfigured)}</Text>
              </View>
              {pinSetupPending ? (
                <ActivityIndicator size="small" color={colors.text} />
              ) : (
                <View style={styles.pinStatusGroup}>
                  <View style={[styles.pinStatusPill, paymentPinConfigured === true && styles.pinStatusPillReady]}>
                    <Text style={styles.pinStatusText}>{getPinStatusLabel(paymentPinConfigured)}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </View>
              )}
            </Pressable>
            <Pressable
              style={styles.menuRow}
              onPress={() => router.push({ pathname: '/payment-history', params: { view: 'orders' } } as never)}
            >
              <View style={styles.menuIconBox}>
                <Ionicons name="receipt-outline" size={18} color={colors.text} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>중고 거래 내역</Text>
                <Text style={styles.menuSubtitle}>마켓 결제와 거래 상태를 봐요.</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
            <Pressable
              style={styles.menuRow}
              onPress={() => router.push({ pathname: '/payment-history', params: { view: 'ledger' } } as never)}
            >
              <View style={styles.menuIconBox}>
                <Ionicons name="wallet-outline" size={18} color={colors.text} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>WH Pay 내역</Text>
                <Text style={styles.menuSubtitle}>입금과 결제 흐름을 봐요.</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          </SurfaceCard>

          <SurfaceCard style={styles.dashboardCard} padding={layout.cardPadding}>
            <View style={styles.sectionTitleBlock}>
              <Text style={styles.sectionEyebrow}>ACTIVITY</Text>
              <Text style={styles.sectionTitle}>내 활동 대시보드</Text>
              <Text style={styles.sectionDescription}>
                옷장, 코디, 커뮤니티, 마켓 활동을 한눈에 봐요.
              </Text>
            </View>
            <View style={styles.dashboardGrid}>
              {dashboardMetrics.map((metric) => (
                <View key={metric.label} style={styles.dashboardMetric}>
                  <View style={styles.dashboardIcon}>
                    <Ionicons name={metric.icon} size={18} color={colors.text} />
                  </View>
                  <Text style={styles.dashboardValue}>{metric.value}</Text>
                  <Text style={styles.dashboardLabel}>{metric.label}</Text>
                  <Text style={styles.dashboardCaption}>{metric.caption}</Text>
                </View>
              ))}
            </View>
          </SurfaceCard>

          <SurfaceCard style={styles.menuSection} padding={0}>
            <Text style={styles.menuSectionTitle}>설정</Text>
            <Pressable style={styles.menuRow} onPress={handleLogout}>
              <View style={styles.menuIconBoxDanger}>
                <Ionicons name="log-out-outline" size={18} color={colors.danger} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>로그아웃</Text>
                <Text style={styles.menuSubtitle}>현재 계정에서 로그아웃해요.</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
            <Pressable
              style={styles.menuRow}
              onPress={handleDeleteAccount}
              disabled={withdrawPending}
            >
              <View style={styles.menuIconBoxDanger}>
                <Ionicons name="person-remove-outline" size={18} color={colors.danger} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitleDanger}>회원탈퇴</Text>
                <Text style={styles.menuSubtitle}>계정을 탈퇴하고 앱에서 나가요.</Text>
              </View>
              {withdrawPending ? (
                <ActivityIndicator size="small" color={colors.danger} />
              ) : (
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              )}
            </Pressable>
          </SurfaceCard>
        </>
      ) : null}

      <PinPadBottomSheet
        visible={pinSetupVisible}
        title={getPinFlowTitle(paymentPinConfigured)}
        subtitle={getPinSetupSubtitle(pinSetupStep)}
        value={pinInputValue}
        loading={pinSetupPending}
        errorText={pinSetupErrorText}
        helperText={getPinHelperText(pinSetupStep)}
        supportingContent={(
          <View style={styles.pinSetupContextCard}>
            <View style={styles.pinSetupProgressRow}>
              <View style={styles.pinSetupProgressIcon}>
                <Ionicons name="shield-checkmark-outline" size={17} color={colors.text} />
              </View>
              <View style={styles.pinSetupProgressCopy}>
                <Text style={styles.pinSetupProgressLabel}>
                  {getPinStepNumber(pinSetupStep, paymentPinConfigured)} / {paymentPinConfigured ? 3 : 2}
                </Text>
                <Text style={styles.pinSetupProgressTitle}>{getPinStepLabel(pinSetupStep)}</Text>
              </View>
            </View>
            <View style={styles.pinSetupStepTrack}>
              {Array.from({ length: paymentPinConfigured ? 3 : 2 }, (_, index) => {
                const active = index < getPinStepNumber(pinSetupStep, paymentPinConfigured);

                return <View key={index} style={[styles.pinSetupStepBar, active && styles.pinSetupStepBarActive]} />;
              })}
            </View>
            <View style={styles.pinSetupNoteList}>
              {PIN_SECURITY_NOTES.map((note) => (
                <View key={note} style={styles.pinSetupNoteRow}>
                  <Ionicons name="lock-closed-outline" size={13} color={colors.muted} />
                  <Text style={styles.pinSetupNoteText}>{note}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
        onChange={setPinInputValue}
        onSubmit={(pin) => void handleSubmitPaymentPin(pin)}
        onClose={() => void handleClosePinSetupSheet()}
      />

      <RechargeBottomSheet
        visible={rechargeSheetVisible}
        amount={rechargeAmount}
        currentBalance={profile?.virtual_balance}
        loading={rechargePending}
        onAmountChange={setRechargeAmount}
        onSubmit={() => void handleRechargeWallet()}
        onClose={() => {
          if (!rechargePending) {
            setRechargeSheetVisible(false);
          }
        }}
      />
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  centerState: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  centerText: { fontSize: 13, color: colors.muted },
  profileCard: {
    padding: spacing.xl,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: spacing.md,
    ...shadows.card,
  },
  profileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatarContainer: {
    position: 'relative',
  },
  profilePhoto: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profilePhotoImage: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: colors.primarySoft,
  },
  avatarEditButton: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.surface,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profilePhotoPlaceholder: { ...fontStyles.bold, fontSize: 13, color: colors.textSoft },
  profileCopy: {
    flex: 1,
    minWidth: 0,
  },
  profileNameRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  profileNameCopy: {
    flex: 1,
    minWidth: 0,
  },
  profileEyebrow: {
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1.1,
    ...fontStyles.bold,
    color: colors.accent,
  },
  name: { ...fontStyles.bold, marginTop: 4, fontSize: 23, lineHeight: 29, color: colors.text },
  sub: { marginTop: 3, fontSize: 13, color: colors.muted },
  profileEmail: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  profileSettingsButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileBadgeRow: {
    marginTop: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  profileBadge: {
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  profileBadgeText: {
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    color: colors.textSoft,
  },
  profileSettingsPanel: {
    marginTop: spacing.lg,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  menuSection: {
    marginBottom: spacing.md,
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  menuSectionTitle: {
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  menuRow: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.surface,
  },
  menuIconBox: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuIconBoxDark: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuIconBoxDanger: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: '#fef2f2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuCopy: {
    flex: 1,
    minWidth: 0,
  },
  menuTitle: {
    fontSize: 14,
    lineHeight: 20,
    ...fontStyles.bold,
    color: colors.text,
  },
  menuTitleDanger: {
    fontSize: 14,
    lineHeight: 20,
    ...fontStyles.bold,
    color: colors.danger,
  },
  menuSubtitle: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  menuActionText: {
    fontSize: 12,
    lineHeight: 17,
    ...fontStyles.bold,
    color: colors.accent,
  },
  pinStatusGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pinStatusPill: {
    minHeight: 28,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  pinStatusPillReady: {
    backgroundColor: '#ecfdf5',
  },
  pinStatusText: {
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    color: colors.text,
  },
  dashboardCard: {
    marginBottom: spacing.lg,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  sectionTitleBlock: {
    flex: 1,
    minWidth: 0,
    marginBottom: spacing.md,
  },
  sectionEyebrow: {
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1.1,
    ...fontStyles.bold,
    color: colors.accent,
  },
  sectionTitle: {
    marginTop: 4,
    fontSize: 19,
    lineHeight: 25,
    ...fontStyles.bold,
    color: colors.text,
  },
  sectionDescription: {
    marginTop: 5,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  dashboardGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  dashboardMetric: {
    flexGrow: 1,
    minWidth: '47%',
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceSoft,
  },
  dashboardIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  dashboardValue: { ...fontStyles.bold, fontSize: 24, lineHeight: 30, color: colors.text },
  dashboardLabel: { ...fontStyles.bold, marginTop: 4, fontSize: 12, color: colors.text },
  dashboardCaption: { marginTop: 2, fontSize: 11, lineHeight: 15, color: colors.muted },
  bodyInfoCard: {
    marginBottom: spacing.md,
  },
  bodyInfoGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  bodyInfoMetric: {
    flex: 1,
    minHeight: 70,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceSoft,
    padding: spacing.md,
    justifyContent: 'center',
  },
  bodyInfoLabel: {
    fontSize: 12,
    lineHeight: 16,
    ...fontStyles.bold,
    color: colors.muted,
  },
  bodyInfoValue: {
    marginTop: 5,
    fontSize: 18,
    lineHeight: 24,
    ...fontStyles.bold,
    color: colors.text,
  },
  smallEditButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallSaveButton: {
    minWidth: 54,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  smallSaveButtonText: {
    fontSize: 12,
    lineHeight: 16,
    ...fontStyles.bold,
    color: '#fff',
  },
  smallActionButtonDisabled: {
    opacity: 0.58,
  },
  readonlyProfileList: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceSoft,
    overflow: 'hidden',
  },
  readonlyProfileRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  readonlyProfileLabel: {
    fontSize: 12,
    lineHeight: 17,
    ...fontStyles.bold,
    color: colors.muted,
  },
  readonlyProfileValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  stackRow: { flexDirection: 'column', alignItems: 'stretch' },
  inlineActionButton: { flex: 1, minHeight: 48, minWidth: 0 },
  screenContent: { gap: spacing.md },
  helperLabel: { ...fontStyles.bold, marginBottom: 8, fontSize: 12, color: colors.textSoft },
  input: {
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 16,
    marginBottom: 12,
    backgroundColor: colors.bg,
    color: colors.text,
  },
  row: { flexDirection: 'row', gap: 12 },
  selectorGroup: { flex: 1 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.md },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  chipActive: { backgroundColor: colors.text },
  chipText: { ...fontStyles.bold, fontSize: 12, color: colors.text },
  chipTextActive: { color: '#fff' },
  pinSetupContextCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceSoft,
    padding: spacing.md,
  },
  pinSetupProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pinSetupProgressIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinSetupProgressCopy: {
    flex: 1,
    minWidth: 0,
  },
  pinSetupProgressLabel: {
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    color: colors.muted,
  },
  pinSetupProgressTitle: {
    marginTop: 2,
    fontSize: 14,
    lineHeight: 20,
    ...fontStyles.bold,
    color: colors.text,
  },
  pinSetupStepTrack: {
    marginTop: spacing.md,
    flexDirection: 'row',
    gap: 6,
  },
  pinSetupStepBar: {
    flex: 1,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.line,
  },
  pinSetupStepBarActive: {
    backgroundColor: colors.text,
  },
  pinSetupNoteList: {
    marginTop: spacing.md,
    gap: 7,
  },
  pinSetupNoteRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  pinSetupNoteText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
  },
  rechargeRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  rechargeBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.38)',
  },
  rechargeSheet: {
    borderTopLeftRadius: layoutTokens.bottomSheetRadius,
    borderTopRightRadius: layoutTokens.bottomSheetRadius,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.xl,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 40 : 28,
  },
  rechargeHandle: {
    alignSelf: 'center',
    width: layoutTokens.bottomSheetHandleWidth,
    height: layoutTokens.bottomSheetHandleHeight,
    borderRadius: radius.pill,
    backgroundColor: colors.line,
    marginBottom: spacing.lg,
  },
  rechargeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: spacing.lg,
  },
  rechargeBrandMark: {
    width: 46,
    height: 46,
    borderRadius: radius.lg,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rechargeHeaderCopy: {
    flex: 1,
  },
  rechargeTitle: {
    fontSize: 20,
    lineHeight: 26,
    ...fontStyles.bold,
    color: colors.text,
  },
  rechargeSubtitle: {
    marginTop: 3,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  rechargeCloseButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rechargeSummaryCard: {
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.text,
    marginBottom: spacing.md,
  },
  rechargeSummaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  rechargeSummaryLabel: {
    fontSize: 12,
    ...fontStyles.bold,
    color: 'rgba(255,255,255,0.68)',
  },
  rechargeResetButton: {
    minHeight: 28,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  rechargeResetText: {
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    color: '#fff',
  },
  rechargeSummaryAmount: {
    marginTop: 8,
    fontSize: 26,
    lineHeight: 32,
    ...fontStyles.bold,
    color: '#fff',
  },
  rechargeBalanceRows: {
    marginTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.14)',
    paddingTop: spacing.sm,
    gap: 7,
  },
  rechargeBalanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  rechargeBalanceLabel: {
    fontSize: 11,
    lineHeight: 15,
    color: 'rgba(255,255,255,0.68)',
  },
  rechargeBalanceValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12,
    lineHeight: 17,
    ...fontStyles.bold,
    color: '#fff',
  },
  rechargeAmountGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.md,
  },
  rechargeAmountChipMotion: {
    flexGrow: 1,
    minWidth: '47%',
  },
  rechargeAmountChip: {
    width: '100%',
    minHeight: 46,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.textSoft,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  rechargeAmountChipPressed: {
    borderWidth: 2,
    borderColor: colors.text,
    backgroundColor: colors.primarySoft,
    ...shadows.card,
  },
  rechargeAmountChipDisabled: {
    opacity: 0.55,
  },
  rechargeAmountText: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  rechargeInputLabel: {
    marginBottom: 8,
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.textSoft,
  },
  rechargeInput: {
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 16,
    backgroundColor: colors.bg,
    color: colors.text,
    fontSize: 15,
    marginBottom: spacing.md,
  },
  rechargeMetaRows: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    marginBottom: spacing.md,
  },
  rechargeMetaRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  rechargeMetaLabel: {
    fontSize: 12,
    ...fontStyles.bold,
    color: colors.muted,
  },
  rechargeMetaValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  rechargeSubmitButton: {
    marginTop: 2,
  },
});
