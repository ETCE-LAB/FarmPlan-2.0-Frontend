import { vi } from 'vitest';
import { INITIAL_FARMS, INITIAL_FIELDS } from '@farm/data/mockData';
import type { SessionUser } from '@farm/lib/api/auth';
import { toApiFarm, toApiFieldInput } from '@farm/lib/api/farms';
import { polygonAreaM2 } from '@farm/lib/geo';
import { CATALOG_PLANTS } from './catalogFixtures';
import type { Polygon } from 'geojson';

/*
 * In-memory stand-in for the FarmPlan gateway (`/api/v1`, backend commit 990a964), installed as
 * `fetch` in every test. It mirrors the behavior the frontend relies on: bearer checks, the refresh
 * cookie, direct camelCase resources, paginated lists, independent fields, PATCH merges, 204 deletes,
 * and the `{ error: { code, message, details } }` envelope.
 */

export const TEST_TOKEN = 'test-token';
export const TEST_USER: SessionUser = {
  id: 'user-test',
  email: 'anna@example.org',
  displayName: 'Anna Test',
  accountType: 'user',
};
export const TEST_PASSWORD = 'correct horse battery';

type Json = Record<string, unknown>;

interface RecordedRequest {
  method: string;
  path: string;
  body: unknown;
}

interface Account {
  user: SessionUser;
  password: string;
}

const FARM_KEYS = new Set(['name', 'location', 'climateZone', 'boundary', 'notes', 'contact']);
const FIELD_KEYS = new Set([
  'name',
  'geometry',
  'excludedZones',
  'soilType',
  'soilPh',
  'cropType',
  'irrigation',
  'autoSpacing',
  'treelineOptions',
]);

class FakeGateway {
  farms = new Map<string, Json>();
  fields = new Map<string, Json>();
  accounts: Account[] = [];
  /** Access token → user ID. */
  tokens = new Map<string, string>();
  /** User ID whose refresh cookie the "browser" currently holds. */
  refreshCookie: string | null = null;
  requests: RecordedRequest[] = [];

  urls: string[] = [];
  /** First-start setup state, like Identity's `identity_instance` row. */
  setupRequired = false;
  /** Non-empty when the instance is configured with `SETUP_TOKEN`. */
  setupToken = '';
  publicRegistrationEnabled = true;

  catalogPlants: Json[] = [];
  catalogVersion = 'v1';
  /** Catalog import administration (admin only), like backend ADR 0012. */
  dataSources: Json[] = [];
  datasets: Json[] = [];
  importJobs: Json[] = [];
  uploads: { role: string; fileName: string; sizeBytes: number; contentType: string }[] = [];
  /** Keeps new import jobs running instead of finishing them on the first status poll. */
  holdImportJobs = false;
  /** Error code the next finishing import job fails with; `null` lets it succeed. */
  nextJobError: string | null = null;
  private failures: { status: number; details: string[]; path?: string }[] = [];
  private counter = 0;

  reset() {
    this.farms.clear();
    this.fields.clear();
    this.requests = [];
    this.urls = [];
    this.failures = [];
    this.counter = 0;
    this.accounts = [{ user: TEST_USER, password: TEST_PASSWORD }];
    this.tokens = new Map([[TEST_TOKEN, TEST_USER.id]]);
    this.refreshCookie = null;
    this.setupRequired = false;
    this.setupToken = '';
    this.publicRegistrationEnabled = true;
    this.catalogPlants = structuredClone(CATALOG_PLANTS);
    this.catalogVersion = 'v1';
    this.dataSources = structuredClone(DATA_SOURCES);
    this.datasets = [];
    this.importJobs = [];
    this.uploads = [];
    this.holdImportJobs = false;
    this.nextJobError = null;
    const now = new Date().toISOString();
    for (const farm of INITIAL_FARMS) {
      this.farms.set(
        farm.id,
        withBoundaryMetrics({
          id: farm.id,
          ...toApiFarm(farm),
          boundary: null,
          createdAt: farm.createdAt,
          updatedAt: now,
        }),
      );
    }
    for (const field of INITIAL_FIELDS) {
      if (!field.geometry) continue;
      this.fields.set(
        field.id,
        this.fieldResource(field.farmId, field.id, toApiFieldInput({ ...field, geometry: field.geometry })),
      );
    }
  }

