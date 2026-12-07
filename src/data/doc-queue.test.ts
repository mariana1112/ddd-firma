import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { accountingDocs, docsIssued, docsToIssue, setInvoiceIssued, setProtocolDone, waitingDays } from './doc-queue';
import { accountingState } from './accounting';
import { createComplaint, createOrder, scheduleNextVisit, type OrderDraft } from './orders';
import { orders, visits } from './repo';
import { protocolDocument } from '../pdf/documents';
import { DEFAULT_COMPANY } from './settings';
import { serviceName } from './texts';

const draft = (patch: Partial<OrderDraft> = {}): OrderDraft => ({
  building: 'dom', street: 'Polna', houseNo: '1', flatNo: '', floor: '', staircase: '', postalCode: '80-001', city: 'Gdańsk', access: '',
  pest: 'karaluchy', pestOther: '', description: '', areaM2: null, priceMin: 30000, priceMax: 35000, invoice: 'vat', clientName: 'Jan Kowalski',
  email: 'jan@example.com', nip: '5260250274', invoiceAddress: '', phones: [{ number: '600700800', label: '' }], pink: false, pinkNote: '',
  ...patch,
});

beforeEach(async () => {
  await db.delete();
  await db.open();
});

const all = async () => accountingDocs(await orders.all(), await visits.all());

describe('dokumenty księgowej', () => {
  it('faktura za każdy wykonany zabieg osobno, protokół raz; zlecenie zamyka się samo po wszystkim', async () => {
    const { order, visits: [first] } = await createOrder({ ...draft(), protocol: true } as OrderDraft, { start: '2026-11-10T10:00', durationMin: 60 }, null);
    await orders.update(order.id, { protocol: true });
    // Przed wykonaniem: faktura „po zabiegu” (jeszcze nie do wystawienia), protokół też jeszcze nie.
    let docs = await all();
    expect(docs.map((d) => [d.kind, d.ready])).toEqual([['faktura', false], ['protokol', false]]);

    await visits.update(first.id, { status: 'wykonany', doneOn: '2026-11-10', payMethod: 'przelew', amount: 36900 });
    const second = await scheduleNextVisit(order.id, { start: '2026-11-24T10:00', durationMin: 60 });
    await visits.update(second.id, { status: 'wykonany', doneOn: '2026-11-24', payMethod: 'gotowka', amount: 30000 });
    docs = docsToIssue(await all());
    // Najdłużej czekające pierwsze: faktura za I, protokół (od ostatniego zabiegu) i faktura za II.
    expect(docs.map((d) => `${d.kind}:${d.visit?.seq ?? '-'}`)).toEqual(['faktura:1', 'faktura:2', 'protokol:-']);
    expect(docs.find((d) => d.kind === 'protokol')?.done.map((v) => v.seq)).toEqual([1, 2]);

    await setInvoiceIssued(first.id, true, ' FV 1/11/2026 ');
    await setInvoiceIssued(second.id, true, 'FV 2/11/2026');
    expect((await orders.get(order.id))?.accountingClosedAt ?? null).toBeNull();
    await setProtocolDone(order.id, true);
    const closed = (await orders.get(order.id))!;
    expect(closed.accountingClosedAt).toBeTruthy();
    expect(accountingState(closed, await visits.where('orderId', order.id))).toBe('zamkniete');
    const issued = docsIssued(await all());
    expect(issued.map((d) => d.number).sort()).toEqual(['', 'FV 1/11/2026', 'FV 2/11/2026']);
    expect(docsToIssue(await all())).toEqual([]);

    // Cofnięcie faktury otwiera zlecenie z powrotem.
    await setInvoiceIssued(second.id, false);
    expect((await orders.get(order.id))?.accountingClosedAt).toBeNull();
    expect(docsToIssue(await all()).map((d) => d.visit?.seq)).toEqual([2]);
  });

  it('paragon osobno, zabieg gratis bez dokumentu, zwrot to korekta; protokół bez wpisu zwrotu', async () => {
    const { order, visits: [first] } = await createOrder(draft({ invoice: 'paragon' }), { start: '2026-11-10T10:00', durationMin: 60 }, null);
    await orders.update(order.id, { protocol: true });
    await visits.update(first.id, { status: 'wykonany', doneOn: '2026-11-10', payMethod: 'blik', amount: 30000 });
    const gratis = await createComplaint(first.id, { kind: 'gratis', note: 'wróciły', start: '2026-11-20T09:00' });
    await visits.update(gratis.id, { status: 'wykonany', doneOn: '2026-11-20' });
    await createComplaint(first.id, { kind: 'zwrot', note: '', refund: { amount: 10000, method: 'blik', date: '2026-11-22' } });
    const docs = await all();
    const receipts = docs.filter((d) => d.kind === 'paragon');
    expect(receipts.map((d) => [d.visit?.amount, d.correction]).sort((x, y) => Number(y[0]) - Number(x[0]))).toEqual([[30000, false], [-10000, true]]);
    // Na protokole: zabieg I i zabieg gratis (był wykonany), bez zwrotu pieniędzy.
    const protocol = docs.find((d) => d.kind === 'protokol')!;
    expect(protocol.done.map((v) => v.complaintKind ?? 'zwykly')).toEqual(['zwykly', 'gratis']);
  });

  it('zarchiwizowane, usunięte i bez dokumentów nie trafiają do księgowej', async () => {
    const a = await createOrder(draft({ invoice: 'brak' }), { start: '2026-11-10T10:00', durationMin: 60 }, null);
    const b = await createOrder(draft(), { start: '2026-11-10T12:00', durationMin: 60 }, null);
    const c = await createOrder(draft(), { start: '2026-11-10T14:00', durationMin: 60 }, null);
    await orders.update(b.order.id, { archived: true });
    await db.table('orders').update(c.order.id, { deletedAt: '2026-11-11T10:00:00Z' });
    expect((await all()).map((d) => d.order.id)).not.toContain(a.order.id);
    expect(await all()).toEqual([]);
  });

  it('ile dni czeka, nazwa usługi i protokół PDF', async () => {
    expect(waitingDays('2026-11-24', '2026-11-29')).toBe(5);
    expect(waitingDays(null, '2026-11-29')).toBeNull();
    expect(serviceName({ pest: 'gryzonie', pestOther: '' }, { treatments: ['Stacje deratyzacyjne', 'Stacje deratyzacyjne'] }, 'GDA-0001/I')).toMatch(/^deratyzacja – .*\(Stacje deratyzacyjne\), zabieg GDA-0001\/I$/);
    const { order, visits: [first] } = await createOrder(draft({ building: 'blok', flatNo: '4', floor: '2' }), { start: '2026-11-10T10:00', durationMin: 60 }, null);
    const done = { ...first, status: 'wykonany' as const, doneOn: '2026-11-10', technicianName: 'Piotrek', recommendations: ['Nie myć podłóg 7 dni', 'Nie myć podłóg 7 dni'] };
    const pdf = protocolDocument({ ...order, protocolNote: 'Kontrola za 14 dni' }, [done], { ...DEFAULT_COMPANY, nip: '1234567890', street: 'Długa 5' });
    const text = JSON.stringify(pdf.content);
    expect(text).toContain('Protokół wykonania usługi dezynsekcji');
    expect(text).toContain('NIP 1234567890');
    expect(text).toContain('Piotrek');
    expect(text).toContain('Kontrola za 14 dni');
    // Te same zalecenia z kilku zabiegów tylko raz.
    expect(text.split('Nie myć podłóg 7 dni').length - 1).toBe(1);
  });
});
