import { Database, Plus, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@farm/components/shared/PageHeader';
import { Badge } from '@farm/components/ui/Badge';
import { Card } from '@farm/components/ui/Card';
import { buttonClass } from '@farm/components/ui/buttonClass';
import { RequireAdmin } from '@farm/components/catalogImport/RequireAdmin';
import { DatasetStatusBadge } from '@farm/components/catalogImport/StatusBadges';
import { LoadError, LoadingState } from '@farm/components/catalogImport/LoadState';
import { useApiData } from '@farm/components/catalogImport/useApiData';
import { listDataSources, type DataSourceSummary } from '@farm/lib/api/catalogImport';
import { useFormat } from '@farm/lib/format';

/** Source kinds whose data arrives as dataset files; user and community data come from contributions. */
export const IMPORTABLE_KINDS = new Set(['external_dataset', 'official']);

const KINDS = new Set(['external_dataset', 'official', 'community', 'user', 'system']);

function SourceRow({ summary }: { summary: DataSourceSummary }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { source } = summary;
  const kind = KINDS.has(source.kind) ? (source.kind as 'external_dataset') : null;
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-ink break-words">{source.name || source.code}</h3>
        <p className="mt-0.5 text-xs text-ink-muted">
          {kind ? t(`catalogImport.sources.kind.${kind}`) : source.kind}
          {' · '}
          {t('catalogImport.sources.datasets', { count: summary.datasetCount })}
          {summary.latestRegisteredAt &&
            ` · ${t('catalogImport.sources.lastRegistered', { date: format.dateTime(summary.latestRegisteredAt) })}`}
        </p>
        {source.attribution && <p className="mt-0.5 text-[11px] text-ink-muted break-words">{source.attribution}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <DatasetStatusBadge status={summary.latestDatasetStatus} />
        {source.redistributionAllowed ? (
          <Badge tone="success">
            <ShieldCheck size={12} aria-hidden />
            {t('catalogImport.sources.licenceVerified')}
          </Badge>
        ) : (
          <Badge tone="warning">
            <ShieldAlert size={12} aria-hidden />
            {t('catalogImport.sources.licenceUnverified')}
          </Badge>
        )}
        {IMPORTABLE_KINDS.has(source.kind) && (
          <Link
            to={`/catalog/import?source=${encodeURIComponent(source.code)}`}
            className={buttonClass('secondary', 'sm', 'min-h-9')}
            aria-label={`${t('catalogImport.importAction')}: ${source.name || source.code}`}
          >
            {t('catalogImport.importAction')}
          </Link>
        )}
      </div>
    </li>
  );
}

function SourcesContent() {
  const { t } = useTranslation();
  const setup = useApiData(listDataSources);
  let body;
  if (setup.error) body = <LoadError error={setup.error} onRetry={setup.retry} />;
  else if (!setup.data) body = <LoadingState />;
  else if (setup.data.sources.length === 0)
    body = <p className="py-6 text-sm text-ink-muted">{t('catalogImport.sources.empty')}</p>;
  else
    body = (
      <ul className="divide-y divide-line-subtle">
        {setup.data.sources.map((s) => (
          <SourceRow key={s.source.code} summary={s} />
        ))}
      </ul>
    );
  return (
    <>
      <PageHeader
        title={t('nav.dataSources.title')}
        subtitle={t('nav.dataSources.subtitle')}
        actions={
          <Link to="/catalog/import" className={buttonClass('primary', 'md')}>
            <Plus size={14} aria-hidden />
            {t('catalogImport.newImport')}
          </Link>
        }
      />
      <Card title={t('catalogImport.sources.connected')} icon={Database}>
        {body}
      </Card>
    </>
  );
}

export default function CatalogSourcesPage() {
  const { t } = useTranslation();
  return (
    <RequireAdmin title={t('nav.dataSources.title')}>
      <SourcesContent />
    </RequireAdmin>
  );
}
