import { ChangeEvent, ReactNode, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Pencil, Save, Trash2, X } from "lucide-react";
import {
  ClothingCategory,
  ClothingItem,
  ClothingSeason,
  UpdateClothingItemRequest,
  deleteClothingItem,
  getClothingItem,
  updateClothingItem,
} from "../../api/closet";
import { getErrorMessage } from "../../api/http";
import { Button } from "../ui/button";
import { Card } from "../ui/card";

interface ItemDetailProps {
  clothingItemId: string;
  onBack: () => void;
  onDeleted: () => void;
}

interface ItemFormState {
  category: ClothingCategory;
  color: string;
  material: string;
  pattern: string;
  season: ClothingSeason;
  styleTags: string;
  brand: string;
}

const CATEGORY_OPTIONS: Array<{ value: ClothingCategory; label: string }> = [
  { value: "top", label: "Top" },
  { value: "bottom", label: "Bottom" },
  { value: "outerwear", label: "Outerwear" },
  { value: "dress", label: "Dress" },
  { value: "shoes", label: "Shoes" },
  { value: "bag", label: "Bag" },
  { value: "accessory", label: "Accessory" },
];

const SEASON_OPTIONS: Array<{ value: ClothingSeason; label: string }> = [
  { value: "spring", label: "Spring" },
  { value: "summer", label: "Summer" },
  { value: "fall", label: "Fall" },
  { value: "winter", label: "Winter" },
  { value: "all_season", label: "All Season" },
];

