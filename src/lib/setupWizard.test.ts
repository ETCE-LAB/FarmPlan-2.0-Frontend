import { describe, expect, it } from 'vitest';
import {
  EMPTY_SETUP_DRAFT,
  firstInvalidStep,
  setupFailureOutcome,
  toSetupInput,
  validateSetupStep,
  type SetupDraft,
} from './setupWizard';

const VALID: SetupDraft = {
  setupToken: 'a-long-enough-setup-token',
  displayName: '  Ada Admin ',
  email: ' ada@example.org ',
  password: 'correct horse battery',
  passwordConfirm: 'correct horse battery',
  publicRegistrationEnabled: false,
};

describe('validateSetupStep', () => {
  it('asks for a token only when the instance requires one', () => {
    expect(validateSetupStep('welcome', EMPTY_SETUP_DRAFT, { tokenRequired: false })).toEqual({});
    expect(validateSetupStep('welcome', EMPTY_SETUP_DRAFT, { tokenRequired: true })).toEqual({
      setupToken: 'tokenRequired',
    });
    expect(validateSetupStep('welcome', { ...VALID, setupToken: 'x'.repeat(257) }, { tokenRequired: true })).toEqual({
      setupToken: 'tokenTooLong',
    });
  });

  it('reports every invalid administrator field', () => {
    expect(validateSetupStep('admin', EMPTY_SETUP_DRAFT, { tokenRequired: false })).toEqual({
      displayName: 'nameRequired',
      email: 'emailInvalid',
      password: 'passwordTooShort',
    });
  });

  it('mirrors the gateway rules for names, emails and passwords', () => {
    const check = (patch: Partial<SetupDraft>) =>
      validateSetupStep('admin', { ...VALID, ...patch }, { tokenRequired: false });
    expect(check({})).toEqual({});
    expect(check({ displayName: '   ' })).toEqual({ displayName: 'nameRequired' });
    expect(check({ displayName: 'n'.repeat(121) })).toEqual({ displayName: 'nameTooLong' });
    expect(check({ email: 'ada@localhost' })).toEqual({ email: 'emailInvalid' });
    expect(check({ email: 'ada @example.org' })).toEqual({ email: 'emailInvalid' });
    expect(check({ password: 'p'.repeat(257), passwordConfirm: 'p'.repeat(257) })).toEqual({
      password: 'passwordTooLong',
    });
    expect(check({ passwordConfirm: 'something else' })).toEqual({ passwordConfirm: 'passwordMismatch' });
  });

  it('counts code points like the backend', () => {
    // 12 emoji are 24 UTF-16 units but 12 code points: long enough for the backend.
    const emoji = '🌱'.repeat(12);
    expect(
      validateSetupStep('admin', { ...VALID, password: emoji, passwordConfirm: emoji }, { tokenRequired: false }),
    ).toEqual({});
    const short = '🌱'.repeat(6);
    expect(
      validateSetupStep('admin', { ...VALID, password: short, passwordConfirm: short }, { tokenRequired: false }),
    ).toEqual({ password: 'passwordTooShort' });
  });

  it('has nothing to validate on the instance and review steps', () => {
    expect(validateSetupStep('instance', EMPTY_SETUP_DRAFT, { tokenRequired: true })).toEqual({});
    expect(validateSetupStep('review', EMPTY_SETUP_DRAFT, { tokenRequired: true })).toEqual({});
  });
});

describe('firstInvalidStep', () => {
  it('finds the earliest step that needs attention', () => {
    expect(firstInvalidStep(EMPTY_SETUP_DRAFT, { tokenRequired: true })).toBe('welcome');
    expect(firstInvalidStep(EMPTY_SETUP_DRAFT, { tokenRequired: false })).toBe('admin');
    expect(firstInvalidStep(VALID, { tokenRequired: true })).toBeNull();
  });
});

describe('toSetupInput', () => {
  it('trims identity fields, keeps the password and drops the confirmation', () => {
    expect(toSetupInput(VALID, { tokenRequired: true })).toEqual({
      email: 'ada@example.org',
      password: 'correct horse battery',
      displayName: 'Ada Admin',
      publicRegistrationEnabled: false,
      setupToken: 'a-long-enough-setup-token',
    });
  });

  it('does not send a token the instance did not ask for', () => {
    expect(toSetupInput(VALID, { tokenRequired: false }).setupToken).toBe('');
  });
});

describe('setupFailureOutcome', () => {
  it('maps backend reason codes to a message and the step that fixes them', () => {
    expect(setupFailureOutcome({ ok: false, error: 'conflict', details: ['setup_completed'] })).toEqual({
      message: 'completed',
      step: 'review',
      completed: true,
    });
    expect(setupFailureOutcome({ ok: false, error: 'forbidden', details: ['invalid_setup_token'] })).toMatchObject({
      message: 'invalidToken',
      step: 'welcome',
    });
    expect(
      setupFailureOutcome({ ok: false, error: 'conflict', details: ['setup_token_not_configured'] }),
    ).toMatchObject({ message: 'tokenNotConfigured', completed: false });
    expect(setupFailureOutcome({ ok: false, error: 'conflict' })).toMatchObject({
      message: 'emailTaken',
      step: 'admin',
    });
    expect(setupFailureOutcome({ ok: false, error: 'validation' })).toMatchObject({
      message: 'invalidInput',
      step: 'admin',
    });
    expect(setupFailureOutcome({ ok: false, error: 'network' })).toEqual({
      message: null,
      step: 'review',
      completed: false,
    });
  });
});
