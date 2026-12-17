import { act } from '@testing-library/react';
import { useSessionStore } from '@farm/store/useSessionStore';
import { gateway, TEST_TOKEN, TEST_USER } from './fakeGateway';

/** Gives the signed-in test account the admin role, on the fake gateway and in the session. */
export function signInAsAdmin() {
  const admin = { ...TEST_USER, role: 'admin' as const };
  gateway.accounts[0] = { ...gateway.accounts[0], user: admin };
  act(() => useSessionStore.setState({ session: { token: TEST_TOKEN, user: admin } }));
}

export const jsonFile = (name: string, content = '[]') => new File([content], name, { type: 'application/json' });
