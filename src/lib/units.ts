import type { Unit } from './types';

const LB = 0.45359237;

export function toKg(v: number, unit: Unit): number {
  return unit === 'lb' ? v * LB : v;
}

export function fromKg(kg: number, unit: Unit): number {
  return unit === 'lb' ? kg / LB : kg;
}

/** 102.058 kg -> "225" when shown in lb; keeps one decimal only when it matters. */
export function fmtWeight(kg: number | null | undefined, unit: Unit, withUnit = true): string {
  if (kg === null || kg === undefined) return '';
  const v = fromKg(kg, unit);
  const r = Math.round(v * 10) / 10;
  const s = Math.abs(r - Math.round(r)) < 0.05 ? String(Math.round(r)) : r.toFixed(1);
  return withUnit ? `${s} ${unit}` : s;
}

export function fmtDuration(s: number | null | undefined): string {
  if (!s) return '';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.round(s % 60);
  if (h) return `${h}h ${m}m`;
  if (m) return sec ? `${m}:${String(sec).padStart(2, '0')}` : `${m} min`;
  return `${sec}s`;
}

export function fmtDistance(m: number | null | undefined, unit: Unit): string {
  if (!m) return '';
  if (unit === 'lb') {
    const mi = m / 1609.344;
    return mi >= 0.1 ? `${(Math.round(mi * 100) / 100).toString()} mi` : `${Math.round(m * 1.0936)} yd`;
  }
  return m >= 1000 ? `${(Math.round(m / 10) / 100).toString()} km` : `${Math.round(m)} m`;
}

export function defaultUnit(): Unit {
  const loc = (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
  return /^(en-US|en-LR|my)/i.test(loc) ? 'lb' : 'kg';
}

/** Estimates are shown to the nearest whole unit. */
export function fmtEstimate(kg: number | null | undefined, unit: Unit): string {
  if (!kg) return '';
  return `${Math.round(fromKg(kg, unit))} ${unit}`;
}
