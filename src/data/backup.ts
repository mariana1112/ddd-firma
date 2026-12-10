import { z } from 'zod';
import { nowWarsaw } from '../lib/dates';
import { logChange } from './changes';
import { db, RECORD_TABLES, recordTable, SCHEMA_VERSION, writeTransaction, type RecordTableName } from './db';
import { newId } from './repo';
import { getSyncState, isDeviceMetaKey, markBackupDone, SYNCED_META_KEYS } from './settings';
import type { Attachment, BaseRecord, MetaRow, Snapshot } from './types';

export const BACKUP_FORMAT = 'ddd-firma-backup';
const MAX_SNAPSHOTS = 3;

export class BackupError extends Error {}

type SerializedAttachment = Omit<Attachment, 'blob'> & { dataBase64: string };
type StoredAttachment = Attachment & { blob: Blob };

export interface BackupTables {
  clients: BaseRecord[];
  sites: BaseRecord[];
  services: BaseRecord[];
  jobs: BaseRecord[];
  preparations: BaseRecord[];
  stockMovements: BaseRecord[];
  payments: BaseRecord[];
  expenses: BaseRecord[];
  attachments: SerializedAttachment[];
  orders: BaseRecord[];
  visits: BaseRecord[];
  trips: BaseRecord[];
  meta: MetaRow[];
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  /** Wersja, w której powstał plik. Po parseBackup tabele mają już aktualny kształt. */
  schemaVersion: number;
  exportedAt: string;
  includesPhotos: boolean;
  checksum: string | null;
  tables: BackupTables;
}

// Sprawdzamy to, od czego zależy spójność bazy. Reszta pól przechodzi bez zmian,
// żeby kopia z nowszej aplikacji tej samej wersji schematu nie traciła danych.
const base = z.looseObject({
  id: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});
const grosze = z.number().int();

const stationSchema = z.looseObject({
  id: z.string().min(1),
  number: z.string(),
  type: z.string(),
  location: z.string(),
  deletedAt: z.string().nullable(),
});

const stationCheckSchema = z.looseObject({
  stationId: z.string().min(1),
  number: z.string(),
  type: z.string(),
  location: z.string(),
  state: z.enum(['bez-sladow', 'slady-zerowania', 'wymiana-trutki', 'uszkodzona', 'brak']),
  notes: z.string(),
});

const tablesSchema = z.object({
  clients: z.array(base.extend({ name: z.string() })),
  sites: z.array(base.extend({ clientId: z.string(), stations: z.array(stationSchema) })),
  services: z.array(base.extend({ name: z.string(), priceNet: grosze })),
  jobs: z.array(
    base.extend({
      number: z.string(),
      clientId: z.string(),
      status: z.enum(['wycena', 'zaplanowane', 'wykonane', 'anulowane']),
      lines: z.array(z.looseObject({ qtyMilli: grosze, unitPriceNet: grosze })),
      materials: z.array(z.looseObject({ preparationId: z.string(), qtyMilli: grosze })),
      stationChecks: z.array(stationCheckSchema),
    }),
  ),
  preparations: z.array(base.extend({ name: z.string() })),
  stockMovements: z.array(base.extend({ preparationId: z.string(), qtyMilli: grosze, date: z.string() })),
  payments: z.array(base.extend({ jobId: z.string(), amount: grosze, date: z.string() })),
  expenses: z.array(base.extend({ amount: grosze, date: z.string() })),
  attachments: z.array(base.extend({ jobId: z.string(), mime: z.string(), dataBase64: z.string() })),
  // Kopie sprzed wersji 5 nie mają tych tabel.
  orders: z.array(base.extend({ number: z.number().int() })).default([]),
  visits: z.array(base.extend({ orderId: z.string(), seq: z.number().int(), amount: grosze.nullable(), bonus: grosze })).default([]),
  trips: z.array(base.extend({ date: z.string(), odometerStart: z.number(), odometerEnd: z.number() })).default([]),
  meta: z.array(z.looseObject({ key: z.string().min(1), updatedAt: z.string() })),
});

const fileSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  schemaVersion: z.number().int().positive(),
  exportedAt: z.string(),
  includesPhotos: z.boolean(),
  checksum: z.string().nullable(),
  tables: z.unknown(),
});

/** Listy, których nie ma w kopiach sprzed wersji 2 schematu. */
const LISTS_ADDED_IN_V2: Partial<Record<RecordTableName, string>> = { sites: 'stations', jobs: 'stationChecks' };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Doprowadza surowe tabele ze starszej kopii do aktualnego kształtu. Złe dane odrzuci dopiero walidacja. */
function upgradeTables(tables: unknown, fromVersion: number): unknown {
  if (fromVersion >= 2 || !isObject(tables)) return tables;
  const upgraded = { ...tables };
  for (const [name, field] of Object.entries(LISTS_ADDED_IN_V2)) {
    const rows = upgraded[name];
    if (Array.isArray(rows)) {
      upgraded[name] = rows.map((row: unknown) => (isObject(row) && !(field in row) ? { ...row, [field]: [] } : row));
    }
  }
  return upgraded;
}

async function sha256(text: string): Promise<string | null> {
  // crypto.subtle istnieje tylko w bezpiecznym kontekście (https lub localhost).
  if (!crypto.subtle) return null;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 0x8000) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 0x8000)));
  }
  return btoa(chunks.join(''));
}

