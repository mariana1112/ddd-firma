import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { createOrder, finishVisit, orderVisits, scheduleNextVisit, type OrderDraft } from './orders';
import { payParts, splitValid } from './pay';
import { visits } from './repo';
import { buildReport, periodOf, reportText } from './reports';
import { invoiceCopy, invoiceLabel, payText, priceRange } from './texts';
import { documentTags } from './methods';
import { priceInvoice, withVat } from './invoice';
import type { Order, Visit } from './types';

const draft = (patch: Partial<OrderDraft> = {}): OrderDraft => ({
  building: 'dom', street: 'Polna', houseNo: '1', flatNo: '', floor: '', staircase: '', postalCode: '80-001', city: 'Gdańsk', access: '',
  pest: 'karaluchy', pestOther: '', description: '', areaM2: null, priceMin: 30000, priceMax: 35000, invoice: 'brak', clientName: 'Jan',
  email: '', nip: '', invoiceAddress: '', phones: [{ number: '600700800', label: '' }], pink: false, pinkNote: '',
  ...patch,
});

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('płatność gotówka + BLIK', () => {
  it('150 zł = 100 zł gotówka i 50 zł BLIK: każda część do swojej formy w raporcie dnia i miesiąca', async () => {
    const { order, visits: [first] } = await createOrder(draft(), { start: '2026-12-03T10:00', durationMin: 60 }, null);
    await visits.update(first.id, { status: 'wykonany', doneOn: '2026-12-03', payMethod: 'gotowka_blik', amount: 15000, blikPart: 5000 });
    const v = (await visits.get(first.id))!;
    expect(payParts(v)).toEqual([['gotowka', 10000], ['blik', 5000]]);
    expect(payText(v)).toBe('Gotówka + BLIK (100 zł gotówką, 50 zł BLIK)');
    const data = { visits: await orderVisits(order.id), orders: [order], expenses: [], trips: [] };
    for (const kind of ['dzien', 'miesiac'] as const) {
      const report = buildReport(periodOf(kind, '2026-12-03'), data);
      expect(report.turnover).toBe(15000);
      expect(report.byMethod).toEqual({ gotowka: 10000, blik: 5000, przelew: 0 });
      // Gotówka dla szefa: tylko część gotówkowa.
      expect(report.cashForBoss).toBe(10000);
    }
    const text = reportText(buildReport(periodOf('dzien', '2026-12-03'), data), { technician: 'Piotrek', bossGenitive: 'Piotrka' });
    expect(text).toContain('Gotówka - 100 zł');
    expect(text).toContain('Blik - 50 zł');
    expect(text).toContain('1. 100 zł (z 150 zł: gotówka + blik), Polna 1, 80-001 Gdańsk');
    expect(text).toContain('1. 50 zł (z 150 zł: gotówka + blik), Polna 1, 80-001 Gdańsk');
  });

  it('podział poprawny tylko, gdy BLIK > 0 i mniej niż cała kwota', () => {
    const v = (blikPart: number | null) => ({ payMethod: 'gotowka_blik', amount: 15000, blikPart }) as Visit;
    expect(splitValid(v(5000))).toBe(true);
    expect(splitValid(v(null))).toBe(false);
    expect(splitValid(v(15000))).toBe(false);
    expect(splitValid(v(0))).toBe(false);
    expect(splitValid({ payMethod: 'gotowka', amount: 15000 } as Visit)).toBe(true);
    // Za duży BLIK nie psuje raportu: najwyżej cała kwota.
    expect(payParts(v(20000))).toEqual([['blik', 15000]]);
  });
});

