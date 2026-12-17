import { useTranslation } from 'react-i18next';
import { Badge } from '@farm/components/ui/Badge';
import type { DatasetStatus, JobStatus } from '@farm/lib/api/catalogImport';

const JOB_TONES = {
  queued: 'neutral',
  running: 'info',
  succeeded: 'success',
  failed: 'warning',
  cancelled: 'neutral',
} as const;

const DATASET_TONES = {
  registered: 'neutral',
  validated: 'info',
  imported: 'success',
  failed: 'warning',
  retired: 'neutral',
} as const;

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const { t } = useTranslation();
  return <Badge tone={JOB_TONES[status]}>{t(`catalogImport.jobStatus.${status}`)}</Badge>;
}

export function DatasetStatusBadge({ status }: { status: DatasetStatus | '' }) {
  const { t } = useTranslation();
  if (!status) return <Badge tone="neutral">{t('catalogImport.sources.notConfigured')}</Badge>;
  return <Badge tone={DATASET_TONES[status]}>{t(`catalogImport.datasetStatus.${status}`)}</Badge>;
}
