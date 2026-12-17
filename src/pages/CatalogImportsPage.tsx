import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { History, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@farm/components/shared/PageHeader';
import { Button } from '@farm/components/ui/Button';
import { Card } from '@farm/components/ui/Card';
import { buttonClass } from '@farm/components/ui/buttonClass';
import { RequireAdmin } from '@farm/components/catalogImport/RequireAdmin';
import { JobStatusBadge } from '@farm/components/catalogImport/StatusBadges';
import { LoadError, LoadingState } from '@farm/components/catalogImport/LoadState';
import { failureMessage } from '@farm/components/catalogImport/importErrors';
import { useApiData } from '@farm/components/catalogImport/useApiData';
import type { ApiFailure } from '@farm/lib/api/client';
import { isDryRun, listDatasets, listImports, type ImportJob } from '@farm/lib/api/catalogImport';
import { useFormat } from '@farm/lib/format';

interface HistoryState {
  jobs: ImportJob[];
  nextPageToken: string;
  hasMore: boolean;
  loading: boolean;
  error: ApiFailure | null;
}

function useImportHistory() {
  const [attempt, setAttempt] = useState(0);
  const [token, setToken] = useState('');
  const [state, setState] = useState<HistoryState>({
    jobs: [],
    nextPageToken: '',
    hasMore: false,
    loading: true,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    void listImports(token, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setState((current) =>
        result.ok
          ? {
              jobs: token ? [...current.jobs, ...result.data.jobs] : result.data.jobs,
              nextPageToken: result.data.nextPageToken,
              hasMore: result.data.hasMore,
              loading: false,
              error: null,
            }
          : { ...current, loading: false, error: result },
      );
    });
    return () => controller.abort();
  }, [token, attempt]);

  return {
    ...state,
    more: () => {
      setState((s) => ({ ...s, loading: true }));
      setToken(state.nextPageToken);
    },
    retry: () => {
      setState((s) => ({ ...s, loading: true, error: null }));
      setAttempt((n) => n + 1);
    },
  };
}

function HistoryContent() {
  const { t } = useTranslation();
  const format = useFormat();
  const history = useImportHistory();
  const datasets = useApiData(listDatasets);
  const label = (job: ImportJob) => {
    const dataset = datasets.data?.find((d) => d.id === job.datasetId);
    return dataset ? `${dataset.name} · ${dataset.versionLabel}` : t('catalogImport.history.unknownDataset');
  };
  const kind = (job: ImportJob) =>
    isDryRun(job)
      ? t('catalogImport.jobKind.validate')
      : job.kind === 'reprocess'
        ? t('catalogImport.jobKind.reprocess')
        : t('catalogImport.jobKind.import');

  let body;
  if (history.error && history.jobs.length === 0) body = <LoadError error={history.error} onRetry={history.retry} />;
  else if (history.loading && history.jobs.length === 0) body = <LoadingState />;
  else if (history.jobs.length === 0)
    body = <p className="py-6 text-sm text-ink-muted">{t('catalogImport.history.empty')}</p>;
  else
    body = (
      <>
        <ul className="divide-y divide-line-subtle">
          {history.jobs.map((job) => (
            <li key={job.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-ink break-words">{label(job)}</h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {kind(job)}
                  {job.createdAt &&
                    ` · ${t('catalogImport.history.created', { date: format.dateTime(job.createdAt) })}`}
                  {job.catalogVersion && ` · ${job.catalogVersion}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <JobStatusBadge status={job.status} />
                <Link
                  to={`/catalog/import?job=${encodeURIComponent(job.id)}`}
                  className={buttonClass('secondary', 'sm', 'min-h-9')}
                  aria-label={t('catalogImport.history.viewLabel', { name: label(job) })}
                >
                  {t('catalogImport.history.view')}
                </Link>
              </div>
            </li>
          ))}
        </ul>
        {history.error && (
          <p role="alert" className="mt-3 text-xs font-semibold text-danger-fg">
            {t('catalogImport.loadFailed', { reason: failureMessage(t, history.error) })}
          </p>
        )}
        {history.hasMore && (
          <div className="mt-4 flex justify-center">
            <Button variant="secondary" size="md" disabled={history.loading} onClick={history.more}>
              {t('catalogImport.history.more')}
            </Button>
          </div>
        )}
      </>
    );

  return (
    <>
      <PageHeader
        title={t('nav.imports.title')}
        subtitle={t('nav.imports.subtitle')}
        actions={
          <Link to="/catalog/import" className={buttonClass('primary', 'md')}>
            <Plus size={14} aria-hidden />
            {t('catalogImport.newImport')}
          </Link>
        }
      />
      <Card title={t('catalogImport.history.recent')} icon={History}>
        {body}
      </Card>
    </>
  );
}

export default function CatalogImportsPage() {
  const { t } = useTranslation();
  return (
    <RequireAdmin title={t('nav.imports.title')}>
      <HistoryContent />
    </RequireAdmin>
  );
}
