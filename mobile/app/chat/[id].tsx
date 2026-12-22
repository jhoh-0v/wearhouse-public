import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Keyboard,
  type KeyboardEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BackButton, ImageFallback, SkeletonBlock } from '../../src/components/ui';
import {
  createChatMessage,
  getChatMessages,
  getChatRoom,
  getMarketplaceItem,
  getPublicUserProfile,
  resolveBackendMediaUrl,
} from '../../src/services/api';
import {
  formatChatDate,
  formatCurrencyAmount,
  formatMessageTime,
  getMarketplaceStatusLabel,
} from '../../src/services/display-formatters';
import { getApiErrorMessage } from '../../src/services/error-messages';
import { goBackOrReplace } from '../../src/navigation/back';
import {
  createChatSubscribeMessage,
  createChatWebSocket,
  parseChatRealtimeEvent,
} from '../../src/services/chat-realtime';
import type { ChatRoom, MarketplaceItem, Message, PublicUserProfile } from '../../src/services/types';
import { useSession } from '../../src/state/session-context';
import { useResponsiveLayout } from '../../src/theme/responsive';
import { colors, fontStyles, radius, shadows, spacing } from '../../src/theme/tokens';

const COMPOSER_RESERVED_HEIGHT = 94;
const KEYBOARD_COMPOSER_GAP = spacing.sm;
const MESSAGE_PAGE_SIZE = 100;
const CHAT_FALLBACK_SYNC_INTERVAL_MS = 2000;
const CHAT_CONNECTED_SYNC_INTERVAL_MS = 15000;
const CHAT_RECONNECT_DELAY_MS = 1000;

function formatPrice(item: MarketplaceItem | null) {
  if (!item) {
    return '가격 확인 중';
  }

  return formatCurrencyAmount(item.price, item.currency);
}

type RealtimeStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting';

type PendingChatMessage = {
  type: 'pending';
  clientId: string;
  chat_room_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  deliveryStatus: 'sending' | 'failed';
};

type ChatDisplayMessage = Message | PendingChatMessage;

function isPendingMessage(message: ChatDisplayMessage): message is PendingChatMessage {
  return 'clientId' in message;
}

function getRealtimeStatusLabel(status: RealtimeStatus, fallbackActive: boolean) {
  if (status === 'connected') {
    return '실시간';
  }

  if (fallbackActive) {
    return '연결 확인 중';
  }

  if (status === 'connecting' || status === 'reconnecting') {
    return '연결 중';
  }

  return '마켓';
}

function getInitial(value: string) {
  return value.trim().slice(0, 1).toUpperCase() || 'W';
}

function getDisplayMessageKey(message: ChatDisplayMessage) {
  return isPendingMessage(message) ? message.clientId : message.id;
}

function getMessageTimeLabel(message: ChatDisplayMessage, groupedWithNext: boolean) {
  if (groupedWithNext) {
    return '';
  }

  if (isPendingMessage(message)) {
    return message.deliveryStatus === 'failed' ? '전송 안 됨' : '전송 중';
  }

  return formatMessageTime(message.created_at);
}

function findMatchingPendingMessageIndex(messages: ChatDisplayMessage[], incoming: Message) {
  return messages.findIndex(
    (message) =>
      isPendingMessage(message) &&
      message.deliveryStatus === 'sending' &&
      message.chat_room_id === incoming.chat_room_id &&
      message.sender_id === incoming.sender_id &&
      message.content === incoming.content
  );
}

function getMessagesForChatRoom(messages: ChatDisplayMessage[], chatRoomId: string) {
  return messages.filter((message) => message.chat_room_id === chatRoomId);
}

function mergeMessages(current: ChatDisplayMessage[], incoming: Message[]) {
  const merged = [...current];

  incoming.forEach((message) => {
    const existingCanonicalIndex = merged.findIndex(
      (entry) => !isPendingMessage(entry) && entry.id === message.id
    );

    if (existingCanonicalIndex >= 0) {
      merged[existingCanonicalIndex] = message;
      return;
    }

    const pendingIndex = findMatchingPendingMessageIndex(merged, message);
    if (pendingIndex >= 0) {
      merged[pendingIndex] = message;
      return;
    }

    merged.push(message);
  });

  return merged.sort(
    (left, right) => new Date(left.created_at).getTime() - new Date(right.created_at).getTime()
  );
}

