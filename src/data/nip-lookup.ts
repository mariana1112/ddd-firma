import { todayWarsaw } from '../lib/dates';
import { isValidNip } from '../lib/validators';

/**
 * Wyszukiwarka firmy po NIP w wykazie podatników VAT Ministerstwa Finansów („biała lista”, wl-api.mf.gov.pl).
 * Darmowa, bez klucza; wysyłamy tylko NIP. Zwraca nazwę, adres i status VAT (np. „Czynny”); firm spoza wykazu
 * (niebędących podatnikami VAT) nie znajdzie.
 */
export const WHITE_LIST_URL = 'https://wl-api.mf.gov.pl/api/search/nip';

export interface NipCompany {
  name: string;
  /** Adres działalności (albo siedziby), np. „Świętokrzyska 12, 00-916 Warszawa”. */
  address: string;
  /** Status VAT z wykazu: „Czynny”, „Zwolniony”, „Niezarejestrowany”. */
  statusVat: string;
  active: boolean;
}

/** „ŚWIĘTOKRZYSKA 12, 00-916 WARSZAWA” -> „Świętokrzyska 12, 00-916 Warszawa” (adres z wykazu jest wielkimi literami). */
export function prettyAddress(text: string): string {
  return text
    .toLocaleLowerCase('pl-PL')
    .replace(/(^|[\s,.\-/(])(\p{L})/gu, (_, sep: string, letter: string) => sep + letter.toLocaleUpperCase('pl-PL'))
    .replace(/\b(Ul|Al|Os|Pl)\.\s/g, (m) => m.toLowerCase())
    // Rzymskie cyfry w nazwach (Jana Pawła II, III Maja) zostają wielkimi literami.
    .replace(/(^|\s)([IVX][ivx]+)(?=[\s,]|$)/g, (_, sep: string, n: string) => sep + n.toUpperCase())
    .trim();
}

/** Odpowiedź wykazu -> firma; null, gdy NIP-u nie ma w wykazie. */
export function parseWhiteList(json: unknown): NipCompany | null {
  const subject = (json as { result?: { subject?: Record<string, unknown> | null } })?.result?.subject;
  if (!subject || typeof subject.name !== 'string') return null;
  const address = (typeof subject.workingAddress === 'string' && subject.workingAddress) || (typeof subject.residenceAddress === 'string' && subject.residenceAddress) || '';
  const statusVat = typeof subject.statusVat === 'string' ? subject.statusVat : '';
  return { name: subject.name.trim(), address: prettyAddress(address), statusVat, active: statusVat === 'Czynny' };
}

/**
 * Wyszukiwarka firm na biznes.gov.pl (CEIDG i KRS) z wpisanym NIP-em: pełna nazwa firmy także przy jednoosobowej
 * działalności, której biała lista nie podaje. Bez NIP-u: pusta wyszukiwarka.
 */
export function ceidgSearchUrl(nip: string): string {
  const digits = nip.replace(/\D/g, '');
  const base = 'https://www.biznes.gov.pl/pl/wyszukiwarka-firm/';
  return digits ? `${base}?nip=${digits}&searchType=advanced` : base;
}

export class NipLookupError extends Error {}

/** Szuka firmy po NIP (dzisiejszy stan wykazu). Null: nie ma w wykazie. Błąd: zły NIP, brak internetu, limit. */
export async function lookupNip(nip: string, fetcher: typeof fetch = fetch): Promise<NipCompany | null> {
  const digits = nip.replace(/\D/g, '');
  if (!isValidNip(digits)) throw new NipLookupError('NIP jest niepoprawny. Sprawdź go z klientem.');
  let response: Response;
  try {
    response = await fetcher(`${WHITE_LIST_URL}/${digits}?date=${todayWarsaw()}`, { headers: { Accept: 'application/json' } });
  } catch {
    throw new NipLookupError('Brak połączenia z wykazem podatników VAT. Sprawdź internet i spróbuj ponownie.');
  }
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (json as { message?: string } | null)?.message ?? '';
    if (response.status === 429 || /limit/i.test(message)) throw new NipLookupError('Wykaz podatników VAT chwilowo nie odpowiada (dzienny limit zapytań). Spróbuj później.');
    throw new NipLookupError(`Wykaz podatników VAT nie odpowiedział${message ? `: ${message}` : ''}. Spróbuj ponownie.`);
  }
  return parseWhiteList(json);
}
