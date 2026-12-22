import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Grid3x3, List, Plus, Trash2 } from "lucide-react";
import { deleteClothingItem, listClothingItems, ClothingItem } from "../../api/closet";
import { getErrorMessage } from "../../api/http";
import { Card } from "../ui/card";

interface ItemListProps {
  onBack: () => void;
  onCreate: () => void;
  onOpenItem: (clothingItemId: string) => void;
}

type ViewMode = "grid" | "list";
type CategoryFilter =
  | "all"
  | "top"
  | "bottom"
  | "outerwear"
  | "dress"
  | "shoes"
  | "bag"
  | "accessory";

const CATEGORY_OPTIONS: Array<{ value: CategoryFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "top", label: "Top" },
  { value: "bottom", label: "Bottom" },
  { value: "outerwear", label: "Outerwear" },
  { value: "dress", label: "Dress" },
  { value: "shoes", label: "Shoes" },
  { value: "bag", label: "Bag" },
  { value: "accessory", label: "Accessory" },
];

export default function ItemList({ onBack, onCreate, onOpenItem }: ItemListProps) {
  const [items, setItems] = useState<ClothingItem[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deleteErrorMessage, setDeleteErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    async function loadItems() {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const response = await listClothingItems({
          page: 1,
          page_size: 50,
          category: selectedCategory === "all" ? undefined : selectedCategory,
        });

        if (!isCancelled) {
          setItems(response.items);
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
  }, [selectedCategory]);

  const selectedCategoryLabel = useMemo(
    () =>
      CATEGORY_OPTIONS.find((category) => category.value === selectedCategory)?.label ??
      "All",
    [selectedCategory],
  );

  const handleDeleteItem = async (itemId: string) => {
    const confirmed = window.confirm("Delete this clothing item?");

    if (!confirmed) {
      return;
    }

    setDeleteErrorMessage(null);

    try {
      await deleteClothingItem(itemId);
      setItems((current) => current.filter((item) => item.id !== itemId));
    } catch (error) {
      setDeleteErrorMessage(getErrorMessage(error));
    }
  };

  return (
    <div className="p-4 pb-8">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack}>
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h2 className="text-xl flex-1">Closet Items</h2>
        <button onClick={() => setViewMode(viewMode === "grid" ? "list" : "grid")}>
          {viewMode === "grid" ? (
            <List className="w-5 h-5" />
          ) : (
            <Grid3x3 className="w-5 h-5" />
          )}
        </button>
      </div>

      {deleteErrorMessage && (
        <Card className="p-3 mb-4 border-red-200 bg-red-50">
          <p className="text-sm text-red-700">{deleteErrorMessage}</p>
        </Card>
      )}

      <div className="flex gap-2 overflow-x-auto pb-4 mb-4">
        {CATEGORY_OPTIONS.map((category) => (
          <button
            key={category.value}
            onClick={() => setSelectedCategory(category.value)}
            className={`px-4 py-2 rounded-full text-sm whitespace-nowrap transition-colors ${
              selectedCategory === category.value ? "text-white" : "text-gray-600"
            }`}
            style={{
              backgroundColor:
                selectedCategory === category.value ? "#4A90E2" : "#e8f2ff",
            }}
          >
            {category.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <Card className="p-8 text-center">
          <p className="text-gray-500">Loading closet items...</p>
        </Card>
      ) : errorMessage ? (
        <Card className="p-8 text-center border-red-200 bg-red-50">
          <p className="text-sm text-red-700">{errorMessage}</p>
        </Card>
      ) : items.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-gray-500">
            No closet items were returned for {selectedCategoryLabel}.
          </p>
        </Card>
      ) : (
        <div className={viewMode === "grid" ? "grid grid-cols-2 gap-4" : "space-y-4"}>
          {items.map((item) => (
            <Card
              key={item.id}
              className="overflow-hidden relative group cursor-pointer"
              onClick={() => onOpenItem(item.id)}
            >
              {viewMode === "grid" ? (
                <div>
                  <div className="aspect-square relative">
                    <img
                      src={item.image_url}
                      alt={item.category}
                      className="w-full h-full object-cover bg-gray-100"
                    />
                    <button
                      onClick={(event) => {
                        event.stopPropagation();
                        void handleDeleteItem(item.id);
                      }}
                      className="absolute top-2 right-2 w-8 h-8 bg-red-500 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg"
                    >
                      <Trash2 className="w-4 h-4 text-white" />
                    </button>
                  </div>
                  <div className="p-3">
                    <p className="text-sm mb-1">{formatCategory(item.category)}</p>
                    <p className="text-xs text-gray-500">
                      {item.color} · {formatSeason(item.season)}
                    </p>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {item.style_tags.slice(0, 2).map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-1 rounded text-xs"
                          style={{ backgroundColor: "#e8f2ff", color: "#4A90E2" }}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex gap-3 p-3">
                  <div className="w-24 h-24 flex-shrink-0 relative">
                    <img
                      src={item.image_url}
                      alt={item.category}
                      className="w-full h-full object-cover rounded-lg bg-gray-100"
                    />
                  </div>
                  <div className="flex-1">
                    <p className="mb-1">{formatCategory(item.category)}</p>
                    <p className="text-sm text-gray-600 mb-2">
                      {item.color} · {formatSeason(item.season)}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {item.style_tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-1 rounded text-xs"
                          style={{ backgroundColor: "#e8f2ff", color: "#4A90E2" }}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                  <button
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleDeleteItem(item.id);
                    }}
                    className="flex-shrink-0 w-8 h-8 flex items-center justify-center text-red-500 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <button
        onClick={onCreate}
        className="fixed bottom-24 right-4 w-14 h-14 rounded-full shadow-lg flex items-center justify-center"
        style={{ backgroundColor: "#4A90E2" }}
      >
        <Plus className="w-6 h-6 text-white" />
      </button>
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
