type Json = Record<string, unknown>;

const property = (code: string, category: string, value: unknown, unit = '', source = 'treeline'): Json => ({
  code,
  category,
  known: value !== null,
  ...(typeof value === 'number' ? { number: value } : typeof value === 'string' ? { text: value } : {}),
  value,
  unit,
  source,
  observationId: `obs-${code}`,
  alternativeCount: 0,
  verified: false,
});

const plant = (
  id: string,
  scientificName: string,
  commonName: string,
  family: string,
  props: Json[],
  extra: Json = {},
): Json => ({
  id,
  scientificName,
  commonName,
  family,
  familyCommonName: '',
  genus: scientificName.split(' ')[0],
  rank: 'species',
  author: '',
  origin: 'imported',
  visibility: 'public',
  reviewStatus: 'not_required',
  ownerId: '',
  properties: props,
  unknownProperties: [],
  sources: ['treeline'],
  catalogVersion: 'v1',
  createdAt: '2026-12-12T10:00:00Z',
  updatedAt: '2026-12-12T10:00:00Z',
  names: [],
  references: [],
  distributions: [],
  revision: 1,
  hasPrivateOverlay: false,
  ...extra,
});

export const CATALOG_PLANTS: Json[] = [
  plant(
    'pl-apple',
    'Malus domestica',
    'Apple',
    'Rosaceae',
    [
      property('stratum', 'syntropic', 'High'),
      property('growth_habit', 'growth', 'Tree'),
      property('hardiness_zone', 'environment', '5a'),
      property('max_height_cm', 'growth', 800, 'cm'),
      property('calories_per_kg', 'production', 520, 'kcal/kg'),
      property('fruit_months', 'growth', null),
      { ...property('harvest_months', 'growth', null), known: true, integers: { values: [9, 10] }, value: [9, 10] },
      { ...property('edible', 'production', null), known: true, boolean: true, value: true, verified: true },
    ],
    {
      unknownProperties: ['toxicity', 'water_requirement'],
      names: [
        { name: 'Malus domestica', kind: 'scientific', language: '', source: 'trefle' },
        { name: 'Apfel', kind: 'common', language: 'de', source: 'treeline' },
        { name: 'Apple', kind: 'common', language: 'en', source: 'treeline' },
      ],
      distributions: [{ region: 'Caucasus', regionCode: 'CAU', establishment: 'native', source: 'trefle' }],
      references: [
        {
          source: 'trefle',
          idType: 'trefle_species',
          externalId: '1234',
          url: 'https://trefle.io/api/v1/species/1234',
          citation: '',
          license: 'ODbL',
          licenseUrl: '',
        },
        {
          source: 'legacy',
          idType: 'note',
          externalId: 'x',
          url: 'javascript:alert(1)',
          citation: '',
          license: '',
          licenseUrl: '',
        },
      ],
    },
  ),
  plant('pl-bean', 'Phaseolus vulgaris', 'Common bean', 'Fabaceae', [
    property('stratum', 'syntropic', 'Low'),
    property('growth_habit', 'growth', 'Forb/herb'),
  ]),
  plant('pl-carrot', 'Daucus carota', 'Carrot', 'Apiaceae', [
    property('stratum', 'syntropic', 'Low'),
    property('growth_habit', 'growth', 'Forb/herb'),
  ]),
  plant('pl-hazel', 'Corylus avellana', 'Hazel', 'Betulaceae', [
    property('stratum', 'syntropic', 'Medium'),
    property('growth_habit', 'growth', 'Shrub'),
    property('hardiness_zone', 'environment', '4a'),
  ]),
  plant('pl-clover', 'Trifolium repens', 'White clover', 'Fabaceae', [
    property('stratum', 'syntropic', 'ground cover'),
    property('growth_habit', 'growth', 'Forb/herb'),
  ]),
];
