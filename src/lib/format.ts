import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { m2ToHa } from '@farm/lib/geo';
import type { NumericRange } from '@farm/types';

export function createFormatters(locale: string) {
  const number = (value: number, maximumFractionDigits = 1) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits }).format(value);

  return {
    number,
    range: ({ min, max }: NumericRange, unit: string) =>
      min === max ? `${number(min)} ${unit}` : `${number(min)}–${number(max)} ${unit}`,
    hectares: (m2: number, digits = 2) => `${number(m2ToHa(m2), digits)} ha`,
    squareMetres: (m2: number) => `${number(m2, 0)} m²`,
    metres: (m: number) => (m >= 1000 ? `${number(m / 1000, 2)} km` : `${number(m, 0)} m`),
    celsius: (value: number) => `${number(value)} °C`,
    /** ISO timestamp as a localized date and time; empty input stays empty. */
    dateTime: (iso: string) =>
      iso ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : '',
    /** Byte counts in binary units (KiB, MiB, GiB). */
    bytes: (value: number) => {
      const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
      let index = 0;
      let scaled = value;
      while (scaled >= 1024 && index < units.length - 1) {
        scaled /= 1024;
        index += 1;
      }
      return `${number(scaled, index === 0 ? 0 : 1)} ${units[index]}`;
    },
  };
}

export function useFormat() {
  const { i18n } = useTranslation();
  return useMemo(() => createFormatters(i18n.language), [i18n.language]);
}
