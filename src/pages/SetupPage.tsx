import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { ArrowLeft, ArrowRight, Check, LogIn, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@farm/components/shared/PageHeader';
import { LanguageSwitch, ThemeToggle } from '@farm/components/shared/PreferenceControls';
import { Card } from '@farm/components/ui/Card';
import { Button } from '@farm/components/ui/Button';
import { buttonClass } from '@farm/components/ui/buttonClass';
import { CheckboxField, TextField } from '@farm/components/ui/FormField';
import { completeSetup } from '@farm/lib/api/setup';
import {
  EMPTY_SETUP_DRAFT,
  SETUP_LIMITS,
  SETUP_STEPS,
  firstInvalidStep,
  setupFailureOutcome,
  toSetupInput,
  validateSetupStep,
  type SetupDraft,
  type SetupFieldErrors,
  type SetupStep,
} from '@farm/lib/setupWizard';
import { cn } from '@farm/lib/utils';
import { apiErrorMessage } from '@farm/store/farmSync';
import { useSessionStore } from '@farm/store/useSessionStore';
import { loadSetupStatus, useSetupStore } from '@farm/store/useSetupStore';
import { showToast } from '@farm/store/useUiStore';

/** Standalone frame for the wizard: no sidebar, because nothing else is usable before setup. */
function SetupFrame({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh w-full bg-surface-muted font-sans text-ink overflow-y-auto">
      <header className="h-16 bg-surface border-b border-line px-4 lg:px-8 flex items-center justify-between gap-3">
        <span className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-ink">
          <img src="/icon.png" alt="" width={32} height={32} className="shrink-0 rounded-full" />
          FarmPlan
        </span>
        <div className="flex items-center gap-2 sm:gap-4">
          <ThemeToggle />
          <LanguageSwitch />
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl p-4 lg:p-8">{children}</main>
    </div>
  );
}

function StepIndicator({ current }: { current: number }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('setup.stepsLabel')} className="mb-4">
      <p className="mb-2 text-xs font-semibold text-ink-muted sm:hidden">
        {t('setup.stepOf', { current: current + 1, total: SETUP_STEPS.length })}
      </p>
      <ol className="flex flex-wrap gap-2">
        {SETUP_STEPS.map((step, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li
              key={step}
              aria-current={active ? 'step' : undefined}
              className={cn(
                'flex items-center gap-2 rounded border px-3 py-2 text-xs font-semibold',
                active && 'border-brand-700 bg-brand-50 text-brand-fg',
                done && 'border-line bg-surface text-ink-soft',
                !active && !done && 'border-line bg-surface text-ink-muted',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'flex h-5 w-5 items-center justify-center rounded-full text-[11px]',
                  active || done ? 'bg-brand-700 text-white' : 'bg-surface-sunken text-ink-soft',
                )}
              >
                {done ? <Check size={12} /> : index + 1}
              </span>
              {/* Other steps collapse to numbers on narrow screens; the "Step x of y" line names the current one. */}
              <span className={cn(!active && 'max-sm:sr-only')}>{t(`setup.steps.${step}`)}</span>
              {done && <span className="sr-only">({t('setup.done')})</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function SummaryRow({ label, value, onEdit }: { label: string; value: ReactNode; onEdit: () => void }) {
  const { t } = useTranslation();
  // A <dl> group may only hold <dt>/<dd>, so the edit button lives in its own <dd> beside the value.
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-2 border-b border-line-subtle py-3">
      <dt className="col-start-1 text-xs text-ink-muted">{label}</dt>
      <dd className="col-start-1 text-sm text-ink break-words">{value}</dd>
      <dd className="col-start-2 row-span-2 row-start-1">
        <Button variant="ghost" onClick={onEdit} aria-label={`${t('setup.edit')}: ${label}`}>
          {t('setup.edit')}
        </Button>
      </dd>
    </div>
  );
}

export default function SetupPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const phase = useSetupStore((s) => s.phase);
  const tokenRequired = useSetupStore((s) => s.setupTokenRequired);
  const markComplete = useSetupStore((s) => s.markComplete);
  const setSession = useSessionStore((s) => s.setSession);

  const [stepIndex, setStepIndex] = useState(0);
  // Starts with the API default (registration open). The status endpoint cannot provide a default:
  // it reports registration as closed while setup is pending, because Identity blocks it until then.
  const [draft, setDraft] = useState<SetupDraft>(EMPTY_SETUP_DRAFT);
  const [showErrors, setShowErrors] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  /** Set when the server says setup already happened; the wizard then only points to the login. */
  const [alreadyDone, setAlreadyDone] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  /** Focus to move after the next render; a ref, so asking for it does not render again. */
  const pendingFocus = useRef<'heading' | 'invalid' | null>(null);

  const step = SETUP_STEPS[stepIndex];
  const options = { tokenRequired };
  const errors: SetupFieldErrors = showErrors ? validateSetupStep(step, draft, options) : {};
  const errorCount = Object.keys(errors).length;

  // Move focus to the new step's heading (or the first invalid field) so keyboard and screen
  // reader users notice the change.
  useEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (target === 'heading') headingRef.current?.focus();
    if (target === 'invalid') focusFirstInvalid();
  });

  if (phase === 'checking') {
    return (
      <SetupFrame>
        <output className="block py-10 text-center text-sm text-ink-muted">{t('setup.checking')}</output>
      </SetupFrame>
    );
  }
  // Nothing to set up (and this visit did not just find that out): back to the app.
  if (phase === 'complete' && !alreadyDone) return <Navigate to="/" replace />;

  function focusFirstInvalid() {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }

  const update = <K extends keyof SetupDraft>(key: K, value: SetupDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const goTo = (next: SetupStep) => {
    setStepIndex(SETUP_STEPS.indexOf(next));
    setShowErrors(false);
    pendingFocus.current = 'heading';
  };

  const submit = async () => {
    const invalid = firstInvalidStep(draft, options);
    if (invalid) {
      goTo(invalid);
      setShowErrors(true);
      return;
    }
    setSubmitting(true);
    setFailure(null);
    const result = await completeSetup(toSetupInput(draft, options));
    setSubmitting(false);
    if (result.ok) {
      setDraft((current) => ({ ...current, password: '', passwordConfirm: '', setupToken: '' }));
      setSession(result.data);
      markComplete(draft.publicRegistrationEnabled);
      showToast({ tone: 'success', message: t('setup.success', { name: result.data.user.displayName }) });
      navigate('/', { replace: true });
      return;
    }
    const outcome = setupFailureOutcome(result);
    setFailure(
      outcome.message ? t(`setup.failures.${outcome.message}`) : t('setup.failed', { reason: apiErrorMessage(result) }),
    );
    if (outcome.completed) {
      setAlreadyDone(true);
      markComplete();
      // Learn whether the other administrator opened registration, so the login offers it correctly.
      void loadSetupStatus();
      return;
    }
    if (outcome.step !== step) goTo(outcome.step);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (step === 'review') {
      void submit();
      return;
    }
    if (Object.keys(validateSetupStep(step, draft, options)).length > 0) {
      // Errors already on screen: no new render follows, so focus right away.
      if (showErrors) focusFirstInvalid();
      else pendingFocus.current = 'invalid';
      setShowErrors(true);
      return;
    }
    setFailure(null);
    goTo(SETUP_STEPS[stepIndex + 1]);
  };

  const fieldError = (field: keyof SetupFieldErrors) => {
    const code = errors[field];
    return code ? t(`setup.errors.${code}`) : undefined;
  };

  if (alreadyDone) {
    return (
      <SetupFrame>
        <PageHeader title={t('setup.title')} />
        <Card>
          <p role="alert" className="text-sm text-ink">
            {failure}
          </p>
          <Link to="/login" className={buttonClass('primary', 'md', 'mt-4')}>
            <LogIn size={14} aria-hidden />
            {t('setup.toLogin')}
          </Link>
        </Card>
      </SetupFrame>
    );
  }

  const headingId = `setup-step-${step}`;

  return (
    <SetupFrame>
      <PageHeader title={t('setup.title')} subtitle={t('setup.subtitle')} />
      <StepIndicator current={stepIndex} />
      <Card>
        <form ref={formRef} onSubmit={handleSubmit} noValidate aria-labelledby={headingId} className="space-y-4">
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="text-lg font-bold text-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-brand-700"
          >
            {t(`setup.${step}.heading`)}
          </h2>

          {failure && (
            <p role="alert" className="rounded border border-danger-line bg-danger-bg p-3 text-xs text-danger-fg">
              {failure}
            </p>
          )}
          {errorCount > 0 && (
            <p role="alert" className="text-xs font-semibold text-danger-fg">
              {t('setup.errors.summary', { count: errorCount })}
            </p>
          )}

          {step === 'welcome' && (
            <>
              <p className="text-sm text-ink-soft">{t('setup.welcome.intro')}</p>
              <p className="text-sm text-ink-soft">{t('setup.welcome.what')}</p>
              <p className="text-xs text-ink-muted">{t('setup.welcome.preferences')}</p>
              {tokenRequired && (
                <TextField
                  label={t('setup.welcome.tokenLabel')}
                  type="password"
                  required
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={SETUP_LIMITS.setupTokenMax}
                  hint={t('setup.welcome.tokenHint')}
                  error={fieldError('setupToken')}
                  value={draft.setupToken}
                  onChange={(e) => update('setupToken', e.target.value)}
                />
              )}
            </>
          )}

          {step === 'admin' && (
            <>
              <p className="text-sm text-ink-soft">{t('setup.admin.intro')}</p>
              <TextField
                label={t('setup.admin.displayName')}
                required
                autoComplete="name"
                maxLength={SETUP_LIMITS.displayNameMax}
                error={fieldError('displayName')}
                value={draft.displayName}
                onChange={(e) => update('displayName', e.target.value)}
              />
              <TextField
                label={t('setup.admin.email')}
                type="email"
                required
                autoComplete="email"
                maxLength={SETUP_LIMITS.emailMax}
                error={fieldError('email')}
                value={draft.email}
                onChange={(e) => update('email', e.target.value)}
              />
              <TextField
                label={t('setup.admin.password')}
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                hint={t('setup.admin.passwordHint')}
                error={fieldError('password')}
                value={draft.password}
                onChange={(e) => update('password', e.target.value)}
              />
              <TextField
                label={t('setup.admin.passwordConfirm')}
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                error={fieldError('passwordConfirm')}
                value={draft.passwordConfirm}
                onChange={(e) => update('passwordConfirm', e.target.value)}
              />
              <CheckboxField
                label={t('setup.admin.showPassword')}
                checked={showPassword}
                onChange={(e) => setShowPassword(e.target.checked)}
              />
            </>
          )}

          {step === 'instance' && (
            <>
              <p className="text-sm text-ink-soft">{t('setup.instance.intro')}</p>
              <CheckboxField
                label={t('setup.instance.publicRegistration')}
                hint={t('setup.instance.publicRegistrationHint')}
                checked={draft.publicRegistrationEnabled}
                onChange={(e) => update('publicRegistrationEnabled', e.target.checked)}
              />
            </>
          )}

          {step === 'review' && (
            <>
              <p className="text-sm text-ink-soft">{t('setup.review.intro')}</p>
              <dl>
                {tokenRequired && (
                  <SummaryRow
                    label={t('setup.review.token')}
                    value={t('setup.review.tokenProvided')}
                    onEdit={() => goTo('welcome')}
                  />
                )}
                <SummaryRow
                  label={t('setup.admin.displayName')}
                  value={draft.displayName.trim()}
                  onEdit={() => goTo('admin')}
                />
                <SummaryRow label={t('setup.admin.email')} value={draft.email.trim()} onEdit={() => goTo('admin')} />
                <SummaryRow
                  label={t('setup.review.password')}
                  value={t('setup.review.passwordSet')}
                  onEdit={() => goTo('admin')}
                />
                <SummaryRow
                  label={t('setup.review.publicRegistration')}
                  value={draft.publicRegistrationEnabled ? t('setup.review.enabled') : t('setup.review.disabled')}
                  onEdit={() => goTo('instance')}
                />
              </dl>
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            {stepIndex > 0 ? (
              <Button
                variant="secondary"
                size="md"
                icon={ArrowLeft}
                className="min-h-11"
                disabled={submitting}
                onClick={() => goTo(SETUP_STEPS[stepIndex - 1])}
              >
                {t('setup.back')}
              </Button>
            ) : (
              <span />
            )}
            {step === 'review' ? (
              <Button type="submit" size="md" icon={ShieldCheck} className="min-h-11" disabled={submitting}>
                {submitting ? t('setup.submitting') : t('setup.submit')}
              </Button>
            ) : (
              <Button type="submit" size="md" className="min-h-11">
                {t('setup.next')}
                <ArrowRight size={14} aria-hidden />
              </Button>
            )}
          </div>
        </form>
      </Card>
    </SetupFrame>
  );
}
