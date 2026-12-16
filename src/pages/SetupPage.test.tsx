import { describe, expect, it } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import App from '@farm/App';
import { gateway } from '@farm/test/fakeGateway';
import { expectNoAxeViolations, renderWithRouter } from '@farm/test/utils';
import { useSessionStore } from '@farm/store/useSessionStore';
import { loadSetupStatus, useSetupStore } from '@farm/store/useSetupStore';
import { useUiStore } from '@farm/store/useUiStore';

const ADMIN = { name: 'Ada Admin', email: 'ada@example.org', password: 'correct horse battery staple' };
const TOKEN = 'a-long-enough-setup-token';

/** A fresh instance: no session, setup pending on the gateway and known to the app. */
async function freshInstance({ token = '' } = {}) {
  gateway.setupRequired = true;
  gateway.setupToken = token;
  act(() => useSessionStore.getState().logout());
  await act(() => loadSetupStatus());
}

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
const stepHeading = (name: string) => screen.findByRole('heading', { level: 2, name });

function fillAdmin({
  name = ADMIN.name,
  email = ADMIN.email,
  password = ADMIN.password,
  confirm = password,
}: { name?: string; email?: string; password?: string; confirm?: string } = {}) {
  fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: name } });
  fireEvent.change(screen.getByLabelText(/^E-Mail/), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(/^Passwort \*?$/), { target: { value: password } });
  fireEvent.change(screen.getByLabelText(/^Passwort wiederholen/), { target: { value: confirm } });
}

