import { isValidNip } from '../lib/validators';
// Zlecenia i zabiegi Pogromców Insektów. Operacje wielotabelowe działają w transakcjach.
import { orderMethods, methodNames } from './methods';
import { startToSave, dayInWarsaw } from './texts';
import { todayWarsaw } from '../lib/dates';
import type { VisitTerms } from './visit-terms';
import { newId } from '../lib/ids';
import { db, writeTransaction } from './db';
import { DomainError } from './domain';
import { normalizePlate, tripKm } from './mileage';
import { attachments, expenses, orders, visits, trips, type NewRecord } from './repo';
import { getProfile, getRegion, getSyncState, nextOrderNumber, ownedBy } from './settings';
import { reserveOrderNumber } from './sync/numbers';
import { EMPTY_INTERVIEW } from './interview';
import type { ComplaintKind, Order, PayMethod, Visit, PestCategory } from './types';

export { orders, visits, trips };
export { EMPTY_INTERVIEW, normalizeInterview } from './interview';

export type OrderDraft = Omit<NewRecord<Order>, 'number' | 'prefix' | 'ownerId' | 'ownerName' | 'closed' | 'archived'>;

export interface PlannedVisit {
  start: string | null;
  durationMin: number;
  /** Co pryskamy i za ile. Brak: zabieg bez własnych ustaleń (widełki zlecenia, całe mieszkanie). */
  terms?: VisitTerms;
}

/** Kto i kiedy umówił termin zabiegu z klientem. */
function booking(person: { id: string | null; name: string }): Pick<Visit, 'bookedById' | 'bookedByName' | 'bookedAt'> {
  return { bookedById: person.id, bookedByName: person.name, bookedAt: new Date().toISOString() };
}

function newVisit(orderId: string, seq: number, plan: PlannedVisit, technician: { id: string | null; name: string }): NewRecord<Visit> {
  return {
    orderId,
    seq,
    start: plan.start,
    durationMin: plan.durationMin,
    status: 'zaplanowany',
    technicianId: technician.id,
    technicianName: technician.name,
    ...(plan.start ? booking(technician) : {}),
    startedAt: null,
    finishedAt: null,
    doneOn: null,
    payMethod: null,
    amount: null,
    interview: { ...EMPTY_INTERVIEW },
    treatments: [],
    places: [],
    findings: '',
    problems: '',
    recommendations: [],
    bonus: 0,
    notes: '',
    ...(plan.terms ? { scope: { ...plan.terms.scope }, priceMin: plan.terms.priceMin, priceMax: plan.terms.priceMax } : {}),
  };
}

/**
 * Zabieg o numerze seq w zleceniu. Gdy ten numer ma odwołany zabieg, wraca on do umówionych z nowym terminem i czystym
 * przebiegiem: numer zostaje (II po odwołanym II to dalej II), a nie przeskakuje, jakby odwołany się odbył.
 */
async function placeVisit(orderId: string, seq: number, plan: PlannedVisit, technician: { id: string | null; name: string }): Promise<Visit> {
  const fresh = newVisit(orderId, seq, plan, technician);
  const cancelled = (await orderVisits(orderId))
    .filter((v) => v.seq === seq && v.status === 'odwolany' && !v.complaintOf)
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0];
  if (!cancelled) return visits.create(fresh);
  const patch: Partial<Visit> = { ...fresh, remindedAt: null, summarySentAt: null, detailsLater: false, sealing: [] };
  await visits.update(cancelled.id, patch);
  return { ...cancelled, ...patch };
}

/** Numer kolejnego zabiegu: po ostatnim nieodwołanym (odwołany numer wraca do użytku). */
export const nextVisitSeq = (list: Array<Pick<Visit, 'seq' | 'status' | 'complaintOf'>>) => Math.max(0, ...list.filter((v) => v.status !== 'odwolany' && !v.complaintOf).map((v) => v.seq)) + 1;

/** Pola zabiegu z ustaleń, do zapisu przy zmianie terminu. */
function termsPatch(terms: VisitTerms | undefined): Partial<Visit> {
  return terms ? { scope: { ...terms.scope }, priceMin: terms.priceMin, priceMax: terms.priceMax } : {};
}

