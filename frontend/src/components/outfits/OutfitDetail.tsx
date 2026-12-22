import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { ClothingItem, getClothingItem } from "../../api/closet";
import { CanonicalOutfit } from "../../api/outfits";
import { getErrorMessage } from "../../api/http";
import { Button } from "../ui/button";
import { Card } from "../ui/card";

interface OutfitDetailProps {
  outfit: CanonicalOutfit;
  onBack: () => void;
  onCreate: () => void;
}

export default function OutfitDetail({
  outfit,
  onBack,
  onCreate,
}: OutfitDetailProps) {
  const [items, setItems] = useState<ClothingItem[]>([]);
  const [missingItemIds, setMissingItemIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    async function loadClothingItems() {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const results = await Promise.allSettled(
          outfit.clothing_item_ids.map((clothingItemId) => getClothingItem(clothingItemId)),
        );

        if (isCancelled) {
          return;
        }

        const nextItems: ClothingItem[] = [];
        const nextMissingIds: string[] = [];

        results.forEach((result, index) => {
          if (result.status === "fulfilled") {
            nextItems.push(result.value.data);
          } else {
            nextMissingIds.push(outfit.clothing_item_ids[index]);
          }
        });

        setItems(nextItems);
        setMissingItemIds(nextMissingIds);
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

    void loadClothingItems();

    return () => {
      isCancelled = true;
    };
  }, [outfit]);

  const title = useMemo(
    () => (outfit.name?.trim() ? outfit.name : "Untitled Outfit"),
    [outfit.name],
  );

  return (
    <div className="p-4 pb-8">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack}>
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h2 className="text-xl flex-1">Outfit Detail</h2>
        <Button type="button" variant="outline" size="sm" onClick={onCreate}>
          <Plus className="w-4 h-4 mr-1" />
          New
        </Button>
      </div>

      <Card
        className="p-5 mb-4 border-[#d0e4ff]"
        style={{
          background: "linear-gradient(135deg, #e8f2ff 0%, #f5f9ff 100%)",
        }}
      >
        <p className="text-xs uppercase tracking-[0.24em] text-[#4A90E2] mb-3">
          Canonical Outfit
        </p>
        <h3 className="text-2xl mb-2" style={{ color: "#4A90E2" }}>
          {title}
        </h3>
        <p className="text-sm text-gray-600 mb-4">
          {outfit.description?.trim()
            ? outfit.description
            : "No description provided."}
        </p>
        <div className="flex flex-wrap gap-2">
          <DetailChip>{`${outfit.clothing_item_ids.length} items`}</DetailChip>
          <DetailChip>{`Created ${formatDate(outfit.created_at)}`}</DetailChip>
          <DetailChip>{`Updated ${formatDate(outfit.updated_at)}`}</DetailChip>
        </div>
      </Card>

      {errorMessage && (
        <Card className="p-4 mb-4 border-red-200 bg-red-50">
          <p className="text-sm text-red-700">{errorMessage}</p>
        </Card>
      )}

      {missingItemIds.length > 0 && (
        <Card className="p-4 mb-4 border-amber-200 bg-amber-50">
          <p className="text-sm text-amber-800">
            Some referenced clothing items could not be resolved:
          </p>
          <div className="flex flex-wrap gap-2 mt-3">
            {missingItemIds.map((itemId) => (
              <DetailChip key={itemId}>{itemId.slice(0, 8)}</DetailChip>
            ))}
          </div>
        </Card>
      )}

      <div className="mb-4">
        <p className="text-sm text-gray-600 mb-3">Outfit Composition</p>

        {isLoading ? (
          <Card className="p-8 text-center">
            <p className="text-sm text-gray-500">Loading clothing items...</p>
          </Card>
        ) : items.length === 0 ? (
          <Card className="p-8 text-center">
            <p className="text-sm text-gray-500">
              No clothing items were resolved for this outfit.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {items.map((item) => (
              <Card key={item.id} className="overflow-hidden">
                <div className="aspect-square">
                  <img
                    src={item.image_url}
                    alt={item.category}
                    className="w-full h-full object-cover bg-gray-100"
                  />
                </div>
                <div className="p-3 space-y-2">
                  <p className="text-sm">{formatCategory(item.category)}</p>
                  <p className="text-xs text-gray-500">
                    {item.color} / {formatSeason(item.season)}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {(item.style_tags.length > 0 ? item.style_tags : ["No tags"]).map(
                      (tag) => (
                        <span
                          key={`${item.id}-${tag}`}
                          className="px-2 py-1 rounded text-xs"
                          style={{ backgroundColor: "#e8f2ff", color: "#4A90E2" }}
                        >
                          {tag}
                        </span>
                      ),
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Card className="p-4 bg-gray-50 border-gray-200">
        <p className="text-xs text-gray-500">
          The mobile docs describe outfit detail and editing, but the current
          canonical Outfit API documents `GET /outfits` and `POST /outfits` only.
          Phase 3A therefore exposes list, detail view, and creation without
          inventing an outfit edit endpoint or update flow.
        </p>
      </Card>
    </div>
  );
}

function DetailChip({ children }: { children: string }) {
  return (
    <span
      className="px-3 py-1 rounded-full text-xs"
      style={{ backgroundColor: "#ffffff", color: "#4A90E2" }}
    >
      {children}
    </span>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function formatCategory(category: ClothingItem["category"]) {
  return category
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

function formatSeason(season: ClothingItem["season"]) {
  return season
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}
