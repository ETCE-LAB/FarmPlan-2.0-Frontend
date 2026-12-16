import { create } from 'zustand';
import { getSetupStatus } from '@farm/lib/api/setup';

/*
 * First-start setup state of the instance (`GET /v1/setup`), loaded once at startup.
 *
 * - `checking`: the answer is still pending; routes wait briefly instead of flashing the app.
 * - `required`: no administrator exists yet; every route leads to the setup wizard.
 * - `complete`: the instance is set up; `/setup` leads back to the app.
 * - `unknown`: the gateway could not be asked. The app stays usable, because Identity enforces
 *   setup on the server anyway (registration answers `409 setup_required`).
 */
export type SetupPhase = 'checking' | 'required' | 'complete' | 'unknown';

interface SetupState {
  phase: SetupPhase;
  setupTokenRequired: boolean;
  /** Whether self-registration is open; unknown counts as open so the option is not hidden by mistake. */
  publicRegistrationEnabled: boolean;
  markComplete: (publicRegistrationEnabled?: boolean) => void;
}

export const useSetupStore = create<SetupState>()((set) => ({
  phase: 'checking',
  setupTokenRequired: false,
  publicRegistrationEnabled: true,
  markComplete: (publicRegistrationEnabled) =>
    set((state) => ({
      phase: 'complete',
      setupTokenRequired: false,
      publicRegistrationEnabled: publicRegistrationEnabled ?? state.publicRegistrationEnabled,
    })),
}));

/** Asks the gateway whether first-start setup is pending; failures leave the phase `unknown`. */
export async function loadSetupStatus(signal?: AbortSignal) {
  const result = await getSetupStatus(signal);
  if (!result.ok) {
    if (result.error !== 'aborted') useSetupStore.setState({ phase: 'unknown' });
    return;
  }
  const { setupRequired, setupTokenRequired, publicRegistrationEnabled } = result.data;
  useSetupStore.setState({
    phase: setupRequired ? 'required' : 'complete',
    setupTokenRequired: setupRequired && setupTokenRequired,
    publicRegistrationEnabled,
  });
}