/**
 * Zakłada zlecenie z pierwszym zabiegiem. Drugi zabieg powstaje od razu, gdy termin został umówiony
 * przy przyjęciu zlecenia. Gdy umawia go technik, powstanie przy zakończeniu pierwszego.
 */
/**
 * Zlecenie z fakturą VAT nigdy bez poprawnego NIP: zapis (nowe, edycja, powielenie) się nie uda. Komunikat dla
 * użytkownika, bo dane bez NIP blokują księgową.
 */
export function assertNip(order: Pick<Order, 'invoice' | 'nip'>): void {
  if (order.invoice !== 'vat') return;
  if (!order.nip.trim()) throw new DomainError('Faktura VAT wymaga NIP. Wpisz NIP klienta.');
  if (!isValidNip(order.nip)) throw new DomainError('NIP jest niepoprawny. Sprawdź go z klientem.');
}

export async function createOrder(
  draft: OrderDraft,
  first: PlannedVisit,
  second: PlannedVisit | null,
): Promise<{ order: Order; visits: Visit[]; offlineNumber: boolean }> {
  assertNip(draft);
  const profile = await getProfile();
  const technician = { id: profile.userId, name: profile.name };
  const { prefix } = await getRegion();
  // Numer z serwera przed zapisem (zapytanie sieciowe nie może być w transakcji bazy telefonu).
  const reserved = await reserveOrderNumber();
  // Konto firmy bez numeru z serwera (brak internetu): numer nadał telefon i może się powtórzyć.
  const offlineNumber = reserved === null && Boolean(await getSyncState());
  return writeTransaction([db.orders, db.visits, db.meta], async () => {
    const order = await orders.create({
      ...draft,
      number: await nextOrderNumber(reserved),
      prefix,
      ownerId: technician.id,
      ownerName: technician.name,
      closed: false,
    });
    const created = [await visits.create(newVisit(order.id, 1, first, technician))];
    if (second) created.push(await visits.create(newVisit(order.id, 2, second, technician)));
    return { order, visits: created, offlineNumber };
  });
}

export async function orderVisits(orderId: string): Promise<Visit[]> {
  return (await visits.where('orderId', orderId)).sort((a, b) => a.seq - b.seq);
}

/** Zabieg rozlicza technik, który go rozpoczął, także gdy zlecenie przyjął ktoś inny z oddziału. */
export async function startVisit(id: string): Promise<void> {
  const profile = await getProfile();
  const visit = await visits.get(id);
  // Kolejny zabieg (II, III…) zaczyna się tylko po umówieniu terminu z klientem.
  if (visit && visit.seq > 1 && !visit.start) throw new DomainError('Najpierw umów termin tego zabiegu z klientem.');
  const order = visit ? await orders.get(visit.orderId) : undefined;
  // „Wykonane” zaczyna od metod wybranych przy zleceniu; technik odznacza, czego nie zrobił.
  const treatments = visit && visit.treatments.length === 0 && order && orderMethods(order).length ? methodNames(order) : undefined;
  await visits.update(id, {
    status: 'w_trakcie',
    startedAt: new Date().toISOString(),
    technicianId: profile.userId,
    technicianName: profile.name,
    ...(treatments ? { treatments } : {}),
  });
}

/**
 * Domyślny dzień wykonania przy kończeniu zabiegu: zabieg rozpoczęty albo umówiony na wcześniejszy dzień i zamykany
 * dopiero później liczy się do raportu tamtego dnia; w innym razie dzisiaj.
 */
export function defaultDoneOn(visit: Pick<Visit, 'startedAt' | 'start'>, today: string): string {
  const started = visit.startedAt ? dayInWarsaw(visit.startedAt) : '';
  if (started && started < today) return started;
  const planned = visit.start?.slice(0, 10) ?? '';
  if (planned && planned < today) return planned;
  return today;
}

/**
 * Wycofanie rozpoczętego zabiegu („Usuń wszystko”): zabieg wraca do „umówiony”, a wpisane dane (wykonane prace,
 * miejsca, wywiad, zalecenia, płatność) i zdjęcia (do kosza) znikają. Termin zostaje.
 */
