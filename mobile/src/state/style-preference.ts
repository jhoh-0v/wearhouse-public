export type PreferredStyle =
  | 'casual'
  | 'minimal'
  | 'formal'
  | 'business'
  | 'classic'
  | 'street'
  | 'sporty'
  | 'outdoor'
  | 'vintage'
  | 'date';

export type PreferredStyleOption = {
  id: PreferredStyle;
  label: string;
};

export const preferredStyleOptions: PreferredStyleOption[] = [
  { id: 'casual', label: '캐주얼' },
  { id: 'minimal', label: '미니멀' },
  { id: 'formal', label: '포멀' },
  { id: 'business', label: '비즈니스' },
  { id: 'classic', label: '클래식' },
  { id: 'street', label: '스트릿' },
  { id: 'sporty', label: '스포티' },
  { id: 'outdoor', label: '아웃도어' },
  { id: 'vintage', label: '빈티지' },
  { id: 'date', label: '데이트' },
];

const STORAGE_KEY = 'wearhouse.mobile.preferredStyle';
const preferredStyleIds = new Set(preferredStyleOptions.map((option) => option.id));

export function isPreferredStyle(value: string | null | undefined): value is PreferredStyle {
  return Boolean(value && preferredStyleIds.has(value as PreferredStyle));
}

export function readStoredPreferredStyle(): PreferredStyle | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }

  const value = window.localStorage.getItem(STORAGE_KEY);
  return isPreferredStyle(value) ? value : null;
}

export function writeStoredPreferredStyle(value: PreferredStyle | null) {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }

  if (!value) {
    window.localStorage.removeItem(STORAGE_KEY);
    return;
  }

  window.localStorage.setItem(STORAGE_KEY, value);
}
