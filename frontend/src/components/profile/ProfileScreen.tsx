import { useEffect, useState } from "react";
import { LogOut, Save, User } from "lucide-react";
import { CanonicalUser } from "../../api/auth";
import { updateCurrentUser } from "../../api/users";
import { getErrorMessage } from "../../api/http";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { Label } from "../ui/label";

const GENDER_OPTIONS: Array<{
  value: CanonicalUser["gender"];
  label: string;
}> = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

const AGE_GROUP_OPTIONS: Array<{
  value: CanonicalUser["age_group"];
  label: string;
}> = [
  { value: "teen", label: "Teen" },
  { value: "twenties", label: "Twenties" },
  { value: "thirties", label: "Thirties" },
  { value: "forties", label: "Forties" },
  { value: "fifties_plus", label: "Fifties Plus" },
];

interface ProfileFormState {
  displayName: string;
  profileImageUrl: string;
  gender: CanonicalUser["gender"];
  ageGroup: CanonicalUser["age_group"];
  heightCm: string;
  weightKg: string;
}

export default function ProfileScreen({
  user,
  onLogout,
  onUserUpdated,
}: {
  user: CanonicalUser;
  onLogout: () => void;
  onUserUpdated: (user: CanonicalUser) => void;
}) {
  const [form, setForm] = useState<ProfileFormState>(() => createFormState(user));
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setForm(createFormState(user));
    setErrorMessage(null);
  }, [user]);

  const handleSave = async () => {
    const validationError = validateForm(form);

    if (validationError) {
      setSaveMessage(null);
      setErrorMessage(validationError);
      return;
    }

    const payload = buildUpdatePayload(user, form);

    if (Object.keys(payload).length === 0) {
      setErrorMessage(null);
      setSaveMessage("No profile changes to save.");
      return;
    }

    setIsSaving(true);
    setSaveMessage(null);
    setErrorMessage(null);

    try {
      const response = await updateCurrentUser(payload);
      onUserUpdated(response.data);
      setSaveMessage("Profile updated from the canonical User service.");
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setForm(createFormState(user));
    setSaveMessage(null);
    setErrorMessage(null);
  };

  return (
    <div className="p-4 space-y-4">
      <Card
        className="p-6 border-[#d0e4ff]"
        style={{
          background: "linear-gradient(135deg, #e8f2ff 0%, #f5f9ff 100%)",
        }}
      >
        <div className="flex items-center gap-4">
          <div
            className="w-16 h-16 rounded-full flex items-center justify-center text-white"
            style={{ backgroundColor: "#4A90E2" }}
          >
            <User className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-xl">{user.display_name}</h2>
            <p className="text-sm text-gray-600">@{user.username}</p>
            <p className="text-sm text-gray-600">{user.email}</p>
          </div>
        </div>
      </Card>

      {saveMessage || errorMessage ? (
        <Card
          className={`p-4 ${
            errorMessage ? "border-red-200 bg-red-50" : "border-[#d0e4ff] bg-[#f5f9ff]"
          }`}
        >
          <p
            className={`text-sm ${errorMessage ? "text-red-700" : "text-[#4A90E2]"}`}
          >
            {errorMessage ?? saveMessage}
          </p>
        </Card>
      ) : null}

      <Card className="p-5 border-[#d0e4ff]">
        <div className="space-y-3">
          <div>
            <p className="text-sm font-semibold text-gray-800">Account fields</p>
            <p className="text-sm text-gray-600">
              Email and username stay read-only because `PATCH /users/me` only
              documents canonical profile updates.
            </p>
          </div>
          <ProfileField label="Email" value={user.email} />
          <ProfileField label="Username" value={user.username} />
          <ProfileField label="Created" value={formatTimestamp(user.created_at)} />
          <ProfileField label="Updated" value={formatTimestamp(user.updated_at)} />
        </div>
      </Card>

      <Card className="p-5 border-[#d0e4ff]">
        <div className="space-y-5">
          <div>
            <p className="text-sm font-semibold text-gray-800">Edit profile</p>
            <p className="text-sm text-gray-600">
              Editable fields are limited to canonical mutable `User` fields only.
            </p>
          </div>

          <TextInputField
            id="display-name"
            label="Display name"
            value={form.displayName}
            onChange={(value) =>
              setForm((current) => ({
                ...current,
                displayName: value,
              }))
            }
            placeholder="Display name"
          />

          <SelectField
            id="gender"
            label="Gender"
            value={form.gender}
            options={GENDER_OPTIONS}
            onChange={(value) =>
              setForm((current) => ({
                ...current,
                gender: value as CanonicalUser["gender"],
              }))
            }
          />

          <SelectField
            id="age-group"
            label="Age group"
            value={form.ageGroup}
            options={AGE_GROUP_OPTIONS}
            onChange={(value) =>
              setForm((current) => ({
                ...current,
                ageGroup: value as CanonicalUser["age_group"],
              }))
            }
          />

          <TextInputField
            id="profile-image-url"
            label="Profile image URL"
            value={form.profileImageUrl}
            onChange={(value) =>
              setForm((current) => ({
                ...current,
                profileImageUrl: value,
              }))
            }
            placeholder="https://example.com/profile.png"
            helperText="Leave blank to clear this nullable field."
          />

          <div className="grid grid-cols-2 gap-3">
            <TextInputField
              id="height-cm"
              label="Height (cm)"
              type="number"
              value={form.heightCm}
              onChange={(value) =>
                setForm((current) => ({
                  ...current,
                  heightCm: value,
                }))
              }
              placeholder="175"
              helperText="Nullable. Valid range: 50 to 300."
            />

            <TextInputField
              id="weight-kg"
              label="Weight (kg)"
              type="number"
              value={form.weightKg}
              onChange={(value) =>
                setForm((current) => ({
                  ...current,
                  weightKg: value,
                }))
              }
              placeholder="70"
              helperText="Nullable. Valid range: 20 to 500."
            />
          </div>

          <div className="rounded-lg border border-[#d0e4ff] bg-[#f5f9ff] px-4 py-3 text-sm text-gray-600">
            Password changes and unsupported account-management fields remain
            outside this screen because they are not documented in the current
            canonical profile API.
          </div>

          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={handleReset}
              disabled={isSaving}
            >
              Reset
            </Button>
            <Button
              type="button"
              className="flex-1"
              onClick={() => void handleSave()}
              disabled={isSaving}
              style={{ backgroundColor: "#4A90E2", color: "white" }}
            >
              <Save className="w-4 h-4 mr-2" />
              {isSaving ? "Saving..." : "Save Profile"}
            </Button>
          </div>
        </div>
      </Card>

      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={onLogout}
      >
        <LogOut className="w-4 h-4 mr-2" />
        Sign Out
      </Button>
    </div>
  );
}

