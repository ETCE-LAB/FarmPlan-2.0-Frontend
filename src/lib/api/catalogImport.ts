import { z } from 'zod';
import { apiRequest, apiUpload, type ApiResult } from './client';

/*
 * Catalog import administration (gateway `/api/v1/catalog`, administrators only; backend ADR 0012):
 * GET /data-sources, PUT /uploads (raw file body), POST /datasets, POST /datasets/{id}/imports,
 * GET /imports, GET /imports/{id}, POST /imports/{id}/cancel, GET /datasets.
 */

const dataSourceSchema = z.object({
  code: z.string().min(1),
  name: z.string().catch(''),
  kind: z.string().catch(''),
  priority: z.number().catch(0),
  license: z.string().catch(''),
  licenseUrl: z.string().catch(''),
  attribution: z.string().catch(''),
  homepageUrl: z.string().catch(''),
  redistributionAllowed: z.boolean().catch(false),
});

export const DATASET_STATUSES = ['registered', 'validated', 'imported', 'failed', 'retired'] as const;
export type DatasetStatus = (typeof DATASET_STATUSES)[number];

const datasetStatusSchema = z.enum(DATASET_STATUSES);

const dataSourceSummarySchema = z.object({
  source: dataSourceSchema,
  datasetCount: z.number().int().nonnegative().catch(0),
  latestDatasetId: z.string().catch(''),
  latestDatasetStatus: datasetStatusSchema.or(z.literal('')).catch(''),
  latestRegisteredAt: z.string().catch(''),
});

export type DataSourceSummary = z.infer<typeof dataSourceSummarySchema>;

const adapterSchema = z.object({
  name: z.string().min(1),
  roles: z.array(z.string()).min(1),
  fileFormat: z.string().catch(''),
});

export type DatasetAdapter = z.infer<typeof adapterSchema>;

const dataSourcesSchema = z.object({
  data: z.array(dataSourceSummarySchema),
  adapters: z.array(adapterSchema).catch([]),
});

export type ImportSetup = { sources: DataSourceSummary[]; adapters: DatasetAdapter[] };

export const listDataSources = (signal?: AbortSignal): Promise<ApiResult<ImportSetup>> =>
  apiRequest('/v1/catalog/data-sources', { schema: dataSourcesSchema, signal }).then((result) =>
    result.ok ? { ok: true, data: { sources: result.data.data, adapters: result.data.adapters } } : result,
  );

const uploadSchema = z.object({
  uploadId: z.string().min(1),
  role: z.string(),
  path: z.string().min(1),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  sizeBytes: z.number().int().nonnegative(),
});

export type DatasetUpload = z.infer<typeof uploadSchema>;

export function uploadDatasetFile(
  adapter: string,
  role: string,
  file: File,
  options: { onProgress?: (loaded: number, total: number) => void; signal?: AbortSignal } = {},
): Promise<ApiResult<DatasetUpload>> {
  const params = new URLSearchParams({ adapter, role, fileName: file.name });
  return apiUpload(`/v1/catalog/uploads?${params.toString()}`, file, { schema: uploadSchema, ...options });
}

const datasetSchema = z.object({
  id: z.string().min(1),
  source: z.string(),
  adapter: z.string(),
  name: z.string(),
  versionLabel: z.string(),
  status: datasetStatusSchema.catch('registered'),
  registeredAt: z.string().catch(''),
  redistributionAllowed: z.boolean().catch(false),
});

export type Dataset = z.infer<typeof datasetSchema>;

export interface DatasetRegistration {
  source: string;
  adapter: string;
  name: string;
  versionLabel: string;
  files: DatasetUpload[];
  attribution?: string;
  redistributionAllowed: boolean;
}

export const registerDataset = (input: DatasetRegistration, signal?: AbortSignal): Promise<ApiResult<Dataset>> =>
  apiRequest('/v1/catalog/datasets', {
    method: 'POST',
    schema: datasetSchema,
    signal,
    body: {
      source: input.source,
      adapter: input.adapter,
      name: input.name,
      versionLabel: input.versionLabel,
      files: input.files.map((f) => ({ role: f.role, path: f.path, sha256: f.sha256, sizeBytes: f.sizeBytes })),
      attribution: input.attribution ?? '',
      redistributionAllowed: input.redistributionAllowed,
    },
  });

