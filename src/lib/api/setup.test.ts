import { describe, expect, it, vi } from 'vitest';
import { gateway } from '@farm/test/fakeGateway';
import { completeSetup, getSetupStatus, type SetupInput } from './setup';

const INPUT: SetupInput = {
  email: 'ada@example.org',
  password: 'correct horse battery',
  displayName: 'Ada Admin',
  publicRegistrationEnabled: false,
  setupToken: '',
};

describe('getSetupStatus', () => {
  it('reads the public setup status without a bearer token', async () => {
    gateway.setupRequired = true;
    gateway.setupToken = 'a-long-enough-setup-token';
    const fetchSpy = vi.spyOn(gateway, 'fetch');
    vi.stubGlobal('fetch', gateway.fetch);

    await expect(getSetupStatus()).resolves.toEqual({
      ok: true,
      data: { setupRequired: true, setupTokenRequired: true, publicRegistrationEnabled: false },
    });
    const [, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(new Headers(init.headers).has('Authorization')).toBe(false);
  });

  it('rejects payloads that do not match the contract', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ setupRequired: 'yes' }), { status: 200 }));
    await expect(getSetupStatus()).resolves.toMatchObject({ ok: false, error: 'invalidResponse' });
  });
});

describe('completeSetup', () => {
  it('creates the first administrator and returns a session', async () => {
    gateway.setupRequired = true;
    const result = await completeSetup(INPUT);
    expect(result).toMatchObject({ ok: true, data: { user: { email: 'ada@example.org', displayName: 'Ada Admin' } } });
    expect(gateway.requests.at(-1)).toEqual({ method: 'POST', path: '/api/v1/setup', body: INPUT });
    expect(gateway.setupRequired).toBe(false);
    expect(gateway.publicRegistrationEnabled).toBe(false);
  });

  it('forwards the backend reason codes', async () => {
    await expect(completeSetup(INPUT)).resolves.toEqual({
      ok: false,
      error: 'conflict',
      status: 409,
      details: ['setup_completed'],
    });

    gateway.setupRequired = true;
    gateway.setupToken = 'a-long-enough-setup-token';
    await expect(completeSetup({ ...INPUT, setupToken: 'wrong' })).resolves.toMatchObject({
      error: 'forbidden',
      details: ['invalid_setup_token'],
    });
  });
});
