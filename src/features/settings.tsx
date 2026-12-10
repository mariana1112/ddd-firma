import { WorkdaySection } from './workday-settings';
import { useLiveQuery } from 'dexie-react-hooks';
import { VehicleSwitcher } from './trips';
import { bankPayments, paymentUnchecked } from '../data/accounting';
import { METHOD_LABEL, methodPackage, PACKAGE_METHODS, type MethodPackages } from '../data/methods';
import type { TreatmentMethod } from '../data/types';
import { useEffect, useState, useRef } from 'react';
import { normalizePrefix, orderCode, PREFIX_MAX, roman, visitCode } from '../data/codes';
import {
  exportBackup,
  exportTransfer,
  listSnapshots,
  parseBackup,
  previewMerge,
  restoreBackup,
  restoreSnapshot,
  transferCounts,
  type BackupFile,
  type BackupSummary,
  type MergePreview,
  type RestoreMode,
} from '../data/backup';
import { RECORD_TABLES, recordTable, type RecordTableName } from '../data/db';
import { emptyTrash, restoreRecord } from '../data/domain';
import { orders, visits } from '../data/repo';
import {
  getAppSettings,
  getCompany,
  saveCompany,
  getLastBackupAt,
  getProfile,
  getMyPhone,
  getRegion,
  getSyncState,
  getUiSyncState,
  getAdminOff,
  setAdminOff,
  ownedBy,
  localOrderCounter,
  saveAppSettings,
  savePersonalSettings,
  saveProfile,
  saveMyPhone,
  saveRegion,
  setOrderCounter,
  type AppSettings,
  DEFAULT_SMS,
} from '../data/settings';
import type { CompanySettings } from '../data/types';
import { formatPhoneInput, formatPostalInput, isValidNip } from '../lib/validators';
import { formatAccount, isValidAccount } from '../data/card';
import { isSyncConfigured } from '../data/sync/config';
import { BUILDINGS, invoiceLabel, orderAddress, payText, pestName } from '../data/texts';
import type { BaseRecord } from '../data/types';
import { csvBlob, csvMoney } from '../lib/csv';
import { formatDate, formatInstant } from '../lib/dates';
import { moneyToInput, parseMoney } from '../lib/money';
import { APP_BUILT, APP_VERSION, checkForUpdates } from '../lib/updates';
import { useFeedback } from '../ui/feedback';
import { Icon } from '../ui/icons';
import { Badge, Empty, Field, Group, Info, Loading, Page, Row, Sheet } from '../ui/kit';
import { PLACES_ENABLED } from '../data/places';

// ---------- Więcej ----------

/**
 * Tryb admina na tym telefonie: „Wyłącz” (po służbie) chowa funkcje admina i aplikacja działa jak u technika,
 * „Włącz” przywraca je od razu. Rola konta na serwerze się nie zmienia.
 */
export function AdminDuty() {
  const { run, toast } = useFeedback();
  const data = useLiveQuery(async () => ({ owner: (await getSyncState())?.role === 'owner', off: await getAdminOff() }));
  if (!data?.owner) return null;
  const toggle = () =>
    run(async () => {
      await setAdminOff(!data.off);
      toast(data.off ? 'Tryb admina włączony' : 'Tryb admina wyłączony: pracujesz jak technik');
    });
  return (
    <Group title="Tryb admina">
      <div className="group-pad admin-duty">
        <p className="admin-duty-state">
          <Badge tone={data.off ? 'muted' : 'primary'}>{data.off ? 'Wyłączony' : 'Włączony'}</Badge>
          <span>
            {data.off
              ? 'Pracujesz jak technik. Panel admina, wszystkie regiony, prośby o usunięcie i ustawienia firmy są schowane.'
              : 'Masz panel admina, wszystkie regiony, decyzje o usunięciu zleceń i ustawienia firmy.'}
          </span>
        </p>
        <button type="button" className={data.off ? 'btn btn-primary btn-block' : 'btn btn-block'} onClick={() => void toggle()}>
          <Icon name={data.off ? 'users' : 'close'} /> {data.off ? 'Włącz tryb admina' : 'Wyłącz tryb admina (po służbie)'}
        </button>
      </div>
    </Group>
  );
}

export function MorePage() {
  const lastBackup = useLiveQuery(() => getLastBackupAt());
  const sync = useLiveQuery(async () => (await getUiSyncState()) ?? null);
  return (
    <Page title="Więcej">
      <AdminDuty />
      {/* Dwa auta i więcej na tym telefonie: przesiadka jednym wyborem (zostaje do następnej zmiany). */}
      <VehicleSwitcher />
      <Group title="Praca">
        <Row to="/wizytowka" icon="wallet" title="Wizytówka" sub="Dane do przelewu, numer do BLIK-a i Twój numer do skopiowania" />
        <Row to="/koszty" icon="receipt" title="Koszty" sub="Autostrady, parkingi i inne wydatki z dnia" />
        <Row to="/kilometry" icon="car" title="Kilometry" sub="Przejazdy służbowe i prywatne, wydruk" />
        <Row to="/raporty" icon="chart" title="Raporty" sub="Dzień, tydzień, miesiąc, rozliczenie gotówki" />
        <Row to="/archiwum" icon="clipboard" title="Archiwum" sub="Odwołane zlecenia i usunięte regiony" />
        {sync && sync.role === 'owner' && <Row to="/admin" icon="building" title="Panel admina" sub="Wszystkie regiony, raporty firmy, ranking, prefiksy" />}
        {sync && sync.role === 'owner' && <Row to="/ksiegowosc" icon="receipt" title="Dokumenty księgowej" sub="Faktury, paragony i protokoły do wystawienia" />}
        {sync && sync.role !== 'owner' && <Row to="/region" icon="building" title={sync.branchName ? `Region: ${sync.branchName}` : 'Region'} sub="Kto jest w regionie, szef, podsumowanie dnia, tygodnia i miesiąca" />}
      </Group>
      {/* Księgowa ma na głównym ekranie tylko dokumenty; sprawdzanie wpłat i poprawki raportów są tutaj. */}
      {sync && (sync.role === 'ksiegowosc' || sync.role === 'owner') && <AccountingExtras />}
      <Group title="Aplikacja">
        <Row to="/ustawienia" icon="gear" title="Ustawienia" sub="Imię, premia, zalecenia, treść SMS" />
        {isSyncConfigured && (
          <Row
            to="/konto"
            icon="users"
            title="Konto i synchronizacja"
            sub={sync ? `${sync.email}, ostatnio ${sync.lastSyncAt ? formatInstant(sync.lastSyncAt) : 'jeszcze nie'}` : 'Wyłączona'}
          />
        )}
        <Row
          to="/kopie"
          icon="database"
          title="Kopie zapasowe"
          sub={lastBackup ? `Ostatnia: ${formatInstant(lastBackup)}` : 'Nie zrobiono jeszcze kopii'}
        />
        <Row to="/kosz" icon="trash" title="Kosz" />
      </Group>
      <UpdatesGroup />
      <p className="about">
        {sync
          ? 'Dane są na tym urządzeniu i w zaszyfrowanej kopii na serwerze firmy. Aplikacja działa bez internetu.'
          : 'Wszystkie dane są zapisane wyłącznie na tym urządzeniu. Aplikacja działa bez internetu.'}
      </p>
    </Page>
  );
}

