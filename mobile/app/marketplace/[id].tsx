import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PinPadBottomSheet } from '../../src/components/PinPadBottomSheet';
import { ScreenScrollView } from '../../src/components/screen';
import { ActionButton, BackButton, BottomActionBar, ImageFallback, InfoBanner, SectionHeader, StatusPill, SurfaceCard, getPressedStyle } from '../../src/components/ui';
import {
  ApiError,
  cancelPayment,
  createChatRoom,
  createPaymentOrder,
  deleteMarketplaceItem,
  getAuthenticatedUser,
  getMarketplaceItem,
  getPaymentPinStatus,
  updateMarketplaceItem,
  verifyPayment,
} from '../../src/services/api';
import { formatCurrencyAmount, getMarketplaceConditionLabel, getMarketplaceStatusLabel } from '../../src/services/display-formatters';
import { getApiErrorMessage } from '../../src/services/error-messages';
import { resolveRenderableMediaUrl } from '../../src/services/media-url';
import { goBackOrReplace } from '../../src/navigation/back';
import type {
  ClothingCategory,
  CreatePaymentOrderResponseData,
  DecimalAmount,
  MarketplaceCondition,
  MarketplaceItem,
  MarketplaceStatus,
  PaymentSession,
} from '../../src/services/types';
import { getClothingCategoryLabel } from '../../src/services/clothing-labels';
import { useConfirmationDialog } from '../../src/state/confirmation-dialog-context';
import { useSession } from '../../src/state/session-context';
import { useResponsiveLayout } from '../../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../../src/theme/tokens';

const CONDITION_OPTIONS: MarketplaceCondition[] = ['new', 'like_new', 'good', 'fair', 'worn'];

function isMutableStatus(status: MarketplaceStatus) {
  return status !== 'removed' && status !== 'sold';
}

function buildInternalImpUid(orderId: string) {
  return `whpay_${orderId}_${Date.now()}`;
}

function getFiniteAmountNumber(value: DecimalAmount | null | undefined) {
  if (value == null) {
    return 0;
  }

  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function formatWonAmount(value: DecimalAmount | null | undefined) {
  return formatCurrencyAmount(getFiniteAmountNumber(value), 'KRW');
}

function ProductInfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.productInfoRow}>
      <Text style={styles.productInfoLabel}>{label}</Text>
      <Text style={styles.productInfoValue} numberOfLines={2}>{value}</Text>
    </View>
  );
}

function getListingCategoryLabel(category: ClothingCategory | null | undefined) {
  return category ? getClothingCategoryLabel(category) : '카테고리 없음';
}

