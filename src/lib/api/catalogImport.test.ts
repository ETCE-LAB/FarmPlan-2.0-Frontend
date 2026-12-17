import { describe, expect, it } from 'vitest';
import { FakeXMLHttpRequest, gateway, TEST_USER } from '@farm/test/fakeGateway';
import { jsonFile, signInAsAdmin } from '@farm/test/catalogAdmin';
import {
  cancelImport,
  getImport,
  isDryRun,
  listDataSources,
  listImports,
  registerDataset,
  startImport,
  uploadDatasetFile,
  VERSION_LABEL_PATTERN,
} from './catalogImport';
import { useSessionStore } from '@farm/store/useSessionStore';

describe('catalog import API', () => {
  it('lists sources with dataset state and the adapters with their file roles', async () => {
    signInAsAdmin();
    const result = await listDataSources();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const trefle = result.data.sources.find((s) => s.source.code === 'trefle')!;
    expect(trefle).toMatchObject({ datasetCount: 0, latestDatasetStatus: '' });
    expect(trefle.source.redistributionAllowed).toBe(false);
    expect(result.data.adapters.find((a) => a.name === 'trefle')?.roles).toEqual(['summary', 'detail']);
  });

  it('reports missing administrator rights as forbidden', async () => {
    expect(await listDataSources()).toMatchObject({ ok: false, error: 'forbidden', status: 403 });
  });

  it('uploads the raw file with its role, name and bearer token and reports progress', async () => {
    signInAsAdmin();
    const progress: number[] = [];
    const file = jsonFile('plants.json', '[{"id":1}]');
    const result = await uploadDatasetFile('trefle', 'summary', file, {
      onProgress: (loaded, total) => progress.push(loaded / total),
    });
    expect(result).toMatchObject({ ok: true, data: { path: 'uploads/upload-1/summary.json', sizeBytes: file.size } });
    const request = FakeXMLHttpRequest.instances.at(-1)!;
    expect(request.method).toBe('PUT');
    expect(request.url).toBe('/api/v1/catalog/uploads?adapter=trefle&role=summary&fileName=plants.json');
    expect(request.headers).toMatchObject({ Authorization: 'Bearer test-token', 'Content-Type': 'application/json' });
    expect(progress).toEqual([1]);
    expect(gateway.uploads).toEqual([
      { role: 'summary', fileName: 'plants.json', sizeBytes: file.size, contentType: 'application/json' },
    ]);
  });

  it('renews an expired session once and retries the upload', async () => {
    signInAsAdmin();
    gateway.expireTokens();
    gateway.refreshCookie = TEST_USER.id;
    const result = await uploadDatasetFile('trefle', 'detail', jsonFile('plant_details.json'));
    expect(result.ok).toBe(true);
    expect(FakeXMLHttpRequest.instances).toHaveLength(2);
    expect(FakeXMLHttpRequest.instances[1].headers.Authorization).not.toBe('Bearer test-token');
  });

  it('signs out when the session cannot be renewed during an upload', async () => {
    signInAsAdmin();
    gateway.expireTokens();
    const result = await uploadDatasetFile('trefle', 'detail', jsonFile('plant_details.json'));
    expect(result).toMatchObject({ ok: false, error: 'unauthenticated' });
    expect(useSessionStore.getState()).toMatchObject({ session: null, expired: true });
  });

  it('returns gateway reason codes and cancellations as values', async () => {
    signInAsAdmin();
    gateway.failNext(429, ['upload_busy'], '/catalog/uploads');
    expect(await uploadDatasetFile('trefle', 'summary', jsonFile('plants.json'))).toEqual({
      ok: false,
      error: 'rateLimited',
      status: 429,
      details: ['upload_busy'],
    });
    const controller = new AbortController();
    controller.abort();
    expect(
      await uploadDatasetFile('trefle', 'summary', jsonFile('plants.json'), { signal: controller.signal }),
    ).toEqual({ ok: false, error: 'aborted' });
    expect(gateway.uploads).toEqual([]);
  });

  it('registers uploads and starts validation as a dry run and publication as a reprocess', async () => {
    signInAsAdmin();
    const upload = await uploadDatasetFile('trefle', 'summary', jsonFile('plants.json'));
    if (!upload.ok) throw new Error('upload failed');
    const dataset = await registerDataset({
      source: 'trefle',
      adapter: 'trefle',
      name: 'Trefle',
      versionLabel: '2026-12',
      files: [upload.data],
      redistributionAllowed: false,
    });
    if (!dataset.ok) throw new Error('registration failed');
    expect(gateway.requests.at(-1)!.body).toEqual({
      source: 'trefle',
      adapter: 'trefle',
      name: 'Trefle',
      versionLabel: '2026-12',
      files: [{ role: 'summary', path: upload.data.path, sha256: 'a'.repeat(64), sizeBytes: upload.data.sizeBytes }],
      attribution: '',
      redistributionAllowed: false,
    });

    const validation = await startImport(dataset.data.id, 'validate');
    expect(gateway.requests.at(-1)!.body).toEqual({ skipPublish: true });
    if (!validation.ok) throw new Error('start failed');
    expect(isDryRun(validation.data)).toBe(true);
    expect(await getImport(validation.data.id)).toMatchObject({ ok: true, data: { status: 'succeeded' } });

    const publication = await startImport(dataset.data.id, 'publish');
    expect(gateway.requests.at(-1)!.body).toEqual({ reprocess: true });
    expect(publication.ok && isDryRun(publication.data)).toBe(false);
    expect(await cancelImport(validation.data.id)).toMatchObject({ ok: false, details: ['job_finished'] });

    const history = await listImports();
    expect(history.ok && history.data.jobs.map((j) => j.kind)).toEqual(['reprocess', 'import']);
  });

  it('accepts only version labels the backend accepts', () => {
    expect(VERSION_LABEL_PATTERN.test('2026-12_v1.0')).toBe(true);
    for (const bad of ['', '-2026', '2026 12', 'a/b', 'x'.repeat(65)])
      expect(VERSION_LABEL_PATTERN.test(bad)).toBe(false);
  });
});
