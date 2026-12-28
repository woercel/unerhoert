import { Language } from '../../core/i18n/language';

const NONE = '–';

const number = (language: Language, value: number, digits: number) =>
  value.toLocaleString(language, { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** A rate as it reads best: "128 kbit/s" or "4.6 Mbit/s". */
export function rate(language: Language, kbps: number | null): string {
  if (kbps === null) return NONE;
  return kbps < 1000 ? `${Math.round(kbps)} kbit/s` : `${number(language, kbps / 1000, 1)} Mbit/s`;
}

/** The same for tight places: "128 k" or "4.6 M". */
export function shortRate(language: Language, kbps: number): string {
  return kbps < 1000 ? `${Math.round(kbps)} k` : `${number(language, kbps / 1000, 1)} M`;
}

export function percent(language: Language, value: number | null): string {
  return value === null ? NONE : `${number(language, value, value > 0 && value < 10 ? 1 : 0)} %`;
}

export function milliseconds(value: number | null): string {
  return value === null ? NONE : `${value} ms`;
}
