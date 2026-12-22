import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { ClothingItem, listClothingItems } from "../../api/closet";
import { CanonicalOutfit, createOutfit } from "../../api/outfits";
import { getErrorMessage } from "../../api/http";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";

interface OutfitCreateProps {
  onBack: () => void;
  onCreated: (outfit: CanonicalOutfit) => void;
}

export default function OutfitCreate({ onBack, onCreated }: OutfitCreateProps) {
  const [closetItems, setClosetItems] = useState<ClothingItem[]>([]);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    async function loadClosetItems() {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const response = await listClothingItems({
          page: 1,
          page_size: 100,
        });

        if (!isCancelled) {
          setClosetItems(response.items);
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

    void loadClosetItems();

    return () => {
      isCancelled = true;
    };
  }, []);

  const selectedItems = useMemo(
    () => closetItems.filter((item) => selectedItemIds.includes(item.id)),
    [closetItems, selectedItemIds],
  );

  const handleToggleItem = (itemId: string) => {
    setSelectedItemIds((current) =>
      current.includes(itemId)
        ? current.filter((currentItemId) => currentItemId !== itemId)
        : [...current, itemId],
    );
  };

  const handleCreateOutfit = async () => {
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await createOutfit({
        name: name.trim() ? name.trim() : null,
        description: description.trim() ? description.trim() : null,
        clothing_item_ids: selectedItemIds,
      });

      onCreated(response.data);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-4 pb-8">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack}>
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h2 className="text-xl">Create Outfit</h2>
      </div>

      {errorMessage && (
        <Card className="p-4 mb-4 border-red-200 bg-red-50">
          <p className="text-sm text-red-700">{errorMessage}</p>
        </Card>
      )}

      <div className="space-y-4">
        <Card className="p-4">
          <div className="space-y-3">
            <div>
              <p className="text-sm mb-2 text-gray-600">Name</p>
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Optional outfit name"
              />
            </div>
            <div>
              <p className="text-sm mb-2 text-gray-600">Description</p>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={5}
                placeholder="Optional outfit description"
                className="w-full rounded-md border border-gray-200 p-3 text-sm outline-none focus:border-[#4A90E2]"
              />
            </div>
          </div>
        </Card>

        <Card className="p-4 bg-gray-50 border-gray-200">
          <p className="text-xs text-gray-500">
            Outfit creation uses canonical fields only: optional `name`,
            optional `description`, and `clothing_item_ids` from the authenticated
            user's closet.
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm text-gray-600">Selected Items</p>
            <p className="text-xs text-gray-500">{selectedItems.length} selected</p>
          </div>

          {selectedItems.length === 0 ? (
            <p className="text-sm text-gray-500">
              Select closet items below to compose an outfit.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {selectedItems.map((item) => (
                <div key={item.id} className="space-y-2">
                  <div className="aspect-square rounded-lg overflow-hidden">
                    <img
                      src={item.image_url}
                      alt={item.category}
                      className="w-full h-full object-cover bg-gray-100"
                    />
                  </div>
                  <p className="text-xs text-gray-600 text-center">
                    {formatCategory(item.category)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>

        <div>
          <p className="text-sm text-gray-600 mb-3">Closet Items</p>

          {isLoading ? (
            <Card className="p-8 text-center">
              <p className="text-sm text-gray-500">Loading closet items...</p>
            </Card>
          ) : closetItems.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-sm text-gray-500 mb-2">
                No closet items are available for outfit creation.
              </p>
              <p className="text-xs text-gray-400">
                Add clothing items in the Closet section before creating an outfit.
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {closetItems.map((item) => {
                const isSelected = selectedItemIds.includes(item.id);

                return (
                  <button
                    key={item.id}
                    type="button"
                    className="text-left"
                    onClick={() => handleToggleItem(item.id)}
                  >
                    <Card
                      className={`overflow-hidden transition-shadow ${
                        isSelected
                          ? "border-[#4A90E2] shadow-md"
                          : "border-gray-200 hover:shadow-sm"
                      }`}
                    >
                      <div className="aspect-square relative">
                        <img
                          src={item.image_url}
                          alt={item.category}
                          className="w-full h-full object-cover bg-gray-100"
                        />
                        {isSelected && (
                          <div className="absolute top-2 right-2 w-7 h-7 rounded-full bg-[#4A90E2] flex items-center justify-center shadow">
                            <Check className="w-4 h-4 text-white" />
                          </div>
                        )}
                      </div>
                      <div className="p-3 space-y-1">
                        <p className="text-sm">{formatCategory(item.category)}</p>
                        <p className="text-xs text-gray-500">
                          {item.color} / {formatSeason(item.season)}
                        </p>
                      </div>
                    </Card>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <Button
          type="button"
          onClick={() => void handleCreateOutfit()}
          disabled={isSubmitting || isLoading || closetItems.length === 0}
          className="w-full"
          style={{ backgroundColor: "#4A90E2", color: "white" }}
        >
          {isSubmitting ? "Creating Outfit..." : "Create Outfit"}
        </Button>
      </div>
    </div>
  );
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