async function getLatestChatMessages(accessToken: string, chatRoomId: string) {
  const firstPage = await getChatMessages(accessToken, chatRoomId, {
    page: 1,
    page_size: MESSAGE_PAGE_SIZE,
  });
  const latestPageNumber = firstPage.pagination.total_pages;

  if (latestPageNumber <= 1) {
    return firstPage.items;
  }

  const latestPage = await getChatMessages(accessToken, chatRoomId, {
    page: latestPageNumber,
    page_size: MESSAGE_PAGE_SIZE,
  });

  return latestPage.items;
}

function ChatRoomSkeleton() {
  return (
    <View style={styles.skeletonThread}>
      <SkeletonBlock height={42} radius={20} style={[styles.skeletonBubble, styles.skeletonBubbleOther]} />
      <SkeletonBlock height={42} radius={20} style={[styles.skeletonBubble, styles.skeletonBubbleMine]} />
      <SkeletonBlock height={38} radius={19} style={[styles.skeletonBubbleShort, styles.skeletonBubbleOther]} />
      <SkeletonBlock height={42} radius={20} style={[styles.skeletonBubble, styles.skeletonBubbleMine]} />
    </View>
  );
}

export default function ChatRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const chatRoomId = Array.isArray(id) ? id[0] : id;
  const { accessToken, isAuthenticated, user } = useSession();
  const layout = useResponsiveLayout();
  const scrollViewRef = useRef<ScrollView>(null);
  const chatSocketRef = useRef<WebSocket | null>(null);
  const activeChatRoomIdRef = useRef<string | undefined>(chatRoomId);
  activeChatRoomIdRef.current = chatRoomId;

  const [room, setRoom] = useState<ChatRoom | null>(null);
  const [marketplaceItem, setMarketplaceItem] = useState<MarketplaceItem | null>(null);
  const [profilesByUserId, setProfilesByUserId] = useState<Record<string, PublicUserProfile>>({});
  const [messages, setMessages] = useState<ChatDisplayMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [keyboardInset, setKeyboardInset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('idle');
  const [pollingFallbackActive, setPollingFallbackActive] = useState(false);

  useEffect(() => {
    activeChatRoomIdRef.current = chatRoomId;
    setRoom(null);
    setMarketplaceItem(null);
    setProfilesByUserId({});
    setMessages([]);
    setLoadedOnce(false);
    setError(null);
    setPollingFallbackActive(false);
  }, [chatRoomId]);

  const loadChatRoom = useCallback(async () => {
    if (!accessToken || !chatRoomId) {
      setRoom(null);
      setMarketplaceItem(null);
      setProfilesByUserId({});
      setMessages([]);
      setLoadedOnce(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const [roomResponse, messagesResponse] = await Promise.all([
        getChatRoom(accessToken, chatRoomId),
        getLatestChatMessages(accessToken, chatRoomId),
      ]);
      const nextRoom = roomResponse.data;
      const participantIds = [nextRoom.buyer_id, nextRoom.seller_id].filter((participantId) => participantId !== user?.id);
      const [marketplaceResult, profileEntries] = await Promise.all([
        getMarketplaceItem(accessToken, nextRoom.marketplace_item_id).catch(() => null),
        Promise.all(
          participantIds.map(async (participantId) => {
            try {
              const profileResponse = await getPublicUserProfile(accessToken, participantId);
              return [participantId, profileResponse.data] as const;
            } catch {
              return null;
            }
          })
        ),
      ]);

      if (activeChatRoomIdRef.current !== chatRoomId) {
        return;
      }

      setRoom(nextRoom);
      setMarketplaceItem(marketplaceResult?.data ?? null);
      setProfilesByUserId(
        Object.fromEntries(profileEntries.filter((entry): entry is readonly [string, PublicUserProfile] => entry !== null))
      );
      setMessages((current) => {
        const currentRoomMessages = getMessagesForChatRoom(current, chatRoomId);
        return currentRoomMessages.length === 0
          ? messagesResponse
          : mergeMessages(currentRoomMessages, messagesResponse);
      });
      setLoadedOnce(true);
    } catch (error) {
      if (activeChatRoomIdRef.current === chatRoomId) {
        setLoadedOnce(true);
      setError(getApiErrorMessage(error, '대화를 불러오지 못했어요.'));
      }
    } finally {
      if (activeChatRoomIdRef.current === chatRoomId) {
        setLoading(false);
      }
    }
  }, [accessToken, chatRoomId, user?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadChatRoom();
    }, [loadChatRoom])
  );

  const pollMessages = useCallback(async () => {
    if (!accessToken || !chatRoomId) {
      return;
    }

    try {
      const messages = await getLatestChatMessages(accessToken, chatRoomId);
      if (activeChatRoomIdRef.current !== chatRoomId) {
        return;
      }
      setMessages((current) => mergeMessages(getMessagesForChatRoom(current, chatRoomId), messages));
    } catch {
      // The visible error banner is owned by the initial load/send flows.
    }
  }, [accessToken, chatRoomId]);

  useFocusEffect(
    useCallback(() => {
      if (!accessToken || !chatRoomId || !isAuthenticated) {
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
          try {
            socket.send(createChatSubscribeMessage(chatRoomId));
            setRealtimeStatus('connected');
          } catch {
            setRealtimeStatus('reconnecting');
            socket.close();
          }
        };

        socket.onmessage = (event) => {
          const realtimeEvent = parseChatRealtimeEvent(event.data);
          if (
            realtimeEvent?.event === 'chat_message_created' &&
            realtimeEvent.data.chat_room_id === chatRoomId &&
            activeChatRoomIdRef.current === chatRoomId
          ) {
            setMessages((current) => (
              mergeMessages(getMessagesForChatRoom(current, chatRoomId), [realtimeEvent.data])
            ));
            return;
          }

          if (realtimeEvent?.event === 'chat_error') {
            setError(realtimeEvent.message);
          }
        };

        socket.onerror = () => {
          if (!disposed) {
            setRealtimeStatus('reconnecting');
          }
        };

        socket.onclose = () => {
          if (!disposed) {
            setRealtimeStatus('reconnecting');
            reconnectTimer = setTimeout(connect, CHAT_RECONNECT_DELAY_MS);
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
    }, [accessToken, chatRoomId, isAuthenticated])
  );

  useFocusEffect(
    useCallback(() => {
      if (
        !accessToken ||
        !chatRoomId ||
        !isAuthenticated ||
        realtimeStatus === 'idle' ||
        realtimeStatus === 'connecting'
      ) {
        setPollingFallbackActive(false);
        return undefined;
      }

      let disposed = false;
      const fallbackActive = realtimeStatus !== 'connected';
      const syncInterval = fallbackActive ? CHAT_FALLBACK_SYNC_INTERVAL_MS : CHAT_CONNECTED_SYNC_INTERVAL_MS;
      setPollingFallbackActive(fallbackActive);

      const poll = async () => {
        if (disposed) {
          return;
        }

        await pollMessages();
      };

      if (fallbackActive) {
        void poll();
      }
      const interval = setInterval(() => {
        void poll();
      }, syncInterval);

      return () => {
        disposed = true;
        clearInterval(interval);
        setPollingFallbackActive(false);
      };
    }, [accessToken, chatRoomId, isAuthenticated, pollMessages, realtimeStatus])
  );

  useEffect(() => {
    requestAnimationFrame(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    });
  }, [messages.length]);

  useEffect(() => {
    const handleKeyboardFrame = (event: KeyboardEvent) => {
      const keyboardHeight = Math.max(
        0,
        event.endCoordinates.height,
        layout.height - event.endCoordinates.screenY
      );
      setKeyboardInset(keyboardHeight > 0 ? keyboardHeight + KEYBOARD_COMPOSER_GAP : 0);
      requestAnimationFrame(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      });
    };
    const handleKeyboardHide = () => {
      setKeyboardInset(0);
    };
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSubscription = Keyboard.addListener(showEvent, handleKeyboardFrame);
    const hideSubscription = Keyboard.addListener(hideEvent, handleKeyboardHide);

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, [layout.height]);

  const handleSendMessage = async () => {
    if (!accessToken || !chatRoomId || !user?.id) {
      setError('로그인이 필요해요.');
      return;
    }

    const content = draft.trim();
    if (!content) {
      setError('메시지를 입력해 주세요.');
      return;
    }

    setError(null);
    setDraft('');

    const pendingMessage: PendingChatMessage = {
      type: 'pending',
      clientId: `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      chat_room_id: chatRoomId,
      sender_id: user.id,
      content,
      created_at: new Date().toISOString(),
      deliveryStatus: 'sending',
    };

    setMessages((current) => mergeMessages([...getMessagesForChatRoom(current, chatRoomId), pendingMessage], []));

    try {
      const response = await createChatMessage(accessToken, {
        chat_room_id: chatRoomId,
        content,
      });

      if (activeChatRoomIdRef.current !== chatRoomId) {
        return;
      }

      setMessages((current) => mergeMessages(getMessagesForChatRoom(current, chatRoomId), [response.data]));
    } catch (error) {
      if (activeChatRoomIdRef.current !== chatRoomId) {
        return;
      }

      setMessages((current) =>
        current.map((message) =>
          isPendingMessage(message) && message.clientId === pendingMessage.clientId
            ? { ...message, deliveryStatus: 'failed' }
            : message
        )
      );
      setError(getApiErrorMessage(error, '메시지가 전송되지 않았어요.'));
    }
  };

  const counterpartId = useMemo(() => {
    if (!room || !user) {
      return '-';
    }

    return room.buyer_id === user.id ? room.seller_id : room.buyer_id;
  }, [room, user]);

  const counterpartName = useMemo(() => {
    if (!room || !user) {
      return '상대방';
    }

    return counterpartId === user.id
      ? user.display_name || '나'
      : profilesByUserId[counterpartId]?.display_name ?? '상대방';
  }, [counterpartId, profilesByUserId, room, user]);

  const getMessageAuthorName = useCallback((senderId: string) => {
    if (senderId === user?.id) {
      return '나';
    }

    return profilesByUserId[senderId]?.display_name ?? '상대방';
  }, [profilesByUserId, user?.id]);
  const showInitialLoading = isAuthenticated && (loading || !loadedOnce) && messages.length === 0;
  const canOpenPaymentFromChat = Boolean(marketplaceItem && marketplaceItem.status === 'active' && room?.buyer_id === user?.id);

  return (
    <View style={styles.safe}>
        <View
          style={[
            styles.chatShell,
            {
              paddingTop: layout.screenPadding,
              paddingHorizontal: layout.screenPadding,
            },
          ]}
        >
          <View style={styles.topBar}>
            <BackButton style={styles.backButton} onPress={() => goBackOrReplace(router, '/chat')} />
            <View style={styles.peerAvatar}>
              <Text style={styles.peerAvatarText}>{getInitial(counterpartName)}</Text>
            </View>
            <View style={styles.peerBlock}>
              <Text style={styles.peerName} numberOfLines={1}>{counterpartName}</Text>
              <Text style={styles.peerMeta} numberOfLines={1}>
                {room ? (room.buyer_id === user?.id ? '판매자와 대화 중' : '구매자와 대화 중') : '대화'}
              </Text>
            </View>
            <View style={styles.topStatusPill}>
              <Text style={styles.topStatusText}>{getRealtimeStatusLabel(realtimeStatus, pollingFallbackActive)}</Text>
            </View>
          </View>

          {!isAuthenticated ? (
            <View style={styles.noteCard}>
              <Text style={styles.noteTitle}>로그인이 필요해요</Text>
              <Text style={styles.noteText}>로그인하면 대화를 이어갈 수 있어요.</Text>
            </View>
          ) : null}

          {room ? (
            <View style={styles.productBar}>
              {marketplaceItem?.image_url ? (
                <Image
                  source={{ uri: resolveBackendMediaUrl(marketplaceItem.image_url) }}
                  style={styles.productImage}
                  resizeMode="cover"
                />
              ) : (
                <ImageFallback label="" icon="bag-handle-outline" style={[styles.productImage, styles.productImageFallback]} />
              )}
              <View style={styles.productBody}>
                <Text style={styles.productLabel}>거래 상품</Text>
                <Text style={styles.productTitle} numberOfLines={1}>{marketplaceItem?.title ?? '상품 확인 중'}</Text>
                <View style={styles.productMetaRow}>
                  <Text style={styles.productMeta}>{formatPrice(marketplaceItem)}</Text>
                  {marketplaceItem ? (
                    <>
                      <Text style={styles.productMetaDivider}>·</Text>
                      <Text style={styles.productStatusText}>{getMarketplaceStatusLabel(marketplaceItem.status)}</Text>
                    </>
                  ) : null}
                </View>
              </View>
              <Pressable
                style={({ pressed }) => [styles.productButton, pressed && styles.iconButtonPressed]}
                onPress={() =>
                  marketplaceItem
                    ? router.push({ pathname: '/marketplace/[id]', params: { id: marketplaceItem.id } })
                    : null
                }
              >
                <Ionicons name="chevron-forward" size={18} color={colors.text} />
              </Pressable>
            </View>
          ) : null}

          {marketplaceItem && canOpenPaymentFromChat ? (
            <View style={styles.tradeActionBar}>
              <View style={styles.tradeActionCopy}>
                <Text style={styles.tradeActionTitle}>구매하시겠어요?</Text>
                <Text style={styles.tradeActionText}>상품 상세에서 결제할 수 있어요.</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="상품 상세에서 결제하기"
                style={({ pressed }) => [styles.tradeActionButton, pressed && styles.iconButtonPressed]}
                onPress={() => router.push({ pathname: '/marketplace/[id]', params: { id: marketplaceItem.id } })}
              >
                <Ionicons name="card-outline" size={15} color="#fff" />
                <Text style={styles.tradeActionButtonText}>결제</Text>
              </Pressable>
            </View>
          ) : null}

        {error ? (
          <View style={[styles.banner, styles.errorBanner]}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <ScrollView
          ref={scrollViewRef}
          style={styles.threadScroll}
          contentContainerStyle={[
            styles.threadContent,
            {
              paddingBottom: COMPOSER_RESERVED_HEIGHT + Math.max(keyboardInset, layout.bottomInset),
            },
          ]}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {showInitialLoading ? (
            <ChatRoomSkeleton />
          ) : messages.length > 0 ? (
            messages.map((entry, index) => {
              const mine = entry.sender_id === user?.id;
              const pending = isPendingMessage(entry);
              const previous = messages[index - 1];
              const next = messages[index + 1];
              const shouldShowDate =
                !previous || formatChatDate(previous.created_at) !== formatChatDate(entry.created_at);
              const groupedWithPrevious =
                previous &&
                previous.sender_id === entry.sender_id &&
                formatChatDate(previous.created_at) === formatChatDate(entry.created_at);
              const groupedWithNext =
                next &&
                next.sender_id === entry.sender_id &&
                formatChatDate(next.created_at) === formatChatDate(entry.created_at);
              const messageTimeLabel = getMessageTimeLabel(entry, Boolean(groupedWithNext));

              return (
                <View key={getDisplayMessageKey(entry)}>
                  {shouldShowDate ? (
                    <View style={styles.dateDivider}>
                      <Text style={styles.dateDividerText}>{formatChatDate(entry.created_at)}</Text>
                    </View>
                  ) : null}
                  <View
                    style={[
                      styles.messageRow,
                      groupedWithPrevious && styles.messageRowGrouped,
                      mine ? styles.messageRowMine : styles.messageRowOther,
                    ]}
                  >
                    {!mine && !groupedWithNext ? (
                      <View style={styles.messageAvatar}>
                        <Text style={styles.messageAvatarText}>{getInitial(getMessageAuthorName(entry.sender_id))}</Text>
                      </View>
                    ) : !mine ? (
                      <View style={styles.messageAvatarSpacer} />
                    ) : null}
                    {mine ? (
                      <Text
                        style={[
                          styles.messageTimeOutside,
                          pending && entry.deliveryStatus === 'failed' && styles.messageTimeFailed,
                        ]}
                      >
                        {messageTimeLabel}
                      </Text>
                    ) : null}
                    <View
                      style={[
                        styles.messageBubble,
                        mine ? styles.messageBubbleMine : styles.messageBubbleOther,
                        mine && groupedWithPrevious && styles.messageBubbleMineGrouped,
                        !mine && groupedWithPrevious && styles.messageBubbleOtherGrouped,
                        pending && entry.deliveryStatus === 'sending' && styles.messageBubbleSending,
                        pending && entry.deliveryStatus === 'failed' && styles.messageBubbleFailed,
                      ]}
                    >
                      {!mine && !groupedWithPrevious ? (
                        <Text style={styles.messageAuthor}>{getMessageAuthorName(entry.sender_id)}</Text>
                      ) : null}
                      <Text style={[styles.messageBody, mine && styles.messageBodyMine]}>{entry.content}</Text>
                    </View>
                    {!mine ? (
                      <Text style={styles.messageTimeOutside}>
                        {messageTimeLabel}
                      </Text>
                    ) : null}
                  </View>
                </View>
              );
            })
          ) : (
            <View style={styles.emptyThread}>
              <View style={styles.emptyThreadIcon}>
                <Ionicons name="chatbubble-ellipses-outline" size={24} color={colors.text} />
              </View>
              <Text style={styles.emptyTitle}>아직 대화가 없어요</Text>
              <Text style={styles.emptyText}>상품 상태를 확인하고 메시지를 보내보세요.</Text>
            </View>
          )}
        </ScrollView>

        <View
          style={[
            styles.composerFooter,
            {
              bottom: keyboardInset,
              paddingBottom: keyboardInset > 0 ? 0 : layout.bottomInset + spacing.sm,
              paddingHorizontal: layout.screenPadding,
            },
          ]}
        >
          <View style={styles.composer}>
            <TextInput
              style={styles.composerInput}
              value={draft}
              onChangeText={setDraft}
              placeholder="메시지 보내기"
              placeholderTextColor={colors.muted}
              multiline
            />
            <Pressable
              style={({ pressed }) => [
                styles.sendButton,
                (!isAuthenticated || showInitialLoading || !draft.trim()) && styles.sendButtonDisabled,
                pressed && styles.sendButtonPressed,
              ]}
              onPress={() => void handleSendMessage()}
              disabled={!isAuthenticated || showInitialLoading || !draft.trim()}
            >
              <Ionicons name="send" size={18} color="#fff" />
            </Pressable>
          </View>
        </View>
        </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surfaceMuted },
  chatShell: { flex: 1, position: 'relative' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: spacing.md,
  },
  backButton: {
  },
  iconButtonPressed: { opacity: 0.68, transform: [{ scale: 0.96 }] },
  peerAvatar: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peerAvatarText: { ...fontStyles.bold, fontSize: 15, color: '#fff' },
  peerBlock: { flex: 1, minWidth: 0 },
  peerName: { ...fontStyles.bold, fontSize: 16, lineHeight: 21, color: colors.text },
  peerMeta: { marginTop: 2, fontSize: 12, color: colors.muted },
  topStatusPill: {
    minHeight: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topStatusText: { ...fontStyles.bold, fontSize: 11, color: colors.textSoft },
  noteCard: {
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  noteTitle: { ...fontStyles.bold, fontSize: 13, color: colors.text },
  noteText: { marginTop: 4, fontSize: 12, lineHeight: 18, color: colors.muted },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: spacing.md },
  loadingText: { fontSize: 13, color: colors.muted },
  productBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 11,
    marginBottom: spacing.md,
    ...shadows.soft,
  },
  productImage: { width: 52, height: 52, borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
  productImageFallback: { alignItems: 'center', justifyContent: 'center' },
  productBody: { flex: 1, minWidth: 0 },
  productLabel: { ...fontStyles.bold, marginBottom: 2, fontSize: 10, lineHeight: 13, color: colors.muted },
  productTitle: { ...fontStyles.bold, fontSize: 14, lineHeight: 18, color: colors.text },
  productMetaRow: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  productMeta: {
    ...fontStyles.bold,
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSoft,
  },
  productMetaDivider: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.mutedSoft,
  },
  productStatusText: {
    ...fontStyles.bold,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  productButton: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tradeActionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: spacing.md,
    marginBottom: spacing.md,
    ...shadows.soft,
  },
  tradeActionCopy: {
    flex: 1,
    minWidth: 0,
  },
  tradeActionTitle: {
    ...fontStyles.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  tradeActionText: {
    marginTop: 3,
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
  },
  tradeActionButton: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    paddingHorizontal: spacing.md,
  },
  tradeActionButtonText: {
    ...fontStyles.bold,
    fontSize: 12,
    lineHeight: 16,
    color: '#fff',
  },
  banner: {
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginBottom: spacing.md,
  },
  errorBanner: { backgroundColor: '#fdecec' },
  errorText: { fontSize: 12, lineHeight: 18, color: colors.danger },
  threadScroll: {
    flex: 1,
  },
  threadContent: {
    paddingTop: spacing.xs,
    flexGrow: 1,
  },
  dateDivider: {
    alignItems: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  dateDividerText: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    fontSize: 11,
    ...fontStyles.bold,
    color: colors.muted,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: 8,
    gap: 6,
  },
  messageRowGrouped: { marginBottom: 3 },
  messageRowMine: { justifyContent: 'flex-end' },
  messageRowOther: { justifyContent: 'flex-start' },
  messageAvatar: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageAvatarSpacer: {
    width: 28,
    height: 1,
  },
  messageAvatarText: { ...fontStyles.bold, fontSize: 11, color: colors.textSoft },
  messageBubble: {
    maxWidth: '78%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  messageBubbleMine: {
    backgroundColor: colors.text,
    borderBottomRightRadius: radius.sm,
  },
  messageBubbleOther: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderBottomLeftRadius: radius.sm,
  },
  messageBubbleMineGrouped: { borderTopRightRadius: radius.sm },
  messageBubbleOtherGrouped: { borderTopLeftRadius: radius.sm },
  messageBubbleSending: { opacity: 0.72 },
  messageBubbleFailed: { backgroundColor: colors.danger },
  messageAuthor: { ...fontStyles.bold, marginBottom: 4, fontSize: 11, lineHeight: 14, color: colors.textSoft },
  messageBody: { fontSize: 14, lineHeight: 20, color: colors.text },
  messageBodyMine: { color: '#fff' },
  messageMeta: { marginTop: 6, fontSize: 10, color: colors.muted },
  messageMetaMine: { color: '#d1d5db', textAlign: 'right' },
  messageTimeOutside: {
    marginBottom: 2,
    maxWidth: 54,
    fontSize: 10,
    lineHeight: 13,
    ...fontStyles.bold,
    color: colors.mutedSoft,
  },
  messageTimeFailed: { color: colors.danger },
  emptyThread: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 260, gap: 8 },
  emptyThreadIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
  emptyTitle: { ...fontStyles.bold, marginTop: 4, fontSize: 15, lineHeight: 20, color: colors.text },
  emptyText: { fontSize: 13, lineHeight: 20, color: colors.muted, textAlign: 'center' },
  skeletonThread: {
    flex: 1,
    gap: 12,
    paddingTop: spacing.md,
  },
  skeletonBubble: {
    width: '68%',
    height: 42,
    borderRadius: 20,
    backgroundColor: colors.surfaceMuted,
  },
  skeletonBubbleShort: {
    width: '48%',
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceMuted,
  },
  skeletonBubbleOther: {
    alignSelf: 'flex-start',
  },
  skeletonBubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: colors.primarySoft,
  },
  composerFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    paddingTop: spacing.md,
    backgroundColor: colors.surfaceMuted,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 9,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 11,
    paddingVertical: 8,
    ...shadows.soft,
  },
  composerInput: {
    flex: 1,
    minHeight: 38,
    maxHeight: 96,
    paddingHorizontal: 8,
    paddingTop: 9,
    paddingBottom: 8,
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
    textAlignVertical: 'top',
  },
  sendButton: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonPressed: { opacity: 0.72, transform: [{ scale: 0.95 }] },
  sendButtonDisabled: { opacity: 0.45 },
});
