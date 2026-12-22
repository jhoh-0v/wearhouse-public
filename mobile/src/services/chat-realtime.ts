import { API_BASE_URL } from './api';
import type { Message } from './types';

export type ChatRealtimeMessageEvent = {
  event: 'chat_message_created';
  data: Message;
};

export type ChatRealtimeErrorEvent = {
  event: 'chat_error';
  code: string;
  message: string;
};

export type ChatRealtimeEvent = ChatRealtimeMessageEvent | ChatRealtimeErrorEvent;

export function createChatWebSocket(accessToken: string) {
  const baseUrl = API_BASE_URL.replace(/\/+$/, '');
  const url = new URL(`${baseUrl}/ws/chat`);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('access_token', accessToken);

  return new WebSocket(url.toString());
}

export function createChatSubscribeMessage(chatRoomId: string) {
  return JSON.stringify({
    type: 'subscribe',
    chat_room_id: chatRoomId,
  });
}

export function parseChatRealtimeEvent(value: unknown): ChatRealtimeEvent | null {
  if (typeof value !== 'string') {
    return null;
  }

  try {
    const payload = JSON.parse(value) as Partial<ChatRealtimeEvent>;
    if (payload.event === 'chat_message_created' && isMessage(payload.data)) {
      return payload as ChatRealtimeMessageEvent;
    }
    if (
      payload.event === 'chat_error' &&
      typeof payload.code === 'string' &&
      typeof payload.message === 'string'
    ) {
      return payload as ChatRealtimeErrorEvent;
    }
  } catch {
    return null;
  }

  return null;
}

function isMessage(value: unknown): value is Message {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Partial<Message>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.chat_room_id === 'string' &&
    typeof candidate.sender_id === 'string' &&
    typeof candidate.content === 'string' &&
    typeof candidate.created_at === 'string'
  );
}
