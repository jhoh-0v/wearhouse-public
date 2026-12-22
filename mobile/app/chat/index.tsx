import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { ScreenScrollView } from '../../src/components/screen';
import { BackButton, EmptyState, ErrorBanner, ImageFallback, SkeletonBlock } from '../../src/components/ui';
import {
  deleteChatRoom,
  getChatRooms,
  getMarketplaceItem,
  getPublicUserProfile,
  resolveBackendMediaUrl,
} from '../../src/services/api';
import { formatCurrencyAmount, formatShortDate, getMarketplaceStatusLabel } from '../../src/services/display-formatters';
import { getApiErrorMessage } from '../../src/services/error-messages';
import { goBackOrReplace } from '../../src/navigation/back';
import {
  createChatSubscribeMessage,
  createChatWebSocket,
  parseChatRealtimeEvent,
} from '../../src/services/chat-realtime';
import type { ChatRoom, MarketplaceItem, PublicUserProfile } from '../../src/services/types';
import { useConfirmationDialog } from '../../src/state/confirmation-dialog-context';
import { useSession } from '../../src/state/session-context';
import { useResponsiveLayout } from '../../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../../src/theme/tokens';

function formatPrice(item: MarketplaceItem | undefined) {
  if (!item) {
    return '가격 확인 중';
  }

  return formatCurrencyAmount(item.price, item.currency);
}

type RealtimeStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting';

function getRealtimeStatusLabel(status: RealtimeStatus, fallbackActive: boolean) {
  if (status === 'connected' || fallbackActive) {
    return '실시간';
  }

  if (status === 'connecting' || status === 'reconnecting') {
    return '연결 중';
  }

  return '대화';
}

function getRoleLabel(role: 'Buyer' | 'Seller') {
  return role === 'Buyer' ? '구매자' : '판매자';
}

function getInitial(value: string) {
  return value.trim().slice(0, 1).toUpperCase() || 'W';
}

function ChatListSkeleton() {
  return (
    <View style={styles.skeletonList}>
      {Array.from({ length: 5 }).map((_, index) => (
        <View key={index} style={styles.skeletonRoomCard}>
          <SkeletonBlock height={44} radius={22} style={styles.skeletonAvatar} />
          <View style={styles.skeletonBody}>
            <SkeletonBlock width="70%" height={13} radius={7} style={styles.skeletonLineStrong} />
            <SkeletonBlock width="92%" height={12} radius={6} style={styles.skeletonLine} />
            <SkeletonBlock width="46%" height={11} radius={6} style={styles.skeletonLineShort} />
          </View>
          <SkeletonBlock height={50} style={styles.skeletonThumb} />
        </View>
      ))}
    </View>
  );
}

