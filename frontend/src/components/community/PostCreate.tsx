import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Image as ImageIcon, X } from "lucide-react";
import { createPost } from "../../api/community";
import { uploadImageMedia } from "../../api/media";
import { getErrorMessage } from "../../api/http";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";

interface PostCreateProps {
  onBack: () => void;
}

interface SelectedImage {
  file: File;
  previewUrl: string;
}

export default function PostCreate({ onBack }: PostCreateProps) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [selectedImages, setSelectedImages] = useState<SelectedImage[]>([]);
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      selectedImages.forEach((image) => URL.revokeObjectURL(image.previewUrl));
    };
  }, [selectedImages]);

  const previewCountLabel = useMemo(
    () => `${selectedImages.length} image${selectedImages.length === 1 ? "" : "s"}`,
    [selectedImages.length],
  );

  const handleImageUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;

    if (!files) {
      return;
    }

    const nextImages = Array.from(files).map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    setSelectedImages((current) => [...current, ...nextImages]);
    event.target.value = "";
  };

  const handleRemoveImage = (index: number) => {
    setSelectedImages((current) => {
      const target = current[index];

      if (target) {
        URL.revokeObjectURL(target.previewUrl);
      }

      return current.filter((_, currentIndex) => currentIndex !== index);
    });
  };

  const handlePublish = async () => {
    const nextContent = content.trim();

    if (!nextContent) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const uploadedMedia = await Promise.all(
        selectedImages.map((image) => uploadImageMedia(image.file)),
      );

      await createPost({
        title: title.trim() ? title.trim() : null,
        content: nextContent,
        outfit_id: null,
        clothing_item_ids: null,
        media_asset_ids:
          uploadedMedia.length > 0
            ? uploadedMedia.map((response) => response.data.id)
            : null,
        visibility,
      });

      selectedImages.forEach((image) => URL.revokeObjectURL(image.previewUrl));
      setSelectedImages([]);
      setTitle("");
      setContent("");
      onBack();
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-4 pb-8">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <button onClick={onBack}>
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h2 className="text-xl">Create Post</h2>
        </div>
      </div>

      {errorMessage && (
        <Card className="p-3 mb-4 bg-red-50 border-red-200">
          <p className="text-sm text-red-800">{errorMessage}</p>
        </Card>
      )}

      <div className="space-y-4">
        <Card className="p-4">
          <div className="space-y-3">
            <div>
              <p className="text-sm mb-2 text-gray-600">Title</p>
              <Input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Optional title"
              />
            </div>
            <div>
              <p className="text-sm mb-2 text-gray-600">Content</p>
              <textarea
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder="Write your post content..."
                rows={8}
                className="w-full rounded-md border border-gray-200 p-3 text-sm outline-none focus:border-[#4A90E2]"
              />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <p className="text-sm mb-3 text-gray-600">Visibility</p>
          <div className="grid grid-cols-2 gap-2">
            {(["public", "private"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setVisibility(option)}
                className={`rounded-lg border px-4 py-3 text-sm transition-colors ${
                  visibility === option
                    ? "border-[#4A90E2] bg-[#e8f2ff] text-[#4A90E2]"
                    : "border-gray-200 text-gray-600"
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        </Card>

        {selectedImages.length > 0 && (
          <Card className="p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm text-gray-600">Attached Images</p>
              <p className="text-xs text-gray-500">{previewCountLabel}</p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {selectedImages.map((image, index) => (
                <div key={`${image.file.name}-${index}`} className="relative aspect-square">
                  <img
                    src={image.previewUrl}
                    alt={`Upload ${index + 1}`}
                    className="w-full h-full object-cover rounded-lg"
                  />
                  <button
                    onClick={() => handleRemoveImage(index)}
                    className="absolute top-1 right-1 w-6 h-6 bg-black/50 rounded-full flex items-center justify-center"
                  >
                    <X className="w-4 h-4 text-white" />
                  </button>
                </div>
              ))}
            </div>
          </Card>
        )}

        <Button
          onClick={() => fileInputRef.current?.click()}
          variant="outline"
          className="w-full"
          type="button"
        >
          <ImageIcon className="w-5 h-5 mr-2" />
          Attach Images
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={handleImageUpload}
        />

        <Card className="p-4 bg-gray-50 border-gray-200">
          <p className="text-xs text-gray-500">
            This Phase 2 screen sends only canonical post fields. Outfit and
            clothing-item references remain unset until those supporting flows are
            rewired.
          </p>
        </Card>

        <Button
          onClick={() => void handlePublish()}
          disabled={!content.trim() || isSubmitting}
          className="w-full"
          style={{ backgroundColor: "#4A90E2", color: "white" }}
        >
          {isSubmitting ? "Publishing..." : "Publish Post"}
        </Button>
      </div>
    </div>
  );
}
