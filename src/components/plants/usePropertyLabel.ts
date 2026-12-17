import { useTranslation } from 'react-i18next';
import { humanizeCode } from '@farm/lib/catalog';

const LABELLED = [
  'stratum',
  'succession_stage',
  'shade_tolerance',
  'nitrogen_fixation',
  'ecological_functions',
  'plant_spacing_cm',
  'row_spacing_cm',
  'min_spacing_cm',
  'typical_share_pct',
  'growth_habit',
  'growth_form',
  'growth_rate',
  'duration',
  'avg_height_cm',
  'max_height_cm',
  'max_width_cm',
  'lifespan_years',
  'maturity_years',
  'days_to_harvest',
  'growth_months',
  'bloom_months',
  'fruit_months',
  'harvest_months',
  'hardiness_zone',
  'opt_min_ph',
  'opt_max_ph',
  'opt_min_temp_c',
  'opt_max_temp_c',
  'abs_min_temp_c',
  'opt_min_rainfall_mm',
  'opt_max_rainfall_mm',
  'light_index',
  'water_requirement',
  'frost_tolerance',
  'soil_texture',
  'edible',
  'edible_parts',
  'vegetable',
  'calories_per_kg',
  'expected_yield_kg',
  'purpose',
  'toxicity',
  'flower_colors',
  'foliage_colors',
  'leaf_retention',
  'distribution_summary',
] as const;
type LabelledCode = (typeof LABELLED)[number];
const isLabelled = (code: string): code is LabelledCode => (LABELLED as readonly string[]).includes(code);

export function usePropertyLabel() {
  const { t } = useTranslation();
  return (code: string) => (isLabelled(code) ? t(`catalog.properties.${code}`) : humanizeCode(code));
}