export async function revertStartedVisit(id: string): Promise<void> {
  await writeTransaction([db.visits, db.attachments], async () => {
    const visit = await visits.get(id);
    if (!visit || visit.status !== 'w_trakcie') throw new DomainError('Ten zabieg nie jest w trakcie.');
    const at = new Date().toISOString();
    for (const photo of await attachments.where('jobId', id)) await attachments.softDelete(photo.id, at);
    await visits.update(id, {
      status: 'zaplanowany',
      startedAt: null,
      treatments: [],
      places: [],
      sealing: [],
      findings: '',
      problems: '',
      recommendations: [],
      payMethod: null,
      amount: null,
      interview: { ...EMPTY_INTERVIEW },
    });
  });
}

export type NextVisit =
  | { mode: 'brak' }
  | { mode: 'technik'; terms?: VisitTerms }
  | { mode: 'umowiony'; start: string; durationMin: number; terms?: VisitTerms };

export interface FinishInput {
  /** Dzień wykonania (raport tego dnia). Puste: dzisiaj. */
  doneOn?: string;
  payMethod: PayMethod | null;
  amount: number | null;
  treatments: string[];
  places: string[];
  findings: string;
  problems: string;
  recommendations: string[];
  next: NextVisit;
  /** „Zakończ teraz, opiszę później”: zabieg czeka w „Pilnych” jako „Do opisania”. */
  detailsLater?: boolean;
}

/**
 * Zamyka zabieg i umawia kolejny. Technik, który sam umawia trzeci zabieg, dostaje premię
 * doliczaną do zabiegu, podczas którego go umówił.
 */
export async function finishVisit(id: string, input: FinishInput): Promise<{ next: Visit | null }> {

  const profile = await getProfile();
  return writeTransaction([db.orders, db.visits], async () => {
    const visit = await visits.get(id);
    if (!visit || visit.deletedAt) throw new DomainError('Nie znaleziono zabiegu.');
    const all = await orderVisits(visit.orderId);
    // Kolejny zabieg już jest (II, a czasem od razu III): najbliższy z wyższym numerem zostaje, nic nowego nie powstaje.
    const later = all.filter((v) => v.seq > visit.seq && v.status !== 'odwolany' && !v.complaintOf).sort((a, b) => a.seq - b.seq)[0];

    let next: Visit | null = later ?? null;
    let bonus = 0;
    if (input.next.mode === 'umowiony') {
      if (later && later.start === input.next.start && !input.next.terms) {
        // Termin już umówiony wcześniej (np. w trakcie zabiegu): bez zmian, także „kto umówił”.
        next = later;
      } else if (later) {
        await visits.update(later.id, { start: input.next.start, durationMin: input.next.durationMin, ...termsPatch(input.next.terms), ...booking({ id: profile.userId, name: profile.name }) });
        next = { ...later, start: input.next.start, ...termsPatch(input.next.terms) };
      } else {
        next = await placeVisit(visit.orderId, visit.seq + 1, input.next, { id: profile.userId, name: profile.name });
      }
      // Premia za umówienie trzeciego zabiegu jest wyłączona: premię dla technika ustala się przy zleceniu.
    } else if (input.next.mode === 'technik' && later && input.next.terms) {
      await visits.update(later.id, termsPatch(input.next.terms));
    } else if (input.next.mode === 'technik' && !later) {
      next = await placeVisit(visit.orderId, visit.seq + 1, { start: null, durationMin: visit.durationMin, terms: input.next.terms }, { id: profile.userId, name: profile.name });
    }

    const finishedAt = new Date().toISOString();
    await visits.update(id, {
      status: 'wykonany',
      startedAt: startToSave(visit.startedAt, finishedAt),
      finishedAt,
      doneOn: input.doneOn || visit.doneOn || todayWarsaw(),
      detailsLater: Boolean(input.detailsLater),
      payMethod: input.payMethod,
      amount: input.amount,
      treatments: input.treatments,
      places: input.places,
      findings: input.findings,
      problems: input.problems,
      recommendations: input.recommendations,
      bonus,
    });
    if (input.next.mode === 'brak' && !later) await orders.update(visit.orderId, { closed: true });
    return { next };
  });
}

/**
 * Umawia kolejny zabieg z poziomu zlecenia. Zabieg bez terminu, który już czeka, dostaje termin; w przeciwnym razie
 * powstaje następny numer zabiegu. Zakończone zlecenie wraca do otwartych. Premia za trzeci zabieg nalicza się tylko
 * przy zakończeniu zabiegu, więc tutaj jej nie ma.
 */
