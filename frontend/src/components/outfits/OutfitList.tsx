import { useEffect, useState } from "react";
import { ArrowLeft, ChevronRight, Plus } from "lucide-react";
import { CanonicalOutfit, listOutfits } from "../../api/outfits";
import { getErrorMessage } from "../../api/http";
import { Card } from "../ui/card";

interface OutfitListProps {
  onBack: () => void;
  onNavigate: (page: string, payload?: { outfit: CanonicalOutfit }) => void;
}

export default function OutfitList({ onBack, onNavigate }: OutfitListProps) {
  const [outfits, setOutfits] = useState<CanonicalOutfit[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    async function loadOutfits() {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const response = await listOutfits({
          page: 1,
          page_size: 50,
        });

        if (!isCancelled) {
          setOutfits(response.items);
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

    void loadOutfits();

    return () => {
      isCancelled = true;
    };
  }, []);

  return (
    <div className="p-4 pb-8">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack}>
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h2 className="text-xl flex-1">Outfits</h2>
      </div>

      <Card className="p-4 mb-4 bg-gray-50 border-gray-200">
        <p className="text-xs text-gray-500">
          Canonical outfit list. Detail is sourced from listed Outfit data and
          closet item lookups because the current API documents list and creation,
          not a dedicated outfit-detail endpoint.
        </p>
      </Card>

      {isLoading ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-gray-500">Loading outfits...</p>
        </Card>
      ) : errorMessage ? (
        <Card className="p-4 border-red-200 bg-red-50">
          <p className="text-sm text-red-700">{errorMessage}</p>
        </Card>
      ) : outfits.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-gray-500 mb-2">
            No outfits were returned by the backend.
          </p>
          <p className="text-xs text-gray-400">
            Create an outfit from existing closet items to populate this section.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {outfits.map((outfit) => (
            <button
              key={outfit.id}
              type="button"
              className="w-full text-left"
              onClick={() => onNavigate("outfit-detail", { outfit })}
            >
              <Card className="p-4 border-[#d0e4ff] hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between gap-4 mb-3">
                  <div>
                    <p className="text-lg leading-tight">
                      {outfit.name?.trim() ? outfit.name : "Untitled Outfit"}
                    </p>
                    <p className="text-xs text-gray-500">
                      Updated {formatDate(outfit.updated_at)}
                    </p>
                  </div>
                  <ChevronRight className="w-5 h-5 text-[#4A90E2]" />
                </div>

                <p className="text-sm text-gray-600 mb-3">
                  {outfit.description?.trim()
                    ? outfit.description
                    : "No description provided."}
                </p>

                <div className="flex items-center gap-2 flex-wrap">
                  <StatusChip label={`${outfit.clothing_item_ids.length} items`} />
                  <StatusChip label={getShortIdentifier(outfit.id)} />
                </div>
              </Card>
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={() => onNavigate("outfit-create")}
        className="fixed bottom-24 right-4 w-14 h-14 rounded-full shadow-lg flex items-center justify-center"
        style={{ backgroundColor: "#4A90E2" }}
      >
        <Plus className="w-6 h-6 text-white" />
      </button>
    </div>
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

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function getShortIdentifier(value: string) {
  return value.slice(0, 8);
}
