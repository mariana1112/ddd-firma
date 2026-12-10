import { beforeEach, describe, expect, it } from 'vitest';
import { BackupError, buildBackup, parseBackup, previewMerge, restoreBackup, transferCounts, transferFileName } from './backup';
import { db, SCHEMA_VERSION } from './db';
import { createOrder, type OrderDraft } from './orders';
import { orders, visits } from './repo';

const draft = (patch: Partial<OrderDraft> = {}): OrderDraft => ({
  building: 'dom', street: 'Polna', houseNo: '1', flatNo: '', floor: '', staircase: '', postalCode: '80-001', city: 'Gdańsk', access: '',
  pest: 'karaluchy', pestOther: '', description: '', areaM2: null, priceMin: 30000, priceMax: 35000, invoice: 'brak', clientName: 'Jan',
  email: '', nip: '', invoiceAddress: '', phones: [{ number: '600700800', label: '' }], pink: false, pinkNote: '',
  ...patch,
});

const plan = { start: '2026-12-03T10:00', durationMin: 60 };
const later = (iso: string) => new Date(new Date(iso).getTime() + 60_000).toISOString();

/** Plik „z nowej aplikacji”: wyższa wersja schematu, nieznana tabela i nieznane pole w zleceniu. */
async function newerAppFile(mutate?: (tables: Record<string, unknown[]>) => void): Promise<string> {
  const backup = await buildBackup({ includePhotos: true });
  const tables = backup.tables as unknown as Record<string, unknown[]>;
  tables.callcenterNotes = [{ id: 'n1' }, { id: 'n2' }];
  tables.orders = tables.orders.map((o) => ({ ...(o as object), callcenterAgent: 'Ola' }));
  mutate?.(tables);
  return JSON.stringify({ ...backup, schemaVersion: SCHEMA_VERSION + 3, checksum: null });
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('przenoszenie danych między aplikacjami', () => {
  it('zwykłe przywracanie odrzuca plik z nowszej wersji i kieruje do przenoszenia', async () => {
    await createOrder(draft(), plan, null);
    const text = await newerAppFile();
    await expect(parseBackup(text)).rejects.toThrow(BackupError);
    await expect(parseBackup(text)).rejects.toThrow('Przenoszenie danych');
  });

  it('przyjmuje plik z nowszej wersji i podaje pominięte tabele', async () => {
    await createOrder(draft(), plan, null);
    const { summary } = await parseBackup(await newerAppFile(), { fromNewerApp: true });
    expect(summary.counts.orders).toBe(1);
    expect(summary.skipped).toEqual([{ table: 'callcenterNotes', count: 2 }]);
  });

  it('podgląd liczy nowe, zaktualizowane i nowsze tutaj, a wgranie dopisuje bez kasowania', async () => {
    const { order: kept } = await createOrder(draft({ clientName: 'Zostaje' }), plan, null);
    const { order: changed } = await createOrder(draft({ clientName: 'Stara nazwa' }), plan, null);
    const { order: newer } = await createOrder(draft({ clientName: 'Nowsze tutaj' }), plan, null);

    // Nowa aplikacja: zlecenie „changed” poprawione, nowe zlecenie z zabiegiem; „newer” ma tam starszą wersję.
    const extra = await createOrder(draft({ clientName: 'Z nowej aplikacji' }), plan, null);
    const text = await newerAppFile((t) => {
      t.orders = t.orders.map((o) => {
        const row = o as { id: string; updatedAt: string; clientName: string };
        if (row.id === changed.id) return { ...row, clientName: 'Poprawiona w nowej', updatedAt: later(row.updatedAt) };
        if (row.id === newer.id) return { ...row, updatedAt: '2000-01-01T00:00:00.000Z' };
        return row;
      });
    });
    // Ta aplikacja nie ma jeszcze zlecenia z nowej, a własne zlecenie „newer” zmieniła później.
    await db.orders.delete(extra.order.id);
    await db.visits.bulkDelete(extra.visits.map((v) => v.id));
    await orders.update(newer.id, { clientName: 'Nowsze tutaj, poprawione' });

    const { backup } = await parseBackup(text, { fromNewerApp: true });
    const preview = await previewMerge(backup);
    expect(preview).toMatchObject({ newOrders: 1, updatedOrders: 1, newVisits: extra.visits.length, updatedVisits: 0 });
    expect(preview.keptNewer).toBeGreaterThanOrEqual(1);

    await restoreBackup(backup, 'merge');
    expect((await orders.get(changed.id))?.clientName).toBe('Poprawiona w nowej');
    expect((await orders.get(newer.id))?.clientName).toBe('Nowsze tutaj, poprawione');
    expect((await orders.get(kept.id))?.clientName).toBe('Zostaje');
    expect((await orders.get(extra.order.id))?.clientName).toBe('Z nowej aplikacji');
    expect(await visits.get(extra.visits[0].id)).toBeTruthy();
    // Nieznane tabele nie trafiają do bazy, a nieznane pola rekordu zostają.
    expect(db.tables.map((t) => t.name)).not.toContain('callcenterNotes');
    expect((await db.orders.get(extra.order.id)) as unknown as { callcenterAgent?: string }).toMatchObject({ callcenterAgent: 'Ola' });
  });

  it('licznik pliku i nazwa pliku do przeniesienia', async () => {
    await createOrder(draft(), plan, null);
    expect(await transferCounts()).toMatchObject({ orders: 1, visits: 1, photos: 0, photosOnServer: 0 });
    expect(transferFileName('2026-12-10T09:30:00.000Z')).toBe('pogromcy-przeniesienie-20261210-1030.json');
  });
});