  /**
   * The next request (or the next one whose path ends with `path`) answers with this status and
   * optional validation detail codes.
   */
  failNext(status: number, details: string[] = [], path?: string) {
    this.failures.push({ status, details, path });
  }

  /** Invalidates all access tokens, as if they had expired. */
  expireTokens() {
    this.tokens.clear();
  }

  private revokeSessions(userId: string) {
    for (const [token, owner] of this.tokens) if (owner === userId) this.tokens.delete(token);
    if (this.refreshCookie === userId) this.refreshCookie = null;
  }

  writes() {
    return this.requests.filter((r) => r.method !== 'GET');
  }

  fieldsOf(farmId: string) {
    return [...this.fields.values()].filter((f) => f.farmId === farmId);
  }

  private issue(account: Account) {
    this.counter += 1;
    const token = `token-${this.counter}`;
    this.tokens.set(token, account.user.id);
    if (account.user.accountType === 'user') this.refreshCookie = account.user.id;
    return {
      accessToken: token,
      tokenType: 'bearer',
      expiresIn: 3600,
      user: { ...account.user, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' },
    };
  }

  private fieldResource(farmId: string, id: string, data: Json): Json {
    const now = new Date().toISOString();
    const previous = this.fields.get(id);
    return {
      excludedZones: null,
      soilType: null,
      soilPh: null,
      cropType: null,
      irrigation: 'none',
      autoSpacing: false,
      treelineOptions: null,
      ...previous,
      ...data,
      id,
      farmId,
      areaM2: polygonAreaM2(((data.geometry ?? previous?.geometry) as Polygon) ?? null),
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
    };
  }

  private invalidField(data: Json | undefined, partial: boolean) {
    if (!data || Object.keys(data).some((k) => !FIELD_KEYS.has(k))) return true;
    if (!partial && (!data.name || !data.geometry)) return true;
    return data.soilType === '' || (partial && Object.keys(data).length === 0);
  }

  /** Admin endpoints of the catalog import flow; `null` for every other path. */
  private catalogAdmin(path: string, method: string, body: Json | undefined, url: URL, init: RequestInit) {
    const adminPaths = /^\/api\/v1\/catalog\/(data-sources|uploads|datasets|imports)(\/|$)/;
    if (!adminPaths.test(path)) return null;
    const token = new Headers(init.headers).get('Authorization')?.replace(/^Bearer /, '');
    const account = this.accounts.find((a) => a.user.id === (token ? this.tokens.get(token) : undefined));
    if (!account) return error(401);
    if (account.user.role !== 'admin') return error(403);

    if (path === '/api/v1/catalog/data-sources' && method === 'GET') {
      return json(200, {
        data: this.dataSources.map((source) => {
          const own = this.datasets.filter((d) => d.source === source.code);
          const latest = own.at(-1);
          return {
            source,
            datasetCount: own.length,
            latestDatasetId: latest?.id ?? '',
            latestDatasetStatus: latest?.status ?? '',
            latestRegisteredAt: latest?.registeredAt ?? '',
          };
        }),
        adapters: [
          { name: 'treeline', roles: ['records'], fileFormat: 'csv' },
          { name: 'trefle', roles: ['summary', 'detail'], fileFormat: 'json' },
        ],
      });
    }
    if (path === '/api/v1/catalog/uploads' && method === 'PUT') {
      const role = url.searchParams.get('role') ?? '';
      const file = init.body as Blob;
      this.uploads.push({
        role,
        fileName: url.searchParams.get('fileName') ?? '',
        sizeBytes: file.size,
        contentType: new Headers(init.headers).get('Content-Type') ?? '',
      });
      const uploadId = `upload-${this.uploads.length}`;
      return json(201, {
        uploadId,
        adapter: url.searchParams.get('adapter'),
        role,
        path: `uploads/${uploadId}/${role}.json`,
        sha256: 'a'.repeat(64),
        sizeBytes: file.size,
        fileName: url.searchParams.get('fileName'),
      });
    }
    if (path === '/api/v1/catalog/datasets' && method === 'POST') {
      if (this.datasets.some((d) => d.source === body?.source && d.versionLabel === body?.versionLabel)) {
        return error(409, ['dataset_exists']);
      }
      const dataset = {
        ...body,
        id: `dataset-${this.datasets.length + 1}`,
        status: 'registered',
        registeredAt: '2026-12-17T10:00:00Z',
      };
      this.datasets.push(dataset);
      return json(201, dataset);
    }
    if (path === '/api/v1/catalog/datasets' && method === 'GET') {
      return json(200, { data: this.datasets, pagination: { pageSize: 200, nextPageToken: '', hasMore: false } });
    }
    const start = /^\/api\/v1\/catalog\/datasets\/([^/]+)\/imports$/.exec(path);
    if (start && method === 'POST') {
      const dataset = this.datasets.find((d) => d.id === start[1]);
      if (!dataset) return error(404);
      if (this.importJobs.some((j) => j.datasetId === dataset.id && ['queued', 'running'].includes(String(j.status)))) {
        return error(409, ['active_job_exists']);
      }
      const job = {
        id: `job-${this.importJobs.length + 1}`,
        kind: body?.reprocess ? 'reprocess' : 'import',
        datasetId: dataset.id,
        status: 'queued',
        stage: '',
        progress: { recordsRead: 0, recordsWritten: 0, recordsUnchanged: 0, recordsFailed: 0, recordsTotal: 0 },
        cancelRequested: false,
        errorCode: '',
        errorMessage: '',
        createdAt: `2026-12-17T10:0${this.importJobs.length}:00Z`,
        finishedAt: '',
        catalogVersion: '',
        options: { skip_publish: body?.skipPublish ? 'true' : 'false' },
      };
      this.importJobs.push(job);
      return json(202, job);
    }
    if (path === '/api/v1/catalog/imports' && method === 'GET') {
      const newest = [...this.importJobs].reverse();
      const offset = Number(url.searchParams.get('pageToken') || 0);
      const size = Number(url.searchParams.get('pageSize') || 50);
      const items = newest.slice(offset, offset + size);
      const hasMore = offset + size < newest.length;
      return json(200, {
        data: items,
        pagination: { pageSize: size, nextPageToken: hasMore ? String(offset + size) : '', hasMore },
      });
    }
    const jobPath = /^\/api\/v1\/catalog\/imports\/([^/]+)(\/cancel)?$/.exec(path);
    const job = jobPath ? this.importJobs.find((j) => j.id === jobPath[1]) : undefined;
    if (jobPath && !job) return error(404);
    if (job && jobPath?.[2] && method === 'POST') {
      if (!['queued', 'running'].includes(String(job.status))) return error(409, ['job_finished']);
      Object.assign(job, { cancelRequested: true });
      return json(200, job);
    }
    if (job && method === 'GET') {
      this.advanceJob(job);
      return json(200, job);
    }
    return error(404);
  }

  /** Simulated worker: a job finishes on its first status poll unless jobs are held. */
  private advanceJob(job: Json) {
    if (!['queued', 'running'].includes(String(job.status))) return;
    const progress = { recordsRead: 6, recordsWritten: 6, recordsUnchanged: 0, recordsFailed: 0, recordsTotal: 6 };
    if (this.holdImportJobs) {
      Object.assign(job, { status: 'running', stage: 'normalize', progress });
      return;
    }
    const dataset = this.datasets.find((d) => d.id === job.datasetId)!;
    const dryRun = (job.options as Record<string, string>).skip_publish === 'true';
    if (job.cancelRequested) {
      Object.assign(job, { status: 'cancelled' });
    } else if (this.nextJobError) {
      Object.assign(job, { status: 'failed', errorCode: this.nextJobError, errorMessage: 'Synthetic failure.' });
      dataset.status = 'failed';
      this.nextJobError = null;
    } else {
      Object.assign(job, { status: 'succeeded', progress, catalogVersion: dryRun ? '' : 'v2' });
      dataset.status = dryRun ? 'validated' : 'imported';
    }
    Object.assign(job, { stage: '', finishedAt: '2026-12-17T10:30:00Z' });
  }

  private catalogRead(path: string, url: URL): Response {
    if (!this.catalogVersion) return error(404);
    const params = url.searchParams;
    const textOf = (plant: Json, code: string) =>
      (plant.properties as Json[]).find((p) => p.code === code && p.known)?.value as unknown;

    if (path === '/api/v1/catalog/filter-options') {
      const facet = params.get('facet') ?? 'family';
      const counts = new Map<string, number>();
      for (const plant of this.catalogPlants) {
        const value = facet === 'family' ? plant.family : textOf(plant, facet);
        if (typeof value === 'string' && value) counts.set(value, (counts.get(value) ?? 0) + 1);
      }
      const options = [...counts.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
      return json(200, {
        data: options.map(([value, plantCount]) => ({ value, plantCount })),
        pagination: { pageSize: options.length, nextPageToken: '', hasMore: false },
        catalogVersion: this.catalogVersion,
        facet,
      });
    }

    const detail = /^\/api\/v1\/catalog\/plants\/([^/]+)$/.exec(path);
    if (detail && detail[1] !== 'search') {
      const found = this.catalogPlants.find((p) => p.id === decodeURIComponent(detail[1]));
      return found ? json(200, found) : error(404);
    }

    if (path !== '/api/v1/catalog/plants' && path !== '/api/v1/catalog/plants/search') return error(404);
    const searching = path.endsWith('/search');
    const q = (params.get('q') ?? '').toLowerCase();
    if (searching && q.length < 2) return error(422);
    const families = params.getAll('family');
    const values = params.getAll('value').map((spec) => {
      const [code, options] = [spec.slice(0, spec.indexOf(':')), spec.slice(spec.indexOf(':') + 1)];
      return { code, options: options.split('|') };
    });
    let plants = this.catalogPlants.filter(
      (p) =>
        (!families.length || families.includes(p.family as string)) &&
        values.every(({ code, options }) => options.includes(textOf(p, code) as string)) &&
        (!searching ||
          [p.scientificName, p.commonName, ...(p.names as Json[]).map((n) => n.name)].some((n) =>
            String(n).toLowerCase().includes(q),
          )),
    );
    plants = [...plants].sort((a, b) => String(a.scientificName).localeCompare(String(b.scientificName)));
    if (params.get('orderBy') === '-scientific_name') plants.reverse();

    const binding = new URLSearchParams(params);
    binding.delete('pageToken');
    binding.delete('includeTotal');
    binding.delete('version');
    const bound = `${path}?${binding.toString()}@${this.catalogVersion}`;
    let offset = 0;
    const pageToken = params.get('pageToken');
    if (pageToken) {
      const decoded = JSON.parse(atob(pageToken)) as { offset: number; bound: string };
      if (decoded.bound !== bound || params.get('version') !== this.catalogVersion) {
        return error(400, ['invalid_page_token']);
      }
      offset = decoded.offset;
    }
    const pageSize = Math.min(Number(params.get('pageSize')) || 50, 200);
    const items = plants.slice(offset, offset + pageSize);
    const hasMore = offset + pageSize < plants.length;
    return json(200, {
      data: searching ? items.map((p) => ({ ...p, score: 50, matchType: 'prefix' })) : items,
      pagination: {
        pageSize,
        nextPageToken: hasMore ? btoa(JSON.stringify({ offset: offset + pageSize, bound })) : '',
        hasMore,
        ...(params.get('includeTotal') === 'true' ? { totalCount: plants.length } : {}),
      },
      catalogVersion: this.catalogVersion,
    });
  }

  fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input.toString(), 'http://localhost');
    const method = (init.method ?? 'GET').toUpperCase();
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as Json) : undefined;
    const path = url.pathname;
    this.requests.push({ method, path, body });
    this.urls.push(`${path}${url.search}`);

