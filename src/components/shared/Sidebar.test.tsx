import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithRouter } from '@farm/test/utils';
import { signInAsAdmin } from '@farm/test/catalogAdmin';
import App from '@farm/App';

const mainNav = () => within(screen.getByRole('navigation', { name: 'Hauptnavigation' }));

describe('Sidebar catalog editor entries', () => {
  it('are hidden from regular users', async () => {
    renderWithRouter(<App />, { route: '/' });
    await screen.findByRole('heading', { level: 1, name: 'Projekt-Übersicht' });
    expect(mainNav().queryByRole('link', { name: 'Datenquellen' })).toBeNull();
    expect(mainNav().queryByRole('link', { name: 'Importverlauf' })).toBeNull();
  });

  it('are shown to administrators and lead to the editor pages', async () => {
    signInAsAdmin();
    renderWithRouter(<App />, { route: '/catalog/imports' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Importverlauf' })).toBeVisible();
    expect(mainNav().getByRole('link', { name: 'Datenquellen' })).toHaveAttribute('href', '/catalog/sources');
    expect(mainNav().getByRole('link', { name: 'Importverlauf' })).toHaveAttribute('aria-current', 'page');
  });

  it('keep the import route closed to regular users', async () => {
    renderWithRouter(<App />, { route: '/catalog/import' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Daten importieren' })).toBeVisible();
    expect(screen.getByText('Nur Administratorinnen und Administratoren können den Katalog bearbeiten.')).toBeVisible();
  });
});