export async function scheduleNextVisit(orderId: string, plan: PlannedVisit): Promise<Visit> {
  const profile = await getProfile();
  return writeTransaction([db.orders, db.visits], async () => {
    const order = await orders.get(orderId);
    if (!order || order.deletedAt) throw new DomainError('Nie znaleziono zlecenia.');
    const all = (await orderVisits(orderId)).filter((v) => v.status !== 'odwolany' && !v.complaintOf);
    const waiting = all.find((v) => v.status === 'zaplanowany' && !v.start);
    if (waiting) {
      const booked = booking({ id: profile.userId, name: profile.name });
      await visits.update(waiting.id, { start: plan.start, durationMin: plan.durationMin, ...termsPatch(plan.terms), ...booked });
      return { ...waiting, start: plan.start, durationMin: plan.durationMin, ...termsPatch(plan.terms), ...booked };
    }
    // Numer po ostatnim nieodwołanym zabiegu: odwołany numer wraca do użytku (placeVisit), zamiast przeskakiwać.
    const seq = nextVisitSeq(all);
    const last = all[all.length - 1];
    const created = await placeVisit(orderId, seq, { ...plan, durationMin: plan.durationMin || last?.durationMin || 60 }, { id: profile.userId, name: profile.name });
    if (order.closed) await orders.update(orderId, { closed: false });
    return created;
  });
}

/**
 * Odwołuje zabieg. Gdy w zleceniu nie zostaje żaden zabieg do zrobienia ani wykonany, całe zlecenie trafia
 * do archiwum (odwołane w całości).
 */
export async function cancelVisit(id: string): Promise<{ archived: boolean }> {
  return writeTransaction([db.orders, db.visits], async () => {
    const visit = await visits.get(id);
    if (!visit || visit.deletedAt) throw new DomainError('Nie znaleziono zabiegu.');
    await visits.update(id, { status: 'odwolany' });
    const rest = (await orderVisits(visit.orderId)).filter((v) => v.id !== id && v.status !== 'odwolany');
    // Do zrobienia zostaje tylko zabieg w trakcie albo z umówionym terminem. Pusty „jeszcze nieumówiony” zabieg
    // (np. II po zabiegu I) nie trzyma zlecenia poza archiwum: odwołujemy go razem z tym zabiegiem.
    const pending = rest.filter((v) => v.status === 'w_trakcie' || (v.status === 'zaplanowany' && v.start));
    // Zlecenie z wykonanym zabiegiem nie trafia do archiwum: wykonany zabieg zostaje w „Zakończonych”.
    if (rest.some((v) => v.status === 'wykonany')) {
      for (const v of rest) if (v.status === 'zaplanowany' && !v.start) await visits.update(v.id, { status: 'odwolany' });
      return { archived: false };
    }
    if (pending.length === 0) {
      for (const v of rest) if (v.status === 'zaplanowany') await visits.update(v.id, { status: 'odwolany' });
      await orders.update(visit.orderId, { archived: true, closed: true });
      return { archived: true };
    }
    return { archived: false };
  });
}

/**
 * Cofnięcie odwołania zabiegu: wraca do umówionych (albo „w trakcie”, jeśli był rozpoczęty), a zlecenie z archiwum
 * wraca do otwartych. Gdy ten numer umówiono już ponownie, cofnąć się nie da (byłyby dwa zabiegi o tym samym numerze).
 */
export async function restoreVisit(id: string): Promise<void> {
  await writeTransaction([db.orders, db.visits], async () => {
    const visit = await visits.get(id);
    if (!visit || visit.deletedAt) throw new DomainError('Nie znaleziono zabiegu.');
    if (visit.status !== 'odwolany') return;
    const all = await orderVisits(visit.orderId);
    if (!visit.complaintOf && all.some((v) => v.id !== id && v.seq === visit.seq && v.status !== 'odwolany' && !v.complaintOf)) {
      throw new DomainError('Ten zabieg umówiono już ponownie (nowy termin). Najpierw odwołaj nowy, żeby przywrócić ten.');
    }
    await visits.update(id, { status: visit.startedAt && !visit.finishedAt ? 'w_trakcie' : 'zaplanowany' });
    const order = await orders.get(visit.orderId);
    if (order?.regionDeleted) throw new DomainError('To zlecenie należało do usuniętego regionu i zostaje w archiwum.');
    if (order && (order.archived || order.closed)) await orders.update(order.id, { archived: false, closed: false });
  });
}

