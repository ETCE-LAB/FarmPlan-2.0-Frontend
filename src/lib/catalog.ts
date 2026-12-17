import type { CatalogPlant, PropertyValue } from '@farm/lib/api/catalog';
import type { Language, StrataLayer } from '@farm/types';

export function findProperty(plant: Pick<CatalogPlant, 'properties'>, code: string): PropertyValue | undefined {
  return plant.properties.find((p) => p.code === code && p.known && p.value !== null);
}

export function textProperty(plant: Pick<CatalogPlant, 'properties'>, code: string): string | undefined {
  const value = findProperty(plant, code)?.value;
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function plantDisplayName(
  plant: Pick<CatalogPlant, 'names' | 'commonName' | 'scientificName'>,
  language: Language,
): string {
  const localized = plant.names.find(
    (n) => n.kind === 'common' && n.language.toLowerCase().split(/[-_]/)[0] === language && n.name.trim(),
  );
  return localized?.name.trim() || plant.commonName.trim() || plant.scientificName;
}

const STRATUM_ALIASES: Record<string, StrataLayer> = {
  emergent: 'EMERGENT',
  high: 'HIGH',
  canopy: 'HIGH',
  medium: 'MEDIUM',
  mid: 'MEDIUM',
  middle: 'MEDIUM',
  low: 'LOW',
  ground: 'LOW',
};

export function stratumLayer(text: string | undefined): StrataLayer | null {
  if (!text) return null;
  return STRATUM_ALIASES[text.trim().toLowerCase()] ?? null;
}

export const PROPERTY_CATEGORIES = [
  'syntropic',
  'growth',
  'environment',
  'production',
  'morphology',
  'distribution',
] as const;
export type PropertyCategory = (typeof PROPERTY_CATEGORIES)[number];

export const isPropertyCategory = (value: string): value is PropertyCategory =>
  (PROPERTY_CATEGORIES as readonly string[]).includes(value);

export function groupProperties(properties: PropertyValue[]): { category: string; properties: PropertyValue[] }[] {
  const groups = new Map<string, PropertyValue[]>();
  for (const property of properties) {
    if (!property.known || property.value === null) continue;
    const list = groups.get(property.category) ?? [];
    list.push(property);
    groups.set(property.category, list);
  }
  const rank = (category: string) => {
    const index = (PROPERTY_CATEGORIES as readonly string[]).indexOf(category);
    return index === -1 ? PROPERTY_CATEGORIES.length : index;
  };
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([category, list]) => ({ category, properties: list }));
}

export function humanizeCode(code: string): string {
  const text = code.replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function monthNames(months: number[], locale: string): string[] {
  const formatter = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
  return months
    .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12)
    .map((m) => formatter.format(new Date(Date.UTC(2000, m - 1, 1))));
}

const UNIT_LABELS: Record<string, string> = {
  degC: '°C',
  m2: 'm²',
  'mm/year': 'mm/a',
  'h/day': 'h/d',
  index: '',
  pH: '',
};

export const unitLabel = (unit: string): string => (unit in UNIT_LABELS ? UNIT_LABELS[unit] : unit);