/** Księgowość poza dokumentami: BLIK i przelewy do sprawdzenia, poprawki raportów. */
function AccountingExtras() {
  const unchecked = useLiveQuery(async () => bankPayments(await visits.all()).filter(paymentUnchecked).length);
  return (
    <Group title="Księgowość">
      <Row
        to="/ksiegowosc/platnosci"
        icon="wallet"
        title="BLIK i przelewy"
        sub="Wpłaty od klientów do sprawdzenia na koncie"
        trailing={unchecked ? <Badge tone="warn">Nowe: {unchecked}</Badge> : undefined}
      />
      <Row to="/ksiegowosc/poprawki" icon="edit" title="Poprawki raportów" sub="Kwoty zabiegów, koszty i kilometry techników" />
    </Group>
  );
}

/** Wersja aplikacji, ręczne sprawdzenie aktualizacji i jak zainstalować aplikację na telefonie lub komputerze. */
function UpdatesGroup() {
  const { toast } = useFeedback();
  const [checking, setChecking] = useState(false);
  const built = APP_BUILT ? formatInstant(APP_BUILT) : '';
  const check = async () => {
    setChecking(true);
    const result = await checkForUpdates();
    setChecking(false);
    toast(
      result === 'nowa'
        ? 'Pobrano nową wersję. Dotknij „Odśwież” na dole ekranu.'
        : result === 'aktualna'
          ? 'Masz najnowszą wersję.'
          : result === 'offline'
            ? 'Brak internetu. Sprawdzę, gdy wróci połączenie.'
            : 'Ta przeglądarka nie obsługuje aktualizacji w tle. Zainstaluj aplikację.',
    );
  };
  return (
    <Group title="Aktualizacje">
      <Info label="Wersja">{built ? `${APP_VERSION}, z ${built}` : APP_VERSION}</Info>
      <div className="group-pad">
        <button type="button" className="btn btn-block" disabled={checking} onClick={() => void check()}>
          <Icon name="refresh" /> {checking ? 'Sprawdzam…' : 'Sprawdź aktualizacje'}
        </button>
        <details className="install-help">
          <summary>Jak zainstalować i aktualizować</summary>
        <p className="field-hint">
          Zainstalowana aplikacja sama pobiera nowe wersje z GitHuba, bez ponownej instalacji i bez utraty danych. Sprawdza je przy
          uruchomieniu, co 15 minut i po powrocie do aplikacji. Gdy nowa wersja jest gotowa, na dole ekranu pojawia się „Odśwież”.
        </p>
        <p className="field-hint">
          Instalacja: na iPhonie w Safari „Udostępnij” → „Do ekranu początkowego”; na Androidzie w Chrome menu ⋮ → „Zainstaluj aplikację”;
          na komputerze w Chrome lub Edge ikona instalacji na końcu paska adresu.
        </p>
        </details>
      </div>
    </Group>
  );
}

// ---------- Ustawienia ----------

/**
 * Pakiet zaleceń każdej metody: zaznacza się sam przy zakończeniu zabiegu. Można dopisać, usunąć i przywrócić domyślny.
 * „Inna metoda” nie ma pakietu: zalecenia wybiera się z listy pozostałych.
 */
