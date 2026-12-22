import type { MarketplaceStatus } from './types';

export type SaleStatusFilter = 'none' | 'selling' | 'sold';

export const SALE_STATUS_FILTER_ORDER: SaleStatusFilter[] = ['none', 'selling', 'sold'];
export const DEFAULT_SALE_STATUS_FILTERS: SaleStatusFilter[] = ['none', 'selling'];
export const LINKED_MARKETPLACE_STATUSES: MarketplaceStatus[] = ['draft', 'active', 'reserved', 'sold'];

export function getSaleStatusFilterLabel(filter: SaleStatusFilter) {
  switch (filter) {
    case 'none':
      return '없음';
    case 'selling':
      return '판매 중';
    case 'sold':
      return '판매 완료';
  }
}

export function getSaleStatusFromMarketplaceStatus(status: MarketplaceStatus | undefined): SaleStatusFilter {
  if (status === 'sold') {
    return 'sold';
  }

  if (status === 'draft' || status === 'active' || status === 'reserved') {
    return 'selling';
  }

  return 'none';
}

export function getSaleStatusFromMarketplaceStatuses(statuses: (MarketplaceStatus | undefined)[]) {
  if (statuses.some((status) => getSaleStatusFromMarketplaceStatus(status) === 'sold')) {
    return 'sold';
  }

  if (statuses.some((status) => getSaleStatusFromMarketplaceStatus(status) === 'selling')) {
    return 'selling';
  }

  return 'none';
}

export function saleStatusMatchesFilters(status: SaleStatusFilter, activeFilters: Set<SaleStatusFilter>) {
  return activeFilters.has(status);
}

export function toggleSaleStatusFilter(current: SaleStatusFilter[], filter: SaleStatusFilter) {
  if (current.includes(filter)) {
    return current.filter((value) => value !== filter);
  }

  return SALE_STATUS_FILTER_ORDER.filter((value) => current.includes(value) || value === filter);
}

export function saleStatusFiltersMatchDefault(filters: SaleStatusFilter[]) {
  return (
    filters.length === DEFAULT_SALE_STATUS_FILTERS.length &&
    DEFAULT_SALE_STATUS_FILTERS.every((filter) => filters.includes(filter))
  );
}
