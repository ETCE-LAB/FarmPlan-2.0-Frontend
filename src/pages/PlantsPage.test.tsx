import { beforeEach, describe, expect, it, vi } from 'vitest';
import L from 'leaflet';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expectNoAxeViolations, renderWithRouter } from '@farm/test/utils';
import { gateway } from '@farm/test/fakeGateway';
import { clearFacetCache } from '@farm/components/plants/useCatalogPlants';
import { polygonsCenterLatLng } from '@farm/lib/geo';
import { useFarmStore } from '@farm/store/useFarmStore';
import { useSessionStore } from '@farm/store/useSessionStore';
import PlantsPage from './PlantsPage';
import PlantDetailPage from './PlantDetailPage';
import { TopBar } from '@farm/components/shared/TopBar';

const renderWithTopBar = () =>
  renderWithRouter(
    <>
      <TopBar />
      <PlantsPage />
    </>,
    { route: '/plants' },
  );

const rowNames = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getByRole('link').textContent);

const loaded = () => waitFor(() => expect(screen.queryByText('Pflanzen werden geladen …')).not.toBeInTheDocument());

const catalogRequests = () => gateway.requests.filter((r) => r.path.startsWith('/api/v1/catalog/plants'));
const lastPlantUrl = () =>
  new URL(`http://x${gateway.urls.filter((u) => u.startsWith('/api/v1/catalog/plants')).at(-1)}`);

beforeEach(() => clearFacetCache());

