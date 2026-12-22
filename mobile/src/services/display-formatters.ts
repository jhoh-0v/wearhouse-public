import type { MarketplaceCondition, MarketplaceStatus } from './types';

export function formatCurrencyAmount(value: number | string, currency = 'KRW') {
  const numericValue = typeof value === 'number' ? value : Number(value);
  const safeValue = Number.isFinite(numericValue) ? numericValue : 0;

  if (currency === 'KRW') {
    return `${safeValue.toLocaleString('ko-KR')}원`;
  }

  return `${safeValue.toLocaleString('ko-KR')} ${currency}`;
}

export function formatShortDate(value: string) {
  return new Date(value).toLocaleDateString('ko-KR', {
    month: 'short',
    day: 'numeric',
  });
}

export function formatChatDate(value: string) {
  return new Date(value).toLocaleDateString('ko-KR', {
    month: 'long',
    day: 'numeric',
  });
}

export function formatMessageTime(value: string) {
  return new Date(value).toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getMarketplaceConditionLabel(value: MarketplaceCondition) {
  switch (value) {
    case 'new':
      return '새 상품';
    case 'like_new':
      return '거의 새 상품';
    case 'good':
      return '좋음';
    case 'fair':
      return '보통';
    case 'worn':
      return '사용감 있음';
  }
}

export function getMarketplaceStatusLabel(value: MarketplaceStatus) {
  switch (value) {
    case 'draft':
      return '등록 대기';
    case 'active':
      return '판매 중';
    case 'reserved':
      return '예약 중';
    case 'sold':
      return '판매 완료';
    case 'removed':
      return '판매 내림';
  }
}
