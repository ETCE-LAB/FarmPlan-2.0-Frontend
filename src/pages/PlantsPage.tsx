import { useMemo } from 'react';
import { Link, useLocation } from 'react-router';
import { ChevronLeft, ChevronRight, LayoutGrid, List, RefreshCw, SearchX, Sprout } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@farm/components/shared/PageHeader';
import { HardinessZoneLegend } from '@farm/components/plants/HardinessZoneLegend';
import { PlantStratumBadge } from '@farm/components/plants/PlantProperty';
import { useCatalogPlants, useFacetOptions, type PlantListFilters } from '@farm/components/plants/useCatalogPlants';
import { Card } from '@farm/components/ui/Card';
import { Button } from '@farm/components/ui/Button';
import { SelectField } from '@farm/components/ui/FormField';
import { MIN_SEARCH_LENGTH, type CatalogPlant, type PlantFacet } from '@farm/lib/api/catalog';
import { plantDisplayName, textProperty } from '@farm/lib/catalog';
import { useFormat } from '@farm/lib/format';
import { cn } from '@farm/lib/utils';
import { useSearchParam, useUpdateSearchParams } from '@farm/lib/useSearchParam';
import { apiErrorMessage } from '@farm/store/farmSync';
import type { Language } from '@farm/types';

const PAGE_SIZES = [12, 24, 48] as const;
const DEFAULT_PAGE_SIZE = 24;

const FACET_PARAMS: Record<PlantFacet, string> = {
  family: 'family',
  growth_habit: 'habit',
  stratum: 'stratum',
  hardiness_zone: 'zone',
};

function FacetSelect({
  facet,
  label,
  value,
  onChange,
}: {
  facet: PlantFacet;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const options = useFacetOptions(facet);

  const known = !value || options.some((o) => o.value === value);
  return (
    <SelectField label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('catalog.filters.all')}</option>
      {!known && <option value={value}>{value}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {t('catalog.filters.option', { value: o.value, count: format.number(o.plantCount, 0) })}
        </option>
      ))}
    </SelectField>
  );
}

function ViewToggle({ view, onChange }: { view: 'list' | 'grid'; onChange: (view: 'list' | 'grid') => void }) {
  const { t } = useTranslation();
  const item = (id: 'list' | 'grid', Icon: typeof List) => (
    <button
      type="button"
      aria-pressed={view === id}
      onClick={() => onChange(id)}
      className={cn(
        'inline-flex min-h-11 items-center gap-1.5 px-3 text-xs font-semibold transition cursor-pointer',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-700',
        view === id ? 'bg-brand-700 text-white' : 'bg-surface-muted text-ink-soft hover:text-ink',
      )}
    >
      <Icon size={14} aria-hidden />
      {t(`catalog.view.${id}`)}
    </button>
  );
  return (
    <fieldset>
      <legend className="block text-xs text-ink-soft font-semibold mb-1">{t('catalog.view.label')}</legend>
      <div className="flex overflow-hidden rounded border border-line">
        {item('list', List)}
        {item('grid', LayoutGrid)}
      </div>
    </fieldset>
  );
}

function PlantLink({ plant, name, from }: { plant: CatalogPlant; name: string; from: string }) {
  return (
    <Link
      to={`/plants/${encodeURIComponent(plant.id)}`}
      state={{ from }}
      className="text-sm font-semibold text-ink hover:text-brand-fg hover:underline"
    >
      {name}
    </Link>
  );
}

