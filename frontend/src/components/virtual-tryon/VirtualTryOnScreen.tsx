import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, Sparkles } from "lucide-react";
import { ClothingItem, listClothingItems } from "../../api/closet";
import { getErrorMessage } from "../../api/http";
import { MediaAsset } from "../../api/media";
import { CanonicalOutfit, listOutfits } from "../../api/outfits";
import { createVirtualTryOnPreview } from "../../api/virtualTryOn";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Label } from "../ui/label";

interface VirtualTryOnScreenProps {
  onBack: () => void;
}

interface VirtualTryOnFormState {
  clothingItemIds: string[];
  sourceOutfitId: string;
}

const INITIAL_FORM_STATE: VirtualTryOnFormState = {
  clothingItemIds: [],
  sourceOutfitId: "",
};

export default function VirtualTryOnScreen({
  onBack,
}: VirtualTryOnScreenProps) {
  const [form, setForm] = useState<VirtualTryOnFormState>(INITIAL_FORM_STATE);
  const [closetItems, setClosetItems] = useState<ClothingItem[]>([]);
  const [outfits, setOutfits] = useState<CanonicalOutfit[]>([]);
  const [preview, setPreview] = useState<MediaAsset | null>(null);
  const [sourceLoadMessage, setSourceLoadMessage] = useState<string | null>(null);
  const [submissionMessage, setSubmissionMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoadingSources, setIsLoadingSources] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let isCancelled = false;

    async function loadSources() {
      setIsLoadingSources(true);
      setSourceLoadMessage(null);

      const [closetResult, outfitResult] = await Promise.allSettled([
        listClothingItems({
          page: 1,
          page_size: 100,
        }),
        listOutfits({
          page: 1,
          page_size: 50,
        }),
      ]);

      if (isCancelled) {
        return;
      }

      const nextMessages: string[] = [];

      if (closetResult.status === "fulfilled") {
        setClosetItems(closetResult.value.items);
      } else {
        nextMessages.push(
          `Closet items could not be loaded: ${getErrorMessage(closetResult.reason)}`,
        );
      }

      if (outfitResult.status === "fulfilled") {
        setOutfits(outfitResult.value.items);
      } else {
        nextMessages.push(
          `Outfits could not be loaded: ${getErrorMessage(outfitResult.reason)}`,
        );
      }

      setSourceLoadMessage(nextMessages.length > 0 ? nextMessages.join(" ") : null);
      setIsLoadingSources(false);
    }

    void loadSources();

    return () => {
      isCancelled = true;
    };
  }, []);

  const selectedItems = useMemo(
    () => closetItems.filter((item) => form.clothingItemIds.includes(item.id)),
    [closetItems, form.clothingItemIds],
  );

  const handleToggleItem = (itemId: string) => {
    setErrorMessage(null);

    setForm((current) => {
      if (current.clothingItemIds.includes(itemId)) {
        return {
          ...current,
          clothingItemIds: current.clothingItemIds.filter(
            (currentItemId) => currentItemId !== itemId,
          ),
        };
      }

      if (current.clothingItemIds.length >= 4) {
        setErrorMessage("Virtual try-on accepts between 1 and 4 clothing items.");
        return current;
      }

      return {
        ...current,
        clothingItemIds: [...current.clothingItemIds, itemId],
      };
    });
  };

  const handleSubmit = async () => {
    if (form.clothingItemIds.length === 0) {
      setSubmissionMessage(null);
      setErrorMessage("Select at least 1 clothing item before requesting a preview.");
      return;
    }

    setIsSubmitting(true);
    setPreview(null);
    setSubmissionMessage(null);
    setErrorMessage(null);

    try {
      const response = await createVirtualTryOnPreview(buildRequest(form));
      setPreview(response.data);
      setSubmissionMessage(
        "Preview generated through the canonical backend virtual try-on flow.",
      );
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-4 pb-8 space-y-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack}>
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h2 className="text-xl flex-1">Virtual Try-On</h2>
      </div>

      <Card
        className="p-5 border-[#d0e4ff]"
        style={{
          background: "linear-gradient(135deg, #e8f2ff 0%, #f5f9ff 100%)",
        }}
      >
        <p className="text-xs uppercase tracking-[0.24em] text-[#4A90E2] mb-3">
          Virtual Try-On Core
        </p>
        <h3 className="text-2xl mb-2" style={{ color: "#4A90E2" }}>
          Canonical Preview Request
        </h3>
        <p className="text-sm text-gray-600">
          This screen sends only `clothing_item_ids` and optional `source_outfit_id`
          to `POST /virtual-tryon/previews`. The returned preview is rendered from the
          canonical `MediaAsset` response only.
        </p>
      </Card>

      {sourceLoadMessage && (
        <Card className="p-4 border-amber-200 bg-amber-50">
          <p className="text-sm text-amber-800">{sourceLoadMessage}</p>
        </Card>
      )}

      {submissionMessage && (
        <Card className="p-4 border-[#d0e4ff] bg-[#f5f9ff]">
          <p className="text-sm text-[#4A90E2]">{submissionMessage}</p>
        </Card>
      )}

      {errorMessage && (
        <Card className="p-4 border-red-200 bg-red-50">
          <p className="text-sm text-red-700">{errorMessage}</p>
        </Card>
      )}

      <Card className="p-5 border-[#d0e4ff]">
        <div className="space-y-4">
          <div>
            <p className="text-sm font-semibold text-gray-800">Selection</p>
            <p className="text-sm text-gray-600">
              Choose between 1 and 4 authenticated-user clothing items. Outfit
              context is optional and uses the existing outfit flow only.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="virtual-tryon-source-outfit">Source outfit</Label>
            <select
              id="virtual-tryon-source-outfit"
              value={form.sourceOutfitId}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  sourceOutfitId: event.target.value,
                }))
              }
              className="w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#4A90E2]"
              disabled={isLoadingSources}
            >
              <option value="">No source outfit</option>
              {outfits.map((outfit) => (
                <option key={outfit.id} value={outfit.id}>
                  {outfit.name?.trim() ? outfit.name : `Outfit ${outfit.id.slice(0, 8)}`}
                </option>
              ))}
            </select>
          </div>

          <Card className="p-4 bg-gray-50 border-gray-200">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-gray-600">Selected clothing items</p>
              <p className="text-xs text-gray-500">{form.clothingItemIds.length} / 4</p>
            </div>

            {selectedItems.length === 0 ? (
              <p className="mt-3 text-sm text-gray-500">
                Select closet items below before submitting the preview request.
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-3 gap-2">
                {selectedItems.map((item) => (
                  <div key={item.id} className="space-y-2">
                    <div className="aspect-square rounded-lg overflow-hidden">
                      <img
                        src={item.image_url}
                        alt={item.category}
                        className="w-full h-full object-cover bg-gray-100"
                      />
                    </div>
                    <p className="text-xs text-center text-gray-600">
                      {formatEnumLabel(item.category)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <div>
            <p className="text-sm text-gray-600 mb-3">Closet items</p>

            {isLoadingSources ? (
              <Card className="p-8 text-center">
                <p className="text-sm text-gray-500">Loading closet items...</p>
              </Card>
            ) : closetItems.length === 0 ? (
              <Card className="p-8 text-center">
                <p className="text-sm text-gray-500 mb-2">
                  No closet items are available for virtual try-on.
                </p>
                <p className="text-xs text-gray-400">
                  Add clothing items in the Closet section before requesting a preview.
                </p>
              </Card>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {closetItems.map((item) => {
                  const isSelected = form.clothingItemIds.includes(item.id);
                  const hasSelectionLimit =
                    !isSelected && form.clothingItemIds.length >= 4;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="text-left"
                      onClick={() => handleToggleItem(item.id)}
                      disabled={hasSelectionLimit}
                    >
                      <Card
                        className={`overflow-hidden transition-shadow ${
                          isSelected
                            ? "border-[#4A90E2] shadow-md"
                            : "border-gray-200 hover:shadow-sm"
                        } ${hasSelectionLimit ? "opacity-60" : ""}`}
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
                          <p className="text-sm">{formatEnumLabel(item.category)}</p>
                          <p className="text-xs text-gray-500">
                            {item.color} / {formatEnumLabel(item.season)}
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
            className="w-full"
            onClick={() => void handleSubmit()}
            disabled={isSubmitting || isLoadingSources || closetItems.length === 0}
            style={{ backgroundColor: "#4A90E2", color: "white" }}
          >
            <Sparkles className="w-4 h-4 mr-2" />
            {isSubmitting ? "Generating Preview..." : "Generate Preview"}
          </Button>
        </div>
      </Card>

      <Card className="p-4 bg-gray-50 border-gray-200">
        <p className="text-xs text-gray-500">
          This flow does not upload body photos, does not send
          `body_reference_media_asset_id`, and does not call AI services directly from
          the client.
        </p>
      </Card>

      {preview && (
        <Card className="p-5 border-[#d0e4ff]">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-gray-800">Preview result</p>
                <p className="text-sm text-gray-600">MediaAsset {preview.id}</p>
              </div>
              <div className="rounded-full bg-[#f5f9ff] px-3 py-1 text-xs text-[#4A90E2]">
                {formatEnumLabel(preview.status)}
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-gray-200 bg-gray-100">
              <img
                src={preview.storage_url}
                alt="Virtual try-on preview"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <MetaField label="Media type" value={preview.media_type} />
              <MetaField label="Mime type" value={preview.mime_type} />
              <MetaField
                label="Dimensions"
                value={formatDimensions(preview.width, preview.height)}
              />
              <MetaField label="Created" value={formatDate(preview.created_at)} />
            </div>

            <Card className="p-4 bg-gray-50 border-gray-200">
              <p className="text-xs text-gray-500 break-all">
                Preview rendering uses the backend-returned signed `storage_url`
                directly. If the preview is fetched again later, the canonical Media API
                may return a different signed URL for the same `MediaAsset`.
              </p>
            </Card>
          </div>
        </Card>
      )}
    </div>
  );
}

function buildRequest(form: VirtualTryOnFormState) {
  const request: {
    clothing_item_ids: string[];
    source_outfit_id?: string;
  } = {
    clothing_item_ids: form.clothingItemIds,
  };

  if (form.sourceOutfitId) {
    request.source_outfit_id = form.sourceOutfitId;
  }

  return request;
}

function MetaField({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
      <p className="text-xs uppercase tracking-[0.18em] text-gray-400">{label}</p>
      <p className="text-sm text-gray-700 break-all">{value}</p>
    </div>
  );
}

function formatEnumLabel(value: string) {
  return value
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatDimensions(width: number | null, height: number | null) {
  if (width === null || height === null) {
    return "Unavailable";
  }

  return `${width} x ${height}`;
}