export interface ComplaintInput {
  kind: ComplaintKind;
  note: string;
  /** Zabieg gratis, z rabatem albo inny z terminem. */
  start?: string | null;
  durationMin?: number;
  /** Zabieg z rabatem: cena po rabacie (grosze, netto przy fakturze VAT). */
  price?: number | null;
  /** Zwrot: kwota (grosze, dodatnia), forma i dzień zwrotu. */
  refund?: { amount: number; method: PayMethod; date: string };
}

export const COMPLAINT_NAMES: Record<ComplaintKind, string> = {
  gratis: 'Zabieg gratis',
  zwrot: 'Zwrot pieniędzy',
  rabat: 'Zabieg z rabatem',
  inne: 'Inne',
};

/**
 * Reklamacja do zabiegu: zabieg reklamacyjny z tym samym numerem (I, II…) co reklamowany. Zabieg gratis ma cenę 0 i nie
 * wymaga płatności; z rabatem ma cenę po rabacie. Zwrot pieniędzy to od razu wykonany wpis z ujemną kwotą w dniu
 * zwrotu, więc raporty odejmują go od utargu (gotówka także od gotówki do oddania). Zlecenie wraca do otwartych.
 */
export async function createComplaint(visitId: string, input: ComplaintInput): Promise<Visit> {
  const profile = await getProfile();
  return writeTransaction([db.orders, db.visits], async () => {
    const source = await visits.get(visitId);
    if (!source || source.deletedAt) throw new DomainError('Nie znaleziono zabiegu.');
    const origin = source.complaintOf ? ((await visits.get(source.complaintOf)) ?? source) : source;
    const order = await orders.get(origin.orderId);
    if (!order || order.deletedAt) throw new DomainError('Nie znaleziono zlecenia.');
    const note = input.note.trim();
    if (input.kind === 'inne' && !note) throw new DomainError('Opisz, na czym polega rozwiązanie reklamacji.');
    const technician = { id: profile.userId, name: profile.name };
    const base: NewRecord<Visit> = {
      ...newVisit(order.id, origin.seq, { start: input.start ?? null, durationMin: input.durationMin || origin.durationMin || 60 }, technician),
      complaintOf: origin.id,
      complaintKind: input.kind,
      complaintNote: note,
      ...(origin.scope ? { scope: { ...origin.scope } } : {}),
    };
    let record: NewRecord<Visit>;
    if (input.kind === 'zwrot') {
      const refund = input.refund;
      if (!refund || !(refund.amount > 0)) throw new DomainError('Podaj kwotę zwrotu.');
      const at = new Date().toISOString();
      record = { ...base, start: null, status: 'wykonany', doneOn: refund.date, startedAt: at, finishedAt: at, amount: -refund.amount, payMethod: refund.method, priceMin: null, priceMax: null };
    } else if (input.kind === 'gratis') {
      record = { ...base, priceMin: 0, priceMax: 0 };
    } else if (input.kind === 'rabat') {
      if (input.price == null || input.price < 0) throw new DomainError('Podaj cenę po rabacie.');
      record = { ...base, priceMin: input.price, priceMax: input.price };
    } else {
      record = { ...base };
    }
    const created = await visits.create(record);
    if (order.closed || order.archived) await orders.update(order.id, { closed: false, archived: false });
    return created;
  });
}

/**
 * Zmiana numeru zabiegu (np. zapisany jako I, a to był II). Gdy ten numer ma inny zabieg zlecenia, zamieniają się
 * numerami. Zabiegi reklamacyjne idą za swoim zabiegiem.
 */
