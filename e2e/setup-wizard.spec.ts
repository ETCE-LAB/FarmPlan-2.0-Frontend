import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, seedPreferences, test } from './fixtures';

/** Stands in for a fresh gateway: setup pending (optionally token-protected), then logged in. */
async function mockFreshInstance(page: Page, { token = '' } = {}) {
  let done = false;
  const posted: unknown[] = [];
  await page.route('**/api/v1/setup', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        json: { setupRequired: !done, setupTokenRequired: !done && Boolean(token), publicRegistrationEnabled: done },
      });
      return;
    }
    const body = route.request().postDataJSON() as Record<string, unknown>;
    posted.push(body);
    if (token && body.setupToken !== token) {
      await route.fulfill({
        status: 403,
        json: { error: { code: 'forbidden', message: 'x', details: [{ path: '', code: 'invalid_setup_token' }] } },
      });
      return;
    }
    done = true;
    await route.fulfill({
      status: 201,
      json: {
        accessToken: 'e2e-token',
        tokenType: 'bearer',
        expiresIn: 900,
        user: { id: 'admin-1', email: body.email, displayName: body.displayName, accountType: 'user', role: 'admin' },
      },
    });
  });
  // No refresh cookie on a fresh instance.
  await page.route('**/api/v1/auth/refresh', (route) =>
    route.fulfill({ status: 401, json: { error: { code: 'unauthorized', message: 'x', details: [] } } }),
  );
  return posted;
}

for (const theme of ['light', 'dark'] as const) {
  test(`setup wizard has no accessibility violations (${theme}) @mobile`, async ({ page }) => {
    await seedPreferences(page, { theme, language: 'de' });
    await mockFreshInstance(page, { token: 'a-long-enough-setup-token' });
    await page.goto('/');
    await expect(page).toHaveURL(/\/setup$/);
    await expect(page.getByRole('heading', { level: 1, name: 'FarmPlan einrichten' })).toBeVisible();

    for (const step of ['welcome', 'admin', 'review'] as const) {
      if (step === 'admin') {
        await page.getByLabel('Setup-Token').fill('a-long-enough-setup-token');
        await page.getByRole('button', { name: 'Weiter' }).click();
        // Show the validation messages too.
        await page.getByRole('button', { name: 'Weiter' }).click();
      }
      if (step === 'review') {
        await page.getByLabel(/^Name/).fill('Ada Admin');
        await page.getByLabel(/^E-Mail/).fill('ada@example.org');
        await page.getByLabel(/^Passwort( \*)?$/).fill('correct horse battery staple');
        await page.getByLabel('Passwort wiederholen').fill('correct horse battery staple');
        await page.getByRole('button', { name: 'Weiter' }).click();
        await page.getByRole('button', { name: 'Weiter' }).click();
        await expect(page.getByRole('heading', { level: 2, name: 'Angaben prüfen' })).toBeVisible();
      }
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(
        results.violations.map((v) => `${step}: ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
      ).toEqual([]);
    }
  });
}

test('sets up a fresh instance and lands signed in on the overview @mobile', async ({ page }) => {
  const posted = await mockFreshInstance(page, { token: 'a-long-enough-setup-token' });
  await page.goto('/farms');
  await expect(page).toHaveURL(/\/setup$/);

  await page.getByLabel('Setup-Token').fill('wrong-token');
  await page.getByRole('button', { name: 'Weiter' }).click();

  await expect(page.getByRole('heading', { level: 2, name: 'Administrator anlegen' })).toBeFocused();
  await page.getByLabel(/^Name/).fill('Ada Admin');
  await page.getByLabel(/^E-Mail/).fill('ada@example.org');
  await page.getByLabel(/^Passwort( \*)?$/).fill('correct horse battery staple');
  await page.getByLabel('Passwort wiederholen').fill('correct horse battery staple');
  await page.keyboard.press('Enter');

  await page.getByRole('checkbox', { name: 'Öffentliche Registrierung erlauben' }).uncheck();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByRole('button', { name: 'Einrichtung abschließen' }).click();

  // Wrong token: back to the first step with an explanation.
  await expect(page.getByText('Der Setup-Token ist falsch.')).toBeVisible();
  await page.getByLabel('Setup-Token').fill('a-long-enough-setup-token');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByRole('button', { name: 'Einrichtung abschließen' }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('FarmPlan ist eingerichtet. Du bist als Ada Admin angemeldet.')).toBeVisible();
  expect(posted.at(-1)).toEqual({
    email: 'ada@example.org',
    password: 'correct horse battery staple',
    displayName: 'Ada Admin',
    publicRegistrationEnabled: false,
    setupToken: 'a-long-enough-setup-token',
  });
});
