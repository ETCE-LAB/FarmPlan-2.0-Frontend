import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useParams } from 'react-router';
import { ExternalLink, ImageOff, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@farm/components/shared/PageHeader';
import { PlantStratumBadge, PropertyValueText } from '@farm/components/plants/PlantProperty';
import { usePropertyLabel } from '@farm/components/plants/usePropertyLabel';
import { Badge } from '@farm/components/ui/Badge';
import { Button } from '@farm/components/ui/Button';
import { Card } from '@farm/components/ui/Card';
import { getPlant, type CatalogPlant } from '@farm/lib/api/catalog';
import type { ApiResult } from '@farm/lib/api/client';
import { groupProperties, isPropertyCategory, plantDisplayName, textProperty } from '@farm/lib/catalog';
import { apiErrorMessage } from '@farm/store/farmSync';
import type { Language } from '@farm/types';
import NotFoundPage from './NotFoundPage';

function useEnumLabel() {
  const { t } = useTranslation();
  return {
    origin: (v: string) =>
      v === 'imported' || v === 'official' || v === 'user' ? t(`catalog.origins.${v}`) : v || t('catalog.notSpecified'),
    visibility: (v: string) => (v === 'public' || v === 'private' ? t(`catalog.visibilities.${v}`) : v),
    review: (v: string) =>
      v === 'not_required' || v === 'pending' || v === 'verified' || v === 'rejected'
        ? t(`catalog.reviewStatuses.${v}`)
        : v,
    nameKind: (v: string) =>
      v === 'scientific' || v === 'common' || v === 'synonym' ? t(`catalog.nameKinds.${v}`) : v,
    establishment: (v: string) =>
      v === 'native' || v === 'introduced' || v === 'doubtful' || v === 'absent' || v === 'extinct'
        ? t(`catalog.establishments.${v}`)
        : v,
  };
}

function MetaRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-sm text-ink break-words">{children}</dd>
    </div>
  );
}