export async function renumberVisit(visitId: string, seq: number): Promise<void> {
  if (!Number.isInteger(seq) || seq < 1 || seq > 20) throw new DomainError('Numer zabiegu od I do XX.');
  await writeTransaction([db.visits], async () => {
    const visit = await visits.get(visitId);
    if (!visit || visit.deletedAt) throw new DomainError('Nie znaleziono zabiegu.');
    if (visit.complaintOf) throw new DomainError('Zabieg reklamacyjny ma numer reklamowanego zabiegu. Zmień numer tamtego zabiegu.');
    if (visit.seq === seq) return;
    const all = await orderVisits(visit.orderId);
    const other = all.find((v) => v.id !== visit.id && v.seq === seq && !v.complaintOf && v.status !== 'odwolany');
    const old = visit.seq;
    await visits.update(visit.id, { seq });
    for (const c of all.filter((v) => v.complaintOf === visit.id)) await visits.update(c.id, { seq });
    if (other) {
      await visits.update(other.id, { seq: old });
      for (const c of all.filter((v) => v.complaintOf === other.id)) await visits.update(c.id, { seq: old });
    }
  });
}

/** Odwołuje zlecenie: zabiegi do zrobienia zostają odwołane, a zlecenie trafia do archiwum. Wykonane zostają. */
export async function archiveOrder(id: string): Promise<void> {
  await writeTransaction([db.orders, db.visits], async () => {
    for (const v of await orderVisits(id)) {
      if (v.status === 'zaplanowany' || v.status === 'w_trakcie') await visits.update(v.id, { status: 'odwolany' });
    }
    await orders.update(id, { archived: true, closed: true });
  });
}

/**
 * Przed usunięciem regionu: jego zlecenia trafiają do archiwum (folder „Usunięty region: …”, poza raportami),
 * niezrobione zabiegi są odwoływane, a koszty i przejazdy regionu trafiają do kosza (można je przywrócić).
 */
export async function archiveRegionData(branchId: string, regionName: string): Promise<{ orders: number; expenses: number; trips: number }> {
  const note = `Usunięty region: ${regionName}`;
  const regionOrders = (await orders.allRegions()).filter((o) => o.branchId === branchId);
  const allVisits = await visits.allRegions();
  await writeTransaction([db.orders, db.visits], async () => {
    for (const order of regionOrders) {
      for (const v of allVisits.filter((x) => x.orderId === order.id)) {
        if (v.status === 'zaplanowany' || v.status === 'w_trakcie') await visits.update(v.id, { status: 'odwolany' });
      }
      await orders.update(order.id, { archived: true, closed: true, archivedNote: note, regionDeleted: true });
    }
  });
  const at = new Date().toISOString();
  const regionExpenses = (await expenses.allRegions()).filter((e) => e.branchId === branchId);
  const regionTrips = (await trips.allRegions()).filter((t) => t.branchId === branchId);
  for (const e of regionExpenses) await expenses.softDelete(e.id, at);
  for (const t of regionTrips) await trips.softDelete(t.id, at);
  return { orders: regionOrders.length, expenses: regionExpenses.length, trips: regionTrips.length };
}

/** Przywraca zlecenie z archiwum. Odwołane zabiegi zostają odwołane; kolejny umawia się „Umów kolejny zabieg”. */
export async function restoreOrder(id: string): Promise<void> {
  await orders.update(id, { archived: false, closed: false });
}

/** Usuwa zlecenie do kosza razem z zabiegami i zdjęciami. */
export async function deleteOrder(id: string): Promise<void> {
  await writeTransaction([db.orders, db.visits, db.attachments], async () => {
    const at = new Date().toISOString();
    for (const visit of await visits.where('orderId', id)) {
      for (const photo of await attachments.where('jobId', visit.id)) await attachments.softDelete(photo.id, at);
      await visits.softDelete(visit.id, at);
    }
    await orders.softDelete(id, at);
  });
}

/**
 * Licznik po ostatnim przejeździe: podpowiedź stanu licznika na początek kolejnego. Przy ustawionym
 * aucie liczy się ostatni przejazd tym autem, także innego kierowcy z oddziału.
 */
export async function lastOdometer(ownerId: string | null, vehicle = ''): Promise<number | null> {
  const plate = normalizePlate(vehicle);
  const list = await trips.all();
  let all = list.filter((t) => (plate ? normalizePlate(t.vehicle) === plate : ownedBy(t.ownerId, ownerId, true)));
  // Przejazdy zapisane przed ustawieniem auta nie mają numeru: wtedy liczy się własny ostatni przejazd bez auta.
  if (all.length === 0 && plate) all = list.filter((t) => !normalizePlate(t.vehicle) && ownedBy(t.ownerId, ownerId, true));
  if (all.length === 0) return null;
  return all.reduce((max, t) => Math.max(max, t.odometerEnd), 0);
}

