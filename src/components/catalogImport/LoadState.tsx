import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@farm/components/ui/Button';
import type { ApiFailure } from '@farm/lib/api/client';
import { failureMessage } from './importErrors';

export function LoadingState() {
  const { t } = useTranslation();
  return <output className="block py-8 text-center text-sm text-ink-muted">{t('api.loading')}</output>;
}

export function LoadError({ error, onRetry }: { error: ApiFailure; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="py-8 text-center text-sm text-danger-fg">
      <p>{t('catalogImport.loadFailed', { reason: failureMessage(t, error) })}</p>
      <Button variant="secondary" icon={RefreshCw} className="mt-3 min-h-11" onClick={onRetry}>
        {t('api.retry')}
      </Button>
    </div>
  );
}