    const index = this.failures.findIndex((f) => !f.path || path.endsWith(f.path));
    if (index >= 0) {
      const [failure] = this.failures.splice(index, 1);
      return error(failure.status, failure.details);
    }

    if (path === '/api/v1/auth/login' && method === 'POST') {
      const match = this.accounts.find((a) => a.user.email === body?.email && a.password === body?.password);
      return match ? json(200, this.issue(match)) : error(401);
    }
    if (path === '/api/v1/setup' && method === 'GET') {
      return json(200, {
        setupRequired: this.setupRequired,
        setupTokenRequired: this.setupRequired && Boolean(this.setupToken),
        // Like Identity: registration counts as closed until setup is complete.
        publicRegistrationEnabled: this.publicRegistrationEnabled && !this.setupRequired,
      });
    }
    if (path === '/api/v1/setup' && method === 'POST') {
      if (this.setupToken && body?.setupToken !== this.setupToken) return error(403, ['invalid_setup_token']);
      if (String(body?.password ?? '').length < 12 || !String(body?.email ?? '').includes('@') || !body?.displayName) {
        return error(422);
      }
      if (!this.setupRequired) return error(409, ['setup_completed']);
      if (this.accounts.some((a) => a.user.email === body.email)) return error(409);
      const admin: Account = {
        user: {
          id: `user-${this.accounts.length + 1}`,
          email: String(body.email),
          displayName: String(body.displayName),
          accountType: 'user',
        },
        password: String(body.password),
      };
      this.accounts.push(admin);
      this.setupRequired = false;
      this.publicRegistrationEnabled = body.publicRegistrationEnabled !== false;
      return json(201, this.issue(admin));
    }
    if (path === '/api/v1/auth/register' && method === 'POST') {
      if (this.setupRequired) return error(409, ['setup_required']);
      if (!this.publicRegistrationEnabled) return error(403, ['registration_disabled']);
      const email = String(body?.email ?? '');
      if (String(body?.password ?? '').length < 12 || !email.includes('@') || !body?.displayName) return error(422);
      if (this.accounts.some((a) => a.user.email === email)) return error(409);
      const created: Account = {
        user: {
          id: `user-${this.accounts.length + 1}`,
          email,
          displayName: String(body.displayName),
          accountType: 'user',
        },
        password: String(body.password),
      };
      this.accounts.push(created);
      return json(201, this.issue(created));
    }
    if (path === '/api/v1/auth/guest' && method === 'POST') {
      const guest: Account = {
        user: { id: `guest-${this.accounts.length + 1}`, email: '', displayName: 'Guest', accountType: 'guest' },
        password: '',
      };
      this.accounts.push(guest);
      // Like the gateway: a guest session never keeps another account's refresh cookie.
      this.refreshCookie = null;
      return json(200, this.issue(guest));
    }
    if (path === '/api/v1/auth/refresh' && method === 'POST') {
      const account = this.accounts.find((a) => a.user.id === this.refreshCookie);
      return account ? json(200, this.issue(account)) : error(401);
    }
    if (path === '/api/v1/auth/logout' && method === 'POST') {
      this.refreshCookie = null;
      return new Response(null, { status: 204 });
    }

