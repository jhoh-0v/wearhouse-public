import { useEffect, useState } from "react";
import { ArrowLeft, MessageCircle, Pencil, Store, Trash2 } from "lucide-react";
import { createChatRoom } from "../../api/chat";
import { getErrorMessage } from "../../api/http";
import {
  deleteMarketplaceItem,
  getMarketplaceItem,
  type MarketplaceItem,
  updateMarketplaceItem,
} from "../../api/marketplace";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";

const CONDITION_OPTIONS: Array<{
  value: MarketplaceItem["condition"];
  label: string;
}> = [
  { value: "new", label: "New" },
  { value: "like_new", label: "Like New" },
  { value: "good", label: "Good" },
  { value: "fair", label: "Fair" },
  { value: "worn", label: "Worn" },
];

interface MarketplaceDetailProps {
  marketplaceItemId: string;
  currentUserId: string;
  onBack: () => void;
  onOpenChatList: () => void;
  onOpenChatRoom: (chatRoomId: string) => void;
  onDeleted: () => void;
  onUpdated: () => void;
}

interface MarketplaceFormState {
  title: string;
  description: string;
  price: string;
  condition: MarketplaceItem["condition"];
  status: MarketplaceItem["status"];
}

export default function MarketplaceDetail({
  marketplaceItemId,
  currentUserId,
  onBack,
  onOpenChatList,
  onOpenChatRoom,
  onDeleted,
  onUpdated,
}: MarketplaceDetailProps) {
  const [item, setItem] = useState<MarketplaceItem | null>(null);
  const [form, setForm] = useState<MarketplaceFormState | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isCreatingChat, setIsCreatingChat] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [chatErrorMessage, setChatErrorMessage] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    async function loadItem() {
      setIsLoading(true);
      setErrorMessage(null);
      setChatErrorMessage(null);
      setSaveMessage(null);
      setSaveErrorMessage(null);
      setIsEditing(false);

      try {
        const response = await getMarketplaceItem(marketplaceItemId);

        if (!isCancelled) {
          setItem(response.data);
          setForm(createFormState(response.data));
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

    void loadItem();

    return () => {
      isCancelled = true;
    };
  }, [marketplaceItemId]);

  const isSeller = item?.seller_user_id === currentUserId;
  const canEditListing = isSeller && item !== null && item.status !== "removed" && item.status !== "sold";
  const canDeleteListing =
    isSeller && item !== null && item.status !== "sold" && item.status !== "removed";

  const handleContactSeller = async () => {
    if (!item || isSeller) {
      return;
    }

    setIsCreatingChat(true);
    setChatErrorMessage(null);

    try {
      const response = await createChatRoom({
        marketplace_item_id: item.id,
      });

      onOpenChatRoom(response.data.id);
    } catch (error) {
      setChatErrorMessage(getErrorMessage(error));
    } finally {
      setIsCreatingChat(false);
    }
  };

  const handleSave = async () => {
    if (!item || !form) {
      return;
    }

    const validationError = validateForm(item, form);

    if (validationError) {
      setSaveMessage(null);
      setSaveErrorMessage(validationError);
      return;
    }

    const payload = buildUpdatePayload(item, form);

    if (Object.keys(payload).length === 0) {
      setSaveErrorMessage(null);
      setSaveMessage("No listing changes to save.");
      return;
    }

    setIsSaving(true);
    setSaveMessage(null);
    setSaveErrorMessage(null);

    try {
      const response = await updateMarketplaceItem(item.id, payload);
      setItem(response.data);
      setForm(createFormState(response.data));
      setIsEditing(false);
      setSaveMessage("Listing updated through the canonical marketplace API.");
      onUpdated();
    } catch (error) {
      setSaveErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!item) {
      return;
    }

    setIsDeleting(true);
    setSaveMessage(null);
    setSaveErrorMessage(null);

    try {
      await deleteMarketplaceItem(item.id);
      onDeleted();
    } catch (error) {
      setSaveErrorMessage(getErrorMessage(error));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="p-4 pb-8">
      <div className="flex items-center gap-3 mb-6">
        <button type="button" onClick={onBack}>
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h2 className="text-xl flex-1">Marketplace Detail</h2>
        <button
          type="button"
          onClick={onOpenChatList}
          className="w-11 h-11 rounded-full flex items-center justify-center"
          style={{ backgroundColor: "#e8f2ff", color: "#4A90E2" }}
        >
          <MessageCircle className="w-5 h-5" />
        </button>
      </div>

      {isLoading ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-gray-500">Loading marketplace item...</p>
        </Card>
      ) : errorMessage || !item ? (
        <Card className="p-4 border-red-200 bg-red-50">
          <p className="text-sm text-red-700">
            {errorMessage ?? "Marketplace item could not be loaded."}
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card
            className="overflow-hidden border-[#d0e4ff]"
            style={{
              background: "linear-gradient(135deg, #e8f2ff 0%, #f5f9ff 100%)",
            }}
          >
            <div className="aspect-square flex items-center justify-center">
              <div className="text-center space-y-3">
                <Store className="w-14 h-14 text-[#4A90E2] mx-auto" />
                <p className="text-xs text-gray-500 px-8">
                  Canonical marketplace responses do not expose listing image fields
                  in this phase, so media remains a placeholder instead of an
                  invented image source.
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-5 border-[#d0e4ff]">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <p className="text-2xl mb-1">{item.title}</p>
                <p className="text-sm text-gray-500">
                  Seller {getShortIdentifier(item.seller_user_id)}
                </p>
              </div>
              <StatusChip label={item.status} />
            </div>

            <p className="text-2xl text-black mb-4">
              {formatPrice(item.price)} {item.currency}
            </p>

            <div className="grid grid-cols-2 gap-3 mb-4">
              <MetadataCard label="Condition" value={formatCondition(item.condition)} />
              <MetadataCard label="Listing ID" value={getShortIdentifier(item.id)} />
              <MetadataCard
                label="Clothing Item"
                value={getShortIdentifier(item.clothing_item_id)}
              />
              <MetadataCard label="Created" value={formatDate(item.created_at)} />
              <MetadataCard label="Updated" value={formatDate(item.updated_at)} />
            </div>

            <div className="rounded-lg bg-gray-50 p-4">
              <p className="text-sm text-gray-600 mb-2">Description</p>
              <p className="text-sm text-gray-800 whitespace-pre-line">
                {item.description?.trim()
                  ? item.description
                  : "No description provided."}
              </p>
            </div>
          </Card>

          {saveMessage ? (
            <Card className="p-4 border-[#d0e4ff] bg-[#f5f9ff]">
              <p className="text-sm text-[#4A90E2]">{saveMessage}</p>
            </Card>
          ) : null}

          {saveErrorMessage ? (
            <Card className="p-4 border-red-200 bg-red-50">
              <p className="text-sm text-red-700">{saveErrorMessage}</p>
            </Card>
          ) : null}

          {isSeller && form ? (
            <Card className="p-5 border-[#d0e4ff]">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-gray-900">
                      Seller listing controls
                    </p>
                    <p className="text-sm text-gray-600">
                      Update only canonical marketplace fields for this listing.
                    </p>
                  </div>
                  {canEditListing ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setIsEditing((current) => !current);
                        setForm(createFormState(item));
                        setSaveMessage(null);
                        setSaveErrorMessage(null);
                      }}
                    >
                      <Pencil className="w-4 h-4 mr-2" />
                      {isEditing ? "Cancel" : "Edit"}
                    </Button>
                  ) : null}
                </div>

                {isEditing && canEditListing ? (
                  <div className="space-y-4">
                    <TextField
                      id="marketplace-title"
                      label="Title"
                      value={form.title}
                      onChange={(value) =>
                        setForm((current) =>
                          current
                            ? {
                                ...current,
                                title: value,
                              }
                            : current,
                        )
                      }
                      placeholder="Black Cotton Jacket"
                    />

                    <div className="space-y-2">
                      <Label htmlFor="marketplace-description">Description</Label>
                      <Textarea
                        id="marketplace-description"
                        value={form.description}
                        onChange={(event) =>
                          setForm((current) =>
                            current
                              ? {
                                  ...current,
                                  description: event.target.value,
                                }
                              : current,
                          )
                        }
                        className="min-h-24"
                      />
                      <p className="text-xs text-gray-500">
                        Updating description is supported. Clearing it to `null` is
                        not exposed here because the current PATCH backend contract
                        does not document null-clearing semantics.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <TextField
                        id="marketplace-price"
                        label="Price"
                        type="number"
                        value={form.price}
                        onChange={(value) =>
                          setForm((current) =>
                            current
                              ? {
                                  ...current,
                                  price: value,
                                }
                              : current,
                          )
                        }
                        placeholder="49000"
                      />

                      <SelectField
                        id="marketplace-condition"
                        label="Condition"
                        value={form.condition}
                        options={CONDITION_OPTIONS}
                        onChange={(value) =>
                          setForm((current) =>
                            current
                              ? {
                                  ...current,
                                  condition: value as MarketplaceItem["condition"],
                                }
                              : current,
                          )
                        }
                      />
                    </div>

                    <SelectField
                      id="marketplace-status"
                      label="Status"
                      value={form.status}
                      options={getStatusOptions(item.status)}
                      onChange={(value) =>
                        setForm((current) =>
                          current
                            ? {
                                ...current,
                                status: value as MarketplaceItem["status"],
                              }
                            : current,
                        )
                      }
                    />

                    <Button
                      type="button"
                      className="w-full"
                      onClick={() => void handleSave()}
                      disabled={isSaving}
                      style={{ backgroundColor: "#4A90E2", color: "white" }}
                    >
                      <Pencil className="w-4 h-4 mr-2" />
                      {isSaving ? "Saving..." : "Save Listing"}
                    </Button>
                  </div>
                ) : (
                  <div className="rounded-lg bg-gray-50 p-4 text-sm text-gray-600">
                    {item.status === "removed"
                      ? "This listing has already been logically removed. Marketplace lifecycle v1 does not allow reopening it."
                      : item.status === "sold"
                        ? "Sold listings are read-only in Marketplace lifecycle v1."
                        : "Use Edit to change canonical listing fields or lifecycle status."}
                  </div>
                )}

                {canDeleteListing ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full border-red-200 text-red-600 hover:bg-red-50"
                    onClick={() => void handleDelete()}
                    disabled={isDeleting}
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    {isDeleting ? "Removing..." : "Remove Listing"}
                  </Button>
                ) : null}
              </div>
            </Card>
          ) : null}

          {chatErrorMessage ? (
            <Card className="p-4 border-red-200 bg-red-50">
              <p className="text-sm text-red-700">{chatErrorMessage}</p>
            </Card>
          ) : null}

          {isSeller ? (
            <Card className="p-4 bg-gray-50 border-gray-200">
              <p className="text-sm text-gray-600">
                This listing belongs to the authenticated user. Chat behavior stays
                separate from seller listing management, so buyer-side chat
                creation is not shown for your own listing.
              </p>
            </Card>
          ) : (
            <Button
              type="button"
              onClick={() => void handleContactSeller()}
              disabled={isCreatingChat}
              className="w-full"
              style={{ backgroundColor: "#4A90E2", color: "white" }}
            >
              <MessageCircle className="w-4 h-4 mr-2" />
              {isCreatingChat ? "Opening Chat..." : "Contact Seller"}
            </Button>
          )}

          <Card className="p-4 bg-gray-50 border-gray-200">
            <p className="text-xs text-gray-500">
              Marketplace detail now stays on canonical CRUD behavior only.
              Favorites, fake seller tools, and other undocumented marketplace
              features remain out of scope.
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}

