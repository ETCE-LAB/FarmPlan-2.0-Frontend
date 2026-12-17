import { describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expectNoAxeViolations, renderWithRouter } from '@farm/test/utils';
import { gateway } from '@farm/test/fakeGateway';
import { jsonFile, signInAsAdmin } from '@farm/test/catalogAdmin';
import CatalogImportPage from './CatalogImportPage';

const renderImport = (route = '/catalog/import?source=trefle') =>
  renderWithRouter(<CatalogImportPage />, { route, path: '/catalog/import' });

const location = () => screen.getByTestId('location').textContent;

async function fillTrefleForm(version = '2026-12') {
  await screen.findByRole('button', { name: 'Hochladen und validieren' });
  fireEvent.change(screen.getByLabelText(/^Version/), { target: { value: version } });
  fireEvent.change(screen.getByLabelText(/Datei: Übersicht/), { target: { files: [jsonFile('plants.json')] } });
  fireEvent.change(screen.getByLabelText(/Datei: Details/), {
    target: { files: [jsonFile('plant_details.json', '[{"id": 1}]')] },
  });
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Hochladen und validieren' }));

describe('CatalogImportPage', () => {
  it('is only offered to administrators', async () => {
    renderImport();
    expect(screen.getByText('Nur Administratorinnen und Administratoren können den Katalog bearbeiten.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Hochladen und validieren' })).toBeNull();
    expect(gateway.requests.some((r) => r.path.startsWith('/api/v1/catalog/'))).toBe(false);
  });

  it('preselects the source, warns about its unverified licence and has no accessibility violations', async () => {
    signInAsAdmin();
    const { container } = renderImport();
    await screen.findByRole('button', { name: 'Hochladen und validieren' });
    expect(screen.getByLabelText(/^Datenquelle/)).toHaveValue('trefle');
    expect(screen.getByLabelText(/^Dateiformat/)).toHaveValue('trefle');
    expect(screen.getByLabelText(/^Bezeichnung/)).toHaveValue('Trefle plant dataset export');
    expect(
      screen.getByText(/Die Weitergabe der Quelle „Trefle plant dataset export“ ist nicht freigegeben/),
    ).toBeVisible();
    // User data comes from contributions, not files.
    const sources = within(screen.getByLabelText(/^Datenquelle/)).getAllByRole('option');
    expect(sources.map((o) => o.textContent)).toEqual(['FarmPlan curated catalog data', 'Trefle plant dataset export']);
    expect(
      screen.getByRole('list', { name: 'Importschritte' }).querySelector('[aria-current="step"]'),
    ).toHaveTextContent('Quelle wählen');
    await expectNoAxeViolations(container);
  });

  it('validates the form before uploading anything', async () => {
    signInAsAdmin();
    renderImport();
    await screen.findByRole('button', { name: 'Hochladen und validieren' });
    fireEvent.change(screen.getByLabelText(/^Version/), { target: { value: 'not valid' } });
    submit();
    expect(screen.getByText('Bitte eine gültige Version angeben.')).toBeVisible();
    expect(screen.getAllByText('Bitte eine Datei auswählen.')).toHaveLength(2);
    expect(gateway.uploads).toEqual([]);
    expect(gateway.datasets).toEqual([]);
  });

  it('uploads, validates as a dry run and then imports into the catalog', async () => {
    signInAsAdmin();
    renderImport();
    await fillTrefleForm();
    fireEvent.click(screen.getByLabelText(/Weitergabe dieses Datensatzes/));
    submit();

    expect(await screen.findByText(/Die Dateien sind gültig/)).toBeVisible();
    expect(gateway.uploads.map((u) => [u.role, u.fileName])).toEqual([
      ['summary', 'plants.json'],
      ['detail', 'plant_details.json'],
    ]);
    expect(gateway.datasets[0]).toMatchObject({
      source: 'trefle',
      adapter: 'trefle',
      versionLabel: '2026-12',
      redistributionAllowed: true,
      files: [
        { role: 'summary', path: 'uploads/upload-1/summary.json' },
        { role: 'detail', path: 'uploads/upload-2/detail.json' },
      ],
    });
    expect(gateway.importJobs[0]).toMatchObject({ kind: 'import', options: { skip_publish: 'true' } });
    expect(location()).toBe('/catalog/import?job=job-1');
    expect(screen.getByRole('heading', { name: 'Validierung' })).toBeVisible();
    expect(await screen.findByText('Trefle plant dataset export · 2026-12')).toBeVisible();
    expect(screen.getByText('Abgeschlossen')).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'In den Katalog übernehmen' }));
    expect(await screen.findByText('Katalogversion v2 wurde veröffentlicht.')).toBeVisible();
    expect(gateway.importJobs[1]).toMatchObject({ kind: 'reprocess', options: { skip_publish: 'false' } });
    expect(location()).toBe('/catalog/import?job=job-2');
    expect(screen.getByRole('heading', { name: 'Übernahme in den Katalog' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Zum Pflanzenkatalog' })).toHaveAttribute('href', '/plants');
    expect(screen.getByRole('list', { name: 'Importschritte' }).querySelector('[aria-current="step"]')).toBeNull();
  });

  it('explains upload and registration failures and lets the admin retry', async () => {
    signInAsAdmin();
    renderImport();
    await fillTrefleForm();
    gateway.failNext(413, ['upload_too_large'], '/catalog/uploads');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Hochladen von plants.json fehlgeschlagen: Die Datei ist größer als erlaubt.',
    );
    expect(gateway.datasets).toEqual([]);

    gateway.datasets.push({ id: 'dataset-old', source: 'trefle', versionLabel: '2026-12', status: 'imported' });
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Diese Version ist für die Quelle bereits registriert.');
    expect(gateway.importJobs).toEqual([]);
    expect(screen.getByRole('button', { name: 'Hochladen und validieren' })).toBeEnabled();
  });

  it('shows why a validation failed and offers a new import', async () => {
    signInAsAdmin();
    gateway.nextJobError = 'invalid_format';
    renderImport();
    await fillTrefleForm();
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Das Dateiformat passt nicht zur gewählten Quelle.');
    expect(screen.getByText('Fehlgeschlagen')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'In den Katalog übernehmen' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Neuen Import starten' }));
    expect(location()).toBe('/catalog/import');
    expect(await screen.findByRole('button', { name: 'Hochladen und validieren' })).toBeVisible();
  });

  it('resumes a running job from the URL and can cancel it', async () => {
    signInAsAdmin();
    gateway.holdImportJobs = true;
    gateway.datasets.push({ id: 'dataset-1', source: 'trefle', adapter: 'trefle', name: 'Trefle', versionLabel: 'v9' });
    gateway.importJobs.push({
      id: 'job-7',
      kind: 'import',
      datasetId: 'dataset-1',
      status: 'queued',
      options: { skip_publish: 'true' },
      cancelRequested: false,
    });
    renderImport('/catalog/import?job=job-7');
    expect(await screen.findByText('Läuft')).toBeVisible();
    expect(await screen.findByText('Trefle · v9')).toBeVisible();
    expect(screen.getByText(/Der Job läuft im Hintergrund/)).toBeVisible();
    expect(screen.getByText('normalize')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Job abbrechen' }));
    expect(await screen.findByRole('button', { name: 'Abbruch angefordert.' })).toBeDisabled();
    expect(gateway.importJobs[0].cancelRequested).toBe(true);
  });

  it('reports an unknown job', async () => {
    signInAsAdmin();
    renderImport('/catalog/import?job=missing');
    expect(await screen.findByRole('alert')).toHaveTextContent('Der Eintrag wurde nicht gefunden.');
  });

  it('hides the upload while the server is unavailable and retries on request', async () => {
    signInAsAdmin();
    gateway.failNext(503, [], '/catalog/data-sources');
    renderImport();
    expect(await screen.findByRole('alert')).toHaveTextContent('Der Dienst ist gerade nicht erreichbar.');
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Hochladen und validieren' })).toBeVisible());
  });
});
