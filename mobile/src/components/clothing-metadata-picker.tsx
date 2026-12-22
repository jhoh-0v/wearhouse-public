import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  clothingMaterialOptions,
  clothingPatternOptions,
  clothingStyleTagOptions,
  getClothingMaterialLabel,
  getClothingPatternLabel,
  getClothingStyleTagLabel,
  type ClothingMetadataOption,
} from '../services/clothing-labels';
import { colors, fontStyles, radius, spacing } from '../theme/tokens';

type SinglePickerProps = {
  label: string;
  value: string;
  options: ClothingMetadataOption[];
  onChange: (value: string) => void;
  getLabel: (value: string | null | undefined) => string;
};

type StyleTagPickerProps = {
  value: string[];
  onChange: (value: string[]) => void;
};

type MetadataChipProps = {
  active: boolean;
  label: string;
  onPress: () => void;
};

function normalizeValue(value: string) {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function uniqueValues(values: string[]) {
  const seen = new Set<string>();
  const nextValues: string[] = [];

  values.forEach((value) => {
    const normalizedValue = normalizeValue(value);
    if (!normalizedValue || seen.has(normalizedValue)) {
      return;
    }

    seen.add(normalizedValue);
    nextValues.push(normalizedValue);
  });

  return nextValues;
}

function MetadataChip({ active, label, onPress }: MetadataChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[styles.chip, active && styles.chipActive]}
      onPress={onPress}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function SingleMetadataPicker({
  label,
  value,
  options,
  onChange,
  getLabel,
}: SinglePickerProps) {
  const normalizedValue = normalizeValue(value);
  const optionValues = new Set(options.map((option) => option.value));
  const hasUnknownValue = Boolean(normalizedValue) && !optionValues.has(normalizedValue);

  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.wrap}>
        <MetadataChip active={!normalizedValue} label="미입력" onPress={() => onChange('')} />
        {options.map((option) => {
          const active = normalizedValue === option.value;

          return (
            <MetadataChip
              key={option.value}
              active={active}
              label={option.label}
              onPress={() => onChange(active ? '' : option.value)}
            />
          );
        })}
        {hasUnknownValue ? (
          <MetadataChip
            active
            label={getLabel(normalizedValue) || normalizedValue}
            onPress={() => onChange('')}
          />
        ) : null}
      </View>
    </>
  );
}

export function ClothingMaterialPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <SingleMetadataPicker
      label="소재"
      value={value}
      options={clothingMaterialOptions}
      onChange={onChange}
      getLabel={getClothingMaterialLabel}
    />
  );
}

export function ClothingPatternPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <SingleMetadataPicker
      label="패턴"
      value={value}
      options={clothingPatternOptions}
      onChange={onChange}
      getLabel={getClothingPatternLabel}
    />
  );
}

export function ClothingStyleTagPicker({ value, onChange }: StyleTagPickerProps) {
  const selectedValues = uniqueValues(value);
  const selectedSet = new Set(selectedValues);
  const optionValues = new Set(clothingStyleTagOptions.map((option) => option.value));
  const unknownValues = selectedValues.filter((selectedValue) => !optionValues.has(selectedValue));

  const toggleValue = (nextValue: string) => {
    const normalizedValue = normalizeValue(nextValue);
    const nextSelectedSet = new Set(selectedSet);

    if (nextSelectedSet.has(normalizedValue)) {
      nextSelectedSet.delete(normalizedValue);
    } else {
      nextSelectedSet.add(normalizedValue);
    }

    onChange([
      ...clothingStyleTagOptions
        .map((option) => option.value)
        .filter((optionValue) => nextSelectedSet.has(optionValue)),
      ...unknownValues.filter((unknownValue) => nextSelectedSet.has(unknownValue)),
    ]);
  };

  return (
    <>
      <Text style={styles.label}>스타일 태그</Text>
      <View style={styles.wrap}>
        <MetadataChip active={selectedValues.length === 0} label="미입력" onPress={() => onChange([])} />
        {clothingStyleTagOptions.map((option) => (
          <MetadataChip
            key={option.value}
            active={selectedSet.has(option.value)}
            label={option.label}
            onPress={() => toggleValue(option.value)}
          />
        ))}
        {unknownValues.map((unknownValue) => (
          <MetadataChip
            key={unknownValue}
            active
            label={getClothingStyleTagLabel(unknownValue) || unknownValue}
            onPress={() => toggleValue(unknownValue)}
          />
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  label: {
    marginTop: spacing.sm,
    marginBottom: 10,
    fontSize: 14,
    ...fontStyles.bold,
    color: colors.text,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.md,
  },
  chip: {
    minHeight: 42,
    maxWidth: '100%',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    borderColor: colors.text,
    backgroundColor: colors.primarySoft,
  },
  chipText: {
    maxWidth: 112,
    fontSize: 12,
    lineHeight: 16,
    ...fontStyles.bold,
    color: colors.text,
  },
  chipTextActive: {
    color: colors.text,
  },
});
