import { describe, expect, it } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { expectNoAxeViolations, renderWithRouter } from '@farm/test/utils';
import { gateway } from '@farm/test/fakeGateway';
import { signInAsAdmin } from '@farm/test/catalogAdmin';
import CatalogSourcesPage from './CatalogSourcesPage';

const renderSources = () => renderWithRouter(<CatalogSourcesPage />, { route: '/catalog/sources' });
const row = (name: string) => screen.getByRole('heading', { name }).closest('li')!;

describe('CatalogSourcesPage', () => {
  it('lists the sources with dataset and licence state', async () => {
    signInAsAdmin();
    gateway.datasets.push({ id: 'd1', source: 'trefle', status: 'imported', registeredAt: '2026-12-17T10:00:00Z' });
    const { container } = renderSources();
    expect(await screen.findByRole('heading', { name: 'Trefle plant dataset export' })).toBeVisible();

    const trefle = within(row('Trefle plant dataset export'));
    expect(trefle.getByText(/Externer Datensatz · 1 Datensatz · Zuletzt registriert/)).toBeVisible();
    expect(trefle.getByText('Importiert')).toBeVisible();
    expect(trefle.getByText('Weitergabe nicht freigegeben')).toBeVisible();
    expect(trefle.getByRole('link', { name: 'Importieren: Trefle plant dataset export' })).toHaveAttribute(
      'href',
      '/catalog/import?source=trefle',
    );

    const official = within(row('FarmPlan curated catalog data'));
    expect(official.getByText('Nicht eingerichtet')).toBeVisible();
    expect(official.getByText('Weitergabe freigegeben')).toBeVisible();
    // User data arrives through contributions, so it has no file import.
    expect(within(row('Private and unverified user data')).queryByRole('link')).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('starts a new import from the header', async () => {
    signInAsAdmin();
    renderSources();
    fireEvent.click(await screen.findByRole('link', { name: 'Neuer Import' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/catalog/import');
  });

  it('shows a forbidden response from the gateway', async () => {
    signInAsAdmin();
    gateway.failNext(403, [], '/catalog/data-sources');
    renderSources();
    expect(await screen.findByRole('alert')).toHaveTextContent('Dafür fehlt die Berechtigung.');
  });
});