function base64ToBlob(data: string, mime: string): Blob {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export async function buildBackup(options: { includePhotos: boolean }): Promise<BackupFile> {
  return db.transaction('r', [...RECORD_TABLES.map((t) => db.table(t)), db.meta], async () => {
    const rows = {} as Record<Exclude<RecordTableName, 'attachments'>, BaseRecord[]>;
    for (const name of RECORD_TABLES) {
      if (name !== 'attachments') rows[name] = await recordTable(name).toArray();
    }
    // Zdjęcia jeszcze niepobrane z serwera nie mają pliku na urządzeniu, więc kopia ich nie zawiera.
    const attachmentRows = options.includePhotos
      ? (await db.attachments.toArray()).filter((a): a is StoredAttachment => a.blob !== null)
      : [];
    const meta = (await db.meta.toArray()).filter((row) => !isDeviceMetaKey(row.key));
    return { rows, attachmentRows, meta };
  }).then(async ({ rows, attachmentRows, meta }) => {
    // Odczyt blobów kończy transakcję IndexedDB, więc kodowanie idzie już poza nią.
    const serialized: SerializedAttachment[] = await Promise.all(
      attachmentRows.map(async ({ blob, ...rest }) => ({ ...rest, dataBase64: await blobToBase64(blob) })),
    );
    const tables: BackupTables = { ...rows, attachments: serialized, meta };
    return {
      format: BACKUP_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      includesPhotos: options.includePhotos,
      checksum: await sha256(JSON.stringify(tables)),
      tables,
    } satisfies BackupFile;
  });
}

export function backupFileName(exportedAt: string): string {
  const stamp = nowWarsaw(new Date(exportedAt)).replace(/[-:]/g, '').replace('T', '-');
  return `ddd-firma-kopia-${stamp}.json`;
}

/** Eksport dla użytkownika. Zapisuje też datę kopii, żeby pulpit przestał przypominać. */
export async function exportBackup(options: { includePhotos: boolean }): Promise<{ blob: Blob; filename: string }> {
  const backup = await buildBackup(options);
  await markBackupDone(backup.exportedAt);
  return {
    blob: new Blob([JSON.stringify(backup)], { type: 'application/json' }),
    filename: backupFileName(backup.exportedAt),
  };
}

export interface BackupSummary {
  exportedAt: string;
  includesPhotos: boolean;
  counts: Record<'orders' | 'visits' | 'trips' | 'expenses' | 'attachments' | 'clients' | 'jobs', number>;
  /** Tabele z pliku, których ta aplikacja nie zna (np. z nowszej wersji dla firmy): nie zostaną wgrane. */
  skipped: Array<{ table: string; count: number }>;
}

/** Tabele, które ta aplikacja umie wgrać z pliku. */
const KNOWN_TABLES: readonly string[] = [...RECORD_TABLES, 'meta'];

function skippedTables(tables: unknown): BackupSummary['skipped'] {
  if (!isObject(tables)) return [];
  return Object.entries(tables)
    .filter(([name, rows]) => !KNOWN_TABLES.includes(name) && Array.isArray(rows) && rows.length > 0)
    .map(([table, rows]) => ({ table, count: (rows as unknown[]).length }));
}

export interface ParseOptions {
  /**
   * Plik z nowszej wersji aplikacji (przenoszenie danych z wersji dla firmy). Wtedy plik z wyższą wersją schematu
   * jest przyjmowany: znane tabele przechodzą walidację, nieznane pola rekordów zostają, a nieznane tabele są pomijane.
   */
  fromNewerApp?: boolean;
}

/** Odczytuje plik kopii i sprawdza go w całości, zanim cokolwiek zostanie zapisane. */
export async function parseBackup(text: string, options: ParseOptions = {}): Promise<{ backup: BackupFile; summary: BackupSummary }> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError('To nie jest poprawny plik kopii: nie można odczytać JSON.');
  }
  const file = fileSchema.safeParse(raw);
  if (!file.success) throw new BackupError('To nie jest plik kopii zapasowej tej aplikacji.');
  if (file.data.schemaVersion > SCHEMA_VERSION && !options.fromNewerApp) {
    throw new BackupError(
      'Kopia pochodzi z nowszej wersji aplikacji. Najpierw zaktualizuj aplikację. Plik z nowej aplikacji dla firmy wgraj w „Przenoszenie danych”.',
    );
  }
  if (file.data.checksum) {
    const actual = await sha256(JSON.stringify(file.data.tables));
    if (actual && actual !== file.data.checksum) {
      throw new BackupError('Plik kopii jest uszkodzony: suma kontrolna się nie zgadza.');
    }
  }
  // Suma kontrolna dotyczy pliku takiego, jaki zapisano, więc migracja idzie dopiero po jej sprawdzeniu.
  const tables = tablesSchema.safeParse(upgradeTables(file.data.tables, file.data.schemaVersion));
  if (!tables.success) {
    const where = tables.error.issues[0]?.path.slice(0, 2).join(', rekord ');
    throw new BackupError(`Plik kopii ma niepoprawne dane (${where}).`);
  }
  const backup = { ...file.data, tables: tables.data } as unknown as BackupFile;
  const t = backup.tables;
  return {
    backup,
    summary: {
      exportedAt: backup.exportedAt,
      includesPhotos: backup.includesPhotos,
      counts: {
        orders: active(t.orders),
        visits: active(t.visits),
        trips: active(t.trips),
        expenses: active(t.expenses),
        attachments: active(t.attachments),
        clients: active(t.clients),
        jobs: active(t.jobs),
      },
      skipped: skippedTables(file.data.tables),
    },
  };
}

// ---------- Przenoszenie danych między aplikacjami (tylko admin) ----------

export function transferFileName(exportedAt: string): string {
  const stamp = nowWarsaw(new Date(exportedAt)).replace(/[-:]/g, '').replace('T', '-');
  return `pogromcy-przeniesienie-${stamp}.json`;
}

/** Plik do przeniesienia: wszystkie dane z tego urządzenia, ze zdjęciami, w zwykłym formacie kopii. */
export async function exportTransfer(): Promise<{ blob: Blob; filename: string }> {
  const backup = await buildBackup({ includePhotos: true });
  await markBackupDone(backup.exportedAt);
  return {
    blob: new Blob([JSON.stringify(backup)], { type: 'application/json' }),
    filename: transferFileName(backup.exportedAt),
  };
}