/**
 * Licznik wokół wybranego dnia: stan po ostatnim przejeździe przed tym dniem i stan przed pierwszym po nim. Pozwala
 * dopisać przejazd z dawnego dnia (np. 11. przy liczniku 5555, gdy dziś jest 6666): trafia na swoje miejsce w ewidencji.
 */
export async function odometerAround(ownerId: string | null, vehicle: string, date: string): Promise<{ before: number | null; after: number | null }> {
  const plate = normalizePlate(vehicle);
  const list = await trips.all();
  let all = list.filter((t) => (plate ? normalizePlate(t.vehicle) === plate : ownedBy(t.ownerId, ownerId, true)));
  if (all.length === 0 && plate) all = list.filter((t) => !normalizePlate(t.vehicle) && ownedBy(t.ownerId, ownerId, true));
  const earlier = all.filter((t) => t.date <= date);
  const later = all.filter((t) => t.date > date);
  return {
    before: earlier.length ? earlier.reduce((max, t) => Math.max(max, t.odometerEnd), 0) : null,
    after: later.length ? later.reduce((min, t) => Math.min(min, t.odometerStart), Number.MAX_SAFE_INTEGER) : null,
  };
}

export { tripKm };

export { newId };

/** Technik prosi o usunięcie zlecenia: admin zatwierdza albo odrzuca w powiadomieniach. */
export async function requestOrderDeletion(id: string, reason: string): Promise<void> {
  const profile = await getProfile();
  await orders.update(id, {
    deleteRequest: { byId: profile.userId, byName: profile.name, at: new Date().toISOString(), reason: reason.trim(), status: 'czeka' },
  });
}

/** Wycofanie własnej prośby o usunięcie. */
export async function cancelOrderDeletionRequest(id: string): Promise<void> {
  await orders.update(id, { deleteRequest: null });
}

/** Decyzja admina: zatwierdzenie usuwa zlecenie do kosza, odrzucenie zostawia je z informacją dla technika. */
export async function decideOrderDeletion(id: string, approve: boolean): Promise<void> {
  const order = await orders.get(id);
  if (!order?.deleteRequest) return;
  const profile = await getProfile();
  await orders.update(id, {
    deleteRequest: { ...order.deleteRequest, status: approve ? 'zatwierdzone' : 'odrzucone', decidedBy: profile.name || 'Admin', decidedAt: new Date().toISOString() },
  });
  if (approve) await deleteOrder(id);
}

// ---------- Stare zlecenia do raportów (panel admina) ----------

export interface PastVisitInput {
  phone: string;
  /** Dzień wykonania (raport tego dnia). */
  doneOn: string;
  /** Kwota pobrana w groszach. */
  amount: number;
  payMethod: PayMethod;
  /** Który to zabieg w zleceniu: 1, 2, 3… */
  seq: number;
  technician: { id: string | null; name: string };
  /** Numer istniejącego zlecenia w regionie, do którego dopisać zabieg; pusty: nowe zlecenie. */
  orderNumber?: number | null;
  /** Adres i szkodnik są opcjonalne: liczą się do raportu tylko kwota, płatność i dzień. */
  street?: string;
  houseNo?: string;
  city?: string;
  pest?: PestCategory;
}

/**
 * Dopisuje wykonany zabieg ze starego zlecenia, żeby trafił do raportów: tylko telefon, dzień, kwota, forma płatności,
 * który to zabieg i kto go wykonał (bez widełek). Z numerem istniejącego zlecenia zabieg dopisuje się do niego,
 * a bez numeru powstaje nowe, od razu zakończone zlecenie z kolejnym numerem regionu.
 */
