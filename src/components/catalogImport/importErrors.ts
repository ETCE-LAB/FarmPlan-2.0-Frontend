import type { TFunction } from 'i18next';
import type { ApiFailure } from '@farm/lib/api/client';

/** Backend reason codes with their own message under `catalogImport.errors.<code>`. */
export const IMPORT_ERROR_CODES = [
  'dataset_exists',
  'active_job_exists',
  'upload_too_large',
  'insufficient_storage',
  'upload_busy',
  'uploads_disabled',
  'size_mismatch',
  'invalid_format',
  'missing_file',
  'missing_role',
  'checksum_mismatch',
  'failure_ratio_exceeded',
  'redistribution_not_allowed',
  'reviewed_identity_conflict',
  'job_finished',
] as const;

type ImportErrorCode = (typeof IMPORT_ERROR_CODES)[number];

const isKnown = (code: string): code is ImportErrorCode => (IMPORT_ERROR_CODES as readonly string[]).includes(code);

/** Message for a backend reason code, or null when it has no specific text. */
export function reasonMessage(t: TFunction, code: string): string | null {
  return isKnown(code) ? t(`catalogImport.errors.${code}`) : null;
}

/** Readable message for a failed request: a specific reason if known, else the generic API error. */
export function failureMessage(t: TFunction, failure: ApiFailure): string {
  for (const code of failure.details ?? []) {
    const message = reasonMessage(t, code);
    if (message) return message;
  }
  return t(`api.errors.${failure.error}`);
}
