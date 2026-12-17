import { describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expectNoAxeViolations, renderWithRouter } from '@farm/test/utils';
import { gateway } from '@farm/test/fakeGateway';
import { signInAsAdmin } from '@farm/test/catalogAdmin';
import CatalogImportsPage from './CatalogImportsPage';

function addJob(id: string, overrides: Record<string, unknown> = {}) {
  gateway.importJobs.push({
    id,
    kind: 'import',
    datasetId: 'dataset-1',
    status: 'succeeded',
    stage: '',
    createdAt: '2026-12-17T10:00:00Z',
    catalogVersion: '',
    options: { skip_publish: 'true' },
    ...overrides,
  });
}

const renderHistory = () => renderWithRouter(<CatalogImportsPage />, { route: '/catalog/imports' });

describe('CatalogImportsPage', () => {
  it('lists jobs newest first with dataset, kind and status', async () => {
    signInAsAdmin();
    gateway.datasets.push({
      id: 'dataset-1',
      source: 'trefle',
      adapter: 'trefle',
      name: 'Trefle',
      versionLabel: '2026-12',
    });
    addJob('job-1');
    addJob('job-2', { kind: 'reprocess', options: { skip_publish: 'false' }, catalogVersion: 'v3' });
    addJob('job-3', { status: 'failed', datasetId: 'gone' });
    const { container } = renderHistory();

    // Dataset names arrive with a separate request.
    await screen.findAllByRole('heading', { name: 'Trefle · 2026-12' });
    const items = screen.getAllByRole('listitem');
    expect(items.map((i) => within(i).getByRole('heading').textContent)).toEqual([
      'Unbekannter Datensatz',
      'Trefle · 2026-12',
      'Trefle · 2026-12',
    ]);
    expect(within(items[0]).getByText('Fehlgeschlagen')).toBeVisible();
    expect(within(items[1]).getByText(/Übernahme in den Katalog · Gestartet .* · v3/)).toBeVisible();
    expect(within(items[2]).getByText(/Validierung \(Testlauf\)/)).toBeVisible();
    expect(within(items[2]).getByRole('link', { name: 'Details zu Trefle · 2026-12' })).toHaveAttribute(
      'href',
      '/catalog/import?job=job-1',
    );
    await expectNoAxeViolations(container);
  });

  it('loads further pages on request', async () => {
    signInAsAdmin();
    for (let i = 1; i <= 25; i += 1) addJob(`job-${i}`);
    renderHistory();
    expect(await screen.findAllByRole('listitem')).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: 'Weitere laden' }));
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(25));
    expect(screen.queryByRole('button', { name: 'Weitere laden' })).toBeNull();
  });

  it('shows an empty history and a load error with retry', async () => {
    signInAsAdmin();
    gateway.failNext(503, [], '/catalog/imports');
    renderHistory();
    expect(await screen.findByRole('alert')).toHaveTextContent('Der Dienst ist gerade nicht erreichbar.');
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(await screen.findByText('Noch keine Importe.')).toBeVisible();
  });
});