export default function MarketplaceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const listingId = Array.isArray(id) ? id[0] : id;
  const { accessToken, isAuthenticated, user } = useSession();
  const { showConfirmation } = useConfirmationDialog();
  const layout = useResponsiveLayout();

  const [item, setItem] = useState<MarketplaceItem | null>(null);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageLoadFailed, setImageLoadFailed] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [condition, setCondition] = useState<MarketplaceCondition>('good');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [connectingChat, setConnectingChat] = useState(false);
  const [creatingPaymentOrder, setCreatingPaymentOrder] = useState(false);
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [paymentOrder, setPaymentOrder] = useState<CreatePaymentOrderResponseData['order'] | null>(null);
  const [paymentSession, setPaymentSession] = useState<PaymentSession | null>(null);
  const [paymentWalletBalance, setPaymentWalletBalance] = useState<DecimalAmount | null>(null);
  const [paymentPin, setPaymentPin] = useState('');
  const [pinSheetVisible, setPinSheetVisible] = useState(false);
  const [pinErrorText, setPinErrorText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !listingId) {
      setItem(null);
      setImageUri(null);
      setImageLoadFailed(false);
      return;
    }

    let cancelled = false;

    const loadItem = async () => {
      setLoading(true);
      setError(null);

      try {
        const response = await getMarketplaceItem(accessToken, listingId);
        const nextImageUri = await resolveRenderableMediaUrl(accessToken, response.data.image_url);

        if (cancelled) {
          return;
        }

        setItem(response.data);
        setImageUri(nextImageUri);
        setImageLoadFailed(false);
        setTitle(response.data.title);
        setDescription(response.data.description ?? '');
        setPrice(String(response.data.price));
        setCondition(response.data.condition);
      } catch (error) {
        if (cancelled) {
          return;
        }

        setError(getApiErrorMessage(error, '상품 정보를 불러오지 못했어요.'));
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadItem();

    return () => {
      cancelled = true;
    };
  }, [accessToken, listingId]);

  const isSeller = item?.seller_user_id === user?.id;
  const canEditFields = isSeller && item ? isMutableStatus(item.status) : false;
  const canPublish = isSeller && item?.status === 'draft';
  const canRemove = isSeller && item?.status !== 'sold';
  const canContactSeller = Boolean(
    accessToken && item && !isSeller && item.status === 'active'
  );
  const canPurchase = Boolean(accessToken && item && !isSeller && item.status === 'active');
  const canUseAiStyling = Boolean(accessToken && item && !isSeller && item.status === 'active');
  const showBuyerBottomBar = canContactSeller || canPurchase;

  const syncItem = (nextItem: MarketplaceItem) => {
    setItem(nextItem);
    setTitle(nextItem.title);
    setDescription(nextItem.description ?? '');
    setPrice(String(nextItem.price));
    setCondition(nextItem.condition);
  };

  const handleSave = async () => {
    if (!accessToken || !listingId) {
      setError('로그인이 필요해요.');
      return;
    }

    setSaving(true);
    setError(null);
    setMessage(null);

    try {
      const response = await updateMarketplaceItem(accessToken, listingId, {
        title: title.trim(),
        description: description.trim() || null,
        price: Number(price),
        condition,
      });

      syncItem(response.data);
      goBackOrReplace(router, '/marketplace');
    } catch (error) {
      setError(getApiErrorMessage(error, '변경사항이 저장되지 않았어요.'));
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!accessToken || !listingId) {
      setError('로그인이 필요해요.');
      return;
    }

    setPublishing(true);
    setError(null);
    setMessage(null);

    try {
      const response = await updateMarketplaceItem(accessToken, listingId, {
        status: 'active',
      });

      syncItem(response.data);
      goBackOrReplace(router, '/marketplace');
    } catch (error) {
      setError(getApiErrorMessage(error, '상품이 게시되지 않았어요.'));
    } finally {
      setPublishing(false);
    }
  };

  const handleRemove = async () => {
    if (!accessToken || !listingId) {
      setError('로그인이 필요해요.');
      return;
    }

    const confirmed = await showConfirmation({
      title: '상품을 내릴까요?',
      body: '내린 상품은 마켓에 보이지 않아요. 판매 완료 상품은 내릴 수 없어요.',
      confirmLabel: '내리기',
      destructive: true,
      icon: 'trash-outline',
    });

    if (!confirmed) {
      return;
    }

    setRemoving(true);
    setError(null);
    setMessage(null);

    try {
      await deleteMarketplaceItem(accessToken, listingId);
      if (item) {
        const nextItem: MarketplaceItem = {
          ...item,
          status: 'removed',
        };
        syncItem(nextItem);
      }
      goBackOrReplace(router, '/marketplace');
    } catch (error) {
      setError(getApiErrorMessage(error, '상품을 내리지 못했어요.'));
    } finally {
      setRemoving(false);
    }
  };

  const handleContactSeller = async () => {
    if (!accessToken || !item) {
      setError('로그인이 필요해요.');
      return;
    }

    setConnectingChat(true);
    setError(null);
    setMessage(null);

    try {
      const response = await createChatRoom(accessToken, {
        marketplace_item_id: item.id,
      });

      router.push(`/chat/${response.data.id}`);
    } catch (error) {
      setError(getApiErrorMessage(error, '채팅을 열지 못했어요.'));
    } finally {
      setConnectingChat(false);
    }
  };

  const handleOpenRecommendation = () => {
    if (!item) {
      return;
    }

    router.push({
      pathname: '/recommend',
      params: {
        sourceMarketplaceItemId: item.id,
      },
    });
  };

  const handleOpenVirtualTryOn = () => {
    if (!item) {
      return;
    }

    router.push({
      pathname: '/virtual-fitting',
      params: {
        marketplaceItemId: item.id,
      },
    });
  };

  const resetPaymentSheet = () => {
    setPinSheetVisible(false);
    setPaymentPin('');
    setPinErrorText(null);
  };

  const handleClosePaymentSheet = async () => {
    const pendingOrder = paymentOrder;

    if (pendingOrder?.status === 'pending') {
      const confirmed = await showConfirmation({
        title: '결제를 취소할까요?',
        body: 'PIN 입력을 닫으면 WH Pay 결제가 취소돼요.',
        confirmLabel: '결제 취소',
        destructive: true,
        icon: 'close-circle-outline',
      });

      if (!confirmed) {
        return;
      }
    }

    setError(null);
    setMessage(null);
    resetPaymentSheet();
    setPaymentOrder(null);
    setPaymentSession(null);
    setPaymentWalletBalance(null);

    if (!accessToken || !pendingOrder || pendingOrder.status !== 'pending') {
      return;
    }

    try {
      await cancelPayment(accessToken, {
        order_id: pendingOrder.id,
        reason: 'user_closed_pin_sheet',
      });
      setMessage('결제를 취소했어요.');
    } catch (cancelError) {
      setError(getApiErrorMessage(cancelError, '결제를 취소하지 못했어요.'));
    }
  };

  const handlePurchase = async () => {
    if (!accessToken || !item) {
      setError('로그인 후 구매해요.');
      return;
    }

    setCreatingPaymentOrder(true);
    setError(null);
    setMessage(null);
    setPinErrorText(null);
    setPaymentOrder(null);
    setPaymentSession(null);
    setPaymentWalletBalance(null);
    setPaymentPin('');

    try {
      const [profileResponse, pinStatusResponse] = await Promise.all([
        getAuthenticatedUser(accessToken),
        getPaymentPinStatus(accessToken),
      ]);
      const walletBalance = profileResponse.data.virtual_balance;
      const balanceNumber = getFiniteAmountNumber(walletBalance);
      const priceNumber = getFiniteAmountNumber(item.price);

      if (!pinStatusResponse.data.configured) {
        const confirmed = await showConfirmation({
          title: '결제 PIN을 설정할까요?',
          body: 'WH Pay 결제에는 6자리 PIN이 필요해요.',
          confirmLabel: 'PIN 설정하기',
          icon: 'keypad-outline',
        });

        if (confirmed) {
          router.push({ pathname: '/profile', params: { whPayAction: 'pin' } } as never);
        }
        return;
      }

      if (balanceNumber < priceNumber) {
        const shortage = Math.max(priceNumber - balanceNumber, 0);
        const confirmed = await showConfirmation({
          title: '잔액을 충전할까요?',
          body: `${formatWonAmount(shortage)}이 부족해요. 충전 후 구매를 이어갈 수 있어요.`,
          confirmLabel: '충전하기',
          icon: 'wallet-outline',
        });

        if (confirmed) {
          router.push({ pathname: '/profile', params: { whPayAction: 'recharge' } } as never);
        }
        return;
      }

      const confirmed = await showConfirmation({
        title: 'WH Pay로 결제할까요?',
        body: `${item.title} · ${formatWonAmount(item.price)} 결제를 시작해요.`,
        confirmLabel: 'PIN 입력',
        icon: 'card-outline',
      });

      if (!confirmed) {
        return;
      }

      const response = await createPaymentOrder(accessToken, {
        item_id: item.id,
        pg_provider: 'whpay',
      });

      setPaymentOrder(response.data.order);
      setPaymentSession(response.data.payment_session);
      setPaymentWalletBalance(walletBalance);
      setMessage(null);
      setPinSheetVisible(true);
    } catch (error) {
      setError(getApiErrorMessage(error, '결제를 시작하지 못했어요.'));
    } finally {
      setCreatingPaymentOrder(false);
    }
  };

  const handleVerifyPayment = async (pin: string) => {
    if (!accessToken || !paymentOrder || !paymentSession) {
      resetPaymentSheet();
      setError('결제를 다시 시도해 주세요.');
      return;
    }

    setVerifyingPayment(true);
    setError(null);
    setMessage(null);
    setPinErrorText(null);

    try {
      const response = await verifyPayment(accessToken, {
        order_id: paymentOrder.id,
        imp_uid: buildInternalImpUid(paymentOrder.id),
        merchant_uid: paymentSession.merchant_uid,
        pg_provider: paymentSession.pg_provider,
        payment_pin: pin,
      });

      resetPaymentSheet();
      setPaymentOrder(null);
      setPaymentSession(null);
      setPaymentWalletBalance(null);

      if (item) {
        syncItem({
          ...item,
          status: 'sold',
          updated_at: response.data.order.updated_at,
        });
      }

      setMessage('결제가 완료됐어요. 거래 내역에서 확인할 수 있어요.');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'PAYMENT_PIN_INVALID') {
        setPaymentPin('');
        setPinErrorText(getApiErrorMessage(error, '결제 PIN이 맞지 않아요.'));
        return;
      }

      resetPaymentSheet();
      setPaymentOrder(null);
      setPaymentSession(null);
      setPaymentWalletBalance(null);
      setError(getApiErrorMessage(error, '결제가 완료되지 않았어요.'));
    } finally {
      setVerifyingPayment(false);
    }
  };

  return (
    <View style={styles.screenRoot}>
      <ScreenScrollView contentContainerStyle={showBuyerBottomBar ? { paddingBottom: layout.bottomInset + 112 } : undefined}>
        <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/marketplace')} />

        <SurfaceCard style={styles.heroCard}>
        <Text style={styles.eyebrow}>마켓</Text>
        <Text style={styles.title}>상품 상세</Text>

        {!isAuthenticated ? (
          <View style={styles.noteCard}>
            <Text style={styles.noteTitle}>로그인해 주세요</Text>
            <Text style={styles.noteText}>로그인하면 거래를 시작할 수 있어요.</Text>
          </View>
        ) : item?.status === 'draft' && isSeller ? (
          <View style={styles.noteCard}>
            <Text style={styles.noteTitle}>임시 저장</Text>
            <Text style={styles.noteText}>
              게시 전까지 비공개예요.
            </Text>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={colors.text} />
            <Text style={styles.loadingText}>불러오는 중이에요</Text>
          </View>
        ) : item ? (
          <>
            {imageUri && !imageLoadFailed ? (
              <Image
                source={{ uri: imageUri }}
                style={styles.itemImage}
                resizeMode="cover"
                onError={() => setImageLoadFailed(true)}
              />
            ) : (
              <ImageFallback label="사진 없음" style={[styles.itemImage, styles.itemImageFallback]} />
            )}
            <View style={styles.badgeRow}>
              <StatusPill label={getMarketplaceStatusLabel(item.status)} tone={item.status === 'sold' ? 'danger' : 'default'} />
              <StatusPill label={getMarketplaceConditionLabel(item.condition)} tone="default" />
              {item.category ? <StatusPill label={getListingCategoryLabel(item.category)} tone="default" /> : null}
            </View>
            <View style={styles.heroSummary}>
              <Text style={styles.heroItemTitle} numberOfLines={2}>{item.title}</Text>
              <Text style={styles.heroPrice}>{formatWonAmount(item.price)}</Text>
            </View>
          </>
        ) : null}
        </SurfaceCard>

        {message && item?.status !== 'sold' ? <InfoBanner title="완료" body={message} /> : null}
        {error ? <InfoBanner title="다시 확인해 주세요" body={error} tone="error" /> : null}

        {item?.status === 'sold' ? (
          <InfoBanner title="판매 완료" body="다른 상품을 둘러볼 수 있어요." />
        ) : null}

        {item?.status === 'sold' && message ? (
          <SurfaceCard tone="soft" style={styles.paymentDoneCard}>
          <Text style={styles.paymentDoneTitle}>거래가 완료됐어요</Text>
          <Text style={styles.paymentDoneText}>결제 내역에서 거래 상태를 볼 수 있어요.</Text>
          <ActionButton
            title="결제 내역 보기"
            icon="receipt-outline"
            variant="secondary"
            onPress={() => router.push({ pathname: '/payment-history', params: { view: 'orders' } } as never)}
            style={styles.paymentDoneButton}
          />
          </SurfaceCard>
        ) : null}

        {canUseAiStyling ? (
          <SurfaceCard tone="soft" style={styles.aiStylingCard}>
          <View style={styles.aiStylingHeader}>
            <View style={styles.aiStylingIcon}>
              <Ionicons name="sparkles" size={18} color={colors.accent} />
            </View>
            <View style={styles.aiStylingCopy}>
              <Text style={styles.aiStylingEyebrow}>AI STYLING</Text>
              <Text style={styles.aiStylingTitle}>내 옷장과 어울릴까요?</Text>
              <Text style={styles.aiStylingText}>
                추천받고 바로 입혀볼 수 있어요.
              </Text>
            </View>
          </View>
          <View style={styles.aiActionRow}>
            <ActionButton
              title="내 옷장 추천"
              icon="sparkles-outline"
              onPress={handleOpenRecommendation}
              style={styles.aiActionButton}
            />
            <ActionButton
              title="바로 피팅"
              icon="shirt-outline"
              onPress={handleOpenVirtualTryOn}
              style={styles.aiActionButton}
            />
          </View>
          </SurfaceCard>
        ) : null}

        <SurfaceCard style={styles.sectionCard}>
        <SectionHeader
          title={isSeller ? '판매 관리' : '상품 정보'}
          subtitle={isSeller ? '가격과 상태를 관리해요' : undefined}
        />

        {isSeller ? (
          <>
            <TextInput
              style={[styles.input, !canEditFields && styles.inputDisabled]}
              value={title}
              onChangeText={setTitle}
              editable={Boolean(canEditFields)}
              placeholder="상품 제목"
              placeholderTextColor={colors.muted}
            />
            <TextInput
              style={[styles.input, styles.multilineInput, !canEditFields && styles.inputDisabled]}
              value={description}
              onChangeText={setDescription}
              editable={Boolean(canEditFields)}
              placeholder="설명"
              placeholderTextColor={colors.muted}
              multiline
            />
            <TextInput
              style={[styles.input, !canEditFields && styles.inputDisabled]}
              value={price}
              onChangeText={setPrice}
              editable={Boolean(canEditFields)}
              placeholder="가격"
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
            />

            <Text style={styles.label}>상품 상태</Text>
            <View style={styles.chipWrap}>
              {CONDITION_OPTIONS.map((option) => {
                const selected = condition === option;

                return (
                  <Pressable
                    key={option}
                    style={({ pressed }) => [
                      styles.chip,
                      selected && styles.chipActive,
                      !canEditFields && styles.chipDisabled,
                      getPressedStyle(pressed, !canEditFields),
                    ]}
                    onPress={() => {
                      if (canEditFields) {
                        setCondition(option);
                      }
                    }}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextActive]}>{getMarketplaceConditionLabel(option)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : item ? (
          <View style={styles.productInfoStack}>
            <View style={styles.productDescriptionCard}>
              <Text style={styles.productDescriptionLabel}>설명</Text>
              <Text style={styles.productDescriptionText}>
                {item.description?.trim() || '판매자 설명이 없어요. 채팅으로 상태를 확인해 보세요.'}
              </Text>
            </View>
            <View style={styles.productInfoGrid}>
              <ProductInfoRow label="가격" value={formatWonAmount(item.price)} />
              <ProductInfoRow label="카테고리" value={getListingCategoryLabel(item.category)} />
              <ProductInfoRow label="상태" value={getMarketplaceConditionLabel(item.condition)} />
              <ProductInfoRow label="판매 상태" value={getMarketplaceStatusLabel(item.status)} />
            </View>
          </View>
        ) : null}

        {isSeller ? (
          <View style={styles.actionStack}>
            <ActionButton
              title={saving ? '저장 중' : '저장'}
              loading={saving}
              onPress={() => void handleSave()}
              disabled={!canEditFields || loading}
              style={styles.fullWidthButton}
            />

            {canPublish ? (
              <ActionButton
                title={publishing ? '게시 중' : '게시'}
                loading={publishing}
                variant="secondary"
                onPress={() => void handlePublish()}
                disabled={loading}
                style={styles.fullWidthButton}
              />
            ) : null}

            {canRemove ? (
              <ActionButton
                title={removing ? '내리는 중' : '내리기'}
                loading={removing}
                variant="danger"
                onPress={() => void handleRemove()}
                disabled={loading}
                style={styles.fullWidthButton}
              />
            ) : null}
          </View>
        ) : null}

        </SurfaceCard>

        <PinPadBottomSheet
        visible={pinSheetVisible}
        title="WH Pay"
        subtitle={`${formatWonAmount(paymentSession?.amount ?? item?.price)} 결제를 확인할게요.`}
        value={paymentPin}
        loading={verifyingPayment}
        errorText={pinErrorText}
        supportingContent={(
          <View style={styles.paymentContextCard}>
            <View style={styles.paymentContextRow}>
              <Text style={styles.paymentContextLabel}>상품</Text>
              <Text style={styles.paymentContextValue} numberOfLines={1}>
                {paymentSession?.item_name ?? item?.title ?? '마켓 상품'}
              </Text>
            </View>
            <View style={styles.paymentContextRow}>
              <Text style={styles.paymentContextLabel}>결제 금액</Text>
              <Text style={styles.paymentContextAmount}>
                {formatWonAmount(paymentSession?.amount ?? item?.price)}
              </Text>
            </View>
            <View style={styles.paymentContextRow}>
              <Text style={styles.paymentContextLabel}>결제 후 예상 잔액</Text>
              <Text style={styles.paymentContextValue}>
                {formatWonAmount(Math.max(
                  getFiniteAmountNumber(paymentWalletBalance) -
                    getFiniteAmountNumber(paymentSession?.amount ?? item?.price),
                  0
                ))}
              </Text>
            </View>
          </View>
        )}
        onChange={setPaymentPin}
        onSubmit={(pin) => void handleVerifyPayment(pin)}
        onClose={() => void handleClosePaymentSheet()}
        />
      </ScreenScrollView>
      {showBuyerBottomBar ? (
        <BottomActionBar>
          <View style={styles.bottomActionRow}>
            {canContactSeller ? (
              <ActionButton
                title={connectingChat ? '연결 중' : '채팅'}
                loading={connectingChat}
                variant="ghost"
                onPress={() => void handleContactSeller()}
                disabled={loading || creatingPaymentOrder}
                style={styles.bottomActionButton}
              />
            ) : null}

            {canPurchase ? (
              <ActionButton
                title={creatingPaymentOrder ? '준비 중' : '구매하기'}
                loading={creatingPaymentOrder}
                onPress={() => void handlePurchase()}
                disabled={loading || connectingChat}
                style={styles.bottomActionButton}
              />
            ) : null}
          </View>
        </BottomActionBar>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { padding: spacing.lg, paddingBottom: 40 },
  backButton: {
    marginBottom: spacing.lg,
  },
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: spacing.md,
    ...shadows.card,
  },
  eyebrow: {
    fontSize: 11,
    ...fontStyles.bold,
    letterSpacing: 1.4,
    color: colors.accent,
  },
  title: {
    marginTop: 10,
    fontSize: 26,
    lineHeight: 32,
    ...fontStyles.bold,
    color: colors.text,
  },
  desc: {
    marginTop: 10,
    marginBottom: spacing.lg,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
  },
  noteCard: {
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  noteTitle: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  noteText: { marginTop: 4, fontSize: 12, lineHeight: 18, color: colors.muted },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  loadingText: { fontSize: 13, color: colors.muted },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: spacing.md },
  heroSummary: {
    marginTop: spacing.md,
    gap: 6,
  },
  heroItemTitle: {
    ...fontStyles.bold,
    fontSize: 21,
    lineHeight: 27,
    color: colors.text,
  },
  heroPrice: {
    ...fontStyles.bold,
    fontSize: 24,
    lineHeight: 30,
    color: colors.text,
  },
  itemImage: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
    marginTop: spacing.md,
  },
  itemImageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.surfaceSoft,
  },
  itemImageFallbackText: {
    fontSize: 13,
    ...fontStyles.bold,
    color: colors.textSoft,
  },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  badgeText: { ...fontStyles.bold, fontSize: 12, color: colors.text },
  banner: {
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginBottom: spacing.md,
  },
  infoBanner: { backgroundColor: colors.primarySoft },
  errorBanner: { backgroundColor: '#fdecec' },
  infoText: { fontSize: 12, lineHeight: 18, color: colors.text },
  errorText: { fontSize: 12, lineHeight: 18, color: colors.danger },
  paymentDoneCard: {
    marginBottom: spacing.md,
  },
  paymentDoneTitle: {
    fontSize: 15,
    lineHeight: 21,
    ...fontStyles.bold,
    color: colors.text,
  },
  paymentDoneText: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  paymentDoneButton: {
    marginTop: spacing.md,
  },
  paymentContextCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceSoft,
    overflow: 'hidden',
  },
  paymentContextRow: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  paymentContextLabel: {
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  paymentContextValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12,
    lineHeight: 17,
    ...fontStyles.bold,
    color: colors.text,
  },
  paymentContextAmount: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  aiStylingCard: {
    marginBottom: spacing.md,
  },
  aiStylingHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  aiStylingIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiStylingCopy: {
    flex: 1,
    minWidth: 0,
  },
  aiStylingEyebrow: {
    ...fontStyles.bold,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1,
    color: colors.accent,
  },
  aiStylingTitle: {
    marginTop: 3,
    ...fontStyles.bold,
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
  },
  aiStylingText: {
    marginTop: 5,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  aiActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  aiActionButton: {
    flex: 1,
    marginTop: 0,
  },
  sectionCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: spacing.md,
    ...shadows.card,
  },
  sectionTitle: { ...fontStyles.bold, fontSize: 18, color: colors.text, marginBottom: 12 },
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
  inputDisabled: { opacity: 0.6 },
  productInfoStack: {
    gap: spacing.md,
  },
  productDescriptionCard: {
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSoft,
    padding: spacing.md,
  },
  productDescriptionLabel: {
    ...fontStyles.bold,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  productDescriptionText: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 20,
    color: colors.text,
  },
  productInfoGrid: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
  },
  productInfoRow: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.surface,
  },
  productInfoLabel: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  productInfoValue: {
    ...fontStyles.bold,
    flex: 1,
    minWidth: 0,
    textAlign: 'right',
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  multilineInput: { minHeight: 96, paddingTop: 14, textAlignVertical: 'top' },
  label: { ...fontStyles.bold, marginBottom: 10, fontSize: 14, color: colors.text },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.md },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  chipActive: { backgroundColor: colors.text },
  chipDisabled: { opacity: 0.6 },
  chipText: { ...fontStyles.bold, fontSize: 12, color: colors.text },
  chipTextActive: { color: '#fff' },
  primaryButton: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: { ...fontStyles.bold, fontSize: 14, color: '#fff' },
  bottomActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bottomActionButton: {
    flex: 1,
    marginTop: 0,
  },
  actionStack: { gap: 10, marginTop: 12 },
  fullWidthButton: { width: '100%' },
  purchaseButton: { backgroundColor: colors.text },
  secondaryButton: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  secondaryButtonText: { ...fontStyles.bold, fontSize: 14, color: colors.text },
  dangerButton: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  dangerButtonText: { ...fontStyles.bold, fontSize: 14, color: '#fff' },
});
