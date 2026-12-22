import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { ScreenScrollView } from '../src/components/screen';
import { BackButton, EmptyState, ErrorBanner, SurfaceCard, getPressedStyle } from '../src/components/ui';
import { getPaymentOrders, getWalletLedger } from '../src/services/api';
import { formatCurrencyAmount, formatShortDate } from '../src/services/display-formatters';
import { getApiErrorMessage } from '../src/services/error-messages';
import { goBackOrReplace } from '../src/navigation/back';
import type { Order, OrderStatus, WalletLedgerEntry, WalletLedgerDirection } from '../src/services/types';
import { useSession } from '../src/state/session-context';
import { colors, fontStyles, radius, spacing } from '../src/theme/tokens';

type HistoryView = 'orders' | 'ledger';

const VIEW_OPTIONS: { id: HistoryView; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'orders', label: '거래', icon: 'receipt-outline' },
  { id: 'ledger', label: 'WH Pay', icon: 'wallet-outline' },
];

function normalizeView(value: unknown): HistoryView {
  return value === 'ledger' ? value : 'orders';
}

function getOrderStatusLabel(value: OrderStatus) {
  switch (value) {
    case 'pending':
      return '결제 대기';
    case 'paid':
      return '결제 완료';
    case 'cancelled':
      return '취소됨';
    case 'failed':
      return '결제 대기';
  }
}

function getOrderTitle(value: OrderStatus) {
  switch (value) {
    case 'pending':
      return '결제 대기 중인 거래';
    case 'paid':
      return '완료된 거래';
    case 'cancelled':
      return '취소된 거래';
    case 'failed':
      return '대기 중인 거래';
  }
}

function getOrderMetaLabel(value: OrderStatus) {
  switch (value) {
    case 'pending':
      return '아직 결제가 완료되지 않았어요.';
    case 'paid':
      return 'WH Pay로 결제를 완료했어요.';
    case 'cancelled':
      return '결제가 취소됐어요.';
    case 'failed':
      return '결제가 완료되지 않았어요.';
  }
}

function getLedgerDirectionLabel(value: WalletLedgerDirection) {
  return value === 'credit' ? '입금' : '출금';
}

function getLedgerEventLabel(value: string) {
  switch (value) {
    case 'wallet_recharge':
      return 'WH Pay 충전';
    case 'marketplace_payment':
      return '마켓 결제';
    case 'marketplace_refund':
      return '결제 환불';
    default:
      return 'WH Pay 변동';
  }
}

function getLedgerMetaLabel(entry: WalletLedgerEntry) {
  if (entry.order_id) {
    return '마켓 거래와 연결된 내역이에요.';
  }

  if (entry.event_type === 'wallet_recharge') {
    return 'WH Pay 잔액을 충전했어요.';
  }

  return 'WH Pay 잔액이 변경됐어요.';
}

