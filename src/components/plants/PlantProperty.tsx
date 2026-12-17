import { useTranslation } from 'react-i18next';
import { Badge } from '@farm/components/ui/Badge';
import type { PropertyValue } from '@farm/lib/api/catalog';
import { monthNames, stratumLayer, unitLabel } from '@farm/lib/catalog';
import { useFormat } from '@farm/lib/format';
import { StratumBadge } from './StratumBadge';

export function PropertyValueText({ property }: { property: PropertyValue }) {
  const { t, i18n } = useTranslation();
  const format = useFormat();
  const { value, unit, code } = property;

  if (value === null) return <>{t('catalog.notSpecified')}</>;
  if (typeof value === 'boolean') return <>{value ? t('catalog.detail.yes') : t('catalog.detail.no')}</>;
  if (Array.isArray(value)) {
    const items = code.endsWith('_months')
      ? monthNames(
          value.filter((v): v is number => typeof v === 'number'),
          i18n.language,
        )
      : value.map(String);
    return <>{items.join(', ')}</>;
  }
  if (typeof value === 'number') {
    const suffix = unit === 'kg/plant/year' ? t('catalog.units.kgPerPlantYear') : unitLabel(unit);
    return <>{suffix ? `${format.number(value, 2)} ${suffix}` : format.number(value, 2)}</>;
  }
  return <>{value}</>;
}

export function PlantStratumBadge({ text }: { text: string | undefined }) {
  const { t } = useTranslation();
  const layer = stratumLayer(text);
  if (layer) return <StratumBadge stratum={layer} />;
  if (!text) return <span className="text-ink-muted">{t('catalog.notSpecified')}</span>;
  return <Badge tone="neutral">{text}</Badge>;
}
