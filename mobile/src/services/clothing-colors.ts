export type ClothingColorOption = {
  value: string;
  label: string;
  swatch: string;
  borderColor?: string;
};

export const clothingColorOptions: ClothingColorOption[] = [
  { value: 'white', label: '화이트', swatch: '#ffffff', borderColor: '#d1d5db' },
  { value: 'ivory', label: '아이보리', swatch: '#fbf8e8', borderColor: '#e5dfbf' },
  { value: 'gray', label: '그레이', swatch: '#c8c8c8' },
  { value: 'charcoal', label: '차콜', swatch: '#55585c' },
  { value: 'black', label: '블랙', swatch: '#050505', borderColor: '#1f2937' },
  { value: 'light_pink', label: '라이트 핑크', swatch: '#ffd4e5' },
  { value: 'pink', label: '핑크', swatch: '#f55f9c' },
  { value: 'rose', label: '로즈', swatch: '#d66a85' },
  { value: 'mauve', label: '모브', swatch: '#b7778f' },
  { value: 'peach', label: '피치', swatch: '#ffb58a' },
  { value: 'coral', label: '코랄', swatch: '#f56b5f' },
  { value: 'light_blue', label: '라이트 블루', swatch: '#d0e2fb' },
  { value: 'blue', label: '블루', swatch: '#4169ee' },
  { value: 'navy', label: '네이비', swatch: '#18348a' },
  { value: 'beige', label: '베이지', swatch: '#ead9b4' },
  { value: 'brown', label: '브라운', swatch: '#9b6235' },
  { value: 'mint', label: '민트', swatch: '#b7dccb' },
  { value: 'green', label: '그린', swatch: '#1fbd62' },
  { value: 'khaki', label: '카키', swatch: '#66806b' },
  { value: 'red', label: '레드', swatch: '#ef242a' },
  { value: 'burgundy', label: '버건디', swatch: '#951f2d' },
  { value: 'yellow', label: '옐로우', swatch: '#ffd326' },
  { value: 'purple', label: '퍼플', swatch: '#9546d8' },
  { value: 'orange', label: '오렌지', swatch: '#f59b20' },
  { value: 'silver', label: '실버', swatch: '#e7e7e7', borderColor: '#c7ccd1' },
  { value: 'gold', label: '골드', swatch: '#e3bd56' },
];

const clothingColorLabelByValue = new Map(clothingColorOptions.map((option) => [option.value, option.label]));

function normalizeColorToken(value: string) {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

export function parseClothingColorValue(value: string | null | undefined) {
  if (!value) {
    return [];
  }

  return Array.from(
    new Set(
      value
        .split(',')
        .map(normalizeColorToken)
        .filter(Boolean)
    )
  );
}

export function formatClothingColorValue(values: string[]) {
  return Array.from(new Set(values.map(normalizeColorToken).filter(Boolean))).join(',');
}

export function toggleClothingColorValue(currentValue: string, nextValue: string) {
  const currentValues = parseClothingColorValue(currentValue);
  const normalizedNextValue = normalizeColorToken(nextValue);

  if (currentValues.includes(normalizedNextValue)) {
    return formatClothingColorValue(currentValues.filter((value) => value !== normalizedNextValue));
  }

  return formatClothingColorValue([...currentValues, normalizedNextValue]);
}

export function getClothingColorLabel(value: string | null | undefined) {
  const colorValues = parseClothingColorValue(value);

  if (colorValues.length === 0) {
    return '';
  }

  return colorValues
    .map((colorValue) => clothingColorLabelByValue.get(colorValue) ?? colorValue)
    .join(', ');
}