function getFiniteAmountNumber(value: string | number | null | undefined) {
  if (value == null) {
    return 0;
  }

  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function sumAmounts(values: (string | number)[]) {
  return values.reduce<number>((total, value) => total + getFiniteAmountNumber(value), 0);
}

export default function PaymentHistoryScreen() {
  const params = useLocalSearchParams<{ view?: string }>();
  const router = useRouter();
  const { accessToken, isAuthenticated } = useSession();
  const [activeView, setActiveView] = useState<HistoryView>(() => normalizeView(params.view));
  const [orders, setOrders] = useState<Order[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<WalletLedgerEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setActiveView(normalizeView(params.view));
  }, [params.view]);

  const loadHistory = useCallback(async () => {
    if (!accessToken) {
      setOrders([]);
      setLedgerEntries([]);
      setLoadedOnce(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const [orderResponse, ledgerResponse] = await Promise.all([
        getPaymentOrders(accessToken, { page: 1, page_size: 50 }),
        getWalletLedger(accessToken, { page: 1, page_size: 50 }),
      ]);
      setOrders(orderResponse.items);
      setLedgerEntries(ledgerResponse.items);
      setLoadedOnce(true);
    } catch (nextError) {
      setLoadedOnce(true);
      setError(getApiErrorMessage(nextError, '내역을 불러오지 못했어요.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const visibleCount = activeView === 'orders' ? orders.length : ledgerEntries.length;
  const paidOrders = useMemo(() => orders.filter((order) => order.status === 'paid'), [orders]);
  const orderSummary = useMemo(() => {
    const latestOrder = [...orders].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0] ?? null;

    return {
      paidTotal: sumAmounts(paidOrders.map((order) => order.total_amount)),
      pendingCount: orders.filter((order) => order.status === 'pending').length,
      latestDate: latestOrder?.created_at ?? null,
    };
  }, [orders, paidOrders]);
  const ledgerSummary = useMemo(() => {
    const latestEntry = [...ledgerEntries].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0] ?? null;

    return {
      creditTotal: sumAmounts(
        ledgerEntries.filter((entry) => entry.direction === 'credit').map((entry) => entry.amount)
      ),
      debitTotal: sumAmounts(
        ledgerEntries.filter((entry) => entry.direction === 'debit').map((entry) => entry.amount)
      ),
      latestBalance: latestEntry?.balance_after ?? null,
      latestDate: latestEntry?.created_at ?? null,
    };
  }, [ledgerEntries]);
  const showInitialLoading = isAuthenticated && (loading || !loadedOnce) && orders.length === 0 && ledgerEntries.length === 0;
  const emptyCopy = useMemo(() => {
    if (activeView === 'orders') {
      return {
        title: '거래 내역이 없어요',
        subtitle: '마켓에서 결제한 거래가 여기에 표시돼요.',
        icon: 'receipt-outline' as const,
      };
    }

    return {
      title: 'WH Pay 내역이 없어요',
      subtitle: '충전과 결제 내역이 이곳에 쌓여요.',
      icon: 'wallet-outline' as const,
    };
  }, [activeView]);

  if (!isAuthenticated) {
    return (
      <ScreenScrollView contentContainerStyle={styles.screen}>
        <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/profile')} />
        <EmptyState title="로그인이 필요해요" subtitle="로그인하면 결제 내역을 볼 수 있어요." icon="lock-closed-outline" />
      </ScreenScrollView>
    );
  }

  return (
    <ScreenScrollView contentContainerStyle={styles.screen}>
      <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/profile')} />

      <View style={styles.header}>
        <Text style={styles.eyebrow}>PAYMENT</Text>
        <Text style={styles.title}>결제 내역</Text>
        <Text style={styles.subtitle}>중고 거래와 결제 내역을 함께 볼 수 있어요.</Text>
      </View>

      <View style={styles.segmentedControl}>
        {VIEW_OPTIONS.map((option) => {
          const active = activeView === option.id;

          return (
            <Pressable
              key={option.id}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.segmentItem,
                active && styles.segmentItemActive,
                getPressedStyle(pressed),
              ]}
              onPress={() => setActiveView(option.id)}
            >
              <Ionicons name={option.icon} size={15} color={active ? colors.text : colors.muted} />
              <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.sectionTitleRow}>
        <Text style={styles.sectionTitle}>
          {activeView === 'orders' ? '중고 거래 내역' : 'WH Pay 내역'}
        </Text>
        {loading ? <ActivityIndicator size="small" color={colors.text} /> : <Text style={styles.sectionMeta}>{visibleCount}개</Text>}
      </View>

      {error ? <ErrorBanner message={error} /> : null}

      {!showInitialLoading && !error && loadedOnce && visibleCount > 0 ? (
        <SurfaceCard tone="soft" style={styles.summaryCard} padding={spacing.md}>
          <View style={styles.summaryTopRow}>
            <View>
              <Text style={styles.summaryLabel}>{activeView === 'orders' ? '결제 완료 금액' : '현재 표시 잔액'}</Text>
              <Text style={styles.summaryAmount}>
                {activeView === 'orders'
                  ? formatCurrencyAmount(orderSummary.paidTotal)
                  : formatCurrencyAmount(ledgerSummary.latestBalance ?? 0)}
              </Text>
            </View>
            <View style={styles.summaryIcon}>
              <Ionicons name={activeView === 'orders' ? 'receipt-outline' : 'wallet-outline'} size={18} color={colors.text} />
            </View>
          </View>
          <View style={styles.summaryMetricRow}>
            <View style={styles.summaryMetric}>
              <Text style={styles.summaryMetricLabel}>{activeView === 'orders' ? '대기 중' : '입금'}</Text>
              <Text style={styles.summaryMetricValue}>
                {activeView === 'orders'
                  ? `${orderSummary.pendingCount}건`
                  : formatCurrencyAmount(ledgerSummary.creditTotal)}
              </Text>
            </View>
            <View style={styles.summaryMetric}>
              <Text style={styles.summaryMetricLabel}>{activeView === 'orders' ? '완료' : '출금'}</Text>
              <Text style={styles.summaryMetricValue}>
                {activeView === 'orders'
                  ? `${paidOrders.length}건`
                  : formatCurrencyAmount(ledgerSummary.debitTotal)}
              </Text>
            </View>
            <View style={styles.summaryMetric}>
              <Text style={styles.summaryMetricLabel}>최근</Text>
              <Text style={styles.summaryMetricValue}>
                {(activeView === 'orders' ? orderSummary.latestDate : ledgerSummary.latestDate)
                  ? formatShortDate((activeView === 'orders' ? orderSummary.latestDate : ledgerSummary.latestDate) as string)
                  : '-'}
              </Text>
            </View>
          </View>
        </SurfaceCard>
      ) : null}

      {showInitialLoading ? (
        <View style={styles.skeletonList}>
          {[0, 1, 2].map((item) => <View key={item} style={styles.skeletonCard} />)}
        </View>
      ) : null}

      {activeView === 'orders' && orders.length > 0 ? (
        <View style={styles.list}>
          {orders.map((order) => (
            <SurfaceCard key={order.id} style={styles.historyCard} padding={spacing.md}>
              <View style={styles.cardTopRow}>
                <View style={styles.cardIcon}>
                  <Ionicons name="bag-check-outline" size={18} color={colors.text} />
                </View>
                <View style={styles.cardCopy}>
                  <Text style={styles.cardTitle}>{getOrderTitle(order.status)}</Text>
                  <Text style={styles.cardMeta}>{getOrderMetaLabel(order.status)}</Text>
                </View>
                <View style={styles.statusPill}>
                  <Text style={styles.statusText}>{getOrderStatusLabel(order.status)}</Text>
                </View>
              </View>
              <View style={styles.amountRow}>
                <Text style={styles.amount}>{formatCurrencyAmount(order.total_amount)}</Text>
                <Text style={styles.dateText}>{formatShortDate(order.created_at)}</Text>
              </View>
            </SurfaceCard>
          ))}
        </View>
      ) : null}

      {activeView !== 'orders' && ledgerEntries.length > 0 ? (
        <View style={styles.list}>
          {ledgerEntries.map((entry) => {
            const credit = entry.direction === 'credit';

            return (
              <SurfaceCard key={entry.id} style={styles.historyCard} padding={spacing.md}>
                <View style={styles.cardTopRow}>
                  <View style={[styles.cardIcon, credit && styles.cardIconCredit]}>
                    <Ionicons name={credit ? 'add-outline' : 'remove-outline'} size={18} color={colors.text} />
                  </View>
                  <View style={styles.cardCopy}>
                    <Text style={styles.cardTitle}>{getLedgerEventLabel(entry.event_type)}</Text>
                    <Text style={styles.cardMeta}>{getLedgerDirectionLabel(entry.direction)} · {getLedgerMetaLabel(entry)}</Text>
                  </View>
                  <Text style={[styles.ledgerAmount, credit && styles.ledgerAmountCredit]}>
                    {credit ? '+' : '-'}{formatCurrencyAmount(entry.amount)}
                  </Text>
                </View>
                <View style={styles.amountRow}>
                  <Text style={styles.balanceText}>잔액 {formatCurrencyAmount(entry.balance_after)}</Text>
                  <Text style={styles.dateText}>{formatShortDate(entry.created_at)}</Text>
                </View>
              </SurfaceCard>
            );
          })}
        </View>
      ) : null}

      {!showInitialLoading && loadedOnce && !error && visibleCount === 0 ? (
        <EmptyState title={emptyCopy.title} subtitle={emptyCopy.subtitle} icon={emptyCopy.icon} />
      ) : null}
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    paddingBottom: spacing.xxl,
  },
  backButton: {
    marginBottom: spacing.lg,
  },
  header: {
    marginBottom: spacing.lg,
  },
  eyebrow: {
    fontSize: 11,
    letterSpacing: 1.4,
    ...fontStyles.bold,
    color: colors.accent,
  },
  title: {
    marginTop: 8,
    fontSize: 25,
    lineHeight: 31,
    ...fontStyles.bold,
    color: colors.text,
  },
  subtitle: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  segmentedControl: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: spacing.lg,
  },
  segmentItem: {
    minHeight: 42,
    flex: 1,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  segmentItemActive: {
    borderColor: colors.text,
    backgroundColor: colors.primarySoft,
  },
  segmentText: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.muted,
  },
  segmentTextActive: {
    color: colors.text,
  },
  sectionTitleRow: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: 16,
    lineHeight: 22,
    ...fontStyles.bold,
    color: colors.text,
  },
  sectionMeta: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  summaryCard: {
    marginBottom: spacing.md,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  summaryLabel: {
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    color: colors.muted,
  },
  summaryAmount: {
    marginTop: 5,
    fontSize: 22,
    lineHeight: 28,
    ...fontStyles.bold,
    color: colors.text,
  },
  summaryIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryMetricRow: {
    flexDirection: 'row',
    gap: 8,
  },
  summaryMetric: {
    flex: 1,
    minHeight: 58,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    justifyContent: 'center',
  },
  summaryMetricLabel: {
    fontSize: 10,
    lineHeight: 14,
    color: colors.muted,
  },
  summaryMetricValue: {
    marginTop: 3,
    fontSize: 12,
    lineHeight: 17,
    ...fontStyles.bold,
    color: colors.text,
  },
  list: {
    gap: 10,
  },
  historyCard: {
    marginBottom: 0,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardIconCredit: {
    backgroundColor: '#ecfdf5',
  },
  cardCopy: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    fontSize: 14,
    lineHeight: 20,
    ...fontStyles.bold,
    color: colors.text,
  },
  cardMeta: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  statusPill: {
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  statusText: {
    fontSize: 11,
    lineHeight: 14,
    ...fontStyles.bold,
    color: colors.text,
  },
  amountRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  amount: {
    fontSize: 18,
    lineHeight: 24,
    ...fontStyles.bold,
    color: colors.text,
  },
  ledgerAmount: {
    fontSize: 14,
    lineHeight: 20,
    ...fontStyles.bold,
    color: colors.text,
  },
  ledgerAmountCredit: {
    color: colors.success,
  },
  balanceText: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
  },
  dateText: {
    flexShrink: 1,
    fontSize: 11,
    lineHeight: 15,
    color: colors.textSoft,
    textAlign: 'right',
  },
  skeletonList: {
    gap: 10,
  },
  skeletonCard: {
    height: 92,
    borderRadius: radius.lg,
    backgroundColor: colors.line,
  },
});
