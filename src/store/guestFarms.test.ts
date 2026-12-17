import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '@testing-library/react';
import { polygonAreaM2, rectanglePolygon } from '@farm/lib/geo';
import { gateway, TEST_TOKEN, TEST_USER } from '@farm/test/fakeGateway';
import type { Field } from '@farm/types';
import * as farmSync from './farmSync';
import { GUEST_FARMS_KEY, persistGuestFarms, readGuestFarms, writeGuestFarms } from './guestFarms';
import { useFarmStore } from './useFarmStore';
import { useSessionStore } from './useSessionStore';

const store = () => useFarmStore.getState();
const guest = { ...TEST_USER, id: 'guest-1', email: '', accountType: 'guest' as const };

const meta = { name: 'Gasthof', ownerName: '', contactEmail: '', location: 'Celle', climateZone: null, notes: '' };

const draftField = (name: string): Field => {
  const geometry = rectanglePolygon(52.9, 11.1, 50, 50);
  return {
    id: `draft-${name}`,
    farmId: '',
    name,
    geometry,
    areaM2: 0,
    soilType: null,
    soilPh: null,
    excludedZones: null,
    cropType: null,
    irrigation: 'none',
    autoSpacing: false,
    treelineOptions: null,
  };
};

const serverCalls = () => gateway.requests.filter((r) => /^\/api\/v1\/(farms|fields)/.test(r.path));

let stopPersisting: () => void;

beforeEach(async () => {
  gateway.accounts.push({ user: guest, password: '' });
  gateway.tokens.set('guest', guest.id);
  act(() => useSessionStore.getState().setSession({ token: 'guest', user: guest }));
  await act(() => farmSync.loadFarms());
  stopPersisting = persistGuestFarms();
  gateway.requests = [];
});

afterEach(() => stopPersisting());

describe('guest farms', () => {
  it('starts empty instead of loading farms from the server', () => {
    expect(store().farms).toEqual([]);
    expect(store().farmsStatus).toBe('ready');
  });

  it('creates, edits, and deletes farms and fields locally without calling the server', async () => {
    const created = await farmSync.createFarm(meta, [draftField('Nord')]);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const [field] = store().fields;
    expect(field).toMatchObject({ farmId: created.data.id, name: 'Nord' });
    expect(field.areaM2).toBeCloseTo(polygonAreaM2(field.geometry!));

    await farmSync.saveFarmMeta(created.data.id, { ...meta, name: 'Umbenannt' });
    await farmSync.updateField(field.id, { soilPh: 6.5 });
    await farmSync.addFields(created.data.id, [{ ...draftField('Süd'), id: 'field-local' }]);
    await farmSync.deleteField(field.id);
    await farmSync.saveFarmBoundary(created.data.id, rectanglePolygon(52.9, 11.1, 200, 200));

    expect(store().farms[0]).toMatchObject({ name: 'Umbenannt' });
    expect(store().farms[0].boundaryAreaM2).toBeGreaterThan(0);
    expect(store().fields.map((f) => f.name)).toEqual(['Süd']);

    await farmSync.deleteFarm(created.data.id);
    expect(store().farms).toEqual([]);
    expect(serverCalls()).toEqual([]);
  });

  it('keeps guest farms in localStorage and loads them for the next guest session', async () => {
    await farmSync.createFarm(meta, [draftField('Nord')]);
    expect(readGuestFarms().farms.map((f) => f.name)).toEqual(['Gasthof']);

    act(() => store().clearServerData());
    await act(() => farmSync.loadFarms());
    expect(store().farms.map((f) => f.name)).toEqual(['Gasthof']);
    expect(store().fields.map((f) => f.name)).toEqual(['Nord']);
    expect(store().activeFarmId).toBe(store().farms[0].id);
  });

  it('never overwrites saved data with an empty store before loading', () => {
    writeGuestFarms({ farms: [], fields: [] });
    const saved = localStorage.getItem(GUEST_FARMS_KEY);
    act(() => store().clearServerData());
    act(() => store().setFarmsLoading());
    expect(localStorage.getItem(GUEST_FARMS_KEY)).toBe(saved);
  });

  it('ignores invalid stored data', () => {
    localStorage.setItem(GUEST_FARMS_KEY, '{"app":"farmplan","version":2,"data":{"farms":"nope"}}');
    expect(readGuestFarms()).toEqual({ farms: [], fields: [] });
    localStorage.setItem(GUEST_FARMS_KEY, 'not json');
    expect(readGuestFarms()).toEqual({ farms: [], fields: [] });
  });

  it('reports when the browser refuses to store the data', async () => {
    stopPersisting();
    const onError = vi.fn();
    stopPersisting = persistGuestFarms(onError);
    const original = Storage.prototype.setItem;
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === GUEST_FARMS_KEY) throw new DOMException('full', 'QuotaExceededError');
      original.call(this, key, value);
    });
    try {
      await farmSync.createFarm(meta, []);
      expect(onError).toHaveBeenCalled();
    } finally {
      setItem.mockRestore();
    }
  });

  it('does not write account farms to the guest storage', async () => {
    act(() => useSessionStore.getState().setSession({ token: TEST_TOKEN, user: TEST_USER }));
    await act(() => farmSync.loadFarms());
    expect(store().farms.length).toBeGreaterThan(0);
    expect(readGuestFarms().farms).toEqual([]);
  });
});