const safeUrl = (url: string) => (/^https?:\/\//i.test(url) ? url : null);

function PlantDetail({ plant }: { plant: CatalogPlant }) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const label = usePropertyLabel();
  const enums = useEnumLabel();
  const language = i18n.language as Language;
  const name = plantDisplayName(plant, language);
  const from = (location.state as { from?: string } | null)?.from ?? '';
  const groups = groupProperties(plant.properties);
  const habit = textProperty(plant, 'growth_habit');
  const otherNames = plant.names.filter((n) => n.name.trim() && n.name !== name);
  const notSpecified = <span className="text-ink-muted">{t('catalog.notSpecified')}</span>;

  return (
    <>
      <PageHeader
        title={name}
        subtitle={
          <>
            {name !== plant.scientificName && <span className="italic">{plant.scientificName} · </span>}
            {t('catalog.botanicalRecord')}
            {habit && ` · ${habit}`}
          </>
        }
        back={{ to: `/plants${from}`, label: t('nav.plants.label') }}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-4">
          <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded bg-brand-50 text-ink-muted">
            <ImageOff size={32} aria-hidden />
            <span className="text-xs">{t('catalog.detail.noImage')}</span>
          </div>
          <h2 className="mt-5 text-base font-bold text-ink">{t('catalog.detail.metadata')}</h2>
          <dl className="mt-3 space-y-3">
            <MetaRow label={t('catalog.detail.scientificName')}>
              <span className="italic">{plant.scientificName}</span>
              {plant.author && <span className="text-ink-muted"> {plant.author}</span>}
            </MetaRow>
            <MetaRow label={t('catalog.detail.family')}>
              {plant.family
                ? `${plant.family}${plant.familyCommonName ? ` (${plant.familyCommonName})` : ''}`
                : notSpecified}
            </MetaRow>
            <MetaRow label={t('catalog.detail.genus')}>{plant.genus || notSpecified}</MetaRow>
            {plant.rank && <MetaRow label={t('catalog.detail.rank')}>{plant.rank}</MetaRow>}
            <MetaRow label={t('catalog.columns.stratum')}>
              <PlantStratumBadge text={textProperty(plant, 'stratum')} />
            </MetaRow>
            <MetaRow label={t('catalog.detail.sources')}>
              {plant.sources.length ? plant.sources.join(', ') : notSpecified} · {enums.origin(plant.origin)}
            </MetaRow>
            <MetaRow label={t('catalog.detail.version')}>
              {plant.catalogVersion || t('catalog.detail.liveRecord')}
            </MetaRow>
            {plant.visibility === 'private' && (
              <MetaRow label={t('catalog.detail.visibility')}>{enums.visibility(plant.visibility)}</MetaRow>
            )}
            {plant.reviewStatus && plant.reviewStatus !== 'not_required' && (
              <MetaRow label={t('catalog.detail.reviewStatus')}>{enums.review(plant.reviewStatus)}</MetaRow>
            )}
          </dl>
        </Card>

        <Card className="lg:col-span-8">
          <h2 className="text-base font-bold text-ink">{t('catalog.detail.profile')}</h2>
          {groups.length === 0 && <p className="mt-3 text-sm text-ink-muted">{t('catalog.detail.noProperties')}</p>}
          {groups.map(({ category, properties }) => (
            <section key={category} className="mt-5" aria-labelledby={`category-${category}`}>
              <h3 id={`category-${category}`} className="text-sm font-semibold text-ink-soft">
                {isPropertyCategory(category) ? t(`catalog.categories.${category}`) : category}
              </h3>
              <dl className="mt-2 divide-y divide-line-subtle border-y border-line-subtle">
                {properties.map((property) => (
                  <div
                    key={property.code}
                    className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
                  >
                    <dt className="text-xs text-ink-muted">{label(property.code)}</dt>
                    <dd className="text-sm text-ink break-words">
                      <PropertyValueText property={property} />
                      <span className="mt-0.5 flex flex-wrap gap-1.5 text-[11px] text-ink-muted">
                        {property.source && <span>{t('catalog.detail.source', { source: property.source })}</span>}
                        {property.verified && <Badge tone="success">{t('catalog.detail.verified')}</Badge>}
                        {property.alternativeCount > 0 && (
                          <span>{t('catalog.detail.alternatives', { count: property.alternativeCount })}</span>
                        )}
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
          {plant.unknownProperties.length > 0 && (
            <p className="mt-4 text-xs text-ink-muted">
              {t('catalog.detail.unknownCount', { count: plant.unknownProperties.length })}
            </p>
          )}

          {otherNames.length > 0 && (
            <section className="mt-6" aria-labelledby="plant-names">
              <h3 id="plant-names" className="text-sm font-semibold text-ink-soft">
                {t('catalog.detail.names')}
              </h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {otherNames.map((n) => (
                  <li key={`${n.kind}-${n.language}-${n.name}`}>
                    <Badge tone="neutral">
                      {n.name}
                      <span className="font-normal">
                        {' '}
                        ({[enums.nameKind(n.kind), n.language].filter(Boolean).join(', ')})
                      </span>
                    </Badge>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {plant.distributions.length > 0 && (
            <section className="mt-6" aria-labelledby="plant-distribution">
              <h3 id="plant-distribution" className="text-sm font-semibold text-ink-soft">
                {t('catalog.detail.distribution')}
              </h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {plant.distributions.map((d) => (
                  <li key={`${d.regionCode}-${d.region}-${d.establishment}`}>
                    <Badge tone={d.establishment === 'native' ? 'success' : 'neutral'}>
                      {d.region || d.regionCode}
                      {d.establishment && (
                        <span className="font-normal"> ({enums.establishment(d.establishment)})</span>
                      )}
                    </Badge>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {plant.references.length > 0 && (
            <section className="mt-6" aria-labelledby="plant-references">
              <h3 id="plant-references" className="text-sm font-semibold text-ink-soft">
                {t('catalog.detail.references')}
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs text-ink-soft">
                {plant.references.map((ref) => {
                  const url = safeUrl(ref.url);
                  const text = `${ref.source} · ${ref.idType} ${ref.externalId}`;
                  return (
                    <li key={`${ref.source}-${ref.idType}-${ref.externalId}`}>
                      {url ? (
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-brand-fg hover:underline"
                        >
                          {text}
                          <ExternalLink size={12} aria-hidden />
                        </a>
                      ) : (
                        text
                      )}
                      {ref.license && (
                        <span className="text-ink-muted">
                          {' '}
                          · {t('catalog.detail.license', { license: ref.license })}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </Card>
      </div>
    </>
  );
}

export default function PlantDetailPage() {
  const { plantId = '' } = useParams();
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<{ key: string; result: ApiResult<CatalogPlant> } | null>(null);
  const key = `${plantId}#${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    void getPlant(plantId, controller.signal).then((result) => {
      if (!result.ok && result.error === 'aborted') return;
      setResponse({ key, result });
    });
    return () => controller.abort();
  }, [plantId, key]);

  const result = response?.key === key ? response.result : null;
  if (!result) {
    return (
      <>
        <PageHeader title={t('nav.plants.title')} back={{ to: '/plants', label: t('nav.plants.label') }} />
        <output className="block py-10 text-center text-sm text-ink-muted">{t('catalog.detail.loading')}</output>
      </>
    );
  }
  if (!result.ok && result.error === 'notFound') return <NotFoundPage />;
  if (!result.ok) {
    return (
      <>
        <PageHeader title={t('nav.plants.title')} back={{ to: '/plants', label: t('nav.plants.label') }} />
        <Card>
          <p role="alert" className="text-sm text-danger-fg">
            {t('catalog.detail.loadFailed', { reason: apiErrorMessage(result) })}
          </p>
          <Button
            variant="secondary"
            icon={RefreshCw}
            className="mt-3 min-h-11"
            onClick={() => setAttempt((n) => n + 1)}
          >
            {t('api.retry')}
          </Button>
        </Card>
      </>
    );
  }
  return <PlantDetail plant={result.data} />;
}
