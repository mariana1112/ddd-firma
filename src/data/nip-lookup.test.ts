import { describe, expect, it } from 'vitest';
import { lookupNip, NipLookupError, parseWhiteList, prettyAddress } from './nip-lookup';

const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('wyszukiwarka firmy po NIP (biała lista VAT)', () => {
  it('adres z wykazu ładnie: „ŚWIĘTOKRZYSKA 12, 00-916 WARSZAWA”', () => {
    expect(prettyAddress('ŚWIĘTOKRZYSKA 12, 00-916 WARSZAWA')).toBe('Świętokrzyska 12, 00-916 Warszawa');
    expect(prettyAddress('UL. JANA PAWŁA II 5/3, 80-001 GDAŃSK-OLIWA')).toBe('ul. Jana Pawła II 5/3, 80-001 Gdańsk-Oliwa');
  });

  it('firma znaleziona: nazwa, adres działalności (albo siedziby) i status VAT', async () => {
    const found = await lookupNip('526-025-02-74', reply(200, { result: { subject: { name: 'MINISTERSTWO FINANSÓW', statusVat: 'Czynny', workingAddress: null, residenceAddress: 'ŚWIĘTOKRZYSKA 12, 00-916 WARSZAWA' } } }));
    expect(found).toEqual({ name: 'MINISTERSTWO FINANSÓW', address: 'Świętokrzyska 12, 00-916 Warszawa', statusVat: 'Czynny', active: true });
    expect(parseWhiteList({ result: { subject: { name: 'X', statusVat: 'Zwolniony', workingAddress: 'DŁUGA 1, 80-001 GDAŃSK' } } })).toMatchObject({ active: false, address: 'Długa 1, 80-001 Gdańsk' });
  });

  it('brak w wykazie: null; zły NIP, brak internetu i limit: komunikat', async () => {
    expect(await lookupNip('5260250274', reply(200, { result: { subject: null } }))).toBeNull();
    await expect(lookupNip('1234567890', reply(200, {}))).rejects.toThrow('niepoprawny');
    const offline = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    await expect(lookupNip('5260250274', offline)).rejects.toThrow(NipLookupError);
    await expect(lookupNip('5260250274', reply(429, { message: 'limit' }))).rejects.toThrow('limit');
  });
});

describe('przejście do wyszukiwarki firm (CEIDG)', () => {
  it('z NIP-em w adresie albo pusta wyszukiwarka', async () => {
    const { ceidgSearchUrl } = await import('./nip-lookup');
    expect(ceidgSearchUrl('526-025-02-74')).toBe('https://www.biznes.gov.pl/pl/wyszukiwarka-firm/?nip=5260250274&searchType=advanced');
    expect(ceidgSearchUrl('')).toBe('https://www.biznes.gov.pl/pl/wyszukiwarka-firm/');
  });
});
