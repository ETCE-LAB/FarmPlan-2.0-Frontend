import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CircleStop, FileUp, ListChecks, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@farm/components/shared/PageHeader';
import { Button } from '@farm/components/ui/Button';
import { Card } from '@farm/components/ui/Card';
import { buttonClass } from '@farm/components/ui/buttonClass';
import { CheckboxField, SelectField, TextField } from '@farm/components/ui/FormField';
import { RequireAdmin } from '@farm/components/catalogImport/RequireAdmin';
import { ImportSteps } from '@farm/components/catalogImport/ImportSteps';
import { JobStatusBadge } from '@farm/components/catalogImport/StatusBadges';
import { LoadError, LoadingState } from '@farm/components/catalogImport/LoadState';
import { failureMessage, reasonMessage } from '@farm/components/catalogImport/importErrors';
import { useApiData } from '@farm/components/catalogImport/useApiData';
import { useImportJob } from '@farm/components/catalogImport/useImportJob';
import {
  VERSION_LABEL_PATTERN,
  cancelImport,
  isDryRun,
  listDataSources,
  listDatasets,
  registerDataset,
  startImport,
  uploadDatasetFile,
  type DatasetUpload,
  type ImportJob,
  type ImportSetup,
} from '@farm/lib/api/catalogImport';
import { useFormat } from '@farm/lib/format';
import { IMPORTABLE_KINDS } from './CatalogSourcesPage';

const KNOWN_ROLES = new Set(['summary', 'detail', 'records']);

function useRoleLabel() {
  const { t } = useTranslation();
  return (role: string) => (KNOWN_ROLES.has(role) ? t(`catalogImport.roles.${role as 'summary'}`) : role);
}

type Phase =
  { kind: 'idle' } | { kind: 'uploading'; file: string; loaded: number; total: number } | { kind: 'registering' };

const today = () => new Date().toISOString().slice(0, 10);

// ----- step 1: source and files -----