export default function ItemDetail({
  clothingItemId,
  onBack,
  onDeleted,
}: ItemDetailProps) {
  const [item, setItem] = useState<ClothingItem | null>(null);
  const [form, setForm] = useState<ItemFormState | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    async function loadItem() {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const response = await getClothingItem(clothingItemId);

        if (isCancelled) {
          return;
        }

        setItem(response.data);
        setForm(createFormState(response.data));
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

    void loadItem();

    return () => {
      isCancelled = true;
    };
  }, [clothingItemId]);

  const parsedStyleTags = useMemo(() => {
    if (!form) {
      return [];
    }

    return parseStyleTags(form.styleTags);
  }, [form]);

  const handleFieldChange =
    (field: keyof ItemFormState) =>
    (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const value = event.target.value;
      setForm((current) => (current ? { ...current, [field]: value } : current));
      setSaveMessage(null);
    };

  const handleCancelEdit = () => {
    if (item) {
      setForm(createFormState(item));
    }

    setIsEditing(false);
    setSaveMessage(null);
    setErrorMessage(null);
  };

  const handleSave = async () => {
    if (!item || !form) {
      return;
    }

    const nextColor = form.color.trim();
    const nextMaterial = normalizeOptionalText(form.material);
    const nextPattern = normalizeOptionalText(form.pattern);
    const nextBrand = normalizeOptionalText(form.brand);

    if (!nextColor) {
      setErrorMessage("Color is required by the canonical ClothingItem schema.");
      return;
    }

    if (
      (item.material !== null && nextMaterial === null) ||
      (item.pattern !== null && nextPattern === null) ||
      (item.brand !== null && nextBrand === null)
    ) {
      setErrorMessage(
        "Clearing optional text fields is not submitted because null-clearing is not documented for PATCH /closet/items/{clothing_item_id}.",
      );
      return;
    }

    const request: UpdateClothingItemRequest = {};

    if (form.category !== item.category) {
      request.category = form.category;
    }

    if (nextColor !== item.color) {
      request.color = nextColor;
    }

    if (form.season !== item.season) {
      request.season = form.season;
    }

    if (nextMaterial !== null && nextMaterial !== item.material) {
      request.material = nextMaterial;
    }

    if (nextPattern !== null && nextPattern !== item.pattern) {
      request.pattern = nextPattern;
    }

    if (nextBrand !== null && nextBrand !== item.brand) {
      request.brand = nextBrand;
    }

    if (!areStringArraysEqual(parsedStyleTags, item.style_tags)) {
      request.style_tags = parsedStyleTags;
    }

    if (Object.keys(request).length === 0) {
      setSaveMessage("No canonical ClothingItem field changes were detected.");
      setIsEditing(false);
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);
    setSaveMessage(null);

    try {
      const response = await updateClothingItem(clothingItemId, request);
      setItem(response.data);
      setForm(createFormState(response.data));
      setIsEditing(false);
      setSaveMessage("Clothing item updated from the canonical closet API.");
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!item) {
      return;
    }

    const confirmed = window.confirm("Delete this clothing item?");

    if (!confirmed) {
      return;
    }

    setIsDeleting(true);
    setErrorMessage(null);
    setSaveMessage(null);

    try {
      await deleteClothingItem(item.id);
      onDeleted();
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="p-4">
        <div className="flex items-center gap-3 mb-6">
          <button onClick={onBack}>
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h2 className="text-xl">Clothing Item Detail</h2>
        </div>

        <Card className="p-8 text-center">
          <p className="text-gray-500">Loading clothing item...</p>
        </Card>
      </div>
    );
  }

  if (errorMessage && !item) {
    return (
      <div className="p-4">
        <div className="flex items-center gap-3 mb-6">
          <button onClick={onBack}>
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h2 className="text-xl">Clothing Item Detail</h2>
        </div>

        <Card className="p-8 text-center border-red-200 bg-red-50">
          <p className="text-sm text-red-700 mb-4">{errorMessage}</p>
          <Button onClick={onBack} variant="outline">
            Back to Closet
          </Button>
        </Card>
      </div>
    );
  }

  if (!item || !form) {
    return null;
  }

  return (
    <div className="p-4 pb-8 space-y-4">
      <div className="flex items-center gap-3">
        <button onClick={onBack}>
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h2 className="text-xl flex-1">Clothing Item Detail</h2>
        {isEditing ? (
          <button
            type="button"
            onClick={handleCancelEdit}
            className="w-10 h-10 rounded-full border border-gray-200 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setIsEditing(true);
              setSaveMessage(null);
              setErrorMessage(null);
            }}
            className="w-10 h-10 rounded-full border border-gray-200 flex items-center justify-center"
          >
            <Pencil className="w-5 h-5" />
          </button>
        )}
      </div>

      {(errorMessage || saveMessage) && (
        <Card
          className={`p-3 ${
            errorMessage ? "border-red-200 bg-red-50" : "border-[#d0e4ff] bg-[#f5f9ff]"
          }`}
        >
          <p
            className={`text-sm ${errorMessage ? "text-red-700" : "text-[#4A90E2]"}`}
          >
            {errorMessage ?? saveMessage}
          </p>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="aspect-square bg-gray-100">
          <img
            src={item.image_url}
            alt={item.category}
            className="w-full h-full object-cover"
          />
        </div>
      </Card>

      <Card className="p-5 space-y-5">
        <div>
          <h3 className="text-xl mb-1">{formatCategory(item.category)}</h3>
          <p className="text-sm text-gray-500">
            Created {formatTimestamp(item.created_at)}
          </p>
          <p className="text-sm text-gray-500">
            Updated {formatTimestamp(item.updated_at)}
          </p>
        </div>

        {isEditing ? (
          <div className="space-y-4">
            <SelectField
              label="Category"
              value={form.category}
              options={CATEGORY_OPTIONS}
              onChange={handleFieldChange("category")}
            />

            <TextField
              label="Color"
              value={form.color}
              onChange={handleFieldChange("color")}
              placeholder="black"
            />

            <SelectField
              label="Season"
              value={form.season}
              options={SEASON_OPTIONS}
              onChange={handleFieldChange("season")}
            />

            <TextField
              label="Material"
              value={form.material}
              onChange={handleFieldChange("material")}
              placeholder={item.material ?? "cotton"}
              helperText="Optional. Non-empty updates are sent to the canonical PATCH API."
            />

            <TextField
              label="Pattern"
              value={form.pattern}
              onChange={handleFieldChange("pattern")}
              placeholder={item.pattern ?? "solid"}
              helperText="Optional. Null-clearing is not submitted because it is not documented."
            />

            <TextField
              label="Brand"
              value={form.brand}
              onChange={handleFieldChange("brand")}
              placeholder={item.brand ?? "Brand name"}
              helperText="Optional. Leave unchanged if you do not want to update it."
            />

            <TextField
              label="Style Tags"
              value={form.styleTags}
              onChange={handleFieldChange("styleTags")}
              placeholder="casual, minimal"
              helperText="Comma-separated canonical string tags."
            />

            <Button
              type="button"
              onClick={() => void handleSave()}
              className="w-full"
              disabled={isSaving}
              style={{ backgroundColor: "#4A90E2", color: "white" }}
            >
              <Save className="w-4 h-4 mr-2" />
              {isSaving ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <DetailSection label="Category">
              <DetailChip>{formatCategory(item.category)}</DetailChip>
            </DetailSection>

            <DetailSection label="Color">
              <DetailChip>{item.color}</DetailChip>
            </DetailSection>

            <DetailSection label="Season">
              <DetailChip>{formatSeason(item.season)}</DetailChip>
            </DetailSection>

            <DetailSection label="Style Tags">
              {item.style_tags.length === 0 ? (
                <p className="text-sm text-gray-500">No style tags</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {item.style_tags.map((tag) => (
                    <DetailChip key={tag}>{tag}</DetailChip>
                  ))}
                </div>
              )}
            </DetailSection>

            <MetadataRow label="Material" value={item.material ?? "Not set"} />
            <MetadataRow label="Pattern" value={item.pattern ?? "Not set"} />
            <MetadataRow label="Brand" value={item.brand ?? "Not set"} />
            <MetadataRow label="Image URL" value={item.image_url} allowWrap />
          </div>
        )}
      </Card>

      <Button
        type="button"
        variant="outline"
        className="w-full text-red-500 border-red-200 hover:bg-red-50"
        disabled={isDeleting}
        onClick={() => void handleDelete()}
      >
        <Trash2 className="w-4 h-4 mr-2" />
        {isDeleting ? "Deleting..." : "Delete Item"}
      </Button>
    </div>
  );
}

function createFormState(item: ClothingItem): ItemFormState {
  return {
    category: item.category,
    color: item.color,
    material: item.material ?? "",
    pattern: item.pattern ?? "",
    season: item.season,
    styleTags: item.style_tags.join(", "),
    brand: item.brand ?? "",
  };
}

function normalizeOptionalText(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function parseStyleTags(value: string) {
  return value
    .split(",")
    .map((segment) => segment.trim())
    .filter((segment, index, array) => segment.length > 0 && array.indexOf(segment) === index);
}

function areStringArraysEqual(left: string[], right: string[]) {
  if (left.length !== right.length) {
    return false;
  }

  return left.every((value, index) => value === right[index]);
}

function formatCategory(category: ClothingCategory) {
  return category
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

function formatSeason(season: ClothingSeason) {
  return season
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(value));
}

function DetailSection({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="text-sm text-gray-600 mb-2">{label}</p>
      <div>{children}</div>
    </div>
  );
}

function DetailChip({ children }: { children: ReactNode }) {
  return (
    <span
      className="inline-flex px-3 py-1 rounded-full text-sm"
      style={{ backgroundColor: "#e8f2ff", color: "#4A90E2" }}
    >
      {children}
    </span>
  );
}

function MetadataRow({
  label,
  value,
  allowWrap = false,
}: {
  label: string;
  value: string;
  allowWrap?: boolean;
}) {
  return (
    <div>
      <p className="text-sm text-gray-600 mb-2">{label}</p>
      <p
        className={`text-sm p-3 rounded-lg bg-[#f8f9fa] ${
          allowWrap ? "break-all" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  helperText,
}: {
  label: string;
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  placeholder: string;
  helperText?: string;
}) {
  return (
    <div>
      <label className="mb-2 block text-sm text-gray-600">{label}</label>
      <input
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className="flex h-10 w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm outline-none"
      />
      {helperText ? <p className="mt-2 text-xs text-gray-500">{helperText}</p> : null}
    </div>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (event: ChangeEvent<HTMLSelectElement>) => void;
}) {
  return (
    <div>
      <label className="mb-2 block text-sm text-gray-600">{label}</label>
      <select
        value={value}
        onChange={onChange}
        className="flex h-10 w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm outline-none"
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
