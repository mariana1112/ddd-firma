import type { PayBucket, Visit } from './types';

/**
 * Płatność rozbita na formy do raportów: „gotówka + BLIK” to dwie kwoty (BLIK z blikPart, reszta gotówką), inne
 * formy w całości. Bez formy albo kwoty: nic.
 */
export function payParts(visit: Pick<Visit, 'payMethod' | 'amount' | 'blikPart'>): Array<[PayBucket, number]> {
  if (!visit.payMethod || !visit.amount) return [];
  if (visit.payMethod !== 'gotowka_blik') return [[visit.payMethod, visit.amount]];
  const blik = Math.min(Math.max(visit.blikPart ?? 0, 0), Math.max(visit.amount, 0));
  return ([['gotowka', visit.amount - blik], ['blik', blik]] as Array<[PayBucket, number]>).filter(([, amount]) => amount !== 0);
}

/** Część płatności w danej formie (np. ile BLIK-iem); 0, gdy tej formy nie było. */
export const payPart = (visit: Pick<Visit, 'payMethod' | 'amount' | 'blikPart'>, bucket: PayBucket): number =>
  payParts(visit).find(([m]) => m === bucket)?.[1] ?? 0;

/** Czy „gotówka + BLIK” ma poprawny podział: BLIK więcej niż 0 i mniej niż cała kwota. */
export function splitValid(visit: Pick<Visit, 'payMethod' | 'amount' | 'blikPart'>): boolean {
  if (visit.payMethod !== 'gotowka_blik') return true;
  return Boolean(visit.amount && visit.blikPart && visit.blikPart > 0 && visit.blikPart < visit.amount);
}
