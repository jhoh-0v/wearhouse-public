import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Store } from "lucide-react";
import { listClothingItems, type ClothingItem } from "../../api/closet";
import { getErrorMessage } from "../../api/http";
import {
  createMarketplaceItem,
  type MarketplaceCondition,
  type MarketplaceItem,
} from "../../api/marketplace";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";

const CONDITION_OPTIONS: Array<{
  value: MarketplaceCondition;
  label: string;
}> = [
  { value: "new", label: "New" },
  { value: "like_new", label: "Like New" },
  { value: "good", label: "Good" },
  { value: "fair", label: "Fair" },
  { value: "worn", label: "Worn" },
];

interface MarketplaceCreateProps {
  onBack: () => void;
  onCreated: (item: MarketplaceItem) => void;
}

interface MarketplaceCreateFormState {
  clothingItemId: string;
  title: string;
  description: string;
  price: string;
  currency: string;
  condition: MarketplaceCondition;
}

export default function MarketplaceCreate({
  onBack,
  onCreated,
}: MarketplaceCreateProps) {
  const [closetItems, setClosetItems] = useState<ClothingItem[]>([]);
  const [isLoadingCloset, setIsLoadingCloset] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadErrorMessage, setLoadErrorMessage] = useState<string | null>(null);
  const [submitErrorMessage, setSubmitErrorMessage] = useState<string | null>(null);
  const [form, setForm] = useState<MarketplaceCreateFormState>({
    clothingItemId: "",
    title: "",
    description: "",
    price: "",
    currency: "",
    condition: "good",
  });

  useEffect(() => {
    let isCancelled = false;

    async function loadClosetItems() {
      setIsLoadingCloset(true);
      setLoadErrorMessage(null);

      try {
        const response = await listClothingItems({
          page: 1,
          page_size: 50,
        });

        if (isCancelled) {
          return;
        }

        setClosetItems(response.items);
        setForm((current) => ({
          ...current,
          clothingItemId: current.clothingItemId || response.items[0]?.id || "",
        }));
      } catch (error) {
        if (!isCancelled) {
          setLoadErrorMessage(getErrorMessage(error));
        }
      } finally {
        if (!isCancelled) {
          setIsLoadingCloset(false);
        }
      }
    }

    void loadClosetItems();

    return () => {
      isCancelled = true;
    };
  }, []);

  const selectedClothingItem =
    closetItems.find((item) => item.id === form.clothingItemId) ?? null;

  const handleSubmit = async () => {
    const validationError = validateForm(form, closetItems);

    if (validationError) {
      setSubmitErrorMessage(validationError);
      return;
    }

    setIsSubmitting(true);
    setSubmitErrorMessage(null);

    try {
      const response = await createMarketplaceItem({
        clothing_item_id: form.clothingItemId,
        title: form.title.trim(),
        description: normalizeOptionalText(form.description),
        price: Number.parseFloat(form.price),
        currency: form.currency.trim().toUpperCase(),
        condition: form.condition,
      });

      onCreated(response.data);
    } catch (error) {
      setSubmitErrorMessage(getErrorMessage(error));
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
        <h2 className="text-xl">Create Listing</h2>
      </div>

      <Card className="p-4 bg-gray-50 border-gray-200">
        <p className="text-xs text-gray-500">
          Marketplace creation must reference an existing closet item. The request
          sends only canonical listing fields and the selected `clothing_item_id`;
          it does not duplicate closet metadata into the marketplace payload.
        </p>
      </Card>

      {loadErrorMessage ? (
        <Card className="p-4 border-red-200 bg-red-50">
          <p className="text-sm text-red-700">{loadErrorMessage}</p>
        </Card>
      ) : null}

      {submitErrorMessage ? (
        <Card className="p-4 border-red-200 bg-red-50">
          <p className="text-sm text-red-700">{submitErrorMessage}</p>
        </Card>
      ) : null}

      <Card className="p-5 border-[#d0e4ff]">
        <div className="space-y-4">
          <div>
            <p className="text-sm font-semibold text-gray-800">Select clothing item</p>
            <p className="text-sm text-gray-600">
              Choose one existing closet item to reference in the listing.
            </p>
          </div>

          {isLoadingCloset ? (
            <p className="text-sm text-gray-500">Loading closet items...</p>
          ) : closetItems.length === 0 ? (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
              No closet items are available. Add a clothing item before creating a
              marketplace listing.
            </div>
          ) : (
            <div className="space-y-3">
              {closetItems.map((item) => {
                const isSelected = item.id === form.clothingItemId;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        clothingItemId: item.id,
                      }))
                    }
                    className="w-full text-left"
                  >
                    <Card
                      className={`p-3 transition-colors ${
                        isSelected
                          ? "border-[#4A90E2] bg-[#f5f9ff]"
                          : "border-gray-200 hover:border-[#d0e4ff]"
                      }`}
                    >
                      <div className="flex gap-3">
                        <img
                          src={item.image_url}
                          alt={item.category}
                          className="h-20 w-20 rounded-lg object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-sm font-medium text-gray-900">
                                {formatCategory(item.category)}
                              </p>
                              <p className="text-xs text-gray-500">
                                {item.color} / {formatSeason(item.season)}
                              </p>
                            </div>
                            {isSelected ? (
                              <CheckCircle2 className="mt-0.5 h-5 w-5 text-[#4A90E2]" />
                            ) : null}
                          </div>
                          <p className="mt-2 text-xs text-gray-500">
                            Clothing Item {item.id.slice(0, 8)}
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
      </Card>

      <Card className="p-5 border-[#d0e4ff]">
        <div className="space-y-4">
          <TextField
            id="marketplace-title"
            label="Title"
            value={form.title}
            onChange={(value) =>
              setForm((current) => ({
                ...current,
                title: value,
              }))
            }
            placeholder="Black Cotton Jacket"
          />

          <div className="space-y-2">
            <Label htmlFor="marketplace-description">Description</Label>
            <Textarea
              id="marketplace-description"
              value={form.description}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
              placeholder="Lightly used jacket in excellent condition."
              className="min-h-24"
            />
            <p className="text-xs text-gray-500">
              Optional. Blank descriptions are sent as `null` on create.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TextField
              id="marketplace-price"
              label="Price"
              type="number"
              value={form.price}
              onChange={(value) =>
                setForm((current) => ({
                  ...current,
                  price: value,
                }))
              }
              placeholder="49000"
            />

            <TextField
              id="marketplace-currency"
              label="Currency"
              value={form.currency}
              onChange={(value) =>
                setForm((current) => ({
                  ...current,
                  currency: value.toUpperCase(),
                }))
              }
              placeholder="KRW"
              maxLength={3}
            />
          </div>

          <SelectField
            id="marketplace-condition"
            label="Condition"
            value={form.condition}
            options={CONDITION_OPTIONS}
            onChange={(value) =>
              setForm((current) => ({
                ...current,
                condition: value as MarketplaceCondition,
              }))
            }
          />

          {selectedClothingItem ? (
            <div className="rounded-lg border border-[#d0e4ff] bg-[#f5f9ff] px-4 py-3 text-sm text-gray-600">
              Selected closet reference: {formatCategory(selectedClothingItem.category)}
              {" / "}
              {selectedClothingItem.color}
              {" / "}
              {selectedClothingItem.id.slice(0, 8)}
            </div>
          ) : null}

          <Button
            type="button"
            className="w-full"
            onClick={() => void handleSubmit()}
            disabled={isSubmitting || isLoadingCloset || closetItems.length === 0}
            style={{ backgroundColor: "#4A90E2", color: "white" }}
          >
            <Store className="w-4 h-4 mr-2" />
            {isSubmitting ? "Creating..." : "Create Listing"}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function validateForm(form: MarketplaceCreateFormState, closetItems: ClothingItem[]) {
  if (!form.clothingItemId || !closetItems.some((item) => item.id === form.clothingItemId)) {
    return "Select an existing closet item before creating a listing.";
  }

  if (!form.title.trim()) {
    return "Title is required.";
  }

  if (!isValidPrice(form.price)) {
    return "Price must be a positive decimal value.";
  }

  if (!/^[A-Z]{3}$/.test(form.currency.trim().toUpperCase())) {
    return "Currency must use a three-letter ISO code.";
  }

  return null;
}

function isValidPrice(value: string) {
  const trimmed = value.trim();

  if (!trimmed) {
    return false;
  }

  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) && parsed > 0;
}

function normalizeOptionalText(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function formatCategory(value: ClothingItem["category"]) {
  return value
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

function formatSeason(value: ClothingItem["season"]) {
  return value
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

function TextField({
  id,
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  maxLength,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  type?: "text" | "number";
  maxLength?: number;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
      />
    </div>
  );
}

function SelectField({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="flex h-9 w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus-visible:border-[#4A90E2] focus-visible:ring-2 focus-visible:ring-[#d0e4ff]"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