    const admin = this.catalogAdmin(path, method, body, url, init);
    if (admin) return admin;

    if (path.startsWith('/api/v1/catalog/')) {
      const bearer = new Headers(init.headers).get('Authorization')?.replace(/^Bearer /, '');
      if (bearer && !this.tokens.has(bearer)) return error(401);
      if (method === 'GET') return this.catalogRead(path, url);
    }

    const token = new Headers(init.headers).get('Authorization')?.replace(/^Bearer /, '');
    const userId = token ? this.tokens.get(token) : undefined;
    const account = this.accounts.find((a) => a.user.id === userId);
    if (!account) return error(401);
    if (account.user.accountType === 'guest' && /^\/api\/v1\/(farms|fields)/.test(path)) return error(403);

    if (path === '/api/v1/modules' && method === 'GET') {
      const guest = account.user.accountType === 'guest';
      return json(200, {
        modules: ['analysis', 'catalog', 'farms', 'media', 'planning'].map((id) => {
          const availableToGuest = id === 'catalog' || id === 'planning';
          return { id, enabled: true, availableToGuest, accessible: !guest || availableToGuest };
        }),
      });
    }
    if (path === '/api/v1/users/me') {
      if (account.user.accountType === 'guest' && method !== 'GET') return error(403);
      if (method === 'GET') return json(200, account.user);
      if (method === 'PATCH') {
        const displayName = typeof body?.displayName === 'string' ? body.displayName.trim() : '';
        if (!displayName || Object.keys(body!).length !== 1) return error(422);
        account.user = { ...account.user, displayName };
        return json(200, { ...account.user, createdAt: '2026-01-01T00:00:00Z', updatedAt: new Date().toISOString() });
      }
      if (method === 'DELETE') {
        // Like the identity service: farms are not removed together with the account.
        this.accounts = this.accounts.filter((a) => a !== account);
        this.revokeSessions(account.user.id);
        return new Response(null, { status: 204 });
      }
    }
    if (path === '/api/v1/users/me/password' && method === 'POST') {
      if (body?.currentPassword !== account.password) return error(401);
      if (String(body?.newPassword ?? '').length < 12) return error(422);
      account.password = String(body.newPassword);
      // Like the identity service: every access token and refresh session of the user is revoked.
      this.revokeSessions(account.user.id);
      return new Response(null, { status: 204 });
    }

