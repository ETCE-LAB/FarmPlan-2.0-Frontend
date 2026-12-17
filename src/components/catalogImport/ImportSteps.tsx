import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@farm/lib/utils';

export type ImportStep = 'select' | 'validate' | 'import';

const STEPS: { id: ImportStep; label: 'stepSelect' | 'stepValidate' | 'stepImport' }[] = [
  { id: 'select', label: 'stepSelect' },
  { id: 'validate', label: 'stepValidate' },
  { id: 'import', label: 'stepImport' },
];

/** Step indicator: completed, current (`aria-current="step"`) and upcoming steps. */
export function ImportSteps({ current, done = false }: { current: ImportStep; done?: boolean }) {
  const { t } = useTranslation();
  const index = STEPS.findIndex((s) => s.id === current);
  return (
    <ol aria-label={t('catalogImport.wizard.steps')} className="mb-6 flex flex-wrap items-center gap-2 text-xs">
      {STEPS.map((step, i) => {
        const complete = i < index || (done && i === index);
        const active = i === index && !done;
        return (
          <li key={step.id} className="flex items-center gap-2" aria-current={active ? 'step' : undefined}>
            {i > 0 && (
              <span aria-hidden className="text-ink-faint">
                /
              </span>
            )}
            <span
              className={cn(
                'flex size-5 items-center justify-center rounded-full border text-[11px] font-semibold',
                complete && 'border-brand-700 bg-brand-700 text-white',
                active && 'border-brand-700 text-brand-fg',
                !complete && !active && 'border-line text-ink-muted',
              )}
            >
              {complete ? <Check size={12} aria-hidden /> : i + 1}
            </span>
            <span className={cn('font-semibold', active ? 'text-ink' : 'text-ink-muted')}>
              {t(`catalogImport.wizard.${step.label}`)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
