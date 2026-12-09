import { db } from './db';
import { locatePlace, type LatLng, type WorkdayBounds } from './geo';

/**
 * „Mój dzień pracy”: skąd i od której technik zaczyna dzień i dokąd i do której wraca. Zapisane tylko na tym telefonie
 * (nie trafia na serwer ani do kopii), służy do liczenia dojazdu do pierwszego zabiegu i z ostatniego.
 */
export interface Workday {
  /** Adres startu, np. „Kartuska 120, Gdańsk”. Pusty: bez dojazdu z domu. */
  start: string;
  startTime: string;
  /** Koniec dnia w tym samym miejscu co start. */
  endSame: boolean;
  end: string;
  endTime: string;
}

export const DEFAULT_WORKDAY: Workday = { start: '', startTime: '08:00', endSame: true, end: '', endTime: '19:00' };

const KEY = 'workday';

export async function getWorkday(): Promise<Workday> {
  const saved = (await db.meta.get(KEY))?.value as Partial<Workday> | undefined;
  return { ...DEFAULT_WORKDAY, ...saved };
}

export async function saveWorkday(w: Workday): Promise<void> {
  await db.meta.put({ key: KEY, value: w, updatedAt: new Date().toISOString() });
}

/** „Kartuska 120, 80-104 Gdańsk” -> ulica, kod i miejscowość (bez przecinka: sama miejscowość). */
export function parseAddress(text: string): { street: string; postalCode: string; city: string } {
  const parts = text.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return { street: '', postalCode: '', city: '' };
  const [first, ...rest] = parts.length > 1 ? parts : ['', parts[0]];
  const tail = rest.join(' ');
  const postalCode = tail.match(/\d{2}-\d{3}/)?.[0] ?? '';
  return { street: first, postalCode, city: tail.replace(postalCode, '').trim() };
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/**
 * Granice dnia do propozycji terminów: godziny i położenie startu i końca. Do usługi map idzie tylko ulica (bez
 * numeru), kod i miejscowość, jak przy zleceniach.
 */
export async function workdayBounds(w?: Workday): Promise<WorkdayBounds> {
  const day = w ?? (await getWorkday());
  const online = typeof navigator === 'undefined' || navigator.onLine !== false;
  const point = async (text: string): Promise<LatLng | null> => (online && text.trim() ? locatePlace(parseAddress(text)) : null);
  const home = await point(day.start);
  const endPoint = day.endSame ? home : await point(day.end);
  const valid = (t: string) => /^\d{2}:\d{2}$/.test(t);
  return {
    startMin: valid(day.startTime) ? toMin(day.startTime) : undefined,
    endMin: valid(day.endTime) ? toMin(day.endTime) : undefined,
    home,
    endPoint,
  };
}