    if (path === '/api/v1/farms') {
      if (method === 'GET') return json(200, page([...this.farms.values()], url));
      if (method === 'POST') {
        if (!body?.name || Object.keys(body).some((k) => !FARM_KEYS.has(k))) return error(422);
        const now = new Date().toISOString();
        const farm = {
          location: '',
          climateZone: '',
          boundary: null,
          notes: '',
          contact: null,
          ...body,
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
        };
        const created = withBoundaryMetrics(farm);
        this.farms.set(farm.id, created);
        return json(201, created);
      }
    }

    const farmMatch = /^\/api\/v1\/farms\/([^/:]+)$/.exec(path);
    if (farmMatch) {
      const id = decodeURIComponent(farmMatch[1]);
      const existing = this.farms.get(id);
      if (!existing) return error(404);
      if (method === 'GET') return json(200, existing);
      if (method === 'PATCH') {
        if (!body || Object.keys(body).some((k) => !FARM_KEYS.has(k))) return error(422);
        const merged = withBoundaryMetrics({ ...existing, ...body, updatedAt: new Date().toISOString() });
        this.farms.set(id, merged);
        return json(200, merged);
      }
      if (method === 'DELETE') {
        this.farms.delete(id);
        for (const field of this.fieldsOf(id)) this.fields.delete(String(field.id));
        return new Response(null, { status: 204 });
      }
    }

