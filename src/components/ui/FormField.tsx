import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '@farm/lib/utils';

export const controlClass =
  'w-full bg-surface-muted border border-line rounded p-2.5 text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-brand-700 focus:ring-1 focus:ring-brand-700 read-only:text-ink-soft';

interface FieldShellProps {
  label: ReactNode;
  required?: boolean;
  hint?: ReactNode;
  /** Validation message; marks the control invalid and is announced with it. */
  error?: ReactNode;
  className?: string;
  /** `describedBy` lists the hint and error ids, or is undefined when there are none. */
  children: (id: string, describedBy: string | undefined) => ReactNode;
}

/** Label + control wiring via a generated id, so every input is properly labelled. */
function FieldShell({ label, required, hint, error, className, children }: FieldShellProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-xs text-ink-soft font-semibold mb-1">
        {label}
        {required && <span aria-hidden> *</span>}
      </label>
      {children(id, describedBy)}
      {error && (
        <p id={errorId} className="mt-1 text-xs font-semibold text-danger-fg">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="mt-1 text-[11px] text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

type Shared = { label: ReactNode; hint?: ReactNode; className?: string };

export function TextField({
  label,
  hint,
  error,
  className,
  ...input
}: Shared & { error?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <FieldShell label={label} hint={hint} error={error} required={input.required} className={className}>
      {(id, describedBy) => (
        <input
          id={id}
          type="text"
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          {...input}
          className={cn(controlClass, error && 'border-danger-fg')}
        />
      )}
    </FieldShell>
  );
}

export function TextAreaField({
  label,
  hint,
  className,
  ...textarea
}: Shared & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <FieldShell label={label} hint={hint} required={textarea.required} className={className}>
      {(id) => <textarea id={id} rows={3} {...textarea} className={controlClass} />}
    </FieldShell>
  );
}

export function SelectField({
  label,
  hint,
  className,
  children,
  ...select
}: Shared & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <FieldShell label={label} hint={hint} required={select.required} className={className}>
      {(id) => (
        <select id={id} {...select} className={controlClass}>
          {children}
        </select>
      )}
    </FieldShell>
  );
}

/** Checkbox with its label to the right; the whole row is clickable. */
export function CheckboxField({
  label,
  hint,
  className,
  ...input
}: Shared & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const id = useId();
  const hintId = useId();
  return (
    <div className={className}>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="checkbox"
          aria-describedby={hint ? hintId : undefined}
          {...input}
          className="h-4 w-4 accent-brand-700 cursor-pointer"
        />
        <label htmlFor={id} className="text-xs text-ink-soft font-semibold cursor-pointer">
          {label}
        </label>
      </div>
      {hint && (
        <p id={hintId} className="mt-1 text-[11px] text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