export interface TransferCounts {
  orders: number;
  visits: number;
  /** Zdjęcia z plikiem na tym urządzeniu: tylko one trafią do pliku. */
  photos: number;
  /** Zdjęcia, które są jeszcze tylko na serwerze (nie przejdą). */
  photosOnServer: number;
}

export async function transferCounts(): Promise<TransferCounts> {
  const [orders, visits, photos, photosOnServer] = await Promise.all([
    db.orders.filter((r) => !r.deletedAt).count(),
    db.visits.filter((r) => !r.deletedAt).count(),
    db.attachments.filter((r) => !r.deletedAt && r.blob !== null).count(),
    db.attachments.filter((r) => !r.deletedAt && r.blob === null).count(),
  ]);
  return { orders, visits, photos, photosOnServer };
}

export interface MergePreview {
  newOrders: number;
  updatedOrders: number;
  newVisits: number;
  updatedVisits: number;
  newPhotos: number;
  /** Rekordy, które na tym urządzeniu są nowsze niż w pliku: zostają bez zmian. */
  keptNewer: number;
}

/** Co zmieni scalenie pliku z danymi na urządzeniu (te same zasady co restoreBackup w trybie „merge”). */
export async function previewMerge(backup: BackupFile): Promise<MergePreview> {
  const compare = async (name: RecordTableName, incoming: Array<{ id: string; updatedAt: string; deletedAt?: string | null }>) => {
    const current = new Map((await recordTable(name).toArray()).map((r) => [r.id, r.updatedAt]));
    let added = 0;
    let updated = 0;
    let kept = 0;
    for (const row of incoming) {
      const existing = current.get(row.id);
      if (existing === undefined) {
        if (!row.deletedAt) added++;
      } else if (existing < row.updatedAt) updated++;
      else if (existing > row.updatedAt) kept++;
    }
    return { added, updated, kept };
  };
  let keptNewer = 0;
  const result: MergePreview = { newOrders: 0, updatedOrders: 0, newVisits: 0, updatedVisits: 0, newPhotos: 0, keptNewer: 0 };
  for (const name of RECORD_TABLES) {
    const incoming = name === 'attachments' ? backup.tables.attachments : backup.tables[name];
    const { added, updated, kept } = await compare(name, incoming);
    keptNewer += kept;
    if (name === 'orders') Object.assign(result, { newOrders: added, updatedOrders: updated });
    if (name === 'visits') Object.assign(result, { newVisits: added, updatedVisits: updated });
    if (name === 'attachments') result.newPhotos = added;
  }
  result.keptNewer = keptNewer;
  return result;
}

function active(rows: BaseRecord[]): number {
  return rows.filter((r) => !r.deletedAt).length;
}

function restoreAttachments(rows: SerializedAttachment[]): Attachment[] {
  return rows.map(({ dataBase64, ...rest }) => ({ ...rest, blob: base64ToBlob(dataBase64, rest.mime) }));
}

export async function createSnapshot(reason: string): Promise<void> {
  const backup = await buildBackup({ includePhotos: true });
  const snapshot: Snapshot = {
    id: newId(),
    createdAt: backup.exportedAt,
    reason,
    data: JSON.stringify(backup),
  };
  await db.transaction('rw', db.snapshots, async () => {
    await db.snapshots.add(snapshot);
    const keys = await db.snapshots.orderBy('createdAt').reverse().primaryKeys();
    await db.snapshots.bulkDelete(keys.slice(MAX_SNAPSHOTS));
  });
}

export type RestoreMode = 'merge' | 'replace';

function keepList(incoming: BaseRecord[], current: BaseRecord[], list: string): BaseRecord[] {
  const byId = new Map<string, unknown>(current.map((row) => [row.id, row]));
  return incoming.map((row) => {
    const existing = byId.get(row.id) as Record<string, unknown> | undefined;
    return existing ? { ...row, [list]: existing[list] } : row;
  });
}