describe('setup status', () => {
  it('loads the phase from the gateway', async () => {
    await freshInstance({ token: TOKEN });
    expect(useSetupStore.getState()).toMatchObject({ phase: 'required', setupTokenRequired: true });

    gateway.setupRequired = false;
    await act(() => loadSetupStatus());
    expect(useSetupStore.getState()).toMatchObject({ phase: 'complete', setupTokenRequired: false });
  });

  it('keeps the app usable when the gateway cannot be asked', async () => {
    gateway.failNext(503, [], '/v1/setup');
    useSetupStore.setState({ phase: 'checking' });
    await act(() => loadSetupStatus());
    expect(useSetupStore.getState().phase).toBe('unknown');

    renderWithRouter(<App />, { route: '/plants' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Pflanzen-Datenbank (Syntropie)' })).toBeVisible();
  });
});

describe('SetupPage', () => {
  it('leads every route to the wizard while setup is pending', async () => {
    await freshInstance();
    renderWithRouter(<App />, { route: '/farms' });
    expect(await screen.findByRole('heading', { level: 1, name: 'FarmPlan einrichten' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/setup$/);
    // No app navigation before setup.
    expect(screen.queryByRole('navigation', { name: 'Hauptnavigation' })).not.toBeInTheDocument();
  });

  it('waits for the setup status instead of flashing the app', () => {
    useSetupStore.setState({ phase: 'checking' });
    renderWithRouter(<App />, { route: '/' });
    expect(screen.getByText('Einrichtungsstatus wird geprüft …')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });

  it('returns to the app when the instance is already set up', async () => {
    renderWithRouter(<App />, { route: '/setup' });
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/));
  });

  it('creates the first administrator in four steps and signs them in', async () => {
    await freshInstance();
    const { container } = renderWithRouter(<App />, { route: '/setup' });

    await stepHeading('Willkommen bei FarmPlan');
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Willkommen');
    expect(screen.queryByLabelText(/Setup-Token/)).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
    next();

    expect(await stepHeading('Administrator anlegen')).toHaveFocus();
    fillAdmin();
    await expectNoAxeViolations(container);
    next();

    await stepHeading('Instanz konfigurieren');
    const registration = screen.getByRole('checkbox', { name: 'Öffentliche Registrierung erlauben' });
    expect(registration).toBeChecked();
    fireEvent.click(registration);
    next();

    await stepHeading('Angaben prüfen');
    expect(screen.getByText(ADMIN.email)).toBeInTheDocument();
    expect(screen.getByText('nicht erlaubt')).toBeInTheDocument();
    // The password is never echoed back.
    expect(screen.queryByText(ADMIN.password)).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
    fireEvent.click(screen.getByRole('button', { name: 'Einrichtung abschließen' }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/));
    expect(useSessionStore.getState().session?.user).toMatchObject({ email: ADMIN.email, displayName: ADMIN.name });
    expect(useSetupStore.getState()).toMatchObject({ phase: 'complete', publicRegistrationEnabled: false });
    expect(gateway.requests.find((r) => r.method === 'POST' && r.path === '/api/v1/setup')?.body).toEqual({
      email: ADMIN.email,
      password: ADMIN.password,
      displayName: ADMIN.name,
      publicRegistrationEnabled: false,
      setupToken: '',
    });
    expect(useUiStore.getState().toasts.at(-1)?.message).toBe(
      'FarmPlan ist eingerichtet. Du bist als Ada Admin angemeldet.',
    );
  });

  it('validates each step before moving on and focuses the first problem', async () => {
    await freshInstance();
    renderWithRouter(<App />, { route: '/setup' });
    await stepHeading('Willkommen bei FarmPlan');
    next();
    await stepHeading('Administrator anlegen');
    next();

    expect(screen.getByText('Bitte 3 Eingaben korrigieren.')).toBeInTheDocument();
    const name = screen.getByLabelText(/^Name/);
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAccessibleDescription('Bitte einen Namen eingeben.');
    await waitFor(() => expect(name).toHaveFocus());

    fillAdmin({ confirm: 'something else entirely' });
    next();
    expect(screen.getByLabelText(/^Passwort wiederholen/)).toHaveAccessibleDescription(
      'Die Passwörter stimmen nicht überein.',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Administrator anlegen' })).toBeInTheDocument();
    expect(gateway.writes()).toEqual([]);
  });

  it('can show the password while typing it', async () => {
    await freshInstance();
    renderWithRouter(<App />, { route: '/setup' });
    await stepHeading('Willkommen bei FarmPlan');
    next();
    await stepHeading('Administrator anlegen');
    const password = screen.getByLabelText(/^Passwort \*?$/);
    expect(password).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Passwort anzeigen' }));
    expect(password).toHaveAttribute('type', 'text');
  });

  it('asks for the setup token when the instance requires one and returns to it when it is wrong', async () => {
    await freshInstance({ token: TOKEN });
    renderWithRouter(<App />, { route: '/setup' });
    await stepHeading('Willkommen bei FarmPlan');

    next();
    expect(screen.getByLabelText(/Setup-Token/)).toHaveAccessibleDescription(
      expect.stringContaining('Bitte den Setup-Token eingeben.'),
    );
    fireEvent.change(screen.getByLabelText(/Setup-Token/), { target: { value: 'wrong-token' } });
    next();
    await stepHeading('Administrator anlegen');
    fillAdmin();
    next();
    await stepHeading('Instanz konfigurieren');
    next();
    await stepHeading('Angaben prüfen');
    expect(screen.getByText('angegeben')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Einrichtung abschließen' }));

    expect(await stepHeading('Willkommen bei FarmPlan')).toBeInTheDocument();
    expect(screen.getByText('Der Setup-Token ist falsch.')).toBeInTheDocument();
    expect(useSessionStore.getState().session).toBeNull();

    fireEvent.change(screen.getByLabelText(/Setup-Token/), { target: { value: TOKEN } });
    next();
    await stepHeading('Administrator anlegen');
    next();
    await stepHeading('Instanz konfigurieren');
    next();
    await stepHeading('Angaben prüfen');
    fireEvent.click(screen.getByRole('button', { name: 'Einrichtung abschließen' }));
    await waitFor(() => expect(useSessionStore.getState().session?.user.email).toBe(ADMIN.email));
  });

  it('jumps back to a step from the review', async () => {
    await freshInstance();
    renderWithRouter(<App />, { route: '/setup' });
    await stepHeading('Willkommen bei FarmPlan');
    next();
    await stepHeading('Administrator anlegen');
    fillAdmin();
    next();
    await stepHeading('Instanz konfigurieren');
    next();
    await stepHeading('Angaben prüfen');
    fireEvent.click(screen.getByRole('button', { name: 'Ändern: E-Mail' }));
    expect(await stepHeading('Administrator anlegen')).toHaveFocus();
    // Entered values survive the round trip.
    expect(screen.getByLabelText(/^E-Mail/)).toHaveValue(ADMIN.email);
  });

  it('points to the login when another browser finished setup first', async () => {
    await freshInstance();
    renderWithRouter(<App />, { route: '/setup' });
    await stepHeading('Willkommen bei FarmPlan');
    next();
    await stepHeading('Administrator anlegen');
    fillAdmin();
    next();
    await stepHeading('Instanz konfigurieren');
    next();
    await stepHeading('Angaben prüfen');

    gateway.setupRequired = false;
    fireEvent.click(screen.getByRole('button', { name: 'Einrichtung abschließen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Diese Instanz wurde inzwischen schon eingerichtet.');
    expect(useSetupStore.getState().phase).toBe('complete');
    fireEvent.click(screen.getByRole('link', { name: 'Zur Anmeldung' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Anmelden' })).toBeInTheDocument();
  });

  it('explains server failures without losing the input', async () => {
    await freshInstance();
    renderWithRouter(<App />, { route: '/setup' });
    await stepHeading('Willkommen bei FarmPlan');
    next();
    await stepHeading('Administrator anlegen');
    fillAdmin();
    next();
    await stepHeading('Instanz konfigurieren');
    next();
    await stepHeading('Angaben prüfen');

    gateway.failNext(409, ['setup_token_not_configured'], '/v1/setup');
    fireEvent.click(screen.getByRole('button', { name: 'Einrichtung abschließen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('SETUP_TOKEN');

    gateway.failNext(503, [], '/v1/setup');
    fireEvent.click(screen.getByRole('button', { name: 'Einrichtung abschließen' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Einrichtung fehlgeschlagen: Der Dienst ist gerade nicht erreichbar.',
      ),
    );
    expect(screen.getByText(ADMIN.email)).toBeInTheDocument();
    expect(useSetupStore.getState().phase).toBe('required');
  });
});
