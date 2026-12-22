import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, RefreshCw, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import {
  ClothingItem,
  getClothingItem,
  listClothingItems,
} from "../../api/closet";
import { getErrorMessage } from "../../api/http";
import { CanonicalOutfit, createOutfit, listOutfits } from "../../api/outfits";
import {
  CanonicalRecommendation,
  FeedbackType,
  RecommendationFeedback,
  generateRecommendation,
  submitRecommendationFeedback,
} from "../../api/recommendations";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { Label } from "../ui/label";

interface RecommendationScreenProps {
  onBack: () => void;
}

interface RecommendationFormState {
  occasion: string;
  weatherCondition: string;
  temperatureCelsius: string;
  preferredStyle: string;
  excludedItemIds: string[];
  sourceOutfitId: string;
}

const INITIAL_FORM_STATE: RecommendationFormState = {
  occasion: "",
  weatherCondition: "",
  temperatureCelsius: "",
  preferredStyle: "",
  excludedItemIds: [],
  sourceOutfitId: "",
};

const FEEDBACK_OPTIONS: Array<{
  value: FeedbackType;
  label: string;
  icon: typeof ThumbsUp;
}> = [
  { value: "like", label: "Like", icon: ThumbsUp },
  { value: "neutral", label: "Neutral", icon: RefreshCw },
  { value: "dislike", label: "Dislike", icon: ThumbsDown },
];

