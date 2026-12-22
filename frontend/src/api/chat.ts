import { DataResponse, PaginatedResponse } from "./community";
import { authenticatedApiRequest } from "./authenticated";

export interface ChatRoom {
  id: string;
  marketplace_item_id: string;
  buyer_id: string;
  seller_id: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  chat_room_id: string;
  sender_id: string;
  content: string;
  created_at: string;
}

export async function createChatRoom(request: { marketplace_item_id: string }) {
  return authenticatedApiRequest<DataResponse<ChatRoom>>("/chat/rooms", {
    method: "POST",
    body: request,
  });
}

export async function listChatRooms(params?: {
  page?: number;
  page_size?: number;
}) {
  const searchParams = new URLSearchParams();

  if (params?.page) {
    searchParams.set("page", String(params.page));
  }

  if (params?.page_size) {
    searchParams.set("page_size", String(params.page_size));
  }

  const query = searchParams.toString();

  return authenticatedApiRequest<PaginatedResponse<ChatRoom>>(
    `/chat/rooms${query ? `?${query}` : ""}`,
  );
}

export async function getChatRoom(chatRoomId: string) {
  return authenticatedApiRequest<DataResponse<ChatRoom>>(`/chat/rooms/${chatRoomId}`);
}

export async function listChatMessages(
  chatRoomId: string,
  params?: {
    page?: number;
    page_size?: number;
  },
) {
  const searchParams = new URLSearchParams();

  if (params?.page) {
    searchParams.set("page", String(params.page));
  }

  if (params?.page_size) {
    searchParams.set("page_size", String(params.page_size));
  }

  const query = searchParams.toString();

  return authenticatedApiRequest<PaginatedResponse<ChatMessage>>(
    `/chat/rooms/${chatRoomId}/messages${query ? `?${query}` : ""}`,
  );
}

export async function sendChatMessage(request: {
  chat_room_id: string;
  content: string;
}) {
  return authenticatedApiRequest<DataResponse<ChatMessage>>("/chat/messages", {
    method: "POST",
    body: request,
  });
}