function mergeNewest<T extends { updatedAt: string }>(current: T[], incoming: T[], key: (row: T) => string): T[] {
  const byKey = new Map(current.map((row) => [key(row), row]));
  return incoming.filter((row) => {
    const existing = byKey.get(key(row));
    return !existing || existing.updatedAt < row.updatedAt;
  });
}

/**
 * Przywraca kopię w jednej transakcji, a wcześniej zapisuje migawkę obecnych danych.
 * "merge" nigdy nie nadpisuje nowszych rekordów, a kopia sprzed wersji 2 nie kasuje stacji
 * ani przeglądów, o których nic nie wie. "replace" ustawia bazę na stan z kopii,
 * ale kopia bez zdjęć zostawia zdjęcia z urządzenia.
 */
export async function restoreBackup(backup: BackupFile, mode: RestoreMode): Promise<void> {
  const synced = Boolean(await getSyncState());
  if (synced && mode === 'replace') {
    throw new BackupError(
      'Przy włączonej synchronizacji można tylko scalić kopię. Zastąpienie danych nadpisałyby zaraz dane z serwera.',
    );
  }
  await createSnapshot(mode === 'replace' ? 'Przed zastąpieniem danych kopią' : 'Przed scaleniem z kopią');
  const attachmentRows = restoreAttachments(backup.tables.attachments);

  await writeTransaction([...RECORD_TABLES.map((t) => db.table(t)), db.meta], async () => {
    // Przy synchronizacji wszystko, co import zmienił, trafia na serwer w całości.
    const share = async (name: RecordTableName, rows: BaseRecord[]) => {
      if (synced) for (const row of rows) await logChange(name, row.id, 'put', row);
    };
    for (const name of RECORD_TABLES) {
      if (name === 'attachments') continue;
      const incoming = backup.tables[name];
      const table = recordTable(name);
      if (mode === 'replace') {
        await table.clear();
        await table.bulkPut(incoming);
      } else {
        const current = await table.toArray();
        const newer = mergeNewest(current, incoming, (r) => r.id);
        const list = backup.schemaVersion < 2 ? LISTS_ADDED_IN_V2[name] : undefined;
        const written = list ? keepList(newer, current, list) : newer;
        await table.bulkPut(written);
        await share(name, written);
      }
    }

    if (mode === 'replace' && backup.includesPhotos) {
      await db.attachments.clear();
      await db.attachments.bulkPut(attachmentRows);
    } else {
      const newer = mergeNewest(await db.attachments.toArray(), attachmentRows, (r) => r.id);
      await db.attachments.bulkPut(newer);
      await share('attachments', newer);
    }

    const currentMeta = await db.meta.toArray();
    const incomingMeta = backup.tables.meta.filter((row) => !isDeviceMetaKey(row.key));
    const metaRows = mergeNewest(currentMeta, incomingMeta, (r) => r.key).map((row) => {
      // Licznik numerów zleceń nie może się cofnąć, bo powstałyby duplikaty numerów.
      if (!row.key.startsWith('counter:')) return row;
      const existing = currentMeta.find((c) => c.key === row.key);
      return { ...row, value: Math.max(Number(row.value), Number(existing?.value ?? 0)) };
    });
    await db.meta.bulkPut(metaRows);
    if (synced) {
      for (const row of metaRows) if (SYNCED_META_KEYS.includes(row.key)) await logChange('meta', row.key, 'put', row);
    }
  });
}

export async function listSnapshots(): Promise<Array<Omit<Snapshot, 'data'> & { sizeBytes: number }>> {
  const rows = await db.snapshots.orderBy('createdAt').reverse().toArray();
  return rows.map(({ data, ...rest }) => ({ ...rest, sizeBytes: data.length }));
}

export async function restoreSnapshot(id: string): Promise<void> {
  const snapshot = await db.snapshots.get(id);
  if (!snapshot) throw new BackupError('Nie znaleziono migawki.');
  const { backup } = await parseBackup(snapshot.data);
  await restoreBackup(backup, 'replace');
}