export default function ChatRoomListScreen() {
  const { accessToken, isAuthenticated, user } = useSession();
  const { showConfirmation, showDialog } = useConfirmationDialog();
  const layout = useResponsiveLayout();
  const chatSocketRef = useRef<WebSocket | null>(null);
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [marketplaceItemsById, setMarketplaceItemsById] = useState<Record<string, MarketplaceItem>>({});
  const [profilesByUserId, setProfilesByUserId] = useState<Record<string, PublicUserProfile>>({});
  const [loading, setLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [deletingRoomId, setDeletingRoomId] = useState<string | null>(null);
  const [deletingSelected, setDeletingSelected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('idle');
  const [pollingFallbackActive, setPollingFallbackActive] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedRoomIds, setSelectedRoomIds] = useState<string[]>([]);
  const chatRoomIdsKey = useMemo(() => rooms.map((room) => room.id).join('|'), [rooms]);
  const selectedRoomIdSet = useMemo(() => new Set(selectedRoomIds), [selectedRoomIds]);
  const roomIdSet = useMemo(() => new Set(rooms.map((room) => room.id)), [rooms]);
  const allRoomsSelected = rooms.length > 0 && rooms.every((room) => selectedRoomIdSet.has(room.id));
  const showInitialLoading = isAuthenticated && (loading || !loadedOnce) && rooms.length === 0;

  const loadRooms = useCallback(async (showLoading = true) => {
    if (!accessToken) {
      setRooms([]);
      setMarketplaceItemsById({});
      setProfilesByUserId({});
      setLoadedOnce(false);
      setError(null);
      return;
    }

    if (showLoading) {
      setLoading(true);
    }
    setError(null);

    try {
      const response = await getChatRooms(accessToken, {
        page: 1,
        page_size: 50,
      });
      const nextRooms = response.items;
      const marketplaceIds = Array.from(new Set(nextRooms.map((room) => room.marketplace_item_id)));
      const counterpartIds = Array.from(
        new Set(
          nextRooms
            .map((room) => (room.buyer_id === user?.id ? room.seller_id : room.buyer_id))
            .filter((userId) => userId !== user?.id)
        )
      );
      const [marketplaceEntries, profileEntries] = await Promise.all([
        Promise.all(
          marketplaceIds.map(async (marketplaceItemId) => {
            try {
              const itemResponse = await getMarketplaceItem(accessToken, marketplaceItemId);
              return [marketplaceItemId, itemResponse.data] as const;
            } catch {
              return null;
            }
          })
        ),
        Promise.all(
          counterpartIds.map(async (userId) => {
            try {
              const profileResponse = await getPublicUserProfile(accessToken, userId);
              return [userId, profileResponse.data] as const;
            } catch {
              return null;
            }
          })
        ),
      ]);

      setRooms(nextRooms);
      setMarketplaceItemsById(
        Object.fromEntries(marketplaceEntries.filter((entry): entry is readonly [string, MarketplaceItem] => entry !== null))
      );
      setProfilesByUserId(
        Object.fromEntries(profileEntries.filter((entry): entry is readonly [string, PublicUserProfile] => entry !== null))
      );
      setLoadedOnce(true);
    } catch (error) {
      if (showLoading) {
        setLoadedOnce(true);
      }
      if (showLoading) {
        setError(getApiErrorMessage(error, '대화를 불러오지 못했어요.'));
      }
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  }, [accessToken, user?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadRooms();
    }, [loadRooms])
  );

  useFocusEffect(
    useCallback(() => {
      return () => {
        setSelectionMode(false);
        setSelectedRoomIds([]);
      };
    }, [])
  );

  useFocusEffect(
    useCallback(() => {
      const chatRoomIds = chatRoomIdsKey.split('|').filter(Boolean);
      if (!accessToken || !isAuthenticated || chatRoomIds.length === 0) {
        setRealtimeStatus('idle');
        return undefined;
      }

      let disposed = false;
      let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

      const connect = () => {
        if (disposed) {
          return;
        }

        setRealtimeStatus((current) => (current === 'idle' ? 'connecting' : 'reconnecting'));
        const socket = createChatWebSocket(accessToken);
        chatSocketRef.current = socket;

        socket.onopen = () => {
          setRealtimeStatus('connected');
          chatRoomIds.forEach((chatRoomId) => {
            socket.send(createChatSubscribeMessage(chatRoomId));
          });
        };

        socket.onmessage = (event) => {
          const realtimeEvent = parseChatRealtimeEvent(event.data);
          if (realtimeEvent?.event !== 'chat_message_created') {
            return;
          }

          setRooms((current) => {
            const changed = current.some((room) => room.id === realtimeEvent.data.chat_room_id);
            if (!changed) {
              return current;
            }

            return current
              .map((room) =>
                room.id === realtimeEvent.data.chat_room_id
                  ? { ...room, updated_at: realtimeEvent.data.created_at }
                  : room
              )
              .sort((left, right) => new Date(right.updated_at).getTime() - new Date(left.updated_at).getTime());
          });
        };

        socket.onerror = () => {
          // Reconnect is coordinated from onclose.
        };

        socket.onclose = () => {
          if (!disposed) {
            setRealtimeStatus('reconnecting');
            reconnectTimer = setTimeout(connect, 1500);
          }
        };
      };

      connect();

      return () => {
        disposed = true;
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
        }
        chatSocketRef.current?.close();
        chatSocketRef.current = null;
        setRealtimeStatus('idle');
      };
    }, [accessToken, chatRoomIdsKey, isAuthenticated])
  );

  useFocusEffect(
    useCallback(() => {
      if (!accessToken || !isAuthenticated || realtimeStatus === 'connected') {
        setPollingFallbackActive(false);
        return undefined;
      }

      let disposed = false;
      setPollingFallbackActive(true);

      const poll = async () => {
        if (disposed) {
          return;
        }

        await loadRooms(false);
      };

      const interval = setInterval(() => {
        void poll();
      }, 2500);

      return () => {
        disposed = true;
        clearInterval(interval);
        setPollingFallbackActive(false);
      };
    }, [accessToken, isAuthenticated, loadRooms, realtimeStatus])
  );

  useEffect(() => {
    setSelectedRoomIds((current) => current.filter((roomId) => roomIdSet.has(roomId)));
  }, [roomIdSet]);

  const getCounterpartName = useCallback((room: ChatRoom) => {
    const counterpartId = room.buyer_id === user?.id ? room.seller_id : room.buyer_id;

    if (counterpartId === user?.id) {
      return user.display_name || '나';
    }

    return profilesByUserId[counterpartId]?.display_name ?? '상대방';
  }, [profilesByUserId, user?.display_name, user?.id]);

  const clearSelection = () => {
    setSelectionMode(false);
    setSelectedRoomIds([]);
  };

  const toggleSelection = (roomId: string) => {
    setSelectedRoomIds((current) =>
      current.includes(roomId)
        ? current.filter((selectedRoomId) => selectedRoomId !== roomId)
        : [...current, roomId]
    );
  };

  const enterSelectionMode = (roomId: string) => {
    setSelectionMode(true);
    setSelectedRoomIds((current) => (current.includes(roomId) ? current : [...current, roomId]));
  };

  useFocusEffect(
    useCallback(() => {
      const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
        if (selectionMode) {
          clearSelection();
          return true;
        }

        return false;
      });

      return () => backHandler.remove();
    }, [selectionMode])
  );

  const toggleSelectAllRooms = () => {
    if (allRoomsSelected) {
      setSelectedRoomIds([]);
      return;
    }

    setSelectionMode(true);
    setSelectedRoomIds(rooms.map((room) => room.id));
  };

  const handleDeleteRoom = useCallback(async (room: ChatRoom, counterpartName: string) => {
    if (!accessToken) {
      setError('로그인이 필요해요.');
      return;
    }

    const confirmed = await showConfirmation({
      title: '채팅방을 나갈까요?',
      body: `${counterpartName}님과의 대화가 삭제돼요.`,
      confirmLabel: '나가기',
      destructive: true,
      icon: 'exit-outline',
    });

    if (!confirmed) {
      return;
    }

    setDeletingRoomId(room.id);
    setError(null);
    try {
      await deleteChatRoom(accessToken, room.id);
      setRooms((current) => current.filter((item) => item.id !== room.id));
      setSelectedRoomIds((current) => current.filter((roomId) => roomId !== room.id));
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, '채팅방을 나가지 못했어요.'));
    } finally {
      setDeletingRoomId(null);
    }
  }, [accessToken, showConfirmation]);

  const leaveSelectedRooms = async () => {
    if (!accessToken || selectedRoomIds.length === 0 || deletingSelected) {
      return;
    }

    const selectedIds = [...selectedRoomIds];
    const selectedRooms = rooms.filter((room) => selectedIds.includes(room.id));
    const confirmed = await showConfirmation({
      title: '선택한 대화를 나갈까요?',
      body: `${selectedRooms.length}개 대화가 사라져요.`,
      confirmLabel: '나가기',
      destructive: true,
      icon: 'exit-outline',
    });

    if (!confirmed) {
      return;
    }

    setDeletingSelected(true);
    setError(null);

    const deletedIds: string[] = [];
    const failures: string[] = [];

    for (const room of selectedRooms) {
      try {
        await deleteChatRoom(accessToken, room.id);
        deletedIds.push(room.id);
      } catch (nextError) {
        failures.push(`${getCounterpartName(room)}: ${getApiErrorMessage(nextError, '나가지 못했어요.')}`);
      }
    }

    if (deletedIds.length > 0) {
      setRooms((current) => current.filter((room) => !deletedIds.includes(room.id)));
      setSelectedRoomIds((current) => current.filter((roomId) => !deletedIds.includes(roomId)));
    }

    if (deletedIds.length === selectedIds.length) {
      clearSelection();
    }

    setDeletingSelected(false);

    if (failures.length > 0) {
      await showDialog({
        title: '일부 대화를 나가지 못했어요',
        body: [
          `${deletedIds.length}개 나감 / ${failures.length}개 실패`,
          '',
          ...failures.slice(0, 4),
          failures.length > 4 ? `외 ${failures.length - 4}개` : '',
        ].filter(Boolean).join('\n'),
        tone: 'warning',
        icon: 'information-circle-outline',
        cancelKey: 'ok',
        actions: [{ key: 'ok', label: '확인', tone: 'primary', cancel: true }],
      });
    }
  };

  const renderDeleteAction = useCallback((disabled: boolean, onPress: () => void) => (
    <View style={styles.swipeActionWrap}>
      <Pressable
        style={({ pressed }) => [
          styles.swipeDeleteAction,
          disabled && styles.swipeDeleteActionDisabled,
          pressed && !disabled && styles.swipeDeleteActionPressed,
        ]}
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel="채팅방 나가기"
      >
        <Ionicons name="exit-outline" size={20} color="#fff" />
        <Text style={styles.swipeDeleteText}>나가기</Text>
      </Pressable>
    </View>
  ), []);

  return (
    <ScreenScrollView
      refreshControl={(
        <RefreshControl
          refreshing={loading}
          onRefresh={() => void loadRooms()}
          tintColor={colors.text}
          colors={[colors.text]}
        />
      )}
    >
        <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/profile')} />

        <View style={[styles.header, { padding: layout.cardPadding }]}>
          <View style={styles.headerTop}>
            <View style={styles.headerCopy}>
              <Text style={[styles.title, layout.heroTitleStyle, layout.androidTextStyle]}>대화</Text>
              <Text style={styles.subtitle}>거래 대화를 이어서 볼 수 있어요.</Text>
            </View>
            <View style={styles.countPill}>
              <Text style={styles.countPillText}>{getRealtimeStatusLabel(realtimeStatus, pollingFallbackActive)}</Text>
            </View>
          </View>
        </View>

        {!isAuthenticated ? (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>로그인이 필요해요</Text>
            <Text style={styles.noticeText}>로그인하면 거래 대화를 이어갈 수 있어요.</Text>
          </View>
        ) : null}

        {showInitialLoading ? (
          <ChatListSkeleton />
        ) : null}

        {error ? <ErrorBanner message={error} /> : null}

        {selectionMode ? (
          <View style={styles.selectionToolbar}>
            <View style={styles.selectionCopy}>
              <Text style={styles.selectionTitle}>{selectedRoomIds.length}개 선택</Text>
              <Text style={styles.selectionSubtitle}>탭해서 선택을 조정할 수 있어요.</Text>
            </View>
            <View style={styles.selectionActions}>
              <Pressable
                style={({ pressed }) => [styles.selectionGhostButton, pressed && styles.selectionButtonPressed]}
                onPress={toggleSelectAllRooms}
                disabled={deletingSelected || rooms.length === 0}
              >
                <Text style={styles.selectionGhostText}>{allRoomsSelected ? '전체 해제' : '전체 선택'}</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.selectionDangerButton,
                  pressed && !deletingSelected && styles.selectionButtonPressed,
                  deletingSelected && styles.selectionButtonDisabled,
                ]}
                onPress={leaveSelectedRooms}
                disabled={deletingSelected || selectedRoomIds.length === 0}
              >
                <Text style={styles.selectionDangerText}>{deletingSelected ? '나가는 중' : '나가기'}</Text>
              </Pressable>
              <Pressable
                accessibilityLabel="선택 모드 종료"
                style={({ pressed }) => [
                  styles.selectionIconButton,
                  pressed && !deletingSelected && styles.selectionButtonPressed,
                  deletingSelected && styles.selectionButtonDisabled,
                ]}
                onPress={clearSelection}
                disabled={deletingSelected}
              >
                <Ionicons name="close" size={17} color={colors.text} />
              </Pressable>
            </View>
          </View>
        ) : null}

        {!showInitialLoading && rooms.length > 0 ? rooms.map((room) => {
          const role = room.buyer_id === user?.id ? 'Buyer' : 'Seller';
          const marketplaceItem = marketplaceItemsById[room.marketplace_item_id];
          const counterpartName = getCounterpartName(room);
          const selected = selectedRoomIdSet.has(room.id);
          const deleting = deletingRoomId === room.id || (deletingSelected && selected);

          return (
            <Swipeable
              key={room.id}
              overshootRight={false}
              enabled={!deleting && !selectionMode}
              renderRightActions={() => renderDeleteAction(deleting, () => handleDeleteRoom(room, counterpartName))}
            >
              <Pressable
                style={({ pressed }) => [
                  styles.roomCard,
                  pressed && styles.roomCardPressed,
                  selected && styles.roomCardSelected,
                  deleting && styles.roomCardDeleting,
                ]}
                onPress={() => (selectionMode ? toggleSelection(room.id) : router.push(`/chat/${room.id}`))}
                onLongPress={() => enterSelectionMode(room.id)}
                delayLongPress={260}
                disabled={deleting}
              >
                {selectionMode ? (
                  <View style={[styles.selectionCheck, selected && styles.selectionCheckActive]}>
                    {selected ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
                  </View>
                ) : null}
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{getInitial(counterpartName)}</Text>
                </View>
                <View style={styles.roomBody}>
                  <View style={styles.roomHeader}>
                    <Text style={styles.counterpartName} numberOfLines={1}>{counterpartName}</Text>
                    <Text style={styles.roomTime}>{deleting ? '나가는 중' : formatShortDate(room.updated_at)}</Text>
                  </View>
                  <Text style={styles.roomTitle} numberOfLines={1}>{marketplaceItem?.title ?? '상품 확인 중'}</Text>
                  <View style={styles.roomFooter}>
                    <Text style={styles.roomMeta} numberOfLines={1}>
                      {marketplaceItem
                        ? `${formatPrice(marketplaceItem)} · ${getMarketplaceStatusLabel(marketplaceItem.status)}`
                        : formatPrice(marketplaceItem)}
                    </Text>
                    <Text style={styles.roomBadge}>{getRoleLabel(role)}</Text>
                  </View>
                </View>
                {marketplaceItem?.image_url ? (
                  <Image
                    source={{ uri: resolveBackendMediaUrl(marketplaceItem.image_url) }}
                    style={styles.productThumb}
                    resizeMode="cover"
                  />
                ) : (
                  <ImageFallback label="" icon="bag-handle-outline" style={[styles.productThumb, styles.productThumbFallback]} />
                )}
              </Pressable>
            </Swipeable>
          );
        }) : null}

        {!showInitialLoading && loadedOnce && !error && rooms.length === 0 ? (
          <EmptyState
            title="아직 대화가 없어요"
            subtitle="마켓 상품 상세에서 판매자에게 메시지를 보낼 수 있어요."
            icon="chatbubble-ellipses-outline"
            compact
          />
        ) : null}
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  backButton: {
    marginBottom: spacing.md,
  },
  header: {
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: spacing.lg,
    marginBottom: 0,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerCopy: { flex: 1, minWidth: 0 },
  eyebrow: { ...fontStyles.bold, fontSize: 11, letterSpacing: 1.4, color: colors.accent },
  title: { ...fontStyles.bold, fontSize: 26, lineHeight: 32, color: colors.text },
  subtitle: { marginTop: 6, fontSize: 13, lineHeight: 19, color: colors.muted },
  countPill: {
    minHeight: 30,
    borderRadius: radius.pill,
    paddingHorizontal: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.text,
  },
  countPillText: { ...fontStyles.bold, fontSize: 12, color: '#fff' },
  noticeCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: spacing.lg,
  },
  noticeTitle: { ...fontStyles.bold, fontSize: 15, color: colors.text },
  noticeText: { marginTop: 6, fontSize: 13, lineHeight: 19, color: colors.muted },
  loadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    ...shadows.soft,
  },
  loadingText: { fontSize: 13, color: colors.muted },
  errorText: { marginTop: 12, fontSize: 12, lineHeight: 18, color: colors.danger },
  selectionToolbar: {
    marginBottom: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    ...shadows.soft,
  },
  selectionCopy: { flex: 1, minWidth: 0 },
  selectionTitle: {
    ...fontStyles.bold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  selectionSubtitle: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
  },
  selectionActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  selectionGhostButton: {
    minHeight: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  selectionGhostText: {
    ...fontStyles.bold,
    fontSize: 11,
    color: colors.text,
  },
  selectionDangerButton: {
    minHeight: 34,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.danger,
  },
  selectionDangerText: {
    ...fontStyles.bold,
    fontSize: 11,
    color: '#fff',
  },
  selectionIconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  selectionButtonPressed: {
    opacity: 0.76,
    transform: [{ scale: 0.98 }],
  },
  selectionButtonDisabled: {
    opacity: 0.58,
  },
  skeletonList: { gap: 10 },
  skeletonRoomCard: {
    minHeight: 84,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.line,
  },
  skeletonAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surfaceMuted,
  },
  skeletonBody: { flex: 1, minWidth: 0, gap: 7 },
  skeletonLineStrong: {
    width: '70%',
    height: 13,
    borderRadius: 7,
    backgroundColor: colors.surfaceMuted,
  },
  skeletonLine: {
    width: '92%',
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.primarySoft,
  },
  skeletonLineShort: {
    width: '46%',
    height: 11,
    borderRadius: 6,
    backgroundColor: colors.primarySoft,
  },
  skeletonThumb: {
    width: 50,
    height: 50,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
  },
  roomCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.md,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.soft,
  },
  roomCardPressed: { opacity: 0.72, transform: [{ scale: 0.99 }] },
  roomCardSelected: {
    borderColor: colors.text,
    backgroundColor: colors.primarySoft,
  },
  roomCardDeleting: { opacity: 0.56 },
  selectionCheck: {
    position: 'absolute',
    top: 8,
    right: 8,
    zIndex: 2,
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.86)',
    backgroundColor: 'rgba(17, 24, 39, 0.36)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectionCheckActive: {
    borderColor: colors.text,
    backgroundColor: colors.text,
  },
  swipeActionWrap: {
    width: 92,
    minHeight: 84,
    marginBottom: 10,
    justifyContent: 'center',
    alignItems: 'stretch',
  },
  swipeDeleteAction: {
    flex: 1,
    borderRadius: radius.xl,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  swipeDeleteActionDisabled: {
    opacity: 0.58,
  },
  swipeDeleteActionPressed: {
    opacity: 0.78,
    transform: [{ scale: 0.98 }],
  },
  swipeDeleteText: {
    fontSize: 12,
    lineHeight: 16,
    ...fontStyles.bold,
    color: '#fff',
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...fontStyles.bold, fontSize: 16, color: '#fff' },
  roomBody: { flex: 1, minWidth: 0 },
  roomHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  counterpartName: { ...fontStyles.bold, flex: 1, fontSize: 15, lineHeight: 20, color: colors.text },
  roomTime: { ...fontStyles.bold, fontSize: 11, color: colors.muted },
  roomTitle: { marginTop: 4, fontSize: 13, lineHeight: 18, color: colors.textSoft },
  roomFooter: { marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 8 },
  roomBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    fontSize: 11,
    ...fontStyles.bold,
    color: colors.text,
  },
  roomMeta: { ...fontStyles.bold, flex: 1, fontSize: 12, lineHeight: 18, color: colors.muted },
  productThumb: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  productThumbFallback: { alignItems: 'center', justifyContent: 'center' },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 220,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.line,
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
});
