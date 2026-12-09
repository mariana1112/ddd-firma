import { describe, expect, it } from 'vitest';
import { driveMinutes, freeSlots, travelMinutes, withinDay, type DayStop } from './geo';
import { parseAddress } from './workday';
import { untilText } from '../features/agenda-row';

const gdansk = { lat: 54.352, lng: 18.6466 };
const gdynia = { lat: 54.5189, lng: 18.5305 };
const stop = (time: string, point = gdansk): DayStop => ({ start: `2026-12-10T${time}`, durationMin: 60, label: '', city: '', point });

describe('dojazdy i dzień pracy', () => {
  it('dojazd: co najmniej 15 min jazdy plus 10 min na parkowanie; sama miejscowość co najmniej 25 min jazdy', () => {
    expect(travelMinutes(0)).toBe(15);
    expect(driveMinutes(gdansk, gdansk)).toBe(25);
    // Dwa adresy w Gdańsku, ulicy nie znaleziono (środek miejscowości): nie 10 minut jak wcześniej.
    expect(driveMinutes({ ...gdansk, approx: true }, gdansk)).toBe(35);
    expect(driveMinutes(null, gdansk)).toBe(30);
    // Gdańsk–Gdynia ok. 20 km w linii prostej: ok. 52 min jazdy + 10 min.
    expect(driveMinutes(gdansk, gdynia)).toBeGreaterThan(55);
  });

  it('pierwszy zabieg po dojeździe z domu, ostatni tak, żeby wrócić na koniec dnia', () => {
    const day = { startMin: 7 * 60 + 30, endMin: 18 * 60, home: gdynia, endPoint: gdynia };
    const toHome = driveMinutes(gdynia, gdansk);
    // Start 7:30 w Gdyni, zabieg w Gdańsku: najwcześniej 7:30 + dojazd.
    expect(withinDay([], gdansk, 7 * 60 + 30, 60, day)).toBe(false);
    expect(withinDay([], gdansk, 7 * 60 + 30 + toHome, 60, day)).toBe(true);
    // Ostatni zabieg musi skończyć się przed 18:00 minus powrót.
    expect(withinDay([], gdansk, 18 * 60 - 60 - toHome + 1, 60, day)).toBe(false);
    // Zabieg po innym zabiegu nie liczy dojazdu z domu (z domu jedzie się na ten pierwszy).
    expect(withinDay([stop('08:00')], gdansk, 9 * 60 + 30, 60, day)).toBe(true);
    const [first] = freeSlots([], gdansk, 60, { day });
    expect(first >= '08:30').toBe(true);
  });

  it('bez ustawień dzień 8:00–19:00 jak dotąd', () => {
    expect(freeSlots([], null, 90)).toEqual(['08:00']);
  });

  it('adres startu: ulica, kod i miejscowość', () => {
    expect(parseAddress('Kartuska 120, 80-104 Gdańsk')).toEqual({ street: 'Kartuska 120', postalCode: '80-104', city: 'Gdańsk' });
    expect(parseAddress('Gdańsk')).toEqual({ street: '', postalCode: '', city: 'Gdańsk' });
    expect(parseAddress('')).toEqual({ street: '', postalCode: '', city: '' });
  });

  it('za ile następny zabieg', () => {
    expect(untilText('12:30', 10 * 60 + 20)).toBe('za 2 h 10 min');
    expect(untilText('12:00', 10 * 60)).toBe('za 2 h');
    expect(untilText('10:25', 10 * 60)).toBe('za 25 min');
    expect(untilText('10:00', 10 * 60 + 5)).toBe('teraz');
  });
});

describe('szukanie po numerze telefonu', () => {
  it('cały numer w dowolnym zapisie znajduje tylko zlecenia z tym numerem, nie każde z „333”', async () => {
    const { orderMatches } = await import('./order-search');
    const o = (number: string, street = 'Polna') =>
      ({ id: number, number: 12, prefix: '', clientName: 'Jan', street, houseNo: '333', flatNo: '', building: 'dom', city: 'Gdańsk', postalCode: '', pest: 'karaluchy', pestOther: '', invoice: 'brak', protocol: false, phones: [{ number, label: '' }] }) as never;
    const list = [o('+48 333 333 333'), o('+48 603 333 444'), o('+48 500 111 333'), o('333333333')];
    for (const q of ['+48 333 333 333', '333333333', '333 333 333', '+48333333333', '0048 333-333-333']) {
      expect(list.filter((x) => orderMatches(x, q)).map((x: { id: string }) => x.id)).toEqual(['+48 333 333 333', '333333333']);
    }
    // Krótki fragment (np. końcówka numeru) dalej działa jak dotąd.
    expect(orderMatches(o('+48 500 111 333'), '111 333')).toBe(true);
  });
});