function createFormState(user: CanonicalUser): ProfileFormState {
  return {
    displayName: user.display_name,
    profileImageUrl: user.profile_image_url ?? "",
    gender: user.gender,
    ageGroup: user.age_group,
    heightCm: user.height_cm === null ? "" : String(user.height_cm),
    weightKg: user.weight_kg === null ? "" : String(user.weight_kg),
  };
}

function buildUpdatePayload(user: CanonicalUser, form: ProfileFormState) {
  const payload: Record<string, string | number | null> = {};
  const displayName = form.displayName.trim();
  const profileImageUrl = normalizeOptionalString(form.profileImageUrl);
  const heightCm = parseNullableInteger(form.heightCm);
  const weightKg = parseNullableInteger(form.weightKg);

  if (displayName !== user.display_name) {
    payload.display_name = displayName;
  }

  if (profileImageUrl !== user.profile_image_url) {
    payload.profile_image_url = profileImageUrl;
  }

  if (form.gender !== user.gender) {
    payload.gender = form.gender;
  }

  if (form.ageGroup !== user.age_group) {
    payload.age_group = form.ageGroup;
  }

  if (heightCm !== user.height_cm) {
    payload.height_cm = heightCm;
  }

  if (weightKg !== user.weight_kg) {
    payload.weight_kg = weightKg;
  }

  return payload;
}

function validateForm(form: ProfileFormState) {
  const displayName = form.displayName.trim();

  if (!displayName || displayName.length > 40) {
    return "Display name must be between 1 and 40 characters.";
  }

  const profileImageUrl = normalizeOptionalString(form.profileImageUrl);
  if (profileImageUrl && !isValidHttpsUrl(profileImageUrl)) {
    return "Profile image URL must be an absolute HTTPS URL or blank.";
  }

  const heightError = validateNullableInteger(form.heightCm, 50, 300, "Height");
  if (heightError) {
    return heightError;
  }

  const weightError = validateNullableInteger(form.weightKg, 20, 500, "Weight");
  if (weightError) {
    return weightError;
  }

  return null;
}

function normalizeOptionalString(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function parseNullableInteger(value: string) {
  const trimmed = value.trim();

  if (!trimmed) {
    return null;
  }

  return Number.parseInt(trimmed, 10);
}

function validateNullableInteger(
  value: string,
  minimum: number,
  maximum: number,
  label: string,
) {
  const trimmed = value.trim();

  if (!trimmed) {
    return null;
  }

  if (!/^\d+$/.test(trimmed)) {
    return `${label} must be a whole number.`;
  }

  const parsed = Number.parseInt(trimmed, 10);

  if (parsed < minimum || parsed > maximum) {
    return `${label} must be between ${minimum} and ${maximum}.`;
  }

  return null;
}

function isValidHttpsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.host);
  } catch {
    return false;
  }
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(value));
}

function ProfileField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-gray-500">{label}</span>
      <span className="text-right text-gray-800 break-all">{value}</span>
    </div>
  );
}

function TextInputField({
  id,
  label,
  value,
  onChange,
  placeholder,
  helperText,
  type = "text",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  helperText?: string;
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
      {helperText ? <p className="text-xs text-gray-500">{helperText}</p> : null}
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