function ImportForm({
  setup,
  initialSource,
  onStarted,
}: {
  setup: ImportSetup;
  initialSource: string | null;
  onStarted: (jobId: string) => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const roleLabel = useRoleLabel();
  const importable = setup.sources.filter((s) => IMPORTABLE_KINDS.has(s.source.kind));
  const defaultAdapter = (code: string) =>
    setup.adapters.find((a) => a.name === code)?.name ?? setup.adapters[0]?.name ?? '';
  const first = importable.find((s) => s.source.code === initialSource) ?? importable[0];

  const [sourceCode, setSourceCode] = useState(first?.source.code ?? '');
  const [adapterName, setAdapterName] = useState(() => defaultAdapter(first?.source.code ?? ''));
  const [name, setName] = useState(first?.source.name ?? '');
  const [version, setVersion] = useState(today);
  const [attribution, setAttribution] = useState(first?.source.attribution ?? '');
  const [redistribution, setRedistribution] = useState(false);
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [submitted, setSubmitted] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const source = importable.find((s) => s.source.code === sourceCode)?.source;
  const adapter = setup.adapters.find((a) => a.name === adapterName);
  const busy = phase.kind !== 'idle';
  const versionValid = VERSION_LABEL_PATTERN.test(version);

  const changeSource = (code: string) => {
    const next = importable.find((s) => s.source.code === code)?.source;
    setSourceCode(code);
    setAdapterName(defaultAdapter(code));
    setName(next?.name ?? '');
    setAttribution(next?.attribution ?? '');
    setFiles({});
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (!source || !adapter || !name.trim() || !versionValid || adapter.roles.some((r) => !files[r])) return;

    const run = new AbortController();
    controller.current = run;
    const uploads: DatasetUpload[] = [];
    for (const role of adapter.roles) {
      const file = files[role]!;
      setPhase({ kind: 'uploading', file: file.name, loaded: 0, total: file.size });
      const result = await uploadDatasetFile(adapter.name, role, file, {
        signal: run.signal,
        onProgress: (loaded, total) => setPhase({ kind: 'uploading', file: file.name, loaded, total }),
      });
      if (run.signal.aborted) {
        setPhase({ kind: 'idle' });
        return;
      }
      if (!result.ok) {
        setPhase({ kind: 'idle' });
        setError(t('catalogImport.errors.uploadFailed', { file: file.name, reason: failureMessage(t, result) }));
        return;
      }
      uploads.push(result.data);
    }

    setPhase({ kind: 'registering' });
    const dataset = await registerDataset(
      {
        source: source.code,
        adapter: adapter.name,
        name: name.trim(),
        versionLabel: version,
        files: uploads,
        attribution: attribution.trim(),
        redistributionAllowed: redistribution,
      },
      run.signal,
    );
    const job = dataset.ok ? await startImport(dataset.data.id, 'validate', run.signal) : dataset;
    if (run.signal.aborted) return;
    if (!job.ok) {
      setPhase({ kind: 'idle' });
      setError(t('catalogImport.errors.generic', { reason: failureMessage(t, job) }));
      return;
    }
    onStarted(job.data.id);
  }

  if (importable.length === 0) {
    return (
      <Card>
        <p className="text-sm text-ink-muted">{t('catalogImport.sources.empty')}</p>
      </Card>
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <Card title={t('catalogImport.wizard.sourceCard')} icon={FileUp} className="max-w-3xl">
        <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label={t('catalogImport.wizard.source')}
            required
            value={sourceCode}
            onChange={(e) => changeSource(e.target.value)}
          >
            {importable.map((s) => (
              <option key={s.source.code} value={s.source.code}>
                {s.source.name || s.source.code}
              </option>
            ))}
          </SelectField>
          <SelectField
            label={t('catalogImport.wizard.adapter')}
            required
            value={adapterName}
            onChange={(e) => {
              setAdapterName(e.target.value);
              setFiles({});
            }}
          >
            {setup.adapters.map((a) => (
              <option key={a.name} value={a.name}>
                {`${a.name} (${a.fileFormat.toUpperCase()})`}
              </option>
            ))}
          </SelectField>
          <TextField
            label={t('catalogImport.wizard.name')}
            required
            value={name}
            placeholder={t('catalogImport.wizard.namePlaceholder')}
            maxLength={200}
            onChange={(e) => setName(e.target.value)}
            error={submitted && !name.trim() ? t('catalogImport.wizard.nameRequired') : undefined}
          />
          <TextField
            label={t('catalogImport.wizard.version')}
            required
            value={version}
            maxLength={64}
            hint={t('catalogImport.wizard.versionHint')}
            onChange={(e) => setVersion(e.target.value)}
            error={submitted && !versionValid ? t('catalogImport.wizard.versionInvalid') : undefined}
          />
          {adapter?.roles.map((role) => (
            <TextField
              key={`${adapter.name}-${role}`}
              type="file"
              required
              accept={adapter.fileFormat ? `.${adapter.fileFormat}` : undefined}
              label={t('catalogImport.wizard.file', { role: roleLabel(role) })}
              hint={
                files[role]
                  ? `${files[role]!.name} · ${format.bytes(files[role]!.size)}`
                  : t('catalogImport.wizard.fileHint', { format: adapter.fileFormat.toUpperCase() })
              }
              onChange={(e) => setFiles((current) => ({ ...current, [role]: e.target.files?.[0] ?? null }))}
              error={submitted && !files[role] ? t('catalogImport.wizard.fileRequired') : undefined}
              className="sm:col-span-2"
            />
          ))}
          <TextField
            label={t('catalogImport.wizard.attribution')}
            value={attribution}
            maxLength={1000}
            onChange={(e) => setAttribution(e.target.value)}
            className="sm:col-span-2"
          />
          <CheckboxField
            label={t('catalogImport.wizard.redistribution')}
            hint={t('catalogImport.wizard.redistributionHint')}
            checked={redistribution}
            onChange={(e) => setRedistribution(e.target.checked)}
            className="sm:col-span-2"
          />
        </fieldset>

        {source && !source.redistributionAllowed && (
          <p className="mt-4 rounded border border-warning-line bg-warning-bg p-3 text-xs text-warning-fg">
            {t('catalogImport.wizard.licenceWarning', { source: source.name || source.code })}
          </p>
        )}
        <p className="mt-4 flex items-start gap-2 text-xs text-ink-muted">
          <ListChecks size={14} aria-hidden className="mt-0.5 shrink-0" />
          {t('catalogImport.wizard.checks')}
        </p>

        {phase.kind === 'uploading' && (
          <div className="mt-4" aria-live="polite">
            <p className="text-xs text-ink-soft">{t('catalogImport.wizard.uploading', { file: phase.file })}</p>
            <progress
              className="mt-1 h-2 w-full accent-brand-700"
              aria-label={t('catalogImport.wizard.uploadProgress', { file: phase.file })}
              value={phase.loaded}
              max={phase.total || 1}
            />
            <p className="mt-1 text-[11px] text-ink-muted">
              {`${format.bytes(phase.loaded)} / ${format.bytes(phase.total)}`}
            </p>
          </div>
        )}
        {phase.kind === 'registering' && (
          <output className="mt-4 block text-xs text-ink-soft">{t('catalogImport.wizard.registering')}</output>
        )}
        {error && (
          <p role="alert" className="mt-4 text-xs font-semibold text-danger-fg">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-wrap justify-end gap-2">
          {phase.kind === 'uploading' && (
            <Button variant="secondary" size="md" icon={CircleStop} onClick={() => controller.current?.abort()}>
              {t('catalogImport.wizard.cancelUpload')}
            </Button>
          )}
          <Button type="submit" size="md" icon={Upload} disabled={busy}>
            {t('catalogImport.wizard.submit')}
          </Button>
        </div>
      </Card>
    </form>
  );
}

function SelectStep({ initialSource, onStarted }: { initialSource: string | null; onStarted: (id: string) => void }) {
  const setup = useApiData(listDataSources);
  return (
    <>
      <ImportSteps current="select" />
      {setup.error ? (
        <LoadError error={setup.error} onRetry={setup.retry} />
      ) : setup.data ? (
        <ImportForm setup={setup.data} initialSource={initialSource} onStarted={onStarted} />
      ) : (
        <LoadingState />
      )}
    </>
  );
}

// ----- steps 2 and 3: validation and catalog import jobs -----

function JobDetails({ job }: { job: ImportJob }) {
  const { t } = useTranslation();
  const format = useFormat();
  const datasets = useApiData(listDatasets);
  const dataset = datasets.data?.find((d) => d.id === job.datasetId);
  const counts = [
    ['read', job.progress.recordsRead],
    ['written', job.progress.recordsWritten],
    ['unchanged', job.progress.recordsUnchanged],
    ['failed', job.progress.recordsFailed],
  ] as const;
  return (
    <dl className="grid gap-x-6 gap-y-3 text-xs sm:grid-cols-2">
      <div>
        <dt className="font-semibold text-ink-soft">{t('catalogImport.wizard.dataset')}</dt>
        <dd className="mt-0.5 text-ink break-words">
          {dataset ? `${dataset.name} · ${dataset.versionLabel}` : t('catalogImport.history.unknownDataset')}
        </dd>
      </div>
      <div>
        <dt className="font-semibold text-ink-soft">{t('catalogImport.wizard.status')}</dt>
        <dd className="mt-0.5 flex flex-wrap items-center gap-2">
          <JobStatusBadge status={job.status} />
          {job.stage && (
            <span className="text-ink-muted">
              {t('catalogImport.wizard.stage')}: <code>{job.stage}</code>
            </span>
          )}
        </dd>
      </div>
      {counts.map(([key, value]) => (
        <div key={key}>
          <dt className="font-semibold text-ink-soft">{t(`catalogImport.wizard.${key}`)}</dt>
          <dd className="mt-0.5 text-ink tabular-nums">{format.number(value, 0)}</dd>
        </div>
      ))}
    </dl>
  );
}

function JobView({ jobId, onJob }: { jobId: string; onJob: (id: string) => void }) {
  const { t } = useTranslation();
  const { job, error, update } = useImportJob(jobId);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);

  if (!job) {
    return error ? (
      <p role="alert" className="text-sm text-danger-fg">
        {t('catalogImport.loadFailed', { reason: failureMessage(t, error) })}
      </p>
    ) : (
      <LoadingState />
    );
  }

  const dryRun = isDryRun(job);
  const running = job.status === 'queued' || job.status === 'running';
  const jobError = job.errorCode ? (reasonMessage(t, job.errorCode) ?? job.errorMessage) : '';

  async function act(action: () => Promise<void>) {
    setActing(true);
    setActionError(null);
    await action();
    setActing(false);
  }

  const cancel = () =>
    act(async () => {
      const result = await cancelImport(job.id);
      if (result.ok) update(result.data);
      else setActionError(failureMessage(t, result));
    });

  const publish = () =>
    act(async () => {
      const result = await startImport(job.datasetId, 'publish');
      if (result.ok) onJob(result.data.id);
      else setActionError(failureMessage(t, result));
    });

  const startOver = (
    <Link to="/catalog/import" className={buttonClass('secondary', 'md')}>
      {t('catalogImport.wizard.startOver')}
    </Link>
  );
  const history = (
    <Link to="/catalog/imports" className={buttonClass('ghost', 'md')}>
      {t('catalogImport.wizard.viewHistory')}
    </Link>
  );

  let outcome = null;
  let actions = null;
  if (running) {
    outcome = <p className="text-xs text-ink-soft">{t('catalogImport.wizard.running')}</p>;
    actions = (
      <>
        {history}
        <Button variant="danger" size="md" icon={CircleStop} disabled={acting || job.cancelRequested} onClick={cancel}>
          {job.cancelRequested ? t('catalogImport.wizard.cancelRequested') : t('catalogImport.wizard.cancel')}
        </Button>
      </>
    );
  } else if (job.status === 'succeeded' && dryRun) {
    outcome = <p className="text-xs text-success-fg">{t('catalogImport.wizard.validated')}</p>;
    actions = (
      <>
        {startOver}
        <Button size="md" icon={Upload} disabled={acting} onClick={publish}>
          {t('catalogImport.wizard.publish')}
        </Button>
      </>
    );
  } else if (job.status === 'succeeded') {
    outcome = (
      <p className="text-xs text-success-fg">
        {job.catalogVersion
          ? t('catalogImport.wizard.published', { version: job.catalogVersion })
          : t('catalogImport.wizard.publishedUnchanged')}
      </p>
    );
    actions = (
      <>
        {history}
        <Link to="/plants" className={buttonClass('primary', 'md')}>
          {t('catalogImport.wizard.showPlants')}
        </Link>
      </>
    );
  } else {
    outcome = dryRun ? <p className="text-xs text-ink-soft">{t('catalogImport.wizard.dryRunFailed')}</p> : null;
    actions = (
      <>
        {history}
        {startOver}
      </>
    );
  }

  return (
    <>
      <ImportSteps current={dryRun ? 'validate' : 'import'} done={!dryRun && job.status === 'succeeded'} />
      <Card
        title={dryRun ? t('catalogImport.wizard.validationCard') : t('catalogImport.wizard.importCard')}
        icon={dryRun ? ListChecks : Upload}
        className="max-w-3xl"
      >
        <JobDetails job={job} />
        <div className="mt-4 space-y-2" aria-live="polite">
          {outcome}
          {jobError && (
            <p role="alert" className="text-xs font-semibold text-danger-fg break-words">
              {jobError}
            </p>
          )}
          {actionError && (
            <p role="alert" className="text-xs font-semibold text-danger-fg">
              {actionError}
            </p>
          )}
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-2">{actions}</div>
      </Card>
    </>
  );
}

function ImportWizard() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const jobId = params.get('job');
  const showJob = (id: string) => setParams({ job: id });
  return (
    <>
      <PageHeader
        title={t('catalogImport.wizard.title')}
        subtitle={t('catalogImport.wizard.subtitle')}
        back={{ to: '/catalog/sources', label: t('nav.dataSources.label') }}
      />
      {jobId ? (
        <JobView key={jobId} jobId={jobId} onJob={showJob} />
      ) : (
        <SelectStep initialSource={params.get('source')} onStarted={showJob} />
      )}
    </>
  );
}

export default function CatalogImportPage() {
  const { t } = useTranslation();
  return (
    <RequireAdmin title={t('catalogImport.wizard.title')}>
      <ImportWizard />
    </RequireAdmin>
  );
}