export async function addPastVisit(input: PastVisitInput): Promise<{ order: Order; visit: Visit; created: boolean }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.doneOn)) throw new DomainError('Podaj dzień wykonania.');
  if (!(input.amount >= 0)) throw new DomainError('Podaj kwotę.');
  const profile = await getProfile();
  const { prefix } = await getRegion();
  const reserved = input.orderNumber ? null : await reserveOrderNumber();
  return writeTransaction([db.orders, db.visits, db.meta], async () => {
    let order = input.orderNumber ? (await orders.all()).find((x) => x.number === input.orderNumber && !x.deletedAt) : undefined;
    const created = !order;
    if (!order) {
      order = await orders.create({
        number: input.orderNumber || (await nextOrderNumber(reserved)),
        prefix,
        ownerId: profile.userId,
        ownerName: profile.name,
        building: 'dom',
        street: input.street?.trim() ?? '',
        houseNo: input.houseNo?.trim() ?? '',
        flatNo: '',
        floor: '',
        staircase: '',
        postalCode: '',
        city: input.city?.trim() ?? '',
        access: '',
        pest: input.pest ?? 'inne',
        pestOther: input.pest ? '' : 'stare zlecenie',
        description: 'Dopisane później do raportów (panel admina).',
        areaM2: null,
        priceMin: null,
        priceMax: null,
        invoice: 'brak',
        clientName: '',
        email: '',
        nip: '',
        invoiceAddress: '',
        phones: input.phone.trim() ? [{ number: input.phone.trim(), label: '' }] : [],
        pink: false,
        pinkNote: '',
        closed: true,
      });
    }
    const existing = (await orderVisits(order.id)).find((v) => v.seq === input.seq && v.status !== 'odwolany');
    const fields = {
      status: 'wykonany' as const,
      start: existing?.start ?? `${input.doneOn}T10:00`,
      doneOn: input.doneOn,
      startedAt: existing?.startedAt ?? null,
      finishedAt: existing?.finishedAt ?? `${input.doneOn}T12:00:00.000Z`,
      amount: input.amount,
      payMethod: input.payMethod,
      technicianId: input.technician.id,
      technicianName: input.technician.name,
    };
    let visit: Visit;
    if (existing) {
      await visits.update(existing.id, fields);
      visit = { ...existing, ...fields };
    } else {
      visit = await visits.create({ ...newVisit(order.id, input.seq, { start: fields.start, durationMin: 60 }, input.technician), ...fields });
    }
    return { order, visit, created };
  });
}

/**
 * „Powiel zlecenie”: nowe zlecenie z tymi samymi danymi klienta, adresem, opisem, ceną i fakturą, na inny termin
 * (np. dwa sąsiednie mieszkania tego samego właściciela naraz). Dostaje kolejny numer regionu i własny zabieg I.
 */
export async function duplicateOrder(orderId: string, input: { start: string; durationMin: number; flatNo: string }): Promise<Order> {
  const src = await orders.get(orderId);
  if (!src || src.deletedAt) throw new DomainError('Nie ma takiego zlecenia.');
  assertNip(src);
  const first = (await orderVisits(orderId)).find((v) => v.status !== 'odwolany');
  const draft: OrderDraft = {
    building: src.building,
    street: src.street,
    houseNo: src.houseNo,
    flatNo: input.flatNo.trim(),
    floor: src.floor,
    staircase: src.staircase,
    postalCode: src.postalCode,
    city: src.city,
    access: src.access,
    pest: src.pest,
    pestOther: src.pestOther,
    description: src.description,
    areaM2: src.areaM2,
    priceMin: src.priceMin,
    priceMax: src.priceMax,
    invoice: src.invoice,
    clientName: src.clientName,
    email: src.email,
    nip: src.nip,
    invoiceAddress: src.invoiceAddress,
    invoiceName: src.invoiceName,
    phones: src.phones.map((p) => ({ ...p })),
    pink: src.pink,
    pinkNote: src.pinkNote,
    // Inny lokal: link do punktu na mapie zostaje (ten sam budynek).
    mapsLink: src.mapsLink,
    methods: src.methods ? [...src.methods] : [],
    methodOther: src.methodOther,
    protocol: src.protocol,
  };
  const terms: VisitTerms | undefined = first?.scope ? { scope: first.scope, priceMin: first.priceMin ?? src.priceMin, priceMax: first.priceMax ?? src.priceMax } : undefined;
  const { order } = await createOrder(draft, { start: input.start, durationMin: input.durationMin, terms }, null);
  return order;
}
