import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  clothingColorOptions,
  parseClothingColorValue,
  toggleClothingColorValue,
} from '../services/clothing-colors';
import { colors, fontStyles, radius, spacing } from '../theme/tokens';

type ClothingColorPickerProps = {
  value: string;
  onChange: (value: string) => void;
};

export function ClothingColorPicker({ value, onChange }: ClothingColorPickerProps) {
  const selectedValues = parseClothingColorValue(value);

  return (
    <>
      <Text style={styles.label}>색상</Text>
      <View style={styles.wrap}>
        {clothingColorOptions.map((option) => {
          const active = selectedValues.includes(option.value);

          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onChange(toggleClothingColorValue(value, option.value))}
            >
              <View
                style={[
                  styles.swatch,
                  {
                    backgroundColor: option.swatch,
                    borderColor: option.borderColor ?? 'rgba(17, 24, 39, 0.16)',
                  },
                ]}
              />
              <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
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
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chipActive: {
    borderColor: colors.text,
    backgroundColor: colors.primarySoft,
  },
  swatch: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
  },
  chipText: {
    maxWidth: 96,
    fontSize: 12,
    lineHeight: 16,
    ...fontStyles.bold,
    color: colors.text,
  },
  chipTextActive: {
    color: colors.text,
  },
});