    const fieldsMatch = /^\/api\/v1\/farms\/([^/:]+)\/fields(:bulk)?$/.exec(path);
    if (fieldsMatch) {
      const farmId = decodeURIComponent(fieldsMatch[1]);
      if (!this.farms.has(farmId)) return error(404);
      if (method === 'GET' && !fieldsMatch[2]) return json(200, page(this.fieldsOf(farmId), url));
      if (method === 'POST' && !fieldsMatch[2]) {
        if (this.invalidField(body, false)) return error(422);
        const field = this.fieldResource(farmId, crypto.randomUUID(), body!);
        this.fields.set(String(field.id), field);
        return json(201, field);
      }
      if (method === 'POST') {
        const items = body?.items as Json[] | undefined;
        if (!items?.length || items.some((item) => this.invalidField(item, false))) return error(422);
        const created = items.map((item) => this.fieldResource(farmId, crypto.randomUUID(), item));
        for (const field of created) this.fields.set(String(field.id), field);
        return json(201, { items: created });
      }
    }

    const fieldMatch = /^\/api\/v1\/fields\/([^/]+)$/.exec(path);
    if (fieldMatch) {
      const id = decodeURIComponent(fieldMatch[1]);
      const existing = this.fields.get(id);
      if (!existing) return error(404);
      if (method === 'GET') return json(200, existing);
      if (method === 'PATCH') {
        if (this.invalidField(body, true)) return error(422);
        const field = this.fieldResource(String(existing.farmId), id, body!);
        this.fields.set(id, field);
        return json(200, field);
      }
      if (method === 'DELETE') {
        this.fields.delete(id);
        return new Response(null, { status: 204 });
      }
    }

