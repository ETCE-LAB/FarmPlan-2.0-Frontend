import { z } from 'zod';
import { apiRequest, type ApiResult } from './client';

const propertyScalar = z.union([z.number(), z.string(), z.boolean(), z.array(z.string()), z.array(z.number())]);

export const propertyValueSchema = z.object({
  code: z.string(),
  category: z.string(),
  known: z.boolean(),

  value: propertyScalar.nullable().catch(null),
  unit: z.string().catch(''),
  source: z.string().catch(''),
  verified: z.boolean().catch(false),
  alternativeCount: z.number().catch(0),
});

export type PropertyValue = z.infer<typeof propertyValueSchema>;

const plantNameSchema = z.object({
  name: z.string(),
  kind: z.string().catch(''),
  language: z.string().catch(''),
  source: z.string().catch(''),
});

const distributionSchema = z.object({
  region: z.string().catch(''),
  regionCode: z.string().catch(''),
  establishment: z.string().catch(''),
  source: z.string().catch(''),
});

const referenceSchema = z.object({
  source: z.string().catch(''),
  idType: z.string().catch(''),
  externalId: z.string().catch(''),
  url: z.string().catch(''),
  citation: z.string().catch(''),
  license: z.string().catch(''),
});

export const catalogPlantSchema = z.object({
  id: z.string().min(1),
  scientificName: z.string(),
  commonName: z.string().catch(''),
  family: z.string().catch(''),
  familyCommonName: z.string().catch(''),
  genus: z.string().catch(''),
  rank: z.string().catch(''),
  author: z.string().catch(''),
  publicationYear: z.number().optional().catch(undefined),
  origin: z.string().catch(''),
  visibility: z.string().catch('public'),
  reviewStatus: z.string().catch(''),
  properties: z.array(propertyValueSchema).catch([]),
  unknownProperties: z.array(z.string()).catch([]),
  sources: z.array(z.string()).catch([]),
  catalogVersion: z.string().catch(''),
  createdAt: z.string().catch(''),
  updatedAt: z.string().catch(''),
  names: z.array(plantNameSchema).catch([]),
  references: z.array(referenceSchema).catch([]),
  distributions: z.array(distributionSchema).catch([]),
  revision: z.number().catch(0),
});

export type CatalogPlant = z.infer<typeof catalogPlantSchema>;

const paginationSchema = z.object({
  nextPageToken: z.string().catch(''),
  hasMore: z.boolean(),
  totalCount: z.number().int().nonnegative().optional(),
});

const pageSchema = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.array(item), pagination: paginationSchema, catalogVersion: z.string().catch('') });

export interface CatalogPage<T> {
  items: T[];
  nextPageToken: string;
  hasMore: boolean;
  totalCount?: number;
  catalogVersion: string;
}

const toPage = <T>(page: {
  data: T[];
  pagination: z.infer<typeof paginationSchema>;
  catalogVersion: string;
}): CatalogPage<T> => ({
  items: page.data,
  nextPageToken: page.pagination.nextPageToken,
  hasMore: page.pagination.hasMore,
  totalCount: page.pagination.totalCount,
  catalogVersion: page.catalogVersion,
});

export const MIN_SEARCH_LENGTH = 2;
export const MAX_SEARCH_LENGTH = 200;

export type PlantOrder = 'scientific_name' | '-scientific_name';

export interface PlantQuery {
  q?: string;
  family?: string[];

  values?: Record<string, string[]>;
  order?: PlantOrder;
  pageSize?: number;
  pageToken?: string;

  version?: string;
  includeTotal?: boolean;
}

export function plantQueryString(query: PlantQuery): { path: string; search: URLSearchParams } {
  const params = new URLSearchParams();
  const q = query.q?.trim() ?? '';
  const searching = [...q].length >= MIN_SEARCH_LENGTH;
  if (searching) params.set('q', q);
  for (const family of query.family ?? []) params.append('family', family);
  for (const [code, options] of Object.entries(query.values ?? {})) {
    const usable = options.filter((o) => o && !o.includes('|'));
    if (usable.length) params.append('value', `${code}:${usable.join('|')}`);
  }

  if (!searching && query.order && query.order !== 'scientific_name') params.set('orderBy', query.order);
  if (query.pageSize) params.set('pageSize', String(query.pageSize));
  if (query.pageToken) params.set('pageToken', query.pageToken);
  if (query.version) params.set('version', query.version);
  if (query.includeTotal) params.set('includeTotal', 'true');
  return { path: searching ? '/v1/catalog/plants/search' : '/v1/catalog/plants', search: params };
}

const withSearch = (path: string, search: URLSearchParams) => {
  const text = search.toString();
  return text ? `${path}?${text}` : path;
};

const plantPageSchema = pageSchema(catalogPlantSchema);

export async function listPlants(
  query: PlantQuery,
  signal?: AbortSignal,
): Promise<ApiResult<CatalogPage<CatalogPlant>>> {
  const { path, search } = plantQueryString(query);
  const result = await apiRequest(withSearch(path, search), { schema: plantPageSchema, signal });
  return result.ok ? { ok: true, data: toPage(result.data) } : result;
}

export const getPlant = (id: string, signal?: AbortSignal): Promise<ApiResult<CatalogPlant>> =>
  apiRequest(`/v1/catalog/plants/${encodeURIComponent(id)}?view=full`, { schema: catalogPlantSchema, signal });

const facetOptionSchema = z.object({ value: z.string(), plantCount: z.number().int().nonnegative().catch(0) });
export type FacetOption = z.infer<typeof facetOptionSchema>;

const facetPageSchema = pageSchema(facetOptionSchema);

export const PLANT_FACETS = ['family', 'growth_habit', 'stratum', 'hardiness_zone'] as const;
export type PlantFacet = (typeof PLANT_FACETS)[number];

export const FACET_OPTION_LIMIT = 500;

export async function getFacetOptions(
  facet: PlantFacet,
  signal?: AbortSignal,
): Promise<ApiResult<{ options: FacetOption[]; truncated: boolean }>> {
  const result = await apiRequest(
    `/v1/catalog/filter-options?facet=${encodeURIComponent(facet)}&pageSize=${FACET_OPTION_LIMIT}`,
    { schema: facetPageSchema, signal },
  );
  return result.ok
    ? { ok: true, data: { options: result.data.data, truncated: result.data.pagination.hasMore } }
    : result;
}
