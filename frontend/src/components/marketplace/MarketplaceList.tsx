import { useEffect, useState } from "react";
import { ChevronRight, MessageCircle, Plus, Store } from "lucide-react";
import { getErrorMessage } from "../../api/http";
import {
  MarketplaceItem,
  listMarketplaceItems,
} from "../../api/marketplace";
import { Button } from "../ui/button";
import { Card } from "../ui/card";

interface MarketplaceListProps {
  currentUserId: string;
  reloadKey: number;
  onNavigate: (
    page: string,
    payload?: {
      marketplaceItemId?: string;
      chatRoomId?: string;
    },
  ) => void;
}

export default function MarketplaceList({
  currentUserId,
  reloadKey,
  onNavigate,
}: MarketplaceListProps) {
  const [browseItems, setBrowseItems] = useState<MarketplaceItem[]>([]);
  const [sellerItems, setSellerItems] = useState<MarketplaceItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    async function loadItems() {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const [browseResponse, sellerResponse] = await Promise.all([
          listMarketplaceItems({
            page: 1,
            page_size: 50,
            status: "active",
          }),
          listMarketplaceItems({
            page: 1,
            page_size: 50,
            seller_user_id: currentUserId,
          }),
        ]);

        if (!isCancelled) {
          setBrowseItems(browseResponse.items);
          setSellerItems(sellerResponse.items);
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

    void loadItems();

    return () => {
      isCancelled = true;
    };
  }, [currentUserId, reloadKey]);

  return (
    <div className="p-4 pb-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl">Marketplace</h2>
          <p className="text-sm text-gray-500">
            Canonical marketplace browse and seller listing management.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate("chat-room-list")}
            className="w-11 h-11 rounded-full flex items-center justify-center"
            style={{ backgroundColor: "#e8f2ff", color: "#4A90E2" }}
          >
            <MessageCircle className="w-5 h-5" />
          </button>
          <Button
            type="button"
            onClick={() => onNavigate("marketplace-create")}
            style={{ backgroundColor: "#4A90E2", color: "white" }}
          >
            <Plus className="w-4 h-4 mr-2" />
            Create
          </Button>
        </div>
      </div>

      <Card className="p-4 mb-4 bg-gray-50 border-gray-200">
        <p className="text-xs text-gray-500">
          Marketplace CRUD stays on canonical listing data only. Listing media is
          not exposed by the current canonical marketplace payload, so this screen
          preserves placeholder imagery instead of inventing image fields.
        </p>
      </Card>

      {isLoading ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-gray-500">Loading marketplace listings...</p>
        </Card>
      ) : errorMessage ? (
        <Card className="p-4 border-red-200 bg-red-50">
          <p className="text-sm text-red-700">{errorMessage}</p>
        </Card>
      ) : (
        <div className="space-y-6">
          <ListingSection
            title="Active Listings"
            description="Canonical public marketplace browse."
            emptyMessage="No active marketplace listings were returned by the backend."
            items={browseItems}
            currentUserId={currentUserId}
            onOpenItem={(marketplaceItemId) =>
              onNavigate("marketplace-detail", {
                marketplaceItemId,
              })
            }
          />

          <ListingSection
            title="Your Listings"
            description="Seller-owned listings across canonical statuses."
            emptyMessage="No seller listings were returned for the authenticated user."
            items={sellerItems}
            currentUserId={currentUserId}
            onOpenItem={(marketplaceItemId) =>
              onNavigate("marketplace-detail", {
                marketplaceItemId,
              })
            }
          />
        </div>
      )}
    </div>
  );
}

function ListingSection({
  title,
  description,
  emptyMessage,
  items,
  currentUserId,
  onOpenItem,
}: {
  title: string;
  description: string;
  emptyMessage: string;
  items: MarketplaceItem[];
  currentUserId: string;
  onOpenItem: (marketplaceItemId: string) => void;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
        <p className="text-xs text-gray-500">{description}</p>
      </div>

      {items.length === 0 ? (
        <Card className="p-4 border-gray-200 bg-gray-50">
          <p className="text-sm text-gray-500">{emptyMessage}</p>
        </Card>
      ) : (
        items.map((item) => (
          <button
            key={`${title}-${item.id}`}
            type="button"
            className="w-full text-left"
            onClick={() => onOpenItem(item.id)}
          >
            <Card className="p-4 hover:shadow-md transition-shadow border-[#d0e4ff]">
              <div className="flex gap-3">
                <div
                  className="w-24 h-24 rounded-lg flex-shrink-0 flex items-center justify-center"
                  style={{
                    background: "linear-gradient(135deg, #e8f2ff 0%, #f5f9ff 100%)",
                  }}
                >
                  <Store className="w-10 h-10 text-[#4A90E2]" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="min-w-0">
                      <p className="text-sm leading-snug mb-1">{item.title}</p>
                      <p className="text-xs text-gray-500">
                        Seller {getShortIdentifier(item.seller_user_id)}
                      </p>
                    </div>
                    <ChevronRight className="w-5 h-5 text-[#4A90E2] flex-shrink-0" />
                  </div>

                  <p className="text-lg text-black mb-2">
                    {formatPrice(item.price)} {item.currency}
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <StatusChip label={formatCondition(item.condition)} />
                    <StatusChip label={item.status} />
                    {item.seller_user_id === currentUserId ? (
                      <StatusChip label="your listing" />
                    ) : null}
                  </div>
                </div>
              </div>
            </Card>
          </button>
        ))
      )}
    </section>
  );
}

function StatusChip({ label }: { label: string }) {
  return (
    <span
      className="px-2.5 py-1 rounded-full text-xs"
      style={{ backgroundColor: "#e8f2ff", color: "#4A90E2" }}
    >
      {label}
    </span>
  );
}

function getShortIdentifier(value: string) {
  return value.slice(0, 8);
}

function formatCondition(value: MarketplaceItem["condition"]) {
  return value
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

function formatPrice(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}
