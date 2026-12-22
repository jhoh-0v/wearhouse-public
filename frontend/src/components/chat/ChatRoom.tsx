import { useEffect, useState } from "react";
import { ArrowLeft, Send } from "lucide-react";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { getErrorMessage } from "../../api/http";
import {
  ChatMessage,
  ChatRoom as CanonicalChatRoom,
  getChatRoom,
  listChatMessages,
  sendChatMessage,
} from "../../api/chat";
import { MarketplaceItem, getMarketplaceItem } from "../../api/marketplace";

interface ChatRoomProps {
  chatRoomId: string;
  currentUserId: string;
  onBack: () => void;
}

export default function ChatRoom({
  chatRoomId,
  currentUserId,
  onBack,
}: ChatRoomProps) {
  const [room, setRoom] = useState<CanonicalChatRoom | null>(null);
  const [marketplaceItem, setMarketplaceItem] = useState<MarketplaceItem | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draftMessage, setDraftMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    async function loadRoom() {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const roomResponse = await getChatRoom(chatRoomId);
        const [messageResponse, itemResponse] = await Promise.all([
          listChatMessages(chatRoomId, {
            page: 1,
            page_size: 100,
          }),
          getMarketplaceItem(roomResponse.data.marketplace_item_id),
        ]);

        if (!isCancelled) {
          setRoom(roomResponse.data);
          setMessages(messageResponse.items);
          setMarketplaceItem(itemResponse.data);
        }
      } catch (error) {
        if (!isCancelled) {
          setErrorMessage(getErrorMessage(error));
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadRoom();

    return () => {
      isCancelled = true;
    };
  }, [chatRoomId]);

  const handleSendMessage = async () => {
    const nextContent = draftMessage.trim();

    if (!nextContent) {
      return;
    }

    setIsSending(true);
    setErrorMessage(null);

    try {
      const response = await sendChatMessage({
        chat_room_id: chatRoomId,
        content: nextContent,
      });

      setMessages((current) => [...current, response.data]);
      setDraftMessage("");
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSending(false);
    }
  };

  const counterpartId =
    room && room.buyer_id === currentUserId ? room.seller_id : room?.buyer_id ?? null;

  return (
    <div className="p-4 pb-8">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack}>
          <ArrowLeft className="w-6 h-6" />
        </button>
        <div>
          <h2 className="text-xl">Chat Room</h2>
          {counterpartId && (
            <p className="text-sm text-gray-500">
              Participant {getShortIdentifier(counterpartId)}
            </p>
          )}
        </div>
      </div>

      {isLoading ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-gray-500">Loading chat room...</p>
        </Card>
      ) : errorMessage ? (
        <Card className="p-4 border-red-200 bg-red-50">
          <p className="text-sm text-red-700">{errorMessage}</p>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card className="p-4 border-[#d0e4ff]" style={{ backgroundColor: "#e8f2ff" }}>
            <p className="text-xs text-gray-500 mb-1">Marketplace Context</p>
            <p className="text-sm text-gray-800 mb-1">
              {marketplaceItem?.title ?? "Marketplace item unavailable"}
            </p>
            <p className="text-xs text-gray-500">
              Room {room ? getShortIdentifier(room.id) : ""}
            </p>
          </Card>

          <div className="space-y-3">
            {messages.length === 0 ? (
              <Card className="p-8 text-center">
                <p className="text-sm text-gray-500">
                  No messages were returned for this chat room.
                </p>
              </Card>
            ) : (
              messages.map((message) => {
                const isMine = message.sender_id === currentUserId;

                return (
                  <div
                    key={message.id}
                    className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[78%] rounded-lg p-3 ${
                        isMine ? "text-white" : "bg-white border border-gray-200"
                      }`}
                      style={isMine ? { backgroundColor: "#4A90E2" } : undefined}
                    >
                      <p className="text-sm whitespace-pre-line break-words">
                        {message.content}
                      </p>
                      <p
                        className={`text-xs mt-2 ${
                          isMine ? "text-blue-100" : "text-gray-500"
                        }`}
                      >
                        {formatDateTime(message.created_at)}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <Card className="p-3 border-[#d0e4ff]">
            <div className="flex gap-2">
              <textarea
                value={draftMessage}
                onChange={(event) => setDraftMessage(event.target.value)}
                placeholder="Type a message"
                rows={2}
                className="flex-1 rounded-md border border-gray-200 p-3 text-sm outline-none focus:border-[#4A90E2] resize-none"
              />
              <Button
                type="button"
                onClick={() => void handleSendMessage()}
                disabled={!draftMessage.trim() || isSending}
                style={{ backgroundColor: "#4A90E2", color: "white" }}
              >
                <Send className="w-4 h-4" />
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function getShortIdentifier(value: string) {
  return value.slice(0, 8);
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}