function PlantTable({ plants, language, from }: { plants: CatalogPlant[]; language: Language; from: string }) {
  const { t } = useTranslation();
  const dash = <span className="text-ink-muted">–</span>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="bg-surface-muted border-b border-line-subtle text-ink-muted font-semibold">
            <th scope="col" className="py-3 px-6">
              {t('catalog.columns.name')}
            </th>
            <th scope="col" className="py-3 px-4">
              {t('catalog.columns.family')}
            </th>
            <th scope="col" className="py-3 px-4">
              {t('catalog.columns.growthHabit')}
            </th>
            <th scope="col" className="py-3 px-4">
              {t('catalog.columns.stratum')}
            </th>
            <th scope="col" className="py-3 px-4">
              {t('catalog.columns.zone')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line-subtle">
          {plants.map((plant) => {
            const name = plantDisplayName(plant, language);
            return (
              <tr key={plant.id} className="hover:bg-surface-muted transition">
                <td className="py-3.5 px-6">
                  <PlantLink plant={plant} name={name} from={from} />
                  {name !== plant.scientificName && (
                    <div className="text-[11px] italic text-ink-muted">{plant.scientificName}</div>
                  )}
                </td>
                <td className="py-3.5 px-4 text-ink-soft">{plant.family || dash}</td>
                <td className="py-3.5 px-4 text-ink-soft">{textProperty(plant, 'growth_habit') ?? dash}</td>
                <td className="py-3.5 px-4">
                  <PlantStratumBadge text={textProperty(plant, 'stratum')} />
                </td>
                <td className="py-3.5 px-4 text-ink-soft whitespace-nowrap">
                  {textProperty(plant, 'hardiness_zone') ?? dash}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PlantGrid({ plants, language, from }: { plants: CatalogPlant[]; language: Language; from: string }) {
  const { t } = useTranslation();
  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 p-6">
      {plants.map((plant) => {
        const name = plantDisplayName(plant, language);
        const habit = textProperty(plant, 'growth_habit');
        return (
          <li key={plant.id} className="flex flex-col rounded border border-line bg-surface p-3">
            <p className="rounded bg-brand-50 px-3 py-4 text-[11px] font-semibold uppercase tracking-wider text-brand-fg">
              {t('catalog.botanicalRecord')}
              {habit && ` / ${habit}`}
            </p>
            <h2 className="mt-3 text-base font-semibold text-ink">{name}</h2>
            {name !== plant.scientificName && <p className="text-xs italic text-ink-muted">{plant.scientificName}</p>}
            <p className="mt-1 text-xs text-ink-soft">{plant.family || t('catalog.notSpecified')}</p>
            <div className="mt-auto flex items-center justify-between gap-2 pt-3">
              <PlantStratumBadge text={textProperty(plant, 'stratum')} />
              <Link
                to={`/plants/${encodeURIComponent(plant.id)}`}
                state={{ from }}
                className="text-xs font-semibold text-brand-fg hover:underline"
              >
                {t('catalog.viewDetails')}
                <span className="sr-only">: {name}</span>
              </Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default function PlantsPage() {
  const { t, i18n } = useTranslation();
  const format = useFormat();
  const location = useLocation();
  const language = i18n.language as Language;
  const updateParams = useUpdateSearchParams();

  // Read-only here: the search field lives in the top bar (`TopBar`) and writes `q`.
  const [query] = useSearchParam('q');
  const [family, setFamily] = useSearchParam(FACET_PARAMS.family);
  const [habit, setHabit] = useSearchParam(FACET_PARAMS.growth_habit);
  const [stratum, setStratum] = useSearchParam(FACET_PARAMS.stratum);
  const [zone, setZone] = useSearchParam(FACET_PARAMS.hardiness_zone);
  const [sort, setSort] = useSearchParam('sort', 'asc');
  const [viewParam, setView] = useSearchParam('view', 'list');
  const [sizeParam, setSize] = useSearchParam('size', String(DEFAULT_PAGE_SIZE));

  const view = viewParam === 'grid' ? 'grid' : 'list';
  const pageSize = (PAGE_SIZES as readonly number[]).includes(Number(sizeParam))
    ? Number(sizeParam)
    : DEFAULT_PAGE_SIZE;
  const searching = [...query.trim()].length >= MIN_SEARCH_LENGTH;

  const filters = useMemo<PlantListFilters>(() => {
    const values: Record<string, string[]> = {};
    if (habit) values.growth_habit = [habit];
    if (stratum) values.stratum = [stratum];
    if (zone) values.hardiness_zone = [zone];
    return {
      q: query,
      family: family ? [family] : [],
      values,
      order: sort === 'desc' ? '-scientific_name' : 'scientific_name',
      pageSize,
    };
  }, [query, family, habit, stratum, zone, sort, pageSize]);

  const result = useCatalogPlants(filters);
  const { plants, loading, error, pageIndex, totalCount } = result;
  const hasFilters = Boolean(query || family || habit || stratum || zone);
  const resetFilters = () => updateParams({ q: null, family: null, habit: null, stratum: null, zone: null });

  const from = pageIndex * pageSize + 1;
  const to = pageIndex * pageSize + plants.length;
  const pages = totalCount !== undefined ? Math.max(1, Math.ceil(totalCount / pageSize)) : undefined;
  const unpublished = error?.error === 'notFound';
  const tokenExpired = error?.error === 'validation' && pageIndex > 0;

  let body;
  if (error && unpublished) {
    body = (
      <div className="p-10 text-center">
        <Sprout size={32} aria-hidden className="mx-auto text-ink-faint" />
        <h2 className="mt-3 text-base font-semibold text-ink">{t('catalog.unpublished.title')}</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-ink-muted">{t('catalog.unpublished.message')}</p>
      </div>
    );
  } else if (error) {
    body = (
      <div role="alert" className="p-8 text-center text-sm text-danger-fg">
        <p>{tokenExpired ? t('catalog.tokenExpired') : t('catalog.loadFailed', { reason: apiErrorMessage(error) })}</p>
        <Button
          variant="secondary"
          icon={RefreshCw}
          className="mt-3 min-h-11"
          onClick={() => result.retry(tokenExpired)}
        >
          {tokenExpired ? t('catalog.startOver') : t('api.retry')}
        </Button>
      </div>
    );
  } else if (!loading && plants.length === 0) {
    body = (
      <div className="p-10 text-center">
        <SearchX size={32} aria-hidden className="mx-auto text-ink-faint" />
        <h2 className="mt-3 text-base font-semibold text-ink">{t('catalog.empty.title')}</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-ink-muted">{t('catalog.empty.message')}</p>
        {hasFilters && (
          <Button variant="secondary" icon={RefreshCw} className="mt-4 min-h-11" onClick={resetFilters}>
            {t('catalog.filters.reset')}
          </Button>
        )}
      </div>
    );
  } else if (view === 'grid') {
    body = <PlantGrid plants={plants} language={language} from={location.search} />;
  } else {
    body = <PlantTable plants={plants} language={language} from={location.search} />;
  }

  return (
    <>
      <PageHeader title={t('nav.plants.title')} subtitle={t('nav.plants.subtitle')} />

      <Card className="mb-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <FacetSelect facet="family" label={t('catalog.filters.family')} value={family} onChange={setFamily} />
          <FacetSelect
            facet="growth_habit"
            label={t('catalog.filters.growthHabit')}
            value={habit}
            onChange={setHabit}
          />
          <FacetSelect facet="stratum" label={t('catalog.filters.stratum')} value={stratum} onChange={setStratum} />
          <div className="relative">
            <FacetSelect facet="hardiness_zone" label={t('catalog.filters.zone')} value={zone} onChange={setZone} />
            {/* Sits on the label line, outside the <label>, so it stays a separate control. */}
            <HardinessZoneLegend selectedZone={zone || undefined} className="absolute right-0 -top-1.5" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
          <ViewToggle view={view} onChange={setView} />
          {hasFilters && (
            <Button variant="ghost" icon={RefreshCw} className="min-h-11" onClick={resetFilters}>
              {t('catalog.filters.reset')}
            </Button>
          )}
        </div>
      </Card>

      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <output aria-live="polite" className="text-xs text-ink-muted">
          {loading
            ? t('catalog.loading')
            : plants.length > 0 &&
              (totalCount !== undefined
                ? t('catalog.showing', {
                    from: format.number(from, 0),
                    to: format.number(to, 0),
                    total: format.number(totalCount, 0),
                  })
                : t('catalog.showingUnknownTotal', { from: format.number(from, 0), to: format.number(to, 0) }))}
        </output>
        {searching ? (
          <p className="text-xs text-ink-muted">{t('catalog.sort.relevance')}</p>
        ) : (
          <SelectField
            className="w-40"
            label={t('catalog.sort.label')}
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="asc">{t('catalog.sort.asc')}</option>
            <option value="desc">{t('catalog.sort.desc')}</option>
          </SelectField>
        )}
      </div>

      <Card flush className={cn(loading && 'opacity-60 transition-opacity')}>
        <div aria-busy={loading}>{body}</div>
      </Card>

      {!error && (plants.length > 0 || pageIndex > 0) && (
        <nav
          aria-label={t('catalog.pagination')}
          className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-line pt-4"
        >
          <SelectField
            className="w-40"
            label={t('catalog.pageSize')}
            value={String(pageSize)}
            onChange={(e) => setSize(e.target.value)}
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </SelectField>
          <div className="flex items-center gap-3">
            <Button
              variant="secondary"
              size="md"
              icon={ChevronLeft}
              className="min-h-11"
              disabled={!result.hasPrevious || loading}
              onClick={result.previous}
            >
              {t('catalog.previous')}
            </Button>
            <span className="text-xs text-ink-soft whitespace-nowrap">
              {pages !== undefined
                ? t('catalog.pageOf', { page: pageIndex + 1, pages })
                : t('catalog.page', { page: pageIndex + 1 })}
            </span>
            <Button
              variant="secondary"
              size="md"
              className="min-h-11"
              disabled={!result.hasNext || loading}
              onClick={result.next}
            >
              {t('catalog.next')}
              <ChevronRight size={14} aria-hidden />
            </Button>
          </div>
        </nav>
      )}
    </>
  );
}