export default function RecommendationScreen({
  onBack,
}: RecommendationScreenProps) {
  const [form, setForm] = useState<RecommendationFormState>(INITIAL_FORM_STATE);
  const [closetItems, setClosetItems] = useState<ClothingItem[]>([]);
  const [outfits, setOutfits] = useState<CanonicalOutfit[]>([]);
  const [recommendation, setRecommendation] = useState<CanonicalRecommendation | null>(
    null,
  );
  const [recommendedItems, setRecommendedItems] = useState<ClothingItem[]>([]);
  const [unresolvedRecommendedItemIds, setUnresolvedRecommendedItemIds] = useState<
    string[]
  >([]);
  const [feedback, setFeedback] = useState<RecommendationFeedback | null>(null);
  const [savedOutfit, setSavedOutfit] = useState<CanonicalOutfit | null>(null);
  const [sourceLoadMessage, setSourceLoadMessage] = useState<string | null>(null);
  const [generationMessage, setGenerationMessage] = useState<string | null>(null);
  const [outfitSaveMessage, setOutfitSaveMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [isLoadingSources, setIsLoadingSources] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingOutfit, setIsSavingOutfit] = useState(false);
  const [activeFeedbackType, setActiveFeedbackType] = useState<FeedbackType | null>(null);
  const [isResolvingItems, setIsResolvingItems] = useState(false);
  const [outfitName, setOutfitName] = useState("");
  const [outfitDescription, setOutfitDescription] = useState("");

  const closetItemsById = useMemo(
    () => new Map(closetItems.map((item) => [item.id, item])),
    [closetItems],
  );

  useEffect(() => {
    let isCancelled = false;

    async function loadRecommendationSources() {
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

      const sourceMessages: string[] = [];

      if (closetResult.status === "fulfilled") {
        setClosetItems(closetResult.value.items);
      } else {
        sourceMessages.push(
          `Closet items could not be loaded: ${getErrorMessage(closetResult.reason)}`,
        );
      }

      if (outfitResult.status === "fulfilled") {
        setOutfits(outfitResult.value.items);
      } else {
        sourceMessages.push(
          `Outfits could not be loaded: ${getErrorMessage(outfitResult.reason)}`,
        );
      }

      setSourceLoadMessage(
        sourceMessages.length > 0 ? sourceMessages.join(" ") : null,
      );
      setIsLoadingSources(false);
    }

    void loadRecommendationSources();

    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!recommendation) {
      setRecommendedItems([]);
      setUnresolvedRecommendedItemIds([]);
      setIsResolvingItems(false);
      return;
    }

    let isCancelled = false;

    async function resolveRecommendedItems() {
      setIsResolvingItems(true);

      const resolvedById = new Map<string, ClothingItem>();
      const missingIds: string[] = [];

      recommendation.recommended_item_ids.forEach((itemId) => {
        const knownItem = closetItemsById.get(itemId);

        if (knownItem) {
          resolvedById.set(itemId, knownItem);
        } else {
          missingIds.push(itemId);
        }
      });

      const unresolvedIds: string[] = [];

      if (missingIds.length > 0) {
        const results = await Promise.allSettled(
          missingIds.map((itemId) => getClothingItem(itemId)),
        );

        if (isCancelled) {
          return;
        }

        results.forEach((result, index) => {
          const itemId = missingIds[index];

          if (result.status === "fulfilled") {
            resolvedById.set(itemId, result.value.data);
          } else {
            unresolvedIds.push(itemId);
          }
        });
      }

      if (isCancelled) {
        return;
      }

      setRecommendedItems(
        recommendation.recommended_item_ids
          .map((itemId) => resolvedById.get(itemId))
          .filter((item): item is ClothingItem => Boolean(item)),
      );
      setUnresolvedRecommendedItemIds(unresolvedIds);
      setIsResolvingItems(false);
    }

    void resolveRecommendedItems();

    return () => {
      isCancelled = true;
    };
  }, [closetItemsById, recommendation]);

  const handleToggleExcludedItem = (itemId: string) => {
    setForm((current) => ({
      ...current,
      excludedItemIds: current.excludedItemIds.includes(itemId)
        ? current.excludedItemIds.filter((currentId) => currentId !== itemId)
        : [...current.excludedItemIds, itemId],
    }));
  };

  const handleGenerateRecommendation = async () => {
    const temperatureValue = parseTemperature(form.temperatureCelsius);

    if (form.temperatureCelsius.trim() && temperatureValue === null) {
      setGenerationMessage(null);
      setFeedbackMessage(null);
      setErrorMessage("Temperature must be a valid number when provided.");
      return;
    }

    setIsGenerating(true);
    setGenerationMessage(null);
    setOutfitSaveMessage(null);
    setFeedbackMessage(null);
    setErrorMessage(null);
    setFeedback(null);
    setSavedOutfit(null);
    setOutfitName("");
    setOutfitDescription("");

    try {
      const response = await generateRecommendation(
        buildGenerateRequest(form, temperatureValue),
      );

      setRecommendation(response.data);
      setGenerationMessage(
        "Recommendation generated from the canonical Recommendation service.",
      );
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSubmitFeedback = async (feedbackType: FeedbackType) => {
    if (!recommendation) {
      return;
    }

    setActiveFeedbackType(feedbackType);
    setFeedbackMessage(null);
    setErrorMessage(null);

    try {
      const response = await submitRecommendationFeedback(recommendation.id, {
        feedback_type: feedbackType,
      });

      setFeedback(response.data);
      setFeedbackMessage(
        `Feedback saved as ${formatEnumLabel(response.data.feedback_type)}.`,
      );
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setActiveFeedbackType(null);
    }
  };

  const handleSaveRecommendedOutfit = async () => {
    if (!recommendation) {
      return;
    }

    setIsSavingOutfit(true);
    setOutfitSaveMessage(null);
    setErrorMessage(null);

    try {
      const response = await createOutfit({
        name: outfitName.trim() ? outfitName.trim() : null,
        description: outfitDescription.trim() ? outfitDescription.trim() : null,
        clothing_item_ids: recommendation.recommended_item_ids,
      });

      setSavedOutfit(response.data);
      setOutfits((current) => {
        if (current.some((outfit) => outfit.id === response.data.id)) {
          return current;
        }

        return [response.data, ...current];
      });
      setOutfitSaveMessage(
        `Recommended outfit saved as ${
          response.data.name?.trim()
            ? response.data.name
            : `Outfit ${response.data.id.slice(0, 8)}`
        }.`,
      );
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSavingOutfit(false);
    }
  };

  return (
    <div className="p-4 pb-8 space-y-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack}>
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h2 className="text-xl flex-1">Recommendation Flow</h2>
      </div>

      <Card
        className="p-5 border-[#d0e4ff]"
        style={{
          background: "linear-gradient(135deg, #e8f2ff 0%, #f5f9ff 100%)",
        }}
      >
        <p className="text-xs uppercase tracking-[0.24em] text-[#4A90E2] mb-3">
          Recommendation Core
        </p>
        <h3 className="text-2xl mb-2" style={{ color: "#4A90E2" }}>
          Canonical Recommendation Screen
        </h3>
        <p className="text-sm text-gray-600">
          This flow sends only the documented recommendation context fields to
          `POST /recommendations/generate`, then resolves returned
          `recommended_item_ids` through the existing closet APIs.
        </p>
      </Card>

      {sourceLoadMessage && (
        <Card className="p-4 border-amber-200 bg-amber-50">
          <p className="text-sm text-amber-800">{sourceLoadMessage}</p>
        </Card>
      )}

      {generationMessage && (
        <Card className="p-4 border-[#d0e4ff] bg-[#f5f9ff]">
          <p className="text-sm text-[#4A90E2]">{generationMessage}</p>
        </Card>
      )}

      {feedbackMessage && (
        <Card className="p-4 border-[#d0e4ff] bg-[#f5f9ff]">
          <p className="text-sm text-[#4A90E2]">{feedbackMessage}</p>
        </Card>
      )}

      {outfitSaveMessage && (
        <Card className="p-4 border-[#d0e4ff] bg-[#f5f9ff]">
          <p className="text-sm text-[#4A90E2]">{outfitSaveMessage}</p>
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
            <p className="text-sm font-semibold text-gray-800">
              Generate recommendation
            </p>
            <p className="text-sm text-gray-600">
              All request fields are optional and map directly to canonical
              `Recommendation.context`.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TextField
              id="recommendation-occasion"
              label="Occasion"
              value={form.occasion}
              placeholder="work"
              onChange={(value) =>
                setForm((current) => ({
                  ...current,
                  occasion: value,
                }))
              }
            />

            <TextField
              id="recommendation-weather"
              label="Weather condition"
              value={form.weatherCondition}
              placeholder="rain"
              onChange={(value) =>
                setForm((current) => ({
                  ...current,
                  weatherCondition: value,
                }))
              }
            />

            <TextField
              id="recommendation-temperature"
              label="Temperature (C)"
              value={form.temperatureCelsius}
              placeholder="18.5"
              type="number"
              onChange={(value) =>
                setForm((current) => ({
                  ...current,
                  temperatureCelsius: value,
                }))
              }
            />

            <TextField
              id="recommendation-style"
              label="Preferred style"
              value={form.preferredStyle}
              placeholder="minimal"
              onChange={(value) =>
                setForm((current) => ({
                  ...current,
                  preferredStyle: value,
                }))
              }
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="recommendation-source-outfit">Source outfit</Label>
            <select
              id="recommendation-source-outfit"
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

          <div className="space-y-3">
            <div>
              <p className="text-sm font-medium text-gray-800">Excluded items</p>
              <p className="text-sm text-gray-600">
                Select authenticated-user closet items to send as
                `excluded_item_ids`.
              </p>
            </div>

            {isLoadingSources ? (
              <Card className="p-4 bg-gray-50 border-gray-200">
                <p className="text-sm text-gray-500">
                  Loading closet items for exclusion options...
                </p>
              </Card>
            ) : closetItems.length === 0 ? (
              <Card className="p-4 bg-gray-50 border-gray-200">
                <p className="text-sm text-gray-500">
                  No closet items are currently available for exclusion.
                </p>
              </Card>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {closetItems.map((item) => {
                  const isSelected = form.excludedItemIds.includes(item.id);

                  return (
                    <label
                      key={item.id}
                      className={`rounded-xl border p-3 cursor-pointer transition-colors ${
                        isSelected
                          ? "border-[#4A90E2] bg-[#f5f9ff]"
                          : "border-gray-200 bg-white"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleExcludedItem(item.id)}
                          className="mt-1"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-gray-800">
                            {formatEnumLabel(item.category)}
                          </p>
                          <p className="text-xs text-gray-500">
                            {item.color} / {formatEnumLabel(item.season)}
                          </p>
                          <p className="text-[11px] text-gray-400 mt-1 break-all">
                            {item.id}
                          </p>
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <Button
            type="button"
            className="w-full"
            onClick={() => void handleGenerateRecommendation()}
            disabled={isGenerating}
            style={{ backgroundColor: "#4A90E2", color: "white" }}
          >
            <Sparkles className="w-4 h-4 mr-2" />
            {isGenerating ? "Generating..." : "Generate Recommendation"}
          </Button>
        </div>
      </Card>

      <Card className="p-4 bg-gray-50 border-gray-200">
        <p className="text-xs text-gray-500">
          Recommendation data stays in session UI state only. This screen does not
          store recommendation history locally, does not create outfits
          automatically, and does not call AI services directly.
        </p>
      </Card>

      {recommendation && (
        <div className="space-y-4">
          <Card className="p-5 border-[#d0e4ff]">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-gray-800">
                    Generated recommendation
                  </p>
                  <p className="text-sm text-gray-600">
                    Recommendation ID {recommendation.id}
                  </p>
                </div>
                <div className="rounded-full bg-[#f5f9ff] px-3 py-1 text-xs text-[#4A90E2]">
                  {formatEnumLabel(recommendation.status)}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <MetaChip>{formatEnumLabel(recommendation.recommendation_type)}</MetaChip>
                <MetaChip>{`Generated ${formatDate(recommendation.generated_at)}`}</MetaChip>
                <MetaChip>
                  {recommendation.confidence_score === null
                    ? "Confidence unavailable"
                    : `Confidence ${formatConfidence(recommendation.confidence_score)}`}
                </MetaChip>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-800">
                  Returned context
                </p>
                <ContextList recommendation={recommendation} />
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-800">
                  Recommended item IDs
                </p>
                <div className="flex flex-wrap gap-2">
                  {recommendation.recommended_item_ids.map((itemId) => (
                    <MetaChip key={itemId}>{itemId}</MetaChip>
                  ))}
                </div>
              </div>

              {recommendation.rationale && (
                <div className="rounded-lg border border-[#d0e4ff] bg-[#f5f9ff] p-3">
                  <p className="text-xs uppercase tracking-[0.2em] text-[#4A90E2] mb-2">
                    Rationale
                  </p>
                  <p className="text-sm text-gray-700">{recommendation.rationale}</p>
                </div>
              )}
            </div>
          </Card>

          <Card className="p-5 border-[#d0e4ff]">
            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-gray-800">
                  Resolved clothing items
                </p>
                <p className="text-sm text-gray-600">
                  Item details are loaded from existing closet APIs instead of a
                  duplicated recommendation item schema.
                </p>
              </div>

              {isResolvingItems ? (
                <Card className="p-4 bg-gray-50 border-gray-200">
                  <p className="text-sm text-gray-500">Resolving clothing items...</p>
                </Card>
              ) : recommendedItems.length === 0 ? (
                <Card className="p-4 bg-gray-50 border-gray-200">
                  <p className="text-sm text-gray-500">
                    No clothing items were resolved from the returned IDs.
                  </p>
                </Card>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {recommendedItems.map((item) => (
                    <Card key={item.id} className="overflow-hidden">
                      <div className="aspect-square">
                        <img
                          src={item.image_url}
                          alt={item.category}
                          className="w-full h-full object-cover bg-gray-100"
                        />
                      </div>
                      <div className="p-3 space-y-1">
                        <p className="text-sm text-gray-800">
                          {formatEnumLabel(item.category)}
                        </p>
                        <p className="text-xs text-gray-500">
                          {item.color} / {formatEnumLabel(item.season)}
                        </p>
                        <p className="text-[11px] text-gray-400 break-all">{item.id}</p>
                      </div>
                    </Card>
                  ))}
                </div>
              )}

              {unresolvedRecommendedItemIds.length > 0 && (
                <Card className="p-4 border-amber-200 bg-amber-50">
                  <p className="text-sm text-amber-800">
                    Some recommended item IDs could not be resolved through closet
                    detail reads.
                  </p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {unresolvedRecommendedItemIds.map((itemId) => (
                      <MetaChip key={itemId}>{itemId}</MetaChip>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          </Card>

          <Card className="p-5 border-[#d0e4ff]">
            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-gray-800">
                  Save recommended outfit
                </p>
                <p className="text-sm text-gray-600">
                  Saving uses only canonical outfit fields: optional `name`,
                  optional `description`, and the returned
                  `recommended_item_ids` as `clothing_item_ids`.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3">
                <TextField
                  id="recommended-outfit-name"
                  label="Outfit name"
                  value={outfitName}
                  placeholder="Optional outfit name"
                  onChange={setOutfitName}
                />

                <div className="space-y-2">
                  <Label htmlFor="recommended-outfit-description">
                    Outfit description
                  </Label>
                  <textarea
                    id="recommended-outfit-description"
                    value={outfitDescription}
                    onChange={(event) => setOutfitDescription(event.target.value)}
                    rows={4}
                    placeholder="Optional outfit description"
                    className="w-full rounded-md border border-gray-200 p-3 text-sm outline-none focus:border-[#4A90E2]"
                  />
                </div>
              </div>

              <Button
                type="button"
                className="w-full"
                onClick={() => void handleSaveRecommendedOutfit()}
                disabled={isSavingOutfit}
                style={{ backgroundColor: "#4A90E2", color: "white" }}
              >
                {isSavingOutfit ? "Saving Outfit..." : "Save Recommended Outfit"}
              </Button>

              {savedOutfit && (
                <div className="rounded-lg border border-[#d0e4ff] bg-[#f5f9ff] p-3 text-sm text-gray-700">
                  Saved outfit:{" "}
                  {savedOutfit.name?.trim()
                    ? savedOutfit.name
                    : `Outfit ${savedOutfit.id.slice(0, 8)}`}{" "}
                  on {formatDate(savedOutfit.created_at)}.
                </div>
              )}
            </div>
          </Card>

          <Card className="p-5 border-[#d0e4ff]">
            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-gray-800">
                  Recommendation feedback
                </p>
                <p className="text-sm text-gray-600">
                  Feedback uses only canonical `feedback_type` values.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {FEEDBACK_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  const isSelected = feedback?.feedback_type === option.value;

                  return (
                    <Button
                      key={option.value}
                      type="button"
                      variant={isSelected ? "default" : "outline"}
                      className="w-full"
                      disabled={activeFeedbackType !== null}
                      onClick={() => void handleSubmitFeedback(option.value)}
                      style={
                        isSelected
                          ? { backgroundColor: "#4A90E2", color: "white" }
                          : undefined
                      }
                    >
                      <Icon className="w-4 h-4" />
                      {activeFeedbackType === option.value
                        ? "Saving..."
                        : option.label}
                    </Button>
                  );
                })}
              </div>

              {feedback && (
                <div className="rounded-lg border border-[#d0e4ff] bg-[#f5f9ff] p-3 text-sm text-gray-700">
                  Current feedback: {formatEnumLabel(feedback.feedback_type)} on{" "}
                  {formatDate(feedback.created_at)}.
                </div>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function buildGenerateRequest(
  form: RecommendationFormState,
  temperatureCelsius: number | null,
) {
  const request: {
    occasion?: string;
    weather_condition?: string;
    temperature_celsius?: number;
    preferred_style?: string;
    excluded_item_ids?: string[];
    source_outfit_id?: string;
  } = {};

  const occasion = form.occasion.trim();
  const weatherCondition = form.weatherCondition.trim();
  const preferredStyle = form.preferredStyle.trim();

  if (occasion) {
    request.occasion = occasion;
  }

  if (weatherCondition) {
    request.weather_condition = weatherCondition;
  }

  if (temperatureCelsius !== null) {
    request.temperature_celsius = temperatureCelsius;
  }

  if (preferredStyle) {
    request.preferred_style = preferredStyle;
  }

  if (form.excludedItemIds.length > 0) {
    request.excluded_item_ids = form.excludedItemIds;
  }

  if (form.sourceOutfitId) {
    request.source_outfit_id = form.sourceOutfitId;
  }

  return request;
}

function parseTemperature(value: string) {
  const trimmed = value.trim();

  if (!trimmed) {
    return null;
  }

  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function TextField({
  id,
  label,
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: "text" | "number";
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function ContextList({
  recommendation,
}: {
  recommendation: CanonicalRecommendation;
}) {
  const rows = [
    {
      label: "Occasion",
      value: recommendation.context.occasion,
    },
    {
      label: "Weather",
      value: recommendation.context.weather_condition,
    },
    {
      label: "Temperature",
      value:
        recommendation.context.temperature_celsius === null
          ? null
          : `${recommendation.context.temperature_celsius} C`,
    },
    {
      label: "Preferred style",
      value: recommendation.context.preferred_style,
    },
    {
      label: "Source outfit ID",
      value: recommendation.context.source_outfit_id,
    },
    {
      label: "Excluded item IDs",
      value:
        recommendation.context.excluded_item_ids &&
        recommendation.context.excluded_item_ids.length > 0
          ? recommendation.context.excluded_item_ids.join(", ")
          : null,
    },
  ].filter((row) => row.value);

  if (rows.length === 0) {
    return <p className="text-sm text-gray-500">No optional context fields were returned.</p>;
  }

  return (
    <div className="space-y-2">
      {rows.map((row) => (
        <div
          key={row.label}
          className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2"
        >
          <p className="text-xs uppercase tracking-[0.18em] text-gray-400">
            {row.label}
          </p>
          <p className="text-sm text-gray-700 break-all">{row.value}</p>
        </div>
      ))}
    </div>
  );
}

function MetaChip({ children }: { children: string }) {
  return (
    <span
      className="rounded-full px-3 py-1 text-xs break-all"
      style={{ backgroundColor: "#f5f9ff", color: "#4A90E2" }}
    >
      {children}
    </span>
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

function formatConfidence(value: number) {
  return `${Math.round(value * 100)}%`;
}
