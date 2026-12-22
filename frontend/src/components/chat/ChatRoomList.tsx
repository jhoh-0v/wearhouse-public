import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, MessageCircle } from "lucide-react";
import { getErrorMessage } from "../../api/http";
import { listChatRooms, ChatRoom } from "../../api/chat";
import { MarketplaceItem, getMarketplaceItem } from "../../api/marketplace";
import { Card } from "../ui/card";

interface ChatRoomListProps {
  currentUserId: string;
  onBack: () => void;
  onOpenChatRoom: (chatRoomId: string) => void;
}

interface ChatRoomViewModel {
  room: ChatRoom;
  item: MarketplaceItem | null;
}

export default function ChatRoomList({
  currentUserId,
  onBack,
  onOpenChatRoom,
}: ChatRoomListProps) {
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [itemsByRoomId, setItemsByRoomId] = useState<Record<string, MarketplaceItem | null>>(
    {},
  );
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    async function loadRooms() {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const response = await listChatRooms({
          page: 1,
          page_size: 50,
        });

        if (!isCancelled) {
          setRooms(response.items);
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

    void loadRooms();

    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    let isCancelled = false;

    async function loadItems() {
      if (rooms.length === 0) {
        setItemsByRoomId({});
        return;
      }

      const entries = await Promise.all(
        rooms.map(async (room) => {
          try {
            const response = await getMarketplaceItem(room.marketplace_item_id);
            return [room.id, response.data] as const;
          } catch {
            return [room.id, null] as const;
          }
        }),
      );

      if (!isCancelled) {
        setItemsByRoomId(Object.fromEntries(entries));
      }
    }

    void loadItems();

    return () => {
      isCancelled = true;
    };
  }, [rooms]);

  const viewModels = useMemo<ChatRoomViewModel[]>(
    () =>
      rooms.map((room) => ({
        room,
        item: itemsByRoomId[room.id] ?? null,
      })),
    [itemsByRoomId, rooms],
  );

  return (
    <div className="p-4 pb-8">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack}>
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h2 className="text-xl">Chat Rooms</h2>
      </div>

      {isLoading ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-gray-500">Loading chat rooms...</p>
        </Card>
      ) : errorMessage ? (
        <Card className="p-4 border-red-200 bg-red-50">
          <p className="text-sm text-red-700">{errorMessage}</p>
        </Card>
      ) : viewModels.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-gray-500">
            No chat rooms were returned by the backend.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {viewModels.map(({ room, item }) => {
            const counterpartRole = room.buyer_id === currentUserId ? "Seller" : "Buyer";
            const counterpartId =
              room.buyer_id === currentUserId ? room.seller_id : room.buyer_id;

            return (
              <button
                key={room.id}
                type="button"
                className="w-full text-left"
                onClick={() => onOpenChatRoom(room.id)}
              >
                <Card className="p-4 hover:shadow-md transition-shadow border-[#d0e4ff]">
                  <div className="flex gap-3 items-start">
                    <div
                      className="w-14 h-14 rounded-full flex items-center justify-center flex-shrink-0"
                      style={{
                        background: "linear-gradient(135deg, #e8f2ff 0%, #f5f9ff 100%)",
                      }}
                    >
                      <MessageCircle className="w-6 h-6 text-[#4A90E2]" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div>
                          <p className="text-sm">
                            {counterpartRole} {getShortIdentifier(counterpartId)}
                          </p>
                          <p className="text-xs text-gray-500">
                            Updated {formatDate(room.updated_at)}
                          </p>
                        </div>
                        <ChevronRight className="w-5 h-5 text-[#4A90E2] flex-shrink-0" />
                      </div>

                      <p className="text-sm text-gray-800 mb-1">
                        {item?.title ?? "Marketplace item unavailable"}
                      </p>
                      <p className="text-xs text-gray-500">
                        Listing {getShortIdentifier(room.marketplace_item_id)}
                      </p>
                    </div>
                  </div>
                </Card>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function getShortIdentifier(value: string) {
  return value.slice(0, 8);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}