const listPage = <T extends z.ZodType>(item: T) =>
  z.object({
    data: z.array(item),
    pagination: z.object({ nextPageToken: z.string().catch(''), hasMore: z.boolean().catch(false) }),
  });

/** Datasets for labelling jobs; the first page is enough for the history screen. */
export const listDatasets = (signal?: AbortSignal): Promise<ApiResult<Dataset[]>> =>
  apiRequest('/v1/catalog/datasets?pageSize=200', { schema: listPage(datasetSchema), signal }).then((result) =>
    result.ok ? { ok: true, data: result.data.data } : result,
  );

export const JOB_STATUSES = ['queued', 'running', 'succeeded', 'failed', 'cancelled'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

const count = z.number().int().nonnegative().catch(0);

const jobSchema = z.object({
  id: z.string().min(1),
  kind: z.string(),
  datasetId: z.string().catch(''),
  status: z.enum(JOB_STATUSES),
  stage: z.string().catch(''),
  progress: z
    .object({
      recordsRead: count,
      recordsWritten: count,
      recordsUnchanged: count,
      recordsFailed: count,
      recordsTotal: count,
    })
    .catch({ recordsRead: 0, recordsWritten: 0, recordsUnchanged: 0, recordsFailed: 0, recordsTotal: 0 }),
  cancelRequested: z.boolean().catch(false),
  errorCode: z.string().catch(''),
  errorMessage: z.string().catch(''),
  createdAt: z.string().catch(''),
  finishedAt: z.string().catch(''),
  catalogVersion: z.string().catch(''),
  options: z.record(z.string(), z.string()).catch({}),
});

export type ImportJob = z.infer<typeof jobSchema>;

/** A dry run validates and stages records without publishing a catalog version. */
export const isDryRun = (job: ImportJob) => job.options.skip_publish === 'true';
export const isFinished = (job: ImportJob) => ['succeeded', 'failed', 'cancelled'].includes(job.status);

/** `validate` runs a dry run; `publish` promotes the already stored raw records of a validated dataset. */
export const startImport = (
  datasetId: string,
  mode: 'validate' | 'publish',
  signal?: AbortSignal,
): Promise<ApiResult<ImportJob>> =>
  apiRequest(`/v1/catalog/datasets/${encodeURIComponent(datasetId)}/imports`, {
    method: 'POST',
    schema: jobSchema,
    signal,
    body: mode === 'validate' ? { skipPublish: true } : { reprocess: true },
  });

export const getImport = (jobId: string, signal?: AbortSignal): Promise<ApiResult<ImportJob>> =>
  apiRequest(`/v1/catalog/imports/${encodeURIComponent(jobId)}`, { schema: jobSchema, signal });

export const cancelImport = (jobId: string, signal?: AbortSignal): Promise<ApiResult<ImportJob>> =>
  apiRequest(`/v1/catalog/imports/${encodeURIComponent(jobId)}/cancel`, { method: 'POST', schema: jobSchema, signal });

export interface ImportPage {
  jobs: ImportJob[];
  nextPageToken: string;
  hasMore: boolean;
}

export function listImports(pageToken = '', signal?: AbortSignal): Promise<ApiResult<ImportPage>> {
  const params = new URLSearchParams({ pageSize: '20' });
  if (pageToken) params.set('pageToken', pageToken);
  return apiRequest(`/v1/catalog/imports?${params.toString()}`, { schema: listPage(jobSchema), signal }).then(
    (result) =>
      result.ok
        ? {
            ok: true,
            data: {
              jobs: result.data.data,
              nextPageToken: result.data.pagination.nextPageToken,
              hasMore: result.data.pagination.hasMore,
            },
          }
        : result,
  );
}

/** Version labels the backend accepts: `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`. */
export const VERSION_LABEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
