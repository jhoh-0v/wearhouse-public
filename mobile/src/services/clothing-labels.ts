import { getClothingColorLabel } from './clothing-colors';
import type { ClothingCategory, ClothingItem, Season } from './types';

export type ClothingMetadataOption = {
  label: string;
  value: string;
};

const categoryLabels: Record<ClothingCategory, string> = {
  top: '상의',
  bottom: '하의',
  outerwear: '아우터',
  dress: '원피스',
  shoes: '신발',
  boots: '신발',
  bag: '가방',
  accessory: '액세서리',
};

const seasonLabels: Record<Season, string> = {
  spring: '봄',
  summer: '여름',
  fall: '가을',
  winter: '겨울',
  all_season: '사계절',
};

export const clothingMaterialOptions: ClothingMetadataOption[] = [
  { value: 'cotton', label: '면' },
  { value: 'linen', label: '린넨' },
  { value: 'wool', label: '울' },
  { value: 'cashmere', label: '캐시미어' },
  { value: 'polyester', label: '폴리에스터' },
  { value: 'nylon', label: '나일론' },
  { value: 'denim', label: '데님' },
  { value: 'leather', label: '가죽' },
  { value: 'suede', label: '스웨이드' },
  { value: 'silk', label: '실크' },
  { value: 'knit', label: '니트' },
  { value: 'fleece', label: '플리스' },
];

export const clothingPatternOptions: ClothingMetadataOption[] = [
  { value: 'solid', label: '무지' },
  { value: 'striped', label: '스트라이프' },
  { value: 'plaid', label: '체크' },
  { value: 'floral', label: '플라워' },
  { value: 'graphic', label: '그래픽' },
  { value: 'dot', label: '도트' },
  { value: 'leopard', label: '레오파드' },
  { value: 'houndstooth', label: '하운드투스' },
];

export const clothingStyleTagOptions: ClothingMetadataOption[] = [
  { value: 'casual', label: '캐주얼' },
  { value: 'minimal', label: '미니멀' },
  { value: 'formal', label: '포멀' },
  { value: 'business', label: '비즈니스' },
  { value: 'classic', label: '클래식' },
  { value: 'street', label: '스트릿' },
  { value: 'sporty', label: '스포티' },
  { value: 'outdoor', label: '아웃도어' },
  { value: 'vintage', label: '빈티지' },
  { value: 'date', label: '데이트' },
];

const materialLabels: Record<string, string> = {
  cotton: '면',
  linen: '린넨',
  wool: '울',
  cashmere: '캐시미어',
  polyester: '폴리에스터',
  nylon: '나일론',
  denim: '데님',
  leather: '가죽',
  suede: '스웨이드',
  silk: '실크',
  knit: '니트',
  fleece: '플리스',
};

const patternLabels: Record<string, string> = {
  solid: '무지',
  striped: '스트라이프',
  stripe: '스트라이프',
  plaid: '체크',
  check: '체크',
  checked: '체크',
  floral: '플라워',
  graphic: '그래픽',
  dot: '도트',
  polka_dot: '도트',
  leopard: '레오파드',
  houndstooth: '하운드투스',
};

const styleTagLabels: Record<string, string> = {
  casual: '캐주얼',
  minimal: '미니멀',
  formal: '포멀',
  business: '비즈니스',
  classic: '클래식',
  street: '스트릿',
  sporty: '스포티',
  outdoor: '아웃도어',
  vintage: '빈티지',
  date: '데이트',
};

function normalizeLookupKey(value: string) {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function getMappedLabel(value: string | null | undefined, labels: Record<string, string>) {
  if (!value?.trim()) {
    return '';
  }

  const key = normalizeLookupKey(value);
  return labels[key] ?? value;
}

export function getClothingCategoryLabel(value: ClothingCategory | null | undefined) {
  return value ? categoryLabels[value] : '';
}

export function isDisplayedAsShoesCategory(value: ClothingCategory | null | undefined) {
  return value === 'shoes' || value === 'boots';
}

export function getClothingSeasonLabel(value: Season | null | undefined) {
  return value ? seasonLabels[value] : '';
}

export function getClothingMaterialLabel(value: string | null | undefined) {
  return getMappedLabel(value, materialLabels);
}

export function getClothingPatternLabel(value: string | null | undefined) {
  return getMappedLabel(value, patternLabels);
}

export function getClothingStyleTagLabel(value: string | null | undefined) {
  return getMappedLabel(value, styleTagLabels);
}

export function getClothingStyleTagLabels(values: string[] | null | undefined) {
  return (values ?? [])
    .map((value) => getClothingStyleTagLabel(value))
    .filter(Boolean);
}

export function getClothingItemDisplayTitle(item: ClothingItem) {
  return (
    item.title?.trim() ||
    [
      item.brand,
      getClothingColorLabel(item.color),
      getClothingCategoryLabel(item.category),
    ]
      .filter(Boolean)
      .join(' / ') ||
    '이름 없는 옷'
  );
}

export function getClothingItemDisplayMeta(item: ClothingItem) {
  return [getClothingCategoryLabel(item.category), getClothingSeasonLabel(item.season)]
    .filter(Boolean)
    .join(' / ');
}