describe('faktura imienna z VAT 23%', () => {
  const order = (patch: Partial<Order>) => ({ invoice: 'imienna', invoiceVat: true, priceMin: 30000, priceMax: 35000, ...patch }) as Order;

  it('ceny netto + brutto, nazwa „paragon + faktura”, oznaczenia fv23/fv/par', () => {
    expect(withVat(order({}))).toBe(true);
    expect(withVat(order({ invoiceVat: false }))).toBe(false);
    // Bez znaczenia przy innych dokumentach.
    expect(withVat(order({ invoice: 'paragon' }))).toBe(false);
    expect(priceInvoice(order({}))).toBe('vat');
    expect(priceRange(order({}), 23)).toEqual({ net: '300–350 zł netto', gross: '369–430,50 zł brutto' });
    expect(invoiceLabel(order({}))).toBe('Faktura imienna z VAT 23% + paragon');
    expect(documentTags({ invoice: 'imienna', invoiceVat: true, protocol: false })).toEqual(['fv23', 'fv', 'par']);
  });

  it('dane do faktury: kwota brutto z VAT i przypomnienie o paragonie', () => {
    const o = {
      ...order({}), street: 'Polna', houseNo: '1', flatNo: '', building: 'dom', city: 'Gdańsk', postalCode: '80-001', clientName: 'Jan Kowalski',
      email: 'jan@example.com', nip: '', invoiceAddress: '', pest: 'karaluchy', pestOther: '',
    } as Order;
    const text = invoiceCopy(o, { amount: 36900, payMethod: 'gotowka', treatments: [], doneOn: '2026-12-03' } as unknown as Visit, 23, 'GDA-0001/I');
    expect(text).toContain('Faktura imienna z VAT 23% (do paragonu: wystaw też paragon)');
    expect(text).toContain('Kwota: 369 zł brutto (netto 300 zł, VAT 23%)');
  });
});

describe('zakończenie zabiegu: kolejny już jest', () => {
  it('zabieg III umówiony przed zakończeniem II: „bez zabiegu” nie zamyka zlecenia i nie dokłada nowego', async () => {
    const { order, visits: [first] } = await createOrder(draft(), { start: '2026-12-01T10:00', durationMin: 60 }, null);
    await visits.update(first.id, { status: 'wykonany', doneOn: '2026-12-01', payMethod: 'gotowka', amount: 30000 });
    const second = await scheduleNextVisit(order.id, { start: '2026-12-10T10:00', durationMin: 60 });
    const third = await scheduleNextVisit(order.id, { start: '2026-12-20T10:00', durationMin: 60 });
    expect([second.seq, third.seq]).toEqual([2, 3]);
    await visits.update(second.id, { status: 'w_trakcie', payMethod: 'gotowka', amount: 30000 });
    const { next } = await finishVisit(second.id, { payMethod: 'gotowka', amount: 30000, treatments: [], places: [], findings: '', problems: '', recommendations: [], next: { mode: 'brak' }, doneOn: '2026-12-10' });
    expect(next?.id).toBe(third.id);
    const all = await orderVisits(order.id);
    expect(all.filter((v) => v.status !== 'odwolany').map((v) => v.seq)).toEqual([1, 2, 3]);
  });
});

describe('paragon SMS-em, protokół bez imienia, NIP zawsze poprawny', () => {
  it('paragon SMS-em: zamiast e-maila telefon; protokół nie wymaga imienia i nazwiska', async () => {
    const { invoiceMissing } = await import('./invoice');
    const { documentsNote } = await import('./texts');
    const base = { invoice: 'paragon', invoiceName: '', nip: '', clientName: '', email: '', phones: [{ number: '600700800', label: '' }] } as unknown as Order;
    expect(invoiceMissing(base)).toEqual(['email']);
    expect(invoiceMissing({ ...base, receiptBy: 'sms' })).toEqual([]);
    expect(invoiceMissing({ ...base, receiptBy: 'sms', phones: [] })).toEqual(['phone']);
    expect(invoiceMissing({ ...base, invoice: 'brak', email: '' })).toEqual([]);
    expect(documentsNote({ invoice: 'paragon', receiptBy: 'sms', protocol: false, email: '' })).toBe('Paragon zostanie przesłany SMS-em na Twój numer telefonu.');
    expect(documentsNote({ invoice: 'paragon', receiptBy: 'sms', protocol: true, email: 'a@b.pl' })).toBe(
      'Paragon zostanie przesłany SMS-em na Twój numer telefonu. Protokół z zabiegu zostanie przesłany przez nasze biuro na adres e-mail: a@b.pl.',
    );
  });

  it('faktura VAT bez NIP albo z błędnym NIP: zlecenia nie da się zapisać', async () => {
    await expect(createOrder(draft({ invoice: 'vat', nip: '' }), { start: '2026-12-03T10:00', durationMin: 60 }, null)).rejects.toThrow('wymaga NIP');
    await expect(createOrder(draft({ invoice: 'vat', nip: '1234567890' }), { start: '2026-12-03T10:00', durationMin: 60 }, null)).rejects.toThrow('niepoprawny');
    const ok = await createOrder(draft({ invoice: 'vat', nip: '5260250274', email: 'a@b.pl' }), { start: '2026-12-03T10:00', durationMin: 60 }, null);
    expect(ok.order.nip).toBe('5260250274');
  });
});
