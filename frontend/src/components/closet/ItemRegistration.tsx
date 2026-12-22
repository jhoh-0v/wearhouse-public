import { ChangeEvent, useMemo, useRef, useState } from "react";
import { ArrowLeft, Camera, Check, Image as ImageIcon, X } from "lucide-react";
import {
  ClothingCategory,
  ClothingItem,
  ClothingSeason,
  uploadClothingItem,
} from "../../api/closet";
import { getErrorMessage } from "../../api/http";
import { Button } from "../ui/button";
import { Card } from "../ui/card";

interface ItemRegistrationProps {
  onBack: () => void;
  onComplete: () => void;
}

type Step = "upload" | "metadata" | "complete";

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

export default function ItemRegistration({
  onBack,
  onComplete,
}: ItemRegistrationProps) {
  const [step, setStep] = useState<Step>("upload");
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [category, setCategory] = useState<ClothingCategory | "">("");
  const [season, setSeason] = useState<ClothingSeason | "">("");
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [createdItem, setCreatedItem] = useState<ClothingItem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const helperText = useMemo(() => {
    if (category || season) {
      return "Optional category and season will be sent to the canonical upload API.";
    }

    return "You can upload the image directly and let the backend resolve canonical metadata.";
  }, [category, season]);

  const handleImageUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
    }

    setSelectedImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setStep("metadata");
    setErrorMessage(null);
    setPermissionDenied(false);
    event.target.value = "";
  };

  const handleCameraClick = () => {
    setPermissionDenied(false);
    fileInputRef.current?.click();
  };

  const handleGalleryClick = () => {
    setPermissionDenied(false);
    fileInputRef.current?.click();
  };

  const handleRemoveImage = () => {
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
    }

    setSelectedImageFile(null);
    setImagePreview(null);
    setCategory("");
    setSeason("");
    setStep("upload");
    setErrorMessage(null);
  };

  const handleSave = async () => {
    if (!selectedImageFile) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await uploadClothingItem({
        image: selectedImageFile,
        category: category || undefined,
        season: season || undefined,
      });

      setCreatedItem(response.data);
      setStep("complete");
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (permissionDenied) {
    return (
      <div className="p-4">
        <div className="flex items-center gap-3 mb-6">
          <button onClick={onBack}>
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h2 className="text-xl">Add Clothing Item</h2>
        </div>

        <Card className="p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
            <X className="w-8 h-8 text-red-600" />
          </div>
          <h3 className="text-lg mb-2">Camera access is required</h3>
          <p className="text-sm text-gray-600 mb-6">
            Allow camera or gallery access to continue the canonical upload flow.
          </p>
          <Button onClick={onBack} className="w-full">
            Back
          </Button>
        </Card>
      </div>
    );
  }

  if (step === "complete" && createdItem) {
    return (
      <div className="p-4">
        <Card className="p-8 text-center">
          <div
            className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4"
            style={{ backgroundColor: "#e8f2ff" }}
          >
            <Check className="w-8 h-8" style={{ color: "#4A90E2" }} />
          </div>
          <h3 className="text-lg mb-2">Clothing item created</h3>
          <p className="text-sm text-gray-600 mb-6">
            The backend validated the upload and returned a canonical
            ClothingItem.
          </p>
          <div className="mb-6 space-y-2 text-sm text-left rounded-lg bg-gray-50 p-4">
            <p>Category: {formatCategory(createdItem.category)}</p>
            <p>Color: {createdItem.color}</p>
            <p>Season: {formatSeason(createdItem.season)}</p>
            <p>
              Style Tags:{" "}
              {createdItem.style_tags.length > 0
                ? createdItem.style_tags.join(", ")
                : "None"}
            </p>
          </div>
          <div className="space-y-2">
            <Button
              onClick={onComplete}
              className="w-full"
              style={{ backgroundColor: "#4A90E2", color: "white" }}
            >
              View Closet
            </Button>
            <Button
              onClick={() => {
                handleRemoveImage();
                setCreatedItem(null);
              }}
              variant="outline"
              className="w-full"
            >
              Upload Another Item
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-4 pb-8">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={step === "metadata" ? handleRemoveImage : onBack}>
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h2 className="text-xl">Add Clothing Item</h2>
      </div>

      {errorMessage && (
        <Card className="p-3 mb-4 border-red-200 bg-red-50">
          <p className="text-sm text-red-700">{errorMessage}</p>
        </Card>
      )}

      {step === "upload" && (
        <div className="space-y-4">
          <Card className="p-8 text-center">
            <p className="text-gray-600 mb-6">
              Upload a clothing image to start the canonical closet flow.
            </p>
            <div className="space-y-3">
              <Button
                onClick={handleCameraClick}
                className="w-full"
                style={{ backgroundColor: "#4A90E2", color: "white" }}
              >
                <Camera className="w-5 h-5 mr-2" />
                Use Camera
              </Button>
              <Button onClick={handleGalleryClick} variant="outline" className="w-full">
                <ImageIcon className="w-5 h-5 mr-2" />
                Select from Gallery
              </Button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handleImageUpload}
            />
          </Card>
        </div>
      )}

      {step === "metadata" && imagePreview && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="relative w-full aspect-square mb-4">
              <img
                src={imagePreview}
                alt="Preview"
                className="w-full h-full object-cover rounded-lg bg-gray-100"
              />
              <button
                onClick={handleRemoveImage}
                className="absolute top-2 right-2 w-8 h-8 bg-white rounded-full flex items-center justify-center shadow-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-2 block text-sm text-gray-600">Category</label>
                <select
                  value={category}
                  onChange={(event) =>
                    setCategory(event.target.value as ClothingCategory | "")
                  }
                  className="flex h-10 w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm outline-none"
                >
                  <option value="">Let backend infer category</option>
                  {CATEGORY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm text-gray-600">Season</label>
                <select
                  value={season}
                  onChange={(event) =>
                    setSeason(event.target.value as ClothingSeason | "")
                  }
                  className="flex h-10 w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm outline-none"
                >
                  <option value="">Let backend infer season</option>
                  {SEASON_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <Card className="p-4 bg-gray-50 border-gray-200">
                <p className="text-xs text-gray-500">{helperText}</p>
              </Card>

              <Button
                onClick={() => void handleSave()}
                className="w-full"
                disabled={isSubmitting}
                style={{ backgroundColor: "#4A90E2", color: "white" }}
              >
                {isSubmitting ? "Uploading..." : "Create Clothing Item"}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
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
