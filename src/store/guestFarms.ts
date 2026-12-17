import { createBackup, parseBackup } from '@farm/lib/backup';
import type { Farm, Field } from '@farm/types';
import { useFarmStore } from './useFarmStore';
import { useSessionStore } from './useSessionStore';

export const GUEST_FARMS_KEY = 'farmplan-guest-farms';

export const isGuestSession = () => useSessionStore.getState().session?.user.accountType === 'guest';

export interface GuestFarmData {
  farms: Farm[];
  fields: Field[];
}

export function readGuestFarms(): GuestFarmData {
  let text: string | null = null;
  try {
    text = localStorage.getItem(GUEST_FARMS_KEY);
  } catch {}
  if (!text) return { farms: [], fields: [] };
  const parsed = parseBackup(text);
  if (!parsed.ok) return { farms: [], fields: [] };
  return { farms: parsed.data.farms, fields: parsed.data.fields };
}

export function writeGuestFarms({ farms, fields }: GuestFarmData): boolean {
  try {
    const backup = createBackup({ farms, fields, plans: [], activeFarmId: null });
    localStorage.setItem(GUEST_FARMS_KEY, JSON.stringify(backup));
    return true;
  } catch {
    return false;
  }
}

export function persistGuestFarms(onError?: () => void): () => void {
  return useFarmStore.subscribe((state, previous) => {
    if (state.farms === previous.farms && state.fields === previous.fields) return;
    if (state.farmsStatus !== 'ready' || !isGuestSession()) return;
    if (!writeGuestFarms({ farms: state.farms, fields: state.fields })) onError?.();
  });
}
