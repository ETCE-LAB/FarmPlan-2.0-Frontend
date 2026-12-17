import { useEffect, useState } from 'react';
import type { ApiResult } from '@farm/lib/api/client';
import {
  getFacetOptions,
  listPlants,
  type CatalogPage,
  type CatalogPlant,
  type FacetOption,
  type PlantFacet,
  type PlantQuery,
} from '@farm/lib/api/catalog';

export type PlantListFilters = Pick<PlantQuery, 'q' | 'family' | 'values' | 'order' | 'pageSize'>;

export const SEARCH_DEBOUNCE_MS = 250;

export function useDebounced<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

interface Pager {
  key: string;
  index: number;
  tokens: string[];
  version: string;
  total?: number;
}

const firstPage = (key: string): Pager => ({ key, index: 0, tokens: [''], version: '' });

export interface CatalogPlantsState {
  plants: CatalogPlant[];
  loading: boolean;
  error: Extract<ApiResult<unknown>, { ok: false }> | null;
  pageIndex: number;
  totalCount?: number;
  hasPrevious: boolean;
  hasNext: boolean;
  next: () => void;
  previous: () => void;

  retry: (fromStart?: boolean) => void;
}

export function useCatalogPlants(filters: PlantListFilters): CatalogPlantsState {
  const key = useDebounced(JSON.stringify(filters), SEARCH_DEBOUNCE_MS);
  const [pager, setPager] = useState<Pager>(() => firstPage(key));
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<{
    requestKey: string;
    result: ApiResult<CatalogPage<CatalogPlant>>;
  } | null>(null);

  if (pager.key !== key) setPager(firstPage(key));

  const { index } = pager;
  const token = pager.tokens[index] ?? '';
  const version = index > 0 ? pager.version : '';
  const requestKey = `${pager.key}#${index}#${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    const query: PlantQuery = {
      ...(JSON.parse(pager.key) as PlantListFilters),
      pageToken: token || undefined,
      version: version || undefined,
      includeTotal: index === 0,
    };
    void listPlants(query, controller.signal).then((result) => {
      if (!result.ok && result.error === 'aborted') return;
      setResponse({ requestKey, result });
      if (!result.ok) return;
      setPager((current) => {
        if (current.key !== pager.key || current.index !== index) return current;
        const tokens = current.tokens.slice(0, index + 1);
        if (result.data.hasMore && result.data.nextPageToken) tokens[index + 1] = result.data.nextPageToken;
        return index === 0
          ? { ...current, tokens, version: result.data.catalogVersion, total: result.data.totalCount }
          : { ...current, tokens };
      });
    });
    return () => controller.abort();
  }, [pager.key, index, token, version, requestKey]);

  const current = response?.requestKey === requestKey ? response.result : null;
  const shown = response?.result.ok ? response.result.data.items : [];

  return {
    plants: shown,
    loading: current === null,
    error: current && !current.ok ? current : null,
    pageIndex: index,
    totalCount: pager.total,
    hasPrevious: index > 0,
    hasNext: current?.ok === true && Boolean(pager.tokens[index + 1]),
    next: () => setPager((p) => (p.tokens[p.index + 1] ? { ...p, index: p.index + 1 } : p)),
    previous: () => setPager((p) => (p.index > 0 ? { ...p, index: p.index - 1 } : p)),
    retry: (fromStart = false) => {
      if (fromStart) setPager(firstPage(pager.key));
      setAttempt((n) => n + 1);
    },
  };
}

const facetCache = new Map<PlantFacet, FacetOption[]>();

export const clearFacetCache = () => facetCache.clear();

export function useFacetOptions(facet: PlantFacet): FacetOption[] {
  const [options, setOptions] = useState<FacetOption[]>(() => facetCache.get(facet) ?? []);
  useEffect(() => {
    if (facetCache.has(facet)) return;
    const controller = new AbortController();
    void getFacetOptions(facet, controller.signal).then((result) => {
      if (!result.ok) return;
      facetCache.set(facet, result.data.options);
      setOptions(result.data.options);
    });
    return () => controller.abort();
  }, [facet]);
  return options;
}
