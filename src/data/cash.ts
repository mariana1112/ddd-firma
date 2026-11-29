// Rozliczenie gotówki z szefem: odbiory gotówki od technika, reszta przechodząca na kolejny miesiąc.
//
// Odbiór zapisuje technik („Piotrek odebrał 3 200 zł, 28.11”), a szef (admin) go potwierdza. Raport miesięczny
// pokazuje: gotówkę z poprzedniego miesiąca (nieodebraną), gotówkę z tego miesiąca, każdy odbiór i resztę do odebrania,
// która przechodzi na następny miesiąc.
//
// Odbiory są w tabeli płatności (synchronizowanej z serwerem), z oznaczeniem CASH_HANDOVER w polu jobId. Ta tabela
// służyła dawnemu modułowi zleceń i jest pusta, więc nie trzeba było zmieniać serwera.
import { addMonths, monthOf, todayWarsaw } from '../lib/dates';
import { DomainError } from './domain';
import { payments } from './repo';
import { buildReport, periodOf } from './reports';
import { getProfile } from './settings';
import type { Expense, Order, Payment, Trip, Visit } from './types';

export const CASH_HANDOVER = 'odbior-gotowki';

export const isHandover = (p: Pick<Payment, 'jobId' | 'deletedAt'>) => p.jobId === CASH_HANDOVER && !p.deletedAt;

export interface CashMonth {
  month: string;
  /** Nieodebrana gotówka z poprzednich miesięcy (od pierwszego zapisanego odbioru). */
  carryIn: number;
  /** Gotówka z tego miesiąca dla szefa: gotówka z zabiegów minus koszty i premia (jak w raporcie). */
  earned: number;
  handovers: Payment[];
  handed: number;
  /** Ile odbiorów czeka na potwierdzenie szefa. */
  unconfirmed: number;
  /** Zostaje do odebrania: przechodzi na następny miesiąc. */
  remaining: number;
}

type ReportData = { visits: Visit[]; orders: Order[]; expenses: Expense[]; trips: Trip[] };

const earnedIn = (month: string, data: ReportData) => buildReport(periodOf('miesiac', `${month}-01`), data).cashForBoss;
const inMonth = (list: Payment[], month: string) => list.filter((p) => p.date.slice(0, 7) === month);

/**
 * Rozliczenie miesiąca. Liczenie zaczyna się od miesiąca pierwszego zapisanego odbioru: wcześniejsze miesiące uznajemy
 * za rozliczone (zanim aplikacja miała odbiory gotówki), więc nie przenoszą się sztucznie.
 */
export function cashMonth(month: string, data: ReportData, allHandovers: Payment[]): CashMonth {
  const handovers = allHandovers.filter(isHandover).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const first = handovers[0]?.date.slice(0, 7);
  let carryIn = 0;
  if (first && first < month) {
    for (let m = first; m < month; m = addMonths(`${m}-01`, 1).slice(0, 7)) {
      carryIn += earnedIn(m, data) - inMonth(handovers, m).reduce((s, p) => s + p.amount, 0);
    }
  }
  const mine = inMonth(handovers, month);
  const handed = mine.reduce((s, p) => s + p.amount, 0);
  const earned = earnedIn(month, data);
  return {
    month,
    carryIn,
    earned,
    handovers: mine,
    handed,
    unconfirmed: mine.filter((p) => !p.confirmedAt).length,
    remaining: carryIn + earned - handed,
  };
}

/**
 * Zapis odbioru gotówki. Technik zapisuje odbiór swojej gotówki (czeka na potwierdzenie szefa); szef zapisujący odbiór
 * u technika potwierdza go od razu.
 */
export async function recordHandover(input: { date: string; amount: number; receivedBy: string; note: string; owner?: { id: string | null; name: string }; confirm?: boolean }): Promise<Payment> {
  if (!(input.amount > 0)) throw new DomainError('Podaj kwotę odebranej gotówki.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || input.date > todayWarsaw()) throw new DomainError('Podaj dzień odbioru (nie z przyszłości).');
  const profile = await getProfile();
  const owner = input.owner ?? { id: profile.userId, name: profile.name };
  const now = new Date().toISOString();
  return payments.create({
    jobId: CASH_HANDOVER,
    date: input.date,
    amount: input.amount,
    method: 'gotowka',
    note: input.note.trim(),
    ownerId: owner.id,
    ownerName: owner.name,
    receivedBy: input.receivedBy.trim(),
    confirmedAt: input.confirm ? now : null,
    confirmedBy: input.confirm ? profile.name : '',
  });
}

/** Szef potwierdza (albo cofa potwierdzenie) odbioru gotówki. */
export async function confirmHandover(id: string, confirmed: boolean): Promise<void> {
  const profile = await getProfile();
  await payments.update(id, confirmed ? { confirmedAt: new Date().toISOString(), confirmedBy: profile.name } : { confirmedAt: null, confirmedBy: '' });
}

/** Usunięcie odbioru zapisanego przez pomyłkę; potwierdzonego nie da się usunąć (najpierw cofnięcie potwierdzenia). */
export async function removeHandover(id: string): Promise<void> {
  const p = await payments.get(id);
  if (!p || p.deletedAt) return;
  if (p.confirmedAt) throw new DomainError('Ten odbiór szef już potwierdził. Najpierw cofnij potwierdzenie.');
  await payments.softDelete(id);
}

/** „listopad 2026” do opisu przeniesienia na kolejny miesiąc. */
export function monthName(month: string): string {
  return new Intl.DateTimeFormat('pl-PL', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-15T12:00:00Z`));
}

export const nextMonth = (month: string) => addMonths(`${month}-01`, 1).slice(0, 7);
export const currentMonth = () => monthOf(todayWarsaw());
