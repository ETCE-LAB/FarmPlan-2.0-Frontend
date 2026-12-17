import { describe, expect, it } from 'vitest';
import { catalogPlantSchema, plantQueryString, type PropertyValue } from '@farm/lib/api/catalog';
import { CATALOG_PLANTS } from '@farm/test/catalogFixtures';
import {
  groupProperties,
  humanizeCode,
  monthNames,
  plantDisplayName,
  stratumLayer,
  textProperty,
  unitLabel,
} from './catalog';

const apple = catalogPlantSchema.parse(CATALOG_PLANTS[0]);

describe('catalogPlantSchema', () => {
  it('reads the gateway shape and tolerates missing optional parts', () => {
    expect(apple.properties.find((p) => p.code === 'harvest_months')?.value).toEqual([9, 10]);
    const minimal = catalogPlantSchema.parse({ id: 'x', scientificName: 'Abies alba' });
    expect(minimal).toMatchObject({ commonName: '', properties: [], names: [], catalogVersion: '' });
    expect(catalogPlantSchema.safeParse({ scientificName: 'no id' }).success).toBe(false);
  });
});

describe('plantQueryString', () => {
  it('lists with filters, sort and paging', () => {
    const { path, search } = plantQueryString({
      q: 'a',
      family: ['Rosaceae', 'Fabaceae'],
      values: { stratum: ['High', 'Low'], growth_habit: [] },
      order: '-scientific_name',
      pageSize: 24,
      pageToken: 'tok',
      version: 'v3',
      includeTotal: true,
    });
    expect(path).toBe('/v1/catalog/plants');
    expect(search.getAll('family')).toEqual(['Rosaceae', 'Fabaceae']);
    expect(search.getAll('value')).toEqual(['stratum:High|Low']);
    expect(search.get('q')).toBeNull();
    expect(Object.fromEntries([...search].filter(([k]) => !['family', 'value'].includes(k)))).toEqual({
      orderBy: '-scientific_name',
      pageSize: '24',
      pageToken: 'tok',
      version: 'v3',
      includeTotal: 'true',
    });
  });

  it('searches from two characters and then leaves ordering to relevance', () => {
    const { path, search } = plantQueryString({ q: ' ap ', order: '-scientific_name' });
    expect(path).toBe('/v1/catalog/plants/search');
    expect(search.get('q')).toBe('ap');
    expect(search.has('orderBy')).toBe(false);
  });

  it('drops values the code:a|b syntax cannot carry', () => {
    expect(plantQueryString({ values: { stratum: ['a|b'] } }).search.has('value')).toBe(false);
  });
});

describe('display helpers', () => {
  it('prefers a common name in the UI language', () => {
    expect(plantDisplayName(apple, 'de')).toBe('Apfel');
    expect(plantDisplayName(apple, 'en')).toBe('Apple');
    expect(plantDisplayName({ names: [], commonName: '', scientificName: 'Abies alba' }, 'de')).toBe('Abies alba');
  });

  it('maps known stratum texts and leaves others unrecognized', () => {
    expect(stratumLayer('High')).toBe('HIGH');
    expect(stratumLayer(' canopy ')).toBe('HIGH');
    expect(stratumLayer('Mid')).toBe('MEDIUM');
    expect(stratumLayer('ground')).toBe('LOW');
    expect(stratumLayer('ground cover')).toBeNull();
    expect(stratumLayer(undefined)).toBeNull();
  });

  it('reads known text properties only', () => {
    expect(textProperty(apple, 'stratum')).toBe('High');
    expect(textProperty(apple, 'fruit_months')).toBeUndefined();
    expect(textProperty(apple, 'max_height_cm')).toBeUndefined();
  });

  it('groups known properties by category in display order', () => {
    const prop = (code: string, category: string, known = true): PropertyValue => ({
      code,
      category,
      known,
      value: known ? 'x' : null,
      unit: '',
      source: '',
      verified: false,
      alternativeCount: 0,
    });
    const groups = groupProperties([
      prop('a', 'environment'),
      prop('b', 'custom'),
      prop('c', 'syntropic'),
      prop('d', 'syntropic', false),
    ]);
    expect(groups.map((g) => [g.category, g.properties.map((p) => p.code)])).toEqual([
      ['syntropic', ['c']],
      ['environment', ['a']],
      ['custom', ['b']],
    ]);
  });

  it('formats codes, months and units', () => {
    expect(humanizeCode('max_height_cm')).toBe('Max height cm');
    expect(monthNames([1, 13, 0, 12], 'en')).toEqual(['Jan', 'Dec']);
    expect(unitLabel('degC')).toBe('°C');
    expect(unitLabel('pH')).toBe('');
    expect(unitLabel('cm')).toBe('cm');
  });
});