function createFormState(item: MarketplaceItem): MarketplaceFormState {
  return {
    title: item.title,
    description: item.description ?? "",
    price: String(item.price),
    condition: item.condition,
    status: item.status,
  };
}

function validateForm(item: MarketplaceItem, form: MarketplaceFormState) {
  if (!form.title.trim()) {
    return "Title is required.";
  }

  const trimmedPrice = form.price.trim();
  const parsedPrice = Number.parseFloat(trimmedPrice);
  if (!trimmedPrice || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
    return "Price must be a positive decimal value.";
  }

  if (item.description !== null && !form.description.trim()) {
    return "Clearing description is not supported by the current marketplace PATCH contract.";
  }

  return null;
}

function buildUpdatePayload(item: MarketplaceItem, form: MarketplaceFormState) {
  const payload: Record<string, string | number> = {};
  const title = form.title.trim();
  const description = form.description.trim();
  const price = Number.parseFloat(form.price);

  if (title !== item.title) {
    payload.title = title;
  }

  if (description && description !== (item.description ?? "")) {
    payload.description = description;
  }

  if (price !== item.price) {
    payload.price = price;
  }

  if (form.condition !== item.condition) {
    payload.condition = form.condition;
  }

  if (form.status !== item.status) {
    payload.status = form.status;
  }

  return payload;
}

