export type LengthUnit = "mm" | "cm" | "m";

export const LENGTH_UNITS: readonly LengthUnit[] = ["mm", "cm", "m"];

/** How measured values are displayed and exported. */
export interface DisplaySettings {
  lengthUnit: LengthUnit;
  decimals: number;
}

export const DEFAULT_DISPLAY: DisplaySettings = { lengthUnit: "m", decimals: 2 };

const PER_METER: Record<LengthUnit, number> = { mm: 1000, cm: 100, m: 1 };

export function toMeters(value: number, unit: LengthUnit): number {
  return value / PER_METER[unit];
}

export function fromMeters(meters: number, unit: LengthUnit): number {
  return meters * PER_METER[unit];
}

export function fromSquareMeters(squareMeters: number, unit: LengthUnit): number {
  return squareMeters * PER_METER[unit] ** 2;
}

const formatters = new Map<string, Intl.NumberFormat>();

/** French number formatting: decimal comma, optional thin-space grouping. */
export function formatNumber(value: number, decimals: number, grouping = true): string {
  const key = `${decimals}-${grouping}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat("fr-FR", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: grouping,
    });
    formatters.set(key, formatter);
  }
  const text = formatter.format(value);
  return text === `-${formatter.format(0)}` ? formatter.format(0) : text;
}

export const NO_VALUE = "—";

export function formatLength(meters: number | null | undefined, settings: DisplaySettings): string {
  if (meters == null) return NO_VALUE;
  return `${formatNumber(fromMeters(meters, settings.lengthUnit), settings.decimals)} ${settings.lengthUnit}`;
}

export function formatArea(
  squareMeters: number | null | undefined,
  settings: DisplaySettings,
): string {
  if (squareMeters == null) return NO_VALUE;
  return `${formatNumber(fromSquareMeters(squareMeters, settings.lengthUnit), settings.decimals)} ${settings.lengthUnit}²`;
}

/** Parses a user-typed decimal ("3,5", "3.5", "1 234,5"); returns null when invalid. */
export function parseDecimal(text: string): number | null {
  const normalized = text.replace(/[\s  ]/g, "").replace(",", ".");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}