    return error(404);
  };
}

/** Approximates the server's WGS84 metrics: planar area helper and a haversine perimeter. */
function withBoundaryMetrics(farm: Json): Json {
  const boundary = farm.boundary as Polygon | null;
  if (!boundary) return { ...farm, boundaryAreaM2: null, boundaryPerimeterM: null };
  const ring = boundary.coordinates[0];
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  let perimeter = 0;
  for (let i = 1; i < ring.length; i += 1) {
    const [lng1, lat1] = ring[i - 1];
    const [lng2, lat2] = ring[i];
    const a =
      Math.sin(toRad(lat2 - lat1) / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lng2 - lng1) / 2) ** 2;
    perimeter += 2 * 6_371_008.8 * Math.asin(Math.sqrt(a));
  }
  return { ...farm, boundaryAreaM2: polygonAreaM2(boundary), boundaryPerimeterM: perimeter };
}

function page(items: Json[], url: URL) {
  const pageNumber = Number(url.searchParams.get('page') ?? 1);
  const pageSize = Number(url.searchParams.get('pageSize') ?? 20);
  if (pageSize > 100) throw new Error('pageSize above the gateway limit');
  return {
    items: items.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
    total: items.length,
    page: pageNumber,
    pageSize,
  };
}

function json(status: number, payload: unknown) {
  return new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } });
}

function error(status: number, details: string[] = []) {
  return json(status, {
    error: {
      code: `http_${status}`,
      message: 'Request failed.',
      details: details.map((code) => ({ path: 'body', code, message: 'Invalid value.' })),
    },
  });
}

const DATA_SOURCES: Json[] = [
  {
    code: 'official',
    name: 'FarmPlan curated catalog data',
    kind: 'official',
    priority: 100,
    license: '',
    licenseUrl: '',
    attribution: 'FarmPlan catalog administrators',
    homepageUrl: '',
    redistributionAllowed: true,
  },
  {
    code: 'trefle',
    name: 'Trefle plant dataset export',
    kind: 'external_dataset',
    priority: 50,
    license: '',
    licenseUrl: '',
    attribution: 'Trefle (trefle.io) and its upstream sources',
    homepageUrl: 'https://trefle.io',
    redistributionAllowed: false,
  },
  {
    code: 'user',
    name: 'Private and unverified user data',
    kind: 'user',
    priority: 10,
    license: '',
    licenseUrl: '',
    attribution: '',
    homepageUrl: '',
    redistributionAllowed: false,
  },
];

export const gateway = new FakeGateway();

/**
 * Minimal XMLHttpRequest stand-in for `apiUpload`: routes the request through the fake gateway and
 * reports the whole body as uploaded before answering.
 */
export class FakeXMLHttpRequest {
  static instances: FakeXMLHttpRequest[] = [];
  upload: { onprogress: ((event: { loaded: number; total: number; lengthComputable: boolean }) => void) | null } = {
    onprogress: null,
  };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  timeout = 0;
  withCredentials = false;
  status = 0;
  responseText = '';
  method = '';
  url = '';
  headers: Record<string, string> = {};
  private aborted = false;

  constructor() {
    FakeXMLHttpRequest.instances.push(this);
  }

  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }

  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }

  send(body: Blob) {
    void (async () => {
      await Promise.resolve();
      if (this.aborted) return;
      this.upload.onprogress?.({ loaded: body.size, total: body.size, lengthComputable: true });
      const response = await gateway.fetch(this.url, { method: this.method, headers: this.headers, body });
      if (this.aborted) return;
      this.status = response.status;
      this.responseText = await response.text();
      this.onload?.();
    })();
  }

  abort() {
    this.aborted = true;
    this.onabort?.();
  }
}

export function installFakeGateway() {
  gateway.reset();
  FakeXMLHttpRequest.instances = [];
  vi.stubGlobal('fetch', gateway.fetch);
  vi.stubGlobal('XMLHttpRequest', FakeXMLHttpRequest);
}