function getStatusOptions(currentStatus: MarketplaceItem["status"]) {
  switch (currentStatus) {
    case "draft":
      return [
        { value: "draft", label: "Draft" },
        { value: "active", label: "Active" },
        { value: "removed", label: "Removed" },
      ];
    case "active":
      return [
        { value: "active", label: "Active" },
        { value: "removed", label: "Removed" },
      ];
    case "reserved":
      return [
        { value: "reserved", label: "Reserved" },
        { value: "removed", label: "Removed" },
      ];
    case "removed":
      return [{ value: "removed", label: "Removed" }];
    case "sold":
      return [{ value: "sold", label: "Sold" }];
  }
}

function MetadataCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-gray-50 p-3">
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <p className="text-sm text-gray-800">{value}</p>
    </div>
  );
}

function StatusChip({ label }: { label: string }) {
  return (
    <span
      className="px-2.5 py-1 rounded-full text-xs"
      style={{ backgroundColor: "#ffffff", color: "#4A90E2" }}
    >
      {label}
    </span>
  );
}

function getShortIdentifier(value: string) {
  return value.slice(0, 8);
}

function formatCondition(value: MarketplaceItem["condition"]) {
  return value
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

function formatPrice(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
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
  placeholder: string;
  type?: "text" | "number";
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
