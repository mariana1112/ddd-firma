import { beforeEach, describe, expect, it } from 'vitest';
import { cashMonth, confirmHandover, isHandover, recordHandover, removeHandover } from './cash';
import { db } from './db';
import { payments } from './repo';
import type { Visit } from './types';

const visit = (over: Partial<Visit>): Visit =>
  ({ id: Math.random().toString(36), orderId: 'z', seq: 1, status: 'wykonany', amount: 0, payMethod: 'gotowka', bonus: 0, deletedAt: null, ...over }) as Visit;

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('rozliczenie gotówki z szefem', () => {
  it('odbiór 28-go, gotówka z ostatniego dnia przechodzi na następny miesiąc', async () => {
    const data = {
      visits: [
        visit({ doneOn: '2026-11-10', amount: 200000 }),
        visit({ doneOn: '2026-11-25', amount: 120000 }),
        // Po odbiorze 28-go: jeszcze jeden dzień pracy.
        visit({ doneOn: '2026-11-30', amount: 45000 }),
        visit({ doneOn: '2026-12-03', amount: 30000 }),
      ],
      orders: [],
      expenses: [],
      trips: [],
    };
    const p = await recordHandover({ date: '2026-11-28', amount: 320000, receivedBy: 'Piotrek', note: '' });
    expect(p.confirmedAt).toBeNull();
    const nov = cashMonth('2026-11', data, await payments.all());
    expect(nov).toMatchObject({ carryIn: 0, earned: 365000, handed: 320000, unconfirmed: 1, remaining: 45000 });
    // Grudzień: 450 zł z listopada + 300 zł z grudnia.
    const dec = cashMonth('2026-12', data, await payments.all());
    expect(dec).toMatchObject({ carryIn: 45000, earned: 30000, handed: 0, remaining: 75000 });
    // Szef potwierdza odbiór; potwierdzonego nie da się usunąć.
    await confirmHandover(p.id, true);
    expect((await payments.get(p.id))?.confirmedAt).toBeTruthy();
    await expect(removeHandover(p.id)).rejects.toThrow('potwierdził');
    await confirmHandover(p.id, false);
    await removeHandover(p.id);
    expect((await payments.all()).filter(isHandover)).toEqual([]);
  });

  it('miesiące sprzed pierwszego odbioru są rozliczone (nic się sztucznie nie przenosi)', async () => {
    const data = { visits: [visit({ doneOn: '2026-09-10', amount: 500000 }), visit({ doneOn: '2026-11-05', amount: 100000 })], orders: [], expenses: [], trips: [] };
    await recordHandover({ date: '2026-11-20', amount: 100000, receivedBy: 'Piotrek', note: '', confirm: true });
    expect(cashMonth('2026-11', data, await payments.all())).toMatchObject({ carryIn: 0, earned: 100000, remaining: 0 });
    await expect(recordHandover({ date: '2026-11-20', amount: 0, receivedBy: '', note: '' })).rejects.toThrow('kwotę');
  });
});
