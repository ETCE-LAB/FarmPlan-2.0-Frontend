import { test as base, expect, type Page } from '@playwright/test';

/** Map tiles come from third-party servers; tests run offline and do not need them. */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route(/tile\.openstreetmap\.org|arcgisonline\.com|opentopomap\.org/, (route) => route.abort());
    // A local gateway may or may not be running and set up; the app is set up unless a test says otherwise.
    await page.route('**/api/v1/setup', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: { setupRequired: false, setupTokenRequired: false, publicRegistrationEnabled: true } })
        : route.fallback(),
    );
    await page.route('**/api/v1/catalog/**', (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/filter-options')) {
        return route.fulfill({
          json: { data: [], pagination: { pageSize: 0, nextPageToken: '', hasMore: false }, catalogVersion: 'v1' },
        });
      }
      if (url.pathname.endsWith(`/plants/${E2E_PLANT.id}`)) return route.fulfill({ json: E2E_PLANT });
      if (/\/plants(\/search)?$/.test(url.pathname)) {
        return route.fulfill({
          json: {
            data: [E2E_PLANT],
            pagination: { pageSize: 24, nextPageToken: '', hasMore: false, totalCount: 1 },
            catalogVersion: 'v1',
          },
        });
      }
      return route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'x', details: [] } } });
    });
    await use(page);
  },
});

export const E2E_PLANT = {
  id: 'pl-apple',
  scientificName: 'Malus domestica',
  commonName: 'Apple',
  family: 'Rosaceae',
  genus: 'Malus',
  origin: 'imported',
  visibility: 'public',
  catalogVersion: 'v1',
  sources: ['treeline'],
  properties: [
    { code: 'stratum', category: 'syntropic', known: true, value: 'High', unit: '', source: 'treeline' },
    { code: 'max_height_cm', category: 'growth', known: true, value: 800, unit: 'cm', source: 'treeline' },
  ],
  names: [{ name: 'Apfel', kind: 'common', language: 'de', source: 'treeline' }],
};

export { expect };

/** Seeds preferences before the app boots (the store merges them with the demo data). */
export async function seedPreferences(page: Page, preferences: Record<string, unknown>) {
  await page.addInitScript((state) => {
    localStorage.setItem('farmplan-storage', JSON.stringify({ state, version: 1 }));
  }, preferences);
}

/** Clicks points on the map given as fractions of its size. */
export async function clickMap(page: Page, points: [number, number][]) {
  const map = page.getByRole('region', { name: 'Karte der Schläge' });
  const box = (await map.boundingBox())!;
  for (const [fx, fy] of points) {
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  }
}