describe('PlantsPage', () => {
  it('lists published plants sorted by scientific name with the total', async () => {
    const { container } = renderWithRouter(<PlantsPage />, { route: '/plants' });
    await loaded();
    // By scientific name: Corylus, Daucus, Malus, Phaseolus, Trifolium. The fixture's own German name wins.
    expect(rowNames()).toEqual(['Hazel', 'Carrot', 'Apfel', 'Common bean', 'White clover']);
    expect(screen.getByText('Zeige 1–5 von 5 Pflanzen')).toBeInTheDocument();
    expect(screen.getByText('Seite 1 von 1')).toBeInTheDocument();
    const apple = screen.getByRole('link', { name: 'Apfel' }).closest('tr')!;
    expect(within(apple).getByText('Malus domestica')).toBeInTheDocument();
    expect(within(apple).getByText('High (Oberschicht)')).toBeInTheDocument();
    expect(within(apple).getByText('5a')).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('works without an account', async () => {
    act(() => useSessionStore.getState().logout());
    renderWithRouter(<PlantsPage />, { route: '/plants' });
    await loaded();
    expect(rowNames()).toHaveLength(5);
    const request = catalogRequests().at(-1)!;
    expect(request.path).toBe('/api/v1/catalog/plants');
  });

  it('shows stratum values it does not recognize as they are', async () => {
    renderWithRouter(<PlantsPage />, { route: '/plants' });
    await loaded();
    const clover = screen.getByRole('link', { name: 'White clover' }).closest('tr')!;
    expect(within(clover).getByText('ground cover')).toBeInTheDocument();
  });

  it('filters by facets from the URL and offers their options with counts', async () => {
    renderWithRouter(<PlantsPage />, { route: '/plants?family=Fabaceae&stratum=Low' });
    await loaded();
    expect(rowNames()).toEqual(['Common bean']);
    expect(lastPlantUrl().searchParams.getAll('family')).toEqual(['Fabaceae']);
    expect(lastPlantUrl().searchParams.getAll('value')).toEqual(['stratum:Low']);
    expect(lastPlantUrl().searchParams.get('includeTotal')).toBe('true');
    const select = screen.getByLabelText('Familie');
    expect(select).toHaveValue('Fabaceae');
    await waitFor(() => expect(within(select).getByRole('option', { name: 'Fabaceae (2)' })).toBeInTheDocument());
  });

  it('sends filter changes to the server and writes them into the URL', async () => {
    renderWithRouter(<PlantsPage />, { route: '/plants' });
    await loaded();
    const habit = screen.getByLabelText('Wuchsform');
    await waitFor(() => expect(within(habit).getByRole('option', { name: 'Shrub (1)' })).toBeInTheDocument());
    fireEvent.change(habit, { target: { value: 'Shrub' } });
    expect(screen.getByTestId('location')).toHaveTextContent('/plants?habit=Shrub');
    await waitFor(() => expect(rowNames()).toEqual(['Hazel']));
    expect(lastPlantUrl().pathname).toBe('/api/v1/catalog/plants');
    expect(lastPlantUrl().searchParams.getAll('value')).toEqual(['growth_habit:Shrub']);
  });

  it('searches on the server from two characters and sorts by relevance', async () => {
    renderWithTopBar();
    await loaded();
    const search = screen.getByRole('searchbox', { name: 'Pflanzen suchen' });
    fireEvent.change(search, { target: { value: 'a' } });
    expect(screen.getByLabelText('Sortierung')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'apf' } });
    await waitFor(() => expect(rowNames()).toEqual(['Apfel']));
    expect(catalogRequests().at(-1)!.path).toBe('/api/v1/catalog/plants/search');
    expect(screen.queryByLabelText('Sortierung')).not.toBeInTheDocument();
    expect(screen.getByText('Suchergebnisse sind nach Relevanz sortiert.')).toBeInTheDocument();
  });

  it('debounces typing into a single request', async () => {
    renderWithTopBar();
    await loaded();
    const before = catalogRequests().length;
    const search = screen.getByRole('searchbox', { name: 'Pflanzen suchen' });
    for (const value of ['h', 'ha', 'haz', 'haze']) fireEvent.change(search, { target: { value } });
    await waitFor(() => expect(rowNames()).toEqual(['Hazel']));
    expect(catalogRequests().length - before).toBe(1);
  });

  it('sorts descending', async () => {
    renderWithRouter(<PlantsPage />, { route: '/plants?sort=desc' });
    await loaded();
    expect(rowNames()[0]).toBe('White clover');
    expect(lastPlantUrl().searchParams.get('orderBy')).toBe('-scientific_name');
  });

  it('pages with keyset tokens, pinning the version, and back', async () => {
    gateway.catalogPlants = Array.from({ length: 30 }, (_, i) => ({
      ...gateway.catalogPlants[1],
      id: `pl-${i}`,
      scientificName: `Species ${String(i).padStart(2, '0')}`,
      commonName: `Plant ${String(i).padStart(2, '0')}`,
    }));
    renderWithRouter(<PlantsPage />, { route: '/plants?size=12' });
    await loaded();
    expect(screen.getByText('Zeige 1–12 von 30 Pflanzen')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zurück' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    await waitFor(() => expect(screen.getByText('Seite 2 von 3')).toBeInTheDocument());
    await loaded();
    expect(rowNames()[0]).toBe('Plant 12');
    const second = lastPlantUrl();
    expect(second.searchParams.get('version')).toBe('v1');
    expect(second.searchParams.get('pageToken')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    await waitFor(() => expect(screen.getByText('Zeige 25–30 von 30 Pflanzen')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Weiter' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Zurück' }));
    await waitFor(() => expect(screen.getByText('Zeige 13–24 von 30 Pflanzen')).toBeInTheDocument());
  });

  it('starts over when a page token no longer fits the catalog', async () => {
    gateway.catalogPlants = Array.from({ length: 20 }, (_, i) => ({ ...gateway.catalogPlants[1], id: `pl-${i}` }));
    renderWithRouter(<PlantsPage />, { route: '/plants?size=12' });
    await loaded();
    gateway.catalogVersion = 'v2';
    fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Die Seitenfolge ist abgelaufen');
    fireEvent.click(screen.getByRole('button', { name: 'Von vorn beginnen' }));
    await waitFor(() => expect(screen.getByText('Zeige 1–12 von 20 Pflanzen')).toBeInTheDocument());
  });

  it('switches to the grid view', async () => {
    const { container } = renderWithRouter(<PlantsPage />, { route: '/plants' });
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Kacheln' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/plants?view=grid');
    expect(screen.getByRole('button', { name: 'Kacheln' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Apfel' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Details ansehen: Hazel' })).toHaveAttribute('href', '/plants/pl-hazel');
    await expectNoAxeViolations(container);
  });

  it('shows an empty state with a reset', async () => {
    renderWithRouter(<PlantsPage />, { route: '/plants?q=banane' });
    expect(await screen.findByRole('heading', { name: 'Keine Pflanzen gefunden' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Filter zurücksetzen' })[0]);
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/plants$/);
    await waitFor(() => expect(rowNames()).toHaveLength(5));
  });

  it('explains when no catalog is published yet', async () => {
    gateway.catalogVersion = '';
    renderWithRouter(<PlantsPage />, { route: '/plants' });
    expect(await screen.findByRole('heading', { name: 'Noch kein Katalog veröffentlicht' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Seitennavigation' })).not.toBeInTheDocument();
  });

  it('reports failures and retries', async () => {
    gateway.failNext(503, [], '/v1/catalog/plants');
    renderWithRouter(<PlantsPage />, { route: '/plants' });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pflanzen konnten nicht geladen werden: Der Dienst ist gerade nicht erreichbar.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    await waitFor(() => expect(rowNames()).toHaveLength(5));
  });

  it('explains the hardiness zones in a legend dialog', async () => {
    const { container } = renderWithRouter(<PlantsPage />, { route: '/plants?zone=7a' });
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Legende der Winterhärtezonen anzeigen' }));
    const dialog = screen.getByRole('dialog', { name: 'Winterhärtezonen (USDA)' });
    expect(within(dialog).getAllByRole('row')).toHaveLength(27); // header + 1a…13b
    const selected = within(dialog).getByRole('rowheader', { name: /7a/ }).closest('tr')!;
    expect(selected).toHaveAttribute('aria-current', 'true');
    expect(within(selected).getByText('-17,8 °C … -15 °C')).toBeInTheDocument();
    await expectNoAxeViolations(container);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Schließen' }));
    expect(dialog).not.toHaveAttribute('open');
  });

  it('shows the signed-in farms on a map coloured by their zone', async () => {
    const fitBounds = vi.spyOn(L.Map.prototype, 'fitBounds');
    renderWithRouter(<PlantsPage />, { route: '/plants' });
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Legende der Winterhärtezonen anzeigen' }));
    expect(
      await screen.findByRole('region', { name: 'Karte der eigenen Farmen nach Winterhärtezone' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Deine Farmen')).toBeInTheDocument();
    // jsdom renders no SVG markers; the map fits its view to both demo farms instead.
    await waitFor(() => expect(fitBounds).toHaveBeenCalled());
    const bounds = fitBounds.mock.calls.at(-1)![0] as L.LatLngBounds;
    for (const farmId of ['farm-1', 'farm-2']) {
      const shapes = useFarmStore
        .getState()
        .fields.filter((f) => f.farmId === farmId)
        .map((f) => f.geometry!);
      expect(bounds.contains(polygonsCenterLatLng(shapes)!)).toBe(true);
    }
    fitBounds.mockRestore();
  });

  it('leaves the map out without farms', async () => {
    useFarmStore.getState().clearServerData();
    renderWithRouter(<PlantsPage />, { route: '/plants' });
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Legende der Winterhärtezonen anzeigen' }));
    expect(screen.queryByText('Deine Farmen')).not.toBeInTheDocument();
  });
});

describe('PlantDetailPage', () => {
  const renderDetail = (id: string, state?: string) =>
    renderWithRouter(<PlantDetailPage />, { route: `/plants/${id}${state ?? ''}`, path: '/plants/:plantId' });

  it('shows the profile grouped by category, in the UI language', async () => {
    const { container } = renderDetail('pl-apple');
    expect(await screen.findByRole('heading', { level: 1, name: 'Apfel' })).toBeInTheDocument();
    expect(gateway.requests.at(-1)?.path).toBe('/api/v1/catalog/plants/pl-apple');

    const growth = screen.getByRole('region', { name: 'Wachstum' });
    expect(within(growth).getByText('Maximale Höhe')).toBeInTheDocument();
    expect(within(growth).getByText('800 cm')).toBeInTheDocument();
    expect(within(growth).getByText(/^Sep.*, Okt/)).toBeInTheDocument();
    const production = screen.getByRole('region', { name: 'Ertrag und Nutzung' });
    expect(within(production).getByText('520 kcal/kg')).toBeInTheDocument();
    expect(within(production).getByText('ja')).toBeInTheDocument();
    expect(within(production).getByText('geprüft')).toBeInTheDocument();
    expect(screen.getByText('2 weitere Eigenschaften sind unbekannt.')).toBeInTheDocument();
    expect(screen.getByText('Caucasus')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pflanzen-Inventar' })).toHaveAttribute('href', '/plants');
    await expectNoAxeViolations(container);
  });

  it('links only to web addresses', async () => {
    renderDetail('pl-apple');
    await screen.findByRole('heading', { level: 1, name: 'Apfel' });
    const references = screen.getByRole('region', { name: 'Externe Verweise' });
    const links = within(references).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://trefle.io/api/v1/species/1234');
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(references).getByText(/legacy · note x/)).toBeInTheDocument();
  });

  it('falls back to the record name when there is no name in the UI language', async () => {
    renderDetail('pl-hazel');
    expect(await screen.findByRole('heading', { level: 1, name: 'Hazel' })).toBeInTheDocument();
  });

  it('shows the not-found page for unknown plants', async () => {
    renderDetail('pl-unknown');
    expect(await screen.findByRole('heading', { level: 1, name: 'Seite nicht gefunden' })).toBeInTheDocument();
  });

  it('reports failures and retries', async () => {
    gateway.failNext(503, [], '/v1/catalog/plants/pl-hazel');
    renderDetail('pl-hazel');
    expect(await screen.findByRole('alert')).toHaveTextContent('Die Pflanze konnte nicht geladen werden');
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Hazel' })).toBeInTheDocument();
  });
});
