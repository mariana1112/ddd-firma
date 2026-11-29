import { accountingState, doneVisits, readyToClose, visitInvoiced } from './accounting';
import { orders, visits } from './repo';
import type { Order, Visit } from './types';

/**
 * Kolejka dokumentów księgowej: każdy dokument osobno (faktura albo paragon za każdy wykonany zabieg, protokół za
 * zlecenie), zamiast listy zleceń. Zlecenie zamyka się samo, gdy wszystkie jego dokumenty są wystawione.
 */
export type DocKind = 'faktura' | 'paragon' | 'protokol';

export interface AccountingDoc {
  key: string;
  kind: DocKind;
  order: Order;
  /** Zabieg, za który jest faktura albo paragon; null: protokół albo faktura czekająca na wykonanie zabiegu. */
  visit: Visit | null;
  /** Wykonane zabiegi zlecenia (do protokołu). */
  done: Visit[];
  /** Wystawiony / przygotowany. */
  issued: boolean;
  /** Można już wystawić (jest wykonany zabieg). */
  ready: boolean;
  /** Od kiedy czeka: dzień wykonania zabiegu (protokół: ostatniego). */
  since: string | null;
  /** Kiedy wystawiony. */
  issuedAt: string | null;
  /** Numer faktury albo paragonu. */
  number: string;
  /** Faktura korygująca: zwrot pieniędzy klientowi w reklamacji (ujemna kwota). */
  correction: boolean;
}

/** Zabiegi, które idą na protokół: wykonane, bez wpisu zwrotu pieniędzy (to nie jest zabieg). */
export const protocolVisits = (list: Visit[]): Visit[] =>
  list.filter((v) => v.status === 'wykonany' && !v.deletedAt && v.complaintKind !== 'zwrot').sort((a, b) => a.seq - b.seq || (a.doneOn ?? '').localeCompare(b.doneOn ?? ''));

export function accountingDocs(orderList: Order[], visitList: Visit[]): AccountingDoc[] {
  const byOrder = new Map<string, Visit[]>();
  for (const v of visitList) if (!v.deletedAt) byOrder.set(v.orderId, [...(byOrder.get(v.orderId) ?? []), v]);
  const docs: AccountingDoc[] = [];
  for (const order of orderList) {
    if (order.deletedAt) continue;
    const list = byOrder.get(order.id) ?? [];
    if (accountingState(order, list) === 'brak') continue;
    const done = doneVisits(list);
    if (order.invoice !== 'brak') {
      const kind: DocKind = order.invoice === 'paragon' ? 'paragon' : 'faktura';
      if (done.length === 0) {
        docs.push({ key: `${kind}:zlecenie:${order.id}`, kind, order, visit: null, done: [], issued: false, ready: false, since: null, issuedAt: null, number: '', correction: false });
      }
      for (const v of done) {
        const issued = visitInvoiced(order, v);
        docs.push({
          key: `${kind}:${v.id}`,
          kind,
          order,
          visit: v,
          done,
          issued,
          ready: true,
          since: v.doneOn,
          issuedAt: issued ? (v.invoicedAt ?? null) : null,
          number: v.invoiceNumber ?? (v.invoicedAt === undefined ? (order.invoiceNumber ?? '') : ''),
          correction: (v.amount ?? 0) < 0,
        });
      }
    }
    if (order.protocol) {
      const onProtocol = protocolVisits(list);
      const last = onProtocol.map((v) => v.doneOn ?? '').sort().at(-1) || null;
      docs.push({
        key: `protokol:${order.id}`,
        kind: 'protokol',
        order,
        visit: null,
        done: onProtocol,
        issued: Boolean(order.protocolDone),
        ready: onProtocol.length > 0,
        since: last,
        issuedAt: order.protocolDone ? (order.protocolDoneAt ?? null) : null,
        number: '',
        correction: false,
      });
    }
  }
  return docs;
}

/** Do wystawienia: najpierw gotowe, od najdłużej czekających; na końcu czekające na wykonanie zabiegu. */
export function docsToIssue(docs: AccountingDoc[]): AccountingDoc[] {
  return docs
    .filter((d) => !d.issued)
    .sort((a, b) => Number(b.ready) - Number(a.ready) || (a.since ?? '').localeCompare(b.since ?? '') || a.order.number - b.order.number);
}

/** Wystawione: od ostatnio wystawionych. */
export function docsIssued(docs: AccountingDoc[]): AccountingDoc[] {
  return docs.filter((d) => d.issued).sort((a, b) => (b.issuedAt ?? '').localeCompare(a.issuedAt ?? ''));
}

/** Ile dni czeka dokument (od dnia wykonania zabiegu). */
export function waitingDays(since: string | null, today: string): number | null {
  if (!since) return null;
  return Math.max(0, Math.round((Date.parse(today) - Date.parse(since)) / 86_400_000));
}

/** Po zmianie dokumentu: zlecenie zamyka się samo, gdy wszystko wystawione, i otwiera, gdy coś cofnięto. */
async function settleOrder(orderId: string): Promise<void> {
  const order = await orders.get(orderId);
  if (!order) return;
  const list = await visits.where('orderId', orderId);
  const ready = readyToClose(order, list);
  if (ready && !order.accountingClosedAt) await orders.update(orderId, { accountingClosedAt: new Date().toISOString() });
  else if (!ready && order.accountingClosedAt) await orders.update(orderId, { accountingClosedAt: null });
}

/** Faktura albo paragon za zabieg wystawiony (z numerem) albo cofnięty. */
export async function setInvoiceIssued(visitId: string, issued: boolean, number = ''): Promise<void> {
  const visit = await visits.get(visitId);
  if (!visit) return;
  await visits.update(visitId, issued ? { invoicedAt: new Date().toISOString(), invoiceNumber: number.trim() } : { invoicedAt: null });
  await settleOrder(visit.orderId);
}

/** Protokół przygotowany albo cofnięty. */
export async function setProtocolDone(orderId: string, done: boolean): Promise<void> {
  await orders.update(orderId, { protocolDone: done, protocolDoneAt: done ? new Date().toISOString() : null });
  await settleOrder(orderId);
}
