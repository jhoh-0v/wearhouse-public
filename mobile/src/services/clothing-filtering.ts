import {
  getClothingCategoryLabel,
  getClothingItemDisplayTitle,
  getClothingMaterialLabel,
  getClothingPatternLabel,
  getClothingSeasonLabel,
  getClothingStyleTagLabel,
  isDisplayedAsShoesCategory,
} from './clothing-labels';
import {
  clothingColorOptions,
  getClothingColorLabel,
  parseClothingColorValue,
} from './clothing-colors';
import type { ClothingItem } from './types';

const FILTER_CATEGORY_ORDER = ['top', 'bottom', 'outerwear', 'dress', 'shoes', 'bag', 'accessory'];
const FILTER_SEASON_ORDER = ['spring', 'summer', 'fall', 'winter', 'all_season'];
const FILTER_COLOR_ORDER = clothingColorOptions.map((option) => option.value);
const clothingColorOptionByValue = new Map(clothingColorOptions.map((option) => [option.value, option]));
const FILTER_STYLE_ORDER = [
  'casual',
  'minimal',
  'formal',
  'business',
  'classic',
  'street',
  'sporty',
  'outdoor',
  'vintage',
  'date',
];

export const ALL_SEASON_FILTER_ID = 'season:all_season';
const BASE_SEASON_FILTER_IDS = ['spring', 'summer', 'fall', 'winter'].map((season) => `season:${season}`);

export type ClothingFilterOption = {
  id: string;
  label: string;
  groupLabel: string;
  groupOrder: number;
  optionOrder: number;
  count: number;
  swatch?: string;
  swatchBorderColor?: string;
};

export type ClothingFilterGroup = {
  label: string;
  order: number;
  options: ClothingFilterOption[];
};

function normalizeFilterToken(value: string) {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function normalizeSearchText(value: string) {
  return value.trim().toLowerCase();
}

function getFilterOrder(value: string, orderedValues: string[]) {
  const order = orderedValues.indexOf(value);
  return order >= 0 ? order : orderedValues.length;
}

export function getClothingFilterEntriesForItem(item: ClothingItem) {
  const categoryFilterValue = isDisplayedAsShoesCategory(item.category) ? 'shoes' : item.category;
  const entries: Omit<ClothingFilterOption, 'count'>[] = [
    {
      id: `category:${categoryFilterValue}`,
      label: getClothingCategoryLabel(item.category),
      groupLabel: '카테고리',
      groupOrder: 0,
      optionOrder: getFilterOrder(categoryFilterValue, FILTER_CATEGORY_ORDER),
    },
  ];

  const seasonLabel = getClothingSeasonLabel(item.season);

  if (seasonLabel) {
    entries.push({
      id: `season:${item.season}`,
      label: seasonLabel,
      groupLabel: '계절',
      groupOrder: 1,
      optionOrder: getFilterOrder(item.season, FILTER_SEASON_ORDER),
    });
  }

  parseClothingColorValue(item.color).forEach((colorValue) => {
    const normalizedColorValue = normalizeFilterToken(colorValue);
    const colorOption = clothingColorOptionByValue.get(normalizedColorValue);

    entries.push({
      id: `color:${normalizedColorValue}`,
      label: getClothingColorLabel(colorValue),
      groupLabel: '색상',
      groupOrder: 2,
      optionOrder: getFilterOrder(normalizedColorValue, FILTER_COLOR_ORDER),
      swatch: colorOption?.swatch,
      swatchBorderColor: colorOption?.borderColor,
    });
  });

  item.style_tags.forEach((styleTag) => {
    const trimmedStyleTag = styleTag.trim();

    if (!trimmedStyleTag) {
      return;
    }

    entries.push({
      id: `style:${normalizeFilterToken(trimmedStyleTag)}`,
      label: `#${getClothingStyleTagLabel(trimmedStyleTag)}`,
      groupLabel: '스타일',
      groupOrder: 3,
      optionOrder: getFilterOrder(normalizeFilterToken(trimmedStyleTag), FILTER_STYLE_ORDER),
    });
  });

  return entries;
}

export function buildClothingFilterOptions(items: ClothingItem[]) {
  const optionById = new Map<string, ClothingFilterOption>();

  items.forEach((item) => {
    getClothingFilterEntriesForItem(item).forEach((entry) => {
      const existingOption = optionById.get(entry.id);

      optionById.set(entry.id, {
        ...entry,
        count: (existingOption?.count ?? 0) + 1,
      });
    });
  });

  return Array.from(optionById.values()).sort(
    (left, right) =>
      left.groupOrder - right.groupOrder ||
      left.optionOrder - right.optionOrder ||
      left.label.localeCompare(right.label, 'ko-KR')
  );
}

export function buildClothingFilterGroups(options: ClothingFilterOption[]) {
  const groupByLabel = new Map<string, ClothingFilterGroup>();

  options.forEach((option) => {
    const group = groupByLabel.get(option.groupLabel) ?? {
      label: option.groupLabel,
      order: option.groupOrder,
      options: [],
    };

    group.options.push(option);
    groupByLabel.set(option.groupLabel, group);
  });

  return Array.from(groupByLabel.values()).sort((left, right) => left.order - right.order);
}

export function clothingItemMatchesActiveFilters(
  item: ClothingItem,
  activeFilterIdSet: Set<string>,
  activeFilterCount: number
) {
  if (activeFilterCount === 0) {
    return true;
  }

  return getClothingFilterEntriesForItem(item).some((entry) => activeFilterIdSet.has(entry.id));
}

export function clothingItemMatchesSearch(item: ClothingItem, query: string) {
  const terms = normalizeSearchText(query).split(/\s+/).filter(Boolean);

  if (terms.length === 0) {
    return true;
  }

  const searchableText = [
    getClothingItemDisplayTitle(item),
    item.title,
    item.brand,
    item.category,
    getClothingCategoryLabel(item.category),
    item.color,
    getClothingColorLabel(item.color),
    item.material,
    getClothingMaterialLabel(item.material),
    item.pattern,
    getClothingPatternLabel(item.pattern),
    item.season,
    getClothingSeasonLabel(item.season),
    ...item.style_tags,
    ...item.style_tags.map((styleTag) => getClothingStyleTagLabel(styleTag)),
    ...item.style_tags.map((styleTag) => `#${styleTag}`),
    ...item.style_tags.map((styleTag) => `#${getClothingStyleTagLabel(styleTag)}`),
  ]
    .filter(Boolean)
    .map((value) => normalizeSearchText(String(value)))
    .join(' ');

  return terms.every((term) => searchableText.includes(term));
}

export function toggleClothingFilterSelection(current: string[], filterId: string) {
  if (filterId === ALL_SEASON_FILTER_ID) {
    return current.includes(ALL_SEASON_FILTER_ID)
      ? current.filter((value) => !BASE_SEASON_FILTER_IDS.includes(value) && value !== ALL_SEASON_FILTER_ID)
      : Array.from(new Set([...current, ...BASE_SEASON_FILTER_IDS, ALL_SEASON_FILTER_ID]));
  }

  const next = current.includes(filterId)
    ? current.filter((value) => value !== filterId)
    : [...current, filterId];

  if (!BASE_SEASON_FILTER_IDS.includes(filterId)) {
    return next;
  }

  const hasEveryBaseSeason = BASE_SEASON_FILTER_IDS.every((seasonFilterId) =>
    next.includes(seasonFilterId)
  );

  return hasEveryBaseSeason
    ? Array.from(new Set([...next, ALL_SEASON_FILTER_ID]))
    : next.filter((value) => value !== ALL_SEASON_FILTER_ID);
}