function MethodPackagesEditor(props: { packages: MethodPackages; pool: string[]; onChange: (packages: MethodPackages) => void }) {
  const [open, setOpen] = useState<TreatmentMethod | null>(null);
  return (
    <div className="field">
      <span className="field-label">Pakiety zaleceń dla metod</span>
      <p className="field-hint">Pakiet zaznacza się sam przy zakończeniu zabiegu tą metodą. Przy zakończeniu możesz coś odznaczyć albo dopisać.</p>
      {PACKAGE_METHODS.map((m) => {
        const items = methodPackage(m, props.packages);
        const changed = props.packages[m] !== undefined;
        const extra = props.pool.filter((r) => !items.includes(r));
        return (
          <div key={m} className="package">
            <button type="button" className="package-head" aria-expanded={open === m} onClick={() => setOpen(open === m ? null : m)}>
              <strong>{METHOD_LABEL[m]}</strong>
              <span className="muted">
                {items.length ? `${items.length} ${items.length === 1 ? 'zalecenie' : items.length < 5 ? 'zalecenia' : 'zaleceń'}` : 'bez zaleceń'}
                {changed ? ' · Twój' : ''}
              </span>
              <span className={open === m ? 'package-chevron open' : 'package-chevron'}><Icon name="chevron" size={18} /></span>
            </button>
            {open === m && (
              <div className="package-body">
                <ListEditor label="W pakiecie" items={items} placeholder="Dopisz zalecenie do pakietu" onChange={(list) => props.onChange({ ...props.packages, [m]: list })} />
                {extra.length > 0 && (
                  <select
                    value=""
                    aria-label="Dodaj z innych zaleceń"
                    onChange={(e) => e.target.value && props.onChange({ ...props.packages, [m]: [...items, e.target.value] })}
                  >
                    <option value="">Dodaj z innych zaleceń…</option>
                    {extra.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                )}
                {changed && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      const next = { ...props.packages };
                      delete next[m];
                      props.onChange(next);
                    }}
                  >
                    Przywróć domyślny pakiet
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ListEditor(props: { label: string; items: string[]; onChange: (items: string[]) => void; placeholder: string }) {
  const [draft, setDraft] = useState('');
  return (
    <div className="field">
      <span className="field-label">{props.label}</span>
      <div className="list-editor">
        {props.items.map((item, i) => (
          <div key={`${item}-${i}`} className="list-editor-row">
            <span>{item}</span>
            <button type="button" className="icon-btn" aria-label={`Usuń: ${item}`} onClick={() => props.onChange(props.items.filter((_, j) => j !== i))}>
              <Icon name="close" size={18} />
            </button>
          </div>
        ))}
      </div>
      <div className="inline-add">
        <input value={draft} placeholder={props.placeholder} onChange={(e) => setDraft(e.target.value)} />
        <button
          type="button"
          className="btn btn-sm"
          disabled={!draft.trim()}
          onClick={() => {
            props.onChange([...props.items, draft.trim()]);
            setDraft('');
          }}
        >
          Dodaj
        </button>
      </div>
    </div>
  );
}

/** 1 zlecenie nie ma, 3 zlecenia nie mają, 5 zleceń nie ma. */
function ordersWithout(n: number): string {
  if (n === 1) return 'zlecenie nie ma';
  const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14);
  return few ? 'zlecenia nie mają' : 'zleceń nie ma';
}

function SettingsForm(props: {
  settings: AppSettings;
  company: CompanySettings;
  name: string;
  synced: boolean;
  readOnly: boolean;
  counter: number;
  prefix: string;
  regionLocked: boolean;
  regionName: string;
  myPhone: string;
}) {
  const [myPhone, setMyPhone] = useState(props.myPhone);
  const { confirm, run, toast } = useFeedback();
  const [prefix, setPrefix] = useState(props.prefix);
  const [s, setS] = useState(props.settings);
  const [company, setCompany] = useState(props.company);
  const setC = (patch: Partial<CompanySettings>) => setCompany((prev) => ({ ...prev, ...patch }));
  const nipError = company.nip.trim() && !isValidNip(company.nip) ? 'NIP jest niepoprawny' : undefined;
  const accountError = company.bankAccount.trim() && !isValidAccount(company.bankAccount) ? 'Numer konta jest niepoprawny (26 cyfr)' : undefined;
  const [name, setName] = useState(props.name);
  const [bonus] = useState(moneyToInput(props.settings.thirdVisitBonus));
  const [next, setNext] = useState(String(props.counter + 1));
  const set = (patch: Partial<AppSettings>) => setS((prev) => ({ ...prev, ...patch }));
  const bonusValue = parseMoney(bonus);
  const nextValue = Number(next);
  const valid = bonusValue !== null && Number.isInteger(nextValue) && nextValue > 0 && !nipError && !accountError;

  /** Zapis wszystkiego poza prefiksem i numerem zlecenia (te zapisują się po wyjściu z pola). */
  const save = () =>
    run(async () => {
      await saveMyPhone(myPhone);
      // Rozliczenie (bez premii), zalecenia, zabiegi i treści SMS każdy ustawia sobie sam.
      await savePersonalSettings({ ...s, bossName: s.bossName.trim() });
      if (!props.readOnly) {
        if (!props.synced) await saveProfile({ ...(await getProfile()), name: name.trim() });
        await saveAppSettings({ ...s, bossName: s.bossName.trim(), thirdVisitBonus: bonusValue! });
        await saveCompany({
          ...company,
          taxpayerName: (company.taxpayerName ?? '').trim(),
          bankAccount: formatAccount(company.bankAccount),
          blikPhone: (company.blikPhone ?? '').trim(),
          googlePlacesKey: (company.googlePlacesKey ?? '').trim(),
          nip: company.nip.trim(),
          street: company.street.trim(),
          postalCode: company.postalCode.trim(),
          city: company.city.trim(),
        });
      }
      toast('Zapisano automatycznie');
    });

  // Zmiany zapisują się same chwilę po ostatnim wpisanym znaku (bez przycisku „Zapisz”).
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (!valid) return;
    const timer = setTimeout(() => void save(), 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, myPhone, company, bonus, name]);

  /** Prefiks zapisuje się po wyjściu z pola: wtedy można też nadać go wcześniejszym zleceniom. */
  const savePrefix = () =>
    run(async () => {
      if (props.regionLocked || prefix === props.prefix) return;
      await saveRegion({ prefix });
      if (prefix) await offerPrefixForOldOrders(prefix);
      toast('Zapisano automatycznie');
    });

  const saveNextNumber = () =>
    run(async () => {
      if (!Number.isInteger(nextValue) || nextValue - 1 <= props.counter) return;
      await setOrderCounter(nextValue - 1);
      toast('Zapisano automatycznie');
    });

  /** Zlecenia przyjęte przed ustawieniem prefiksu dostają go za zgodą, tylko własne. */
  const offerPrefixForOldOrders = async (value: string) => {
    const userId = (await getProfile()).userId;
    const old = (await orders.all()).filter((o) => !o.prefix && ownedBy(o.ownerId, userId, true));
    if (old.length === 0) return;
    const ok = await confirm({
      title: `Nadać prefiks ${value} wcześniejszym zleceniom?`,
      message: `${old.length} ${ordersWithout(old.length)} prefiksu, np. ${orderCode(old[0])}. Po zmianie: ${orderCode({ ...old[0], prefix: value })}. Numery zostają te same.`,
      confirmLabel: 'Nadaj prefiks',
    });
    if (!ok) return;
    for (const o of old) await orders.update(o.id, { prefix: value });
  };

  return (
    <form className="form" onSubmit={(e) => e.preventDefault()}>
      <p className="notice notice-info">
        <Icon name="check" />
        <span>Dotknij sekcji, żeby ją rozwinąć. Zmiany zapisują się same.</span>
      </p>
      <details className="settings-section">
        <summary>
          <strong>Mój telefon i region</strong>
          <span>Twój numer, prefiks kodów zleceń</span>
        </summary>
      <fieldset>
        <Field label="Mój numer telefonu" hint="Numer, na którym teraz jesteś. Pokazuje się na wizytówce. Ustawienie tego urządzenia.">
          <input type="tel" inputMode="tel" placeholder="+48 500 600 700" value={myPhone} onChange={(e) => setMyPhone(formatPhoneInput(e.target.value))} />
        </Field>
        {props.regionLocked ? (
          <p className="field-hint">
            Region <strong>{props.regionName || 'tego konta'}</strong>, prefiks <strong>{prefix}</strong>: nowe zlecenia dostaną kod{' '}
            {orderCode({ number: props.counter + 1, prefix })}, a zabiegi {visitCode({ number: props.counter + 1, prefix }, 1)},{' '}
            {visitCode({ number: props.counter + 1, prefix }, 2)} itd. Prefiks regionu ustawia admin w panelu admina.
          </p>
        ) : (
          <Field
            label="Prefiks regionu"
            hint={`Litery, do ${PREFIX_MAX} znaków, np. LDZ. Nowe zlecenia dostaną kod ${orderCode({ number: props.counter + 1, prefix })}, a ich zabiegi ${visitCode({ number: props.counter + 1, prefix }, 1)}, ${visitCode({ number: props.counter + 1, prefix }, 2)} itd. Ustawienie tego urządzenia; przy koncie firmowym prefiks regionu nadaje admin.`}
          >
            <input value={prefix} maxLength={PREFIX_MAX} autoCapitalize="characters" placeholder="Np. LDZ" onChange={(e) => setPrefix(normalizePrefix(e.target.value))} onBlur={() => void savePrefix()} />
          </Field>
        )}
      </fieldset>
      </details>

      <details className="settings-section" open={bonusValue === null || undefined}>
        <summary>
          <strong>Rozliczenie</strong>
          <span>{props.readOnly ? 'Z kim rozliczasz gotówkę' : 'Z kim rozliczasz gotówkę, premia, numeracja'}</span>
        </summary>
      <fieldset>
        {/* Przy koncie firmy imię pochodzi z konta, więc tu go nie ma. */}
        {!props.synced && (
          <Field label="Twoje imię" hint="Pojawia się w raportach i danych dla centrali.">
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" />
          </Field>
        )}
        <Field label="Gotówkę rozliczam z (dopełniacz)" hint={`W raporcie: „Wynik gotówka dla ${s.bossName.trim() || '…'}”. Każdy technik ustawia to sobie sam.`}>
          <input value={s.bossName} onChange={(e) => set({ bossName: e.target.value })} />
        </Field>
        <div className="form-row">
          {/* Premia za 3. zabieg wyłączona: premię dla technika ustala się przy zleceniu (krok „Cena”). */}
        </div>
        {!props.readOnly && (
          <Field label="Następny numer zlecenia" hint={`Ostatni nadany: ${orderCode({ number: props.counter, prefix })}. Numer można tylko podnieść; numery nie powtarzają się w całej firmie.`}>
            <input inputMode="numeric" value={next} onChange={(e) => setNext(e.target.value.replace(/\D/g, ''))} onBlur={() => void saveNextNumber()} />
          </Field>
        )}
      </fieldset>
      </details>

      {!props.readOnly && (
      <details className="settings-section" open={Boolean(nipError || accountError) || undefined}>
        <summary>
          <strong>Dane firmy</strong>
          <span>Do kilometrówki, przelewów i BLIK-a</span>
        </summary>
      <fieldset>
        <p className="field-hint">Nagłówek „Dane podatnika” w ewidencji przebiegu pojazdu dla celów VAT oraz dane do przelewu i BLIK-a na wizytówce.</p>
        <Field label="Nazwa podatnika" hint="Np. P.H.U. Nazwa Imię Nazwisko. Gdy puste, na wydruku jest Pogromcy Insektów.">
          <input value={company.taxpayerName ?? ''} autoComplete="organization" onChange={(e) => setC({ taxpayerName: e.target.value })} />
        </Field>
        <Field label="Adres (ulica i numer)">
          <input value={company.street} autoComplete="street-address" onChange={(e) => setC({ street: e.target.value })} />
        </Field>
        <div className="form-row">
          <Field label="Kod pocztowy">
            <input value={company.postalCode} inputMode="numeric" maxLength={6} placeholder="00-000" autoComplete="postal-code" onChange={(e) => setC({ postalCode: formatPostalInput(e.target.value) })} />
          </Field>
          <Field label="Miejscowość">
            <input value={company.city} autoComplete="address-level2" onChange={(e) => setC({ city: e.target.value })} />
          </Field>
        </div>
        <Field label="NIP" error={nipError}>
          <input value={company.nip} inputMode="numeric" onChange={(e) => setC({ nip: e.target.value })} />
        </Field>
        <Field label="Numer konta do przelewów" error={accountError} hint="Pojawia się na wizytówce i przy płatności przelewem.">
          <input
            value={company.bankAccount}
            inputMode="numeric"
            placeholder="00 0000 0000 0000 0000 0000 0000"
            onChange={(e) => setC({ bankAccount: formatAccount(e.target.value) })}
          />
        </Field>
        <Field label="Telefon do BLIK-a" hint="Numer, na który klient wysyła BLIK na telefon.">
          <input type="tel" inputMode="tel" placeholder="+48 500 600 700" value={company.blikPhone ?? ''} onChange={(e) => setC({ blikPhone: formatPhoneInput(e.target.value) })} />
        </Field>
        {PLACES_ENABLED && (
        <Field
          label="Klucz Google Maps (podpowiedzi adresów)"
          hint="Klucz z projektu Google Cloud (Places API (New), ograniczony do strony aplikacji, z limitami dziennymi)."
        >
          <input value={company.googlePlacesKey ?? ''} placeholder="AIza…" autoComplete="off" spellCheck={false} onChange={(e) => setC({ googlePlacesKey: e.target.value.trim() })} />
        </Field>
        )}
      </fieldset>
      </details>
      )}

      <WorkdaySection />

      <details className="settings-section">
        <summary>
          <strong>Zalecenia i zabiegi</strong>
          <span>Pakiety zaleceń dla metod, miejsca</span>
        </summary>
      <fieldset>
        <p className="field-hint">Każda osoba ustawia to sobie sama, na swoim telefonie.</p>
        <MethodPackagesEditor packages={s.methodPackages ?? {}} pool={s.recommendations} onChange={(methodPackages) => set({ methodPackages })} />
        <ListEditor label="Inne zalecenia dla klienta (do zaznaczenia przy zakończeniu)" items={s.recommendations} placeholder="Nowe zalecenie" onChange={(recommendations) => set({ recommendations })} />
        <ListEditor label="Rodzaje zabiegu" items={s.treatments} placeholder="Np. Oprysk ciśnieniowy" onChange={(treatments) => set({ treatments })} />
        <ListEditor label="Miejsca" items={s.places} placeholder="Np. listwy" onChange={(places) => set({ places })} />
      </fieldset>
      </details>

      <details className="settings-section">
        <summary>
          <strong>Wiadomości SMS</strong>
          <span>Przypomnienie, spóźnienie, podsumowanie</span>
        </summary>
      <fieldset>
        <p className="field-hint">
          Wstawki w nawiasach klamrowych aplikacja zamienia na dane zabiegu, np. {'{godzina}'} na „10:00”. Treść każdej wiadomości można
          też poprawić przed wysłaniem.
        </p>
        <Field label="Przypomnienie i prośba o potwierdzenie" hint="Wstawki: {data}, {godzina}, {adres}, {numer} (kod zabiegu).">
          <textarea rows={4} value={s.reminderTemplate} onChange={(e) => set({ reminderTemplate: e.target.value })} />
        </Field>
        <Field label="Spóźnię się" hint="Wstawki: {minuty}, {godzina}, {adres}, {podpis} (imię technika i firma).">
          <textarea rows={3} value={s.lateTemplate} onChange={(e) => set({ lateTemplate: e.target.value })} />
        </Field>
        <Field label="Czy mogę przyjechać wcześniej?" hint="Wstawki: {nowa_godzina}, {godzina}, {minuty}, {adres}, {podpis}.">
          <textarea rows={3} value={s.earlyTemplate} onChange={(e) => set({ earlyTemplate: e.target.value })} />
        </Field>
        <Field label="Podsumowanie po zabiegu: początek">
          <textarea rows={3} value={s.summaryIntro} onChange={(e) => set({ summaryIntro: e.target.value })} />
        </Field>
        <Field label="Podsumowanie: obserwacja (ostatnie zalecenie)" hint="Wstawka: {numer} (numer do raportów). Puste: bez tego wiersza.">
          <textarea rows={2} value={s.observationTemplate} onChange={(e) => set({ observationTemplate: e.target.value })} />
        </Field>
        <Field label="Podsumowanie: kontakt" hint="Wstawka: {numer}. Puste: bez tego akapitu.">
          <textarea rows={3} value={s.contactTemplate} onChange={(e) => set({ contactTemplate: e.target.value })} />
        </Field>
        <Field label="Podsumowanie: pożegnanie" hint="Pod nim imię technika i strona firmy.">
          <input value={s.closing} onChange={(e) => set({ closing: e.target.value })} />
        </Field>
        <Field label="Numer do raportów i kontaktu" hint="W podsumowaniu: obserwacja z raportem SMS co 2 dni i kontakt po 10-14 dniach.">
          <input inputMode="tel" value={s.reportPhone} onChange={(e) => set({ reportPhone: e.target.value })} />
        </Field>
        <Field label="Strona firmy (pod podpisem)">
          <input inputMode="url" value={s.website} onChange={(e) => set({ website: e.target.value })} />
        </Field>
        <button type="button" className="link" onClick={() => set(DEFAULT_SMS)}>
          Przywróć domyślne treści SMS
        </button>
      </fieldset>
      </details>

      {!valid && <p className="notice notice-warn">Popraw zaznaczone pole: dopóki jest błędne, zmiany się nie zapisują.</p>}
    </form>
  );
}

export function SettingsPage() {
  const [loaded, setLoaded] = useState<{
    settings: AppSettings;
    company: CompanySettings;
    name: string;
    synced: boolean;
    readOnly: boolean;
    counter: number;
    prefix: string;
    regionLocked: boolean;
    regionName: string;
    myPhone: string;
  }>();
  // Przełączenie trybu admina wczytuje formularz od nowa.
  const adminOff = useLiveQuery(() => getAdminOff());
  // Formularz startuje z jednego odczytu, żeby synchronizacja nie resetowała pól w trakcie edycji.
  useEffect(() => {
    void (async () => {
      // Admin z wyłączonym trybem admina widzi ustawienia jak technik (bez danych firmy i premii).
      const sync = await getUiSyncState();
      setLoaded({
        settings: await getAppSettings(),
        company: await getCompany(),
        name: (await getProfile()).name,
        synced: Boolean(sync),
        // Ustawienia firmy na serwerze zmienia tylko szef, więc technik ich nie edytuje.
        readOnly: Boolean(sync && sync.role && sync.role !== 'owner'),
        counter: await localOrderCounter(),
        myPhone: await getMyPhone(),
        ...(await (async () => {
          const region = await getRegion();
          return { prefix: region.prefix, regionLocked: region.locked, regionName: region.name };
        })()),
      });
    })();
  }, [adminOff]);
  return (
    <Page title="Ustawienia" back="/wiecej">
      {/* Po przełączeniu trybu admina formularz wczytuje się od nowa (z ustawieniami firmy albo bez). */}
      {loaded ? <SettingsForm key={String(adminOff)} {...loaded} /> : <Loading />}
    </Page>
  );
}

// ---------- Kopie zapasowe ----------

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

const SUMMARY_LABELS: Array<[keyof BackupSummary['counts'], string]> = [
  ['orders', 'Zlecenia'],
  ['visits', 'Zabiegi'],
  ['trips', 'Przejazdy'],
  ['expenses', 'Koszty'],
  ['attachments', 'Zdjęcia'],
];

export function BackupPage() {
  const { confirm, deliverFile, run, toast } = useFeedback();
  const [includePhotos, setIncludePhotos] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<{ backup: BackupFile; summary: BackupSummary; filename: string } | null>(null);
  const [storage, setStorage] = useState<{ persisted: boolean | null; usage: number | null; quota: number | null } | null>(null);

  const lastBackup = useLiveQuery(() => getLastBackupAt());
  const snapshots = useLiveQuery(() => listSnapshots());
  // Przy synchronizacji zastąpienie danych zaraz nadpisałby serwer, więc dostępne jest tylko scalanie.
  const synced = Boolean(useLiveQuery(async () => (await getSyncState()) ?? null));
  // Przenoszenie danych między aplikacjami widzi tylko admin (właściciel firmy).
  const isOwner = useLiveQuery(async () => (await getSyncState())?.role === 'owner') ?? false;

  useEffect(() => {
    void (async () => {
      const [persisted, estimate] = await Promise.all([
        navigator.storage?.persisted?.() ?? null,
        navigator.storage?.estimate?.() ?? null,
      ]);
      setStorage({ persisted, usage: estimate?.usage ?? null, quota: estimate?.quota ?? null });
    })();
  }, []);

  const doExport = async () => {
    setBusy('export');
    await run(async () => {
      const { blob, filename } = await exportBackup({ includePhotos });
      deliverFile(blob, filename);
    });
    setBusy(null);
  };

  const pickFile = async (file: File) => {
    setBusy('parse');
    await run(async () => {
      const { backup, summary } = await parseBackup(await file.text());
      setPending({ backup, summary, filename: file.name });
    });
    setBusy(null);
  };

  const doRestore = async (mode: RestoreMode) => {
    if (!pending) return;
    if (mode === 'replace') {
      const ok = await confirm({
        title: 'Zastąpić dane kopią?',
        message: 'Rekordy, których nie ma w kopii, znikną z urządzenia. Stan sprzed operacji zostanie zapisany jako migawka.',
        confirmLabel: 'Zastąp dane',
        danger: true,
      });
      if (!ok) return;
    }
    setBusy('restore');
    await run(async () => {
      await restoreBackup(pending.backup, mode);
      setPending(null);
      toast(mode === 'merge' ? 'Scalono dane z kopii' : 'Przywrócono dane z kopii');
    });
    setBusy(null);
  };

  const doRestoreSnapshot = async (id: string, createdAt: string) => {
    const ok = await confirm({
      title: 'Wrócić do migawki?',
      message: `Dane wrócą do stanu z ${formatInstant(createdAt)}. Obecny stan też zostanie zapisany jako migawka.`,
      confirmLabel: 'Przywróć',
      danger: true,
    });
    if (!ok) return;
    setBusy('restore');
    await run(async () => {
      await restoreSnapshot(id);
      toast('Przywrócono migawkę');
    });
    setBusy(null);
  };

  const exportOrdersCsv = () =>
    run(async () => {
      const [orderRows, visitRows] = await Promise.all([orders.all(), visits.all()]);
      const orderById = new Map(orderRows.map((o) => [o.id, o]));
      const rows = visitRows
        .filter((v) => orderById.has(v.orderId))
        .sort((x, y) => (x.doneOn ?? x.start ?? '').localeCompare(y.doneOn ?? y.start ?? ''));
      deliverFile(
        csvBlob(
          ['Kod zlecenia', 'Kod zabiegu', 'Numer', 'Zabieg', 'Termin', 'Wykonano', 'Technik', 'Klient', 'Telefon', 'Adres', 'Budynek', 'Szkodnik', 'Faktura', 'Forma płatności', 'Kwota PLN', 'Premia PLN', 'Kod pink'],
          rows.map((v) => {
            const o = orderById.get(v.orderId)!;
            return [
              orderCode(o),
              visitCode(o, v.seq),
              o.number,
              v.seq,
              v.start ? formatDate(v.start) : '',
              v.doneOn ? formatDate(v.doneOn) : '',
              v.technicianName,
              o.clientName,
              o.phones[0]?.number ?? '',
              orderAddress(o),
              BUILDINGS[o.building],
              pestName(o),
              invoiceLabel(o),
              payText(v),
              v.amount !== null ? csvMoney(v.amount) : '',
              csvMoney(v.bonus),
              o.pink ? 'tak' : '',
            ];
          }),
        ),
        'zlecenia.csv',
      );
    });

  return (
    <Page title="Kopie zapasowe" back="/wiecej">
      <div className="notice notice-info">
        <Icon name="database" />
        <span>
          {synced
            ? 'Dane są też w zaszyfrowanej kopii na serwerze. Własna kopia chroni przed pomyłkowym usunięciem i utratą hasła szyfrowania.'
            : 'Dane są tylko na tym urządzeniu. Utrata telefonu lub usunięcie aplikacji oznacza utratę danych, dlatego regularnie zapisuj kopię, np. w iCloud Drive.'}
        </span>
      </div>

      <Group title="Utwórz kopię" plain>
        <p className="field-hint">Ostatnia kopia: {lastBackup ? formatInstant(lastBackup) : 'jeszcze nie zrobiono'}</p>
        <label className="check">
          <input type="checkbox" checked={includePhotos} onChange={(e) => setIncludePhotos(e.target.checked)} />
          Dołącz zdjęcia (większy plik)
        </label>
        <button type="button" className="btn btn-primary btn-block" disabled={busy !== null} onClick={() => void doExport()}>
          <Icon name="file" /> {busy === 'export' ? 'Tworzę kopię…' : 'Utwórz kopię zapasową'}
        </button>
      </Group>

      <Group title="Przywróć z pliku" plain>
        <label className="btn btn-block btn-file">
          {busy === 'parse' ? 'Sprawdzam plik…' : 'Wybierz plik kopii (.json)'}
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void pickFile(file);
            }}
          />
        </label>
      </Group>

      <Group title="Migawki na urządzeniu">
        {snapshots && snapshots.length === 0 && (
          <Empty title="Brak migawek. Powstają automatycznie przed każdym przywróceniem." />
        )}
        {synced && snapshots && snapshots.length > 0 && (
          <p className="field-hint group-hint">Przy włączonej synchronizacji migawki służą tylko do odczytu. Dane z serwera nadpisałyby przywrócony stan.</p>
        )}
        {snapshots?.map((s) => (
          <Row
            key={s.id}
            onClick={synced ? undefined : () => void doRestoreSnapshot(s.id, s.createdAt)}
            title={formatInstant(s.createdAt)}
            sub={`${s.reason} · ${formatBytes(s.sizeBytes)}`}
          />
        ))}
      </Group>

      <Group title="Eksport do arkusza">
        <Row onClick={() => void exportOrdersCsv()} icon="clipboard" title="Zlecenia i zabiegi (CSV)" />
      </Group>

      <Group title="Pamięć urządzenia">
        <Info label="Trwały zapis">
          {storage?.persisted === null || storage === null ? (
            'Nieznany'
          ) : storage.persisted ? (
            <Badge tone="ok">Włączony</Badge>
          ) : (
            <Badge tone="warn">Niepotwierdzony</Badge>
          )}
        </Info>
        {storage?.usage != null && <Info label="Zajęte">{formatBytes(storage.usage)}</Info>}
      </Group>
      {storage?.persisted === false && (
        <p className="field-hint">
          Na iPhonie zainstaluj aplikację przez „Do ekranu początkowego”. Tak zainstalowana aplikacja nie jest objęta automatycznym czyszczeniem danych witryn.
        </p>
      )}

      {isOwner && <TransferSection />}

      <Sheet open={Boolean(pending)} title="Sprawdzono plik kopii" onClose={() => setPending(null)}>
        {pending && (
          <>
            <p className="sheet-text break">{pending.filename}</p>
            <div className="group-body sheet-summary">
              <Info label="Utworzono">{formatInstant(pending.summary.exportedAt)}</Info>
              {SUMMARY_LABELS.map(([key, label]) => (
                <Info key={key} label={label}>{pending.summary.counts[key]}</Info>
              ))}
            </div>
            {!pending.summary.includesPhotos && <p className="field-hint">Ta kopia nie zawiera zdjęć. Zdjęcia z urządzenia zostaną bez zmian.</p>}
            <div className="btn-stack">
              <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => void doRestore('merge')}>
                Scal z obecnymi danymi
              </button>
              <p className="field-hint">Dodaje brakujące rekordy. Nie nadpisuje nowszych.</p>
              {synced ? (
                <p className="field-hint">Przy włączonej synchronizacji kopię można tylko scalić.</p>
              ) : (
                <>
                  <button type="button" className="btn btn-danger-quiet" disabled={busy !== null} onClick={() => void doRestore('replace')}>
                    Zastąp obecne dane
                  </button>
                  <p className="field-hint">Ustawia dane dokładnie na stan z kopii.</p>
                </>
              )}
            </div>
          </>
        )}
      </Sheet>
    </Page>
  );
}

// ---------- Przenoszenie danych (tylko admin) ----------

/**
 * Przenoszenie danych między tą aplikacją a nową wersją dla firmy: plik ze wszystkimi danymi i zdjęciami w zwykłym
 * formacie kopii, a w drugą stronę scalanie pliku z nowej wersji (nowe i nowsze rekordy, nic nie znika).
 * Scalone rekordy idą na serwer jak zwykłe zmiany.
 */
function TransferSection() {
  const { confirm, deliverFile, run, toast } = useFeedback();
  const [busy, setBusy] = useState<'export' | 'parse' | 'import' | null>(null);
  const [pending, setPending] = useState<{ backup: BackupFile; summary: BackupSummary; preview: MergePreview } | null>(null);
  const counts = useLiveQuery(() => transferCounts());

  const doExport = async () => {
    const ok = await confirm({
      title: 'Zapisać plik do przeniesienia?',
      message:
        'Plik ma wszystkie dane klientów bez szyfrowania. Przenieś go kablem albo pendrive’em, nie wysyłaj mailem ani komunikatorem. Po wgraniu w nowej aplikacji usuń go.',
      confirmLabel: 'Zapisz plik',
    });
    if (!ok) return;
    setBusy('export');
    await run(async () => {
      const { blob, filename } = await exportTransfer();
      deliverFile(blob, filename);
    });
    setBusy(null);
  };

  const pickFile = async (file: File) => {
    setBusy('parse');
    await run(async () => {
      const { backup, summary } = await parseBackup(await file.text(), { fromNewerApp: true });
      setPending({ backup, summary, preview: await previewMerge(backup) });
    });
    setBusy(null);
  };

  const doImport = async () => {
    if (!pending) return;
    setBusy('import');
    await run(async () => {
      await restoreBackup(pending.backup, 'merge');
      setPending(null);
      toast('Wgrano dane z nowej aplikacji');
    });
    setBusy(null);
  };

  const p = pending?.preview;
  const nothing = p && p.newOrders + p.updatedOrders + p.newVisits + p.updatedVisits + p.newPhotos === 0;

  return (
    <>
      <Group title="Przenoszenie danych" plain>
        <p className="field-hint">
          Między tą aplikacją a nową wersją dla firmy. Dane całej firmy z tego telefonu, razem ze zdjęciami. Widzi to tylko admin.
        </p>
        <div className="transfer-card">
          <strong>Zabierz dane do nowej aplikacji</strong>
          <span className="field-hint">
            {counts
              ? `${counts.orders} zleceń · ${counts.visits} zabiegów · ${counts.photos} zdjęć`
              : 'Liczę dane…'}
          </span>
          {counts && counts.photosOnServer > 0 && (
            <span className="field-hint">
              {counts.photosOnServer} zdjęć jest jeszcze tylko na serwerze i nie trafi do pliku. Otwórz te zlecenia, żeby je pobrać.
            </span>
          )}
          <button type="button" className="btn btn-block" disabled={busy !== null} onClick={() => void doExport()}>
            <Icon name="file" /> {busy === 'export' ? 'Zapisuję plik…' : 'Zapisz plik do przeniesienia'}
          </button>
        </div>
        <div className="transfer-card">
          <strong>Wgraj dane z nowej aplikacji</strong>
          <span className="field-hint">Dopisuje nowe i nowsze. Niczego nie kasuje.</span>
          <label className="btn btn-block btn-file">
            {busy === 'parse' ? 'Sprawdzam plik…' : 'Wybierz plik'}
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void pickFile(file);
              }}
            />
          </label>
        </div>
        <div className="notice notice-warn">
          <Icon name="alert" />
          <span>Plik ma dane klientów bez szyfrowania. Przenoś go kablem lub pendrive’em, nie wysyłaj mailem ani komunikatorem. Po wgraniu usuń.</span>
        </div>
      </Group>

      <Sheet open={Boolean(pending)} title="Sprawdzono plik" onClose={() => setPending(null)}>
        {pending && p && (
          <>
            <p className="sheet-text">Zapisany {formatInstant(pending.summary.exportedAt)}</p>
            <div className="stats">
              <div className="stat"><span className="stat-label">Nowe zlecenia</span><span className="stat-value">{p.newOrders}</span></div>
              <div className="stat"><span className="stat-label">Zaktualizowane zlecenia</span><span className="stat-value">{p.updatedOrders}</span></div>
              <div className="stat"><span className="stat-label">Nowe zabiegi</span><span className="stat-value">{p.newVisits}</span></div>
              <div className="stat"><span className="stat-label">Zaktualizowane zabiegi</span><span className="stat-value">{p.updatedVisits}</span></div>
              <div className="stat"><span className="stat-label">Nowe zdjęcia</span><span className="stat-value">{p.newPhotos}</span></div>
              <div className="stat"><span className="stat-label">Zostają (tu nowsze)</span><span className="stat-value">{p.keptNewer}</span></div>
            </div>
            {pending.summary.skipped.length > 0 && (
              <p className="field-hint">
                Pominięte, bo tej aplikacji ich nie ma: {pending.summary.skipped.map((s) => `${s.table} (${s.count})`).join(', ')}.
              </p>
            )}
            {!pending.summary.includesPhotos && <p className="field-hint">Plik nie ma zdjęć. Zdjęcia na tym telefonie zostaną bez zmian.</p>}
            <p className="field-hint">Przed wgraniem zapiszę migawkę obecnych danych. Wgrane zmiany pójdą na serwer firmy.</p>
            <div className="btn-stack">
              {nothing ? (
                <p className="field-hint">Tu nie ma czego wgrać: wszystko z pliku już jest w tej aplikacji.</p>
              ) : (
                <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => void doImport()}>
                  {busy === 'import' ? 'Wgrywam…' : 'Wgraj i wyślij na serwer'}
                </button>
              )}
              <button type="button" className="btn" onClick={() => setPending(null)}>
                Anuluj
              </button>
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}

// ---------- Kosz ----------

const TRASH_LABELS: Record<RecordTableName, string> = {
  messages: 'Wiadomość',
  clients: 'Klient',
  sites: 'Obiekt',
  services: 'Usługa',
  jobs: 'Zlecenie',
  preparations: 'Preparat',
  stockMovements: 'Ruch magazynowy',
  payments: 'Wpłata',
  expenses: 'Koszt',
  attachments: 'Zdjęcie',
  orders: 'Zlecenie',
  visits: 'Zabieg',
  trips: 'Przejazd',
};

function trashTitle(table: RecordTableName, row: BaseRecord): string {
  const r = row as unknown as Record<string, unknown>;
  switch (table) {
    case 'jobs':
      return `${r.number} ${r.title}`;
    case 'payments':
      return `${(Number(r.amount) / 100).toFixed(2).replace('.', ',')} zł, ${formatDate(r.date as string)}`;
    case 'expenses':
      return `${r.category}, ${(Number(r.amount) / 100).toFixed(2).replace('.', ',')} zł`;
    case 'orders':
      return `${orderCode(r as unknown as { number: number; prefix?: string })} ${r.clientName}`;
    case 'visits':
      return `Zabieg ${roman(Number(r.seq))}${r.doneOn ? `, ${formatDate(r.doneOn as string)}` : ''}`;
    case 'trips':
      return `${r.from} → ${r.to}, ${formatDate(r.date as string)}`;
    case 'stockMovements':
      return `${r.type === 'zakup' ? 'Zakup' : 'Korekta'}, ${formatDate(r.date as string)}`;
    default:
      return String(r.name ?? '');
  }
}

export function TrashPage() {
  const { confirm, run, toast } = useFeedback();
  const items = useLiveQuery(async () => {
    const result: Array<{ table: RecordTableName; row: BaseRecord }> = [];
    for (const table of RECORD_TABLES) {
      const rows = await recordTable(table).toArray();
      for (const row of rows) if (row.deletedAt) result.push({ table, row });
    }
    return result.sort((a, b) => b.row.deletedAt!.localeCompare(a.row.deletedAt!));
  });

  const empty = async () => {
    const ok = await confirm({
      title: 'Opróżnić kosz?',
      message: 'Rekordy z kosza znikną na stałe. Pozostaną tylko w wcześniej utworzonych kopiach zapasowych.',
      confirmLabel: 'Opróżnij kosz',
      danger: true,
    });
    if (!ok) return;
    await run(async () => {
      const removed = await emptyTrash();
      toast(`Usunięto na stałe: ${removed}`);
    });
  };

  return (
    <Page title="Kosz" back="/wiecej">
      {!items ? (
        <Loading />
      ) : items.length === 0 ? (
        <Empty icon="trash" title="Kosz jest pusty" />
      ) : (
        <>
          <Group>
            {items.map(({ table, row }) => (
              <div className="row" key={`${table}-${row.id}`}>
                <span className="row-main">
                  <span className="row-title">{trashTitle(table, row)}</span>
                  <span className="row-sub">{TRASH_LABELS[table]} · usunięto {formatInstant(row.deletedAt)}</span>
                </span>
                <button type="button" className="link" onClick={() => void run(() => restoreRecord(table, row.id))}>
                  Przywróć
                </button>
              </div>
            ))}
          </Group>
          <button type="button" className="btn btn-danger-quiet btn-block" onClick={() => void empty()}>
            <Icon name="trash" /> Opróżnij kosz
          </button>
        </>
      )}
    </Page>
  );
}
