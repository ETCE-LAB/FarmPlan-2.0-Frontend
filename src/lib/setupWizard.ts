import type { ApiFailure } from '@farm/lib/api/client';
import type { SetupInput } from '@farm/lib/api/setup';

/*
 * Pure rules for the first-start setup wizard. They mirror the gateway's request validation
 * (`RegisterRequest`/`SetupRequest`) for early feedback only; Identity remains authoritative.
 */

export const SETUP_STEPS = ['welcome', 'admin', 'instance', 'review'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export interface SetupDraft extends SetupInput {
  passwordConfirm: string;
}

export const EMPTY_SETUP_DRAFT: SetupDraft = {
  setupToken: '',
  displayName: '',
  email: '',
  password: '',
  passwordConfirm: '',
  publicRegistrationEnabled: true,
};

export const SETUP_LIMITS = {
  setupTokenMax: 256,
  displayNameMax: 120,
  emailMax: 320,
  passwordMin: 12,
  passwordMax: 256,
} as const;

/** Error codes double as i18n keys under `setup.errors.<code>`. */
export type SetupFieldError =
  | 'tokenRequired'
  | 'tokenTooLong'
  | 'nameRequired'
  | 'nameTooLong'
  | 'emailInvalid'
  | 'passwordTooShort'
  | 'passwordTooLong'
  | 'passwordMismatch';

export type SetupField = 'setupToken' | 'displayName' | 'email' | 'password' | 'passwordConfirm';
export type SetupFieldErrors = Partial<Record<SetupField, SetupFieldError>>;

/** Same pattern as the gateway: something@something.something without whitespace. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The backend counts Unicode code points (Python `len`), not UTF-16 units. */
const codePoints = (value: string) => [...value].length;

export function validateSetupStep(
  step: SetupStep,
  draft: SetupDraft,
  { tokenRequired }: { tokenRequired: boolean },
): SetupFieldErrors {
  const errors: SetupFieldErrors = {};
  if (step === 'welcome' && tokenRequired) {
    if (!draft.setupToken) errors.setupToken = 'tokenRequired';
    else if (codePoints(draft.setupToken) > SETUP_LIMITS.setupTokenMax) errors.setupToken = 'tokenTooLong';
  }
  if (step === 'admin') {
    const name = draft.displayName.trim();
    if (!name) errors.displayName = 'nameRequired';
    else if (codePoints(name) > SETUP_LIMITS.displayNameMax) errors.displayName = 'nameTooLong';

    const email = draft.email.trim();
    if (!EMAIL_PATTERN.test(email) || email.length > SETUP_LIMITS.emailMax) errors.email = 'emailInvalid';

    const length = codePoints(draft.password);
    if (length < SETUP_LIMITS.passwordMin) errors.password = 'passwordTooShort';
    else if (length > SETUP_LIMITS.passwordMax) errors.password = 'passwordTooLong';
    else if (draft.password !== draft.passwordConfirm) errors.passwordConfirm = 'passwordMismatch';
  }
  return errors;
}

/** First step with invalid input, or null if the whole draft can be submitted. */
export function firstInvalidStep(draft: SetupDraft, options: { tokenRequired: boolean }): SetupStep | null {
  return SETUP_STEPS.find((step) => Object.keys(validateSetupStep(step, draft, options)).length > 0) ?? null;
}

/** Request body as the gateway expects it; the token is only sent when the instance asks for it. */
export function toSetupInput(draft: SetupDraft, { tokenRequired }: { tokenRequired: boolean }): SetupInput {
  return {
    email: draft.email.trim(),
    password: draft.password,
    displayName: draft.displayName.trim(),
    publicRegistrationEnabled: draft.publicRegistrationEnabled,
    setupToken: tokenRequired ? draft.setupToken : '',
  };
}

/**
 * How the wizard reacts to a failed `POST /v1/setup`. `message` is a key under `setup.failures`,
 * or null for the generic API error text; `step` is where the user can fix the problem.
 */
export interface SetupFailureOutcome {
  message: 'completed' | 'invalidToken' | 'tokenNotConfigured' | 'emailTaken' | 'invalidInput' | null;
  step: SetupStep;
  /** Setup already happened elsewhere: the wizard is over and the user should sign in. */
  completed: boolean;
}

export function setupFailureOutcome(failure: ApiFailure): SetupFailureOutcome {
  const details = failure.details ?? [];
  if (details.includes('setup_completed')) return { message: 'completed', step: 'review', completed: true };
  if (details.includes('invalid_setup_token')) return { message: 'invalidToken', step: 'welcome', completed: false };
  if (details.includes('setup_token_not_configured')) {
    return { message: 'tokenNotConfigured', step: 'review', completed: false };
  }
  if (failure.error === 'conflict') return { message: 'emailTaken', step: 'admin', completed: false };
  if (failure.error === 'validation') return { message: 'invalidInput', step: 'admin', completed: false };
  return { message: null, step: 'review', completed: false };
}
