import { z } from 'zod';
import { apiRequest, type ApiResult } from './client';
import { authResponseSchema, type Session } from './auth';

/*
 * Gateway first-start setup contract (backend `routes/v1/setup.py`, identity `CompleteSetup`).
 * `GET /v1/setup` is public; `POST /v1/setup` creates the first administrator exactly once and
 * answers like a login. Identity enforces every rule; the frontend validates only for feedback.
 */

export const setupStatusSchema = z.object({
  setupRequired: z.boolean(),
  setupTokenRequired: z.boolean(),
  publicRegistrationEnabled: z.boolean(),
});

export type SetupStatus = z.infer<typeof setupStatusSchema>;

export interface SetupInput {
  email: string;
  password: string;
  displayName: string;
  publicRegistrationEnabled: boolean;
  /** Empty unless the instance reports `setupTokenRequired`. */
  setupToken: string;
}

/** Detail codes the gateway forwards from Identity for `POST /v1/setup`. */
export const SETUP_DETAIL_CODES = ['setup_completed', 'invalid_setup_token', 'setup_token_not_configured'] as const;
export type SetupDetailCode = (typeof SETUP_DETAIL_CODES)[number];

export const getSetupStatus = (signal?: AbortSignal): Promise<ApiResult<SetupStatus>> =>
  apiRequest('/v1/setup', { schema: setupStatusSchema, auth: false, signal });

export const completeSetup = (input: SetupInput): Promise<ApiResult<Session>> =>
  apiRequest('/v1/setup', {
    method: 'POST',
    body: input,
    schema: authResponseSchema,
    auth: false,
    sessionOn401: false,
  });
