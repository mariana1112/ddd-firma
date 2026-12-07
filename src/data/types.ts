// Każdy rekord ma UUID, znaczniki czasu i miękkie usuwanie. Wystarczy to do kosza i scalania
// kopii zapasowych, a w przyszłości także do synchronizacji, bez zmiany modelu danych.
export interface BaseRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  /**
   * Region (oddział), do którego rekord należy na serwerze. Ustawia go synchronizacja przy pobraniu;
   * pole nie jest wysyłane z urządzenia. Brak: rekord jeszcze niewysłany albo urządzenie bez synchronizacji.
   */
  branchId?: string | null;
}

export type ClientKind = 'firma' | 'osoba' | 'wspolnota' | 'instytucja';

export interface Client extends BaseRecord {
  kind: ClientKind;
  name: string;
  contactPerson: string;
  nip: string;
  phone: string;
  email: string;
  street: string;
  postalCode: string;
  city: string;
  notes: string;
}

/** Stacja żyje w rekordzie obiektu. Usunięta zostaje na liście z deletedAt, aż do opróżnienia kosza. */
export interface BaitStation {
  id: string;
  /** Tekst, bo w planach stacji spotyka się też numery typu "Z-12". */
  number: string;
  type: string;
  location: string;
  deletedAt: string | null;
}

export interface Site extends BaseRecord {
  clientId: string;
  name: string;
  objectType: string;
  street: string;
  postalCode: string;
  city: string;
  areaM2: number | null;
  accessNotes: string;
  stations: BaitStation[];
}

export type ServiceCategory = 'dezynsekcja' | 'dezynfekcja' | 'deratyzacja' | 'inne';

/** Stawka VAT w procentach; null oznacza "zw." lub sprzedawcę bez VAT. */
export type VatRate = number | null;

export interface Service extends BaseRecord {
  name: string;
  category: ServiceCategory;
  unit: string;
  priceNet: number;
  vatRate: VatRate;
}

export type JobStatus = 'wycena' | 'zaplanowane' | 'wykonane' | 'anulowane';

/** Pozycje i materiały są kopią wartości z chwili zlecenia, więc zmiana cennika nie zmienia historii. */
export interface JobLine {
  id: string;
  name: string;
  unit: string;
  qtyMilli: number;
  unitPriceNet: number;
  vatRate: VatRate;
}

export interface JobMaterial {
  id: string;
  preparationId: string;
  name: string;
  permitNo: string;
  activeSubstance: string;
  batchNo: string;
  qtyMilli: number;
  unit: string;
}

export type StationState = 'bez-sladow' | 'slady-zerowania' | 'wymiana-trutki' | 'uszkodzona' | 'brak';

/** Kopia danych stacji z chwili przeglądu, więc zmiana w obiekcie nie zmienia wystawionego protokołu. */
export interface JobStationCheck {
  stationId: string;
  number: string;
  type: string;
  location: string;
  state: StationState;
  notes: string;
}

export interface Job extends BaseRecord {
  number: string;
  clientId: string;
  siteId: string | null;
  status: JobStatus;
  /** Termin w Europe/Warsaw, null dla wyceny bez daty. */
  start: string | null;
  durationMin: number;
  category: ServiceCategory;
  title: string;
  pest: string;
  method: string;
  scope: string;
  notes: string;
  lines: JobLine[];
  materials: JobMaterial[];
  /** Tylko sprawdzone stacje. Brak wpisu znaczy "nie sprawdzono", a nie "bez śladów". */
  stationChecks: JobStationCheck[];
  completedOn: string | null;
  recommendations: string;
  safetyPeriod: string;
  warrantyUntil: string | null;
  followUpDate: string | null;
  followUpDone: boolean;
  invoiceNo: string;
  signerName: string;
  signatureDataUrl: string | null;
}

export type PreparationUnit = 'l' | 'kg' | 'szt';

export interface Preparation extends BaseRecord {
  name: string;
  activeSubstance: string;
  permitNo: string;
  unit: PreparationUnit;
  minStockMilli: number;
  targetPests: string;
  dosage: string;
  safetyPeriod: string;
}

export type MovementType = 'zakup' | 'korekta';

export interface StockMovement extends BaseRecord {
  preparationId: string;
  type: MovementType;
  date: string;
  /** Ze znakiem: korekta może być ujemna. Zużycie wynika ze zleceń wykonanych. */
  qtyMilli: number;
  batchNo: string;
  expiryDate: string | null;
  cost: number;
  supplier: string;
  note: string;
  expenseId: string | null;
}

export type PaymentMethod = 'gotowka' | 'przelew' | 'karta' | 'blik';

export interface Payment extends BaseRecord {
  jobId: string;
  date: string;
  amount: number;
  method: PaymentMethod;
  note: string;
  /** Odbiór gotówki (jobId = odbior-gotowki): technik, od którego szef odebrał gotówkę. */
  ownerId?: string | null;
  ownerName?: string;
  /** Kto odebrał gotówkę (np. Piotrek). */
  receivedBy?: string;
  /** Potwierdzenie szefa: kiedy i kto. Brak: czeka na potwierdzenie. */
  confirmedAt?: string | null;
  confirmedBy?: string;
}

export interface Expense extends BaseRecord {
  date: string;
  category: string;
  amount: number;
  description: string;
  docNo: string;
  movementId: string | null;
  /** Technik, który poniósł koszt. Brak w danych sprzed wersji 5 i w trybie bez konta. */
  ownerId?: string | null;
}

// ---------- Zlecenia Pogromców Insektów (schemat 5) ----------

export type BuildingType = 'dom' | 'blizniak' | 'blok';
export type PestCategory = 'karaluchy' | 'chrzaszczowate' | 'pluskwy' | 'pchly' | 'gryzonie' | 'inne';
/** Dokument dla klienta: bez dokumentu, paragon (na e-mail), faktura imienna albo faktura VAT. */
export type InvoiceType = 'brak' | 'paragon' | 'imienna' | 'vat';
/** Forma płatności w raportach: gotówka, BLIK, przelew. */
export type PayBucket = 'gotowka' | 'blik' | 'przelew';
/** Forma płatności zabiegu; „gotowka_blik”: część gotówką, część BLIK-iem (kwota BLIK w blikPart). */
export type PayMethod = PayBucket | 'gotowka_blik';
/** Rola konta w firmie: admin (szef), technik albo księgowa. */
export type Role = 'owner' | 'technik' | 'ksiegowosc';
/** Co robimy w zleceniu: oprysk ciśnieniowy, ULV, zamgławianie, żelowanie, zalanie odpływów. */
/** „zamglawianie” zostało w starszych zleceniach; teraz to jedna metoda „Zamgławianie ULV” (ulv). */
export type TreatmentMethod = 'oprysk' | 'ulv' | 'zamglawianie' | 'zelowanie' | 'odplywy' | 'parowanie' | 'inne';

export interface Phone {
  number: string;
  /** Np. "tata", "tutaj dzwonić". Pusty dla numeru głównego. */
  label: string;
}

/** Zlecenie: klient, adres i problem. Kolejne zabiegi (wizyty) są osobnymi rekordami Visit. */
export interface Order extends BaseRecord {
  /** Numer zlecenia, niepowtarzalny w całej firmie; w kodzie jako cztery cyfry, np. LDZ-0210. */
  number: number;
  /** Prefiks regionu nadany przy przyjęciu zlecenia, np. „LDZ”. Brak w zleceniach sprzed prefiksów. */
  prefix?: string;
  ownerId: string | null;
  ownerName: string;
  building: BuildingType;
  street: string;
  houseNo: string;
  flatNo: string;
  floor: string;
  staircase: string;
  postalCode: string;
  city: string;
  access: string;
  pest: PestCategory;
  pestOther: string;
  description: string;
  areaM2: number | null;
  /** Widełki cenowe netto w groszach. */
  priceMin: number | null;
  priceMax: number | null;
  invoice: InvoiceType;
  /**
   * Faktura imienna z VAT 23%: klient płaci cenę netto + VAT, a firma wystawia paragon (kasa fiskalna) i fakturę
   * imienną do paragonu. Tylko przy invoice „imienna”.
   */
  invoiceVat?: boolean;
  /** Paragon: e-mailem (domyślnie) albo SMS-em na telefon klienta. */
  receiptBy?: 'email' | 'sms';
  clientName: string;
  email: string;
  nip: string;
  invoiceAddress: string;
  /** Nazwa firmy do faktury VAT (przy imiennej fakturze: imię i nazwisko klienta). */
  invoiceName?: string;
  phones: Phone[];
  /** Kod pink: trudny klient lub problematyczne mieszkanie. */
  pink: boolean;
  pinkNote: string;
  /**
   * Premia dla technika ustalona przy zleceniu (grosze): liczy się w raporcie wybranego technika w dniu wykonania
   * zabiegu I i zmniejsza gotówkę dla szefa. Brak: bez premii.
   */
  bonusAmount?: number | null;
  bonusTechId?: string | null;
  bonusTechName?: string;
  closed: boolean;
  /** Zlecenie odwołane i przeniesione do archiwum: znika z list roboczych, można je przywrócić. */
  archived?: boolean;
  /**
   * Link do miejsca z Google Maps wklejony przy adresie (np. maps.app.goo.gl/…). Nawigacja Google otwiera dokładnie
   * to miejsce, a gdy link zawiera współrzędne, dostają je też inne mapy.
   */
  mapsLink?: string;
  /** Co robimy (wybierane przy tworzeniu). Brak w zleceniach sprzed tej opcji. */
  methods?: TreatmentMethod[];
  /** Metoda „Inna”: wpisana nazwa (bez pakietu zaleceń; zalecenia wybiera się z listy innych). */
  methodOther?: string;
  /** Klient chce protokół z zabiegu (zaznacza technik albo przyjmujący zlecenie). */
  protocol?: boolean;
  /** Folder w archiwum, np. „Usunięty region: Gdańsk”. */
  archivedNote?: string;
  /** Zlecenia z tym samym telefonem oznaczone jako „to dwa różne zlecenia” (nie pokazujemy ich jako duplikat). */
  notDuplicateOf?: string[];
  /** Zlecenie z usuniętego regionu: w archiwum, poza raportami i rankingiem. */
  regionDeleted?: boolean;
  /** Prośba technika o usunięcie zlecenia; usuwa i zatwierdza tylko admin. */
  deleteRequest?: DeleteRequest | null;
  /** Księgowość: faktura wystawiona i jej numer. */
  invoiceDone?: boolean;
  invoiceNumber?: string;
  /** Księgowość: protokół przygotowany (i kiedy). */
  protocolDone?: boolean;
  protocolDoneAt?: string | null;
  /** Uwagi księgowej drukowane na protokole (np. dodatkowe zalecenia); puste: tylko dane z zabiegów. */
  protocolNote?: string;
  /** Uwagi księgowej do zlecenia. */
  accountingNote?: string;
  /** Księgowa zgłasza problem do wyjaśnienia z technikiem (opis w uwagach); widać go w kalendarzu i na zabiegu. */
  accountingProblem?: boolean;
  /** Kiedy księgowa zamknęła zlecenie (wszystko zrobione); brak: do zrobienia. */
  accountingClosedAt?: string | null;
}

/** Prośba o usunięcie zlecenia: kto, kiedy, dlaczego i co zdecydował admin. */
export interface DeleteRequest {
  byId: string | null;
  byName: string;
  at: string;
  reason: string;
  status: 'czeka' | 'zatwierdzone' | 'odrzucone';
  decidedBy?: string;
  decidedAt?: string;
}

/** Wiadomość czatu: kanał „ksiegowosc”, „firma” albo „region:<id>”. */
export interface Message extends BaseRecord {
  channel: string;
  authorId: string | null;
  authorName: string;
  text: string;
  /** Oznaczone osoby (identyfikatory kont): dostają powiadomienie pod dzwoneczkiem. */
  mentions?: string[];
  /** Znacznik „przeczytane”: jeden na osobę i kanał, z chwilą ostatniego czytania (nie jest wiadomością). */
  kind?: 'odczyt';
  readAt?: string;
}

export type VisitStatus = 'zaplanowany' | 'w_trakcie' | 'wykonany' | 'odwolany';

/** Rozwiązanie reklamacji: zabieg gratis, zwrot pieniędzy, zabieg z rabatem albo inne (opisane). */
export type ComplaintKind = 'gratis' | 'zwrot' | 'rabat' | 'inne';

/** Wywiad na wzór SAMPLE: co, gdzie, od kiedy, objawy i wcześniejsze działania klienta. */
/** Odpowiedź tak/nie; pusta, gdy technik jeszcze nie zapytał. */
export type YesNo = '' | 'tak' | 'nie';

/**
 * Wywiad z klientem. Zabiegi sprzed tej postaci miały osobne pola tekstowe since, what i where;
 * normalizeInterview w data/orders.ts przenosi je do opisu sytuacji.
 */
export interface Interview {
  /** Jeden opis sytuacji: co się dzieje, gdzie, od kiedy. */
  situation: string;
  bites: YesNo;
  seen: YesNo;
  /** Skala populacji: ile owadów (wpisane), np. „kilka”, „ok. 20”, „dużo w całym mieszkaniu”. */
  seenCount: string;
  selfTreatment: YesNo;
  other: string;
  /** Zabieg II, III…: czy widać poprawę i jak jest teraz. */
  improvement: YesNo;
  improvementNote: string;
  /** Zabieg II, III…: czy mieszkanie zostało uszczelnione, a jeśli nie, co nie jest. */
  sealed: YesNo;
  sealedNote: string;
}

/** Zabieg w ramach zlecenia: pierwszy, drugi, trzeci. */
export interface Visit extends BaseRecord {
  orderId: string;
  seq: number;
  /** Termin w Europe/Warsaw albo null, gdy technik umawia się sam z klientem. */
  start: string | null;
  durationMin: number;
  status: VisitStatus;
  technicianId: string | null;
  technicianName: string;
  /** Kto umówił termin z klientem (imię) i kiedy. Starsze zabiegi tego nie mają. */
  bookedById?: string | null;
  bookedByName?: string;
  bookedAt?: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** Dzień rozliczenia: data wykonania w Europe/Warsaw. */
  doneOn: string | null;
  payMethod: PayMethod | null;
  /** Kwota pobrana od klienta, w groszach. */
  amount: number | null;
  /** Płatność „gotówka + BLIK”: ile z kwoty BLIK-iem (grosze); reszta gotówką. */
  blikPart?: number | null;
  interview: Interview;
  treatments: string[];
  places: string[];
  findings: string;
  problems: string;
  recommendations: string[];
  /** Premia technika za ten zabieg, np. za samodzielne umówienie trzeciej wizyty. */
  bonus: number;
  notes: string;
  /** Co pryskamy przy tym zabiegu. Brak w zabiegach sprzed tej opcji: całe mieszkanie. */
  scope?: VisitScope;
  /**
   * Cena ustalona na ten zabieg, w groszach (netto przy fakturze VAT), od–do albo jedna kwota.
   * Brak (undefined) w zabiegach sprzed tej opcji: obowiązują widełki zlecenia.
   */
  priceMin?: number | null;
  priceMax?: number | null;
  /** Technik przydzielony do zabiegu (przez szefa albo admina) i kto, kiedy przydzielił. */
  assignedId?: string | null;
  assignedName?: string | null;
  assignedAt?: string | null;
  assignedById?: string | null;
  assignedBy?: string | null;
  /**
   * Zabieg zakończony na szybko („Zakończ teraz, opiszę później”): płatność jest, a wywiad, wykonane prace i zdjęcia
   * technik dopisuje później (w aucie, w domu). Do tego czasu zabieg jest w „Pilnych” jako „Do opisania”.
   */
  detailsLater?: boolean;
  /** Kiedy wysłano klientowi przypomnienie z prośbą o potwierdzenie (SMS dzień przed). */
  remindedAt?: string | null;
  /** Co trzeba uszczelnić (np. kratki wentylacyjne/piony, listwy przypodłogowe); pusty: nie trzeba. */
  sealing?: string[];
  /** Kiedy technik wysłał klientowi SMS z podsumowaniem i zaleceniami (otwarcie Wiadomości z gotową treścią). */
  summarySentAt?: string | null;
  /** Księgowość: kiedy wystawiono fakturę za ten zabieg (null: jeszcze nie) i jej numer. */
  invoicedAt?: string | null;
  invoiceNumber?: string;
  /** Księgowość: BLIK albo przelew sprawdzony na koncie (kiedy i kto); null albo brak: jeszcze nie. */
  paymentCheckedAt?: string | null;
  paymentCheckedBy?: string;
  /**
   * Reklamacja: id reklamowanego zabiegu. Zabieg reklamacyjny ma ten sam numer (I, II…) co reklamowany i dopisek
   * „reklamacja”. Zwrot pieniędzy to wykonany wpis z ujemną kwotą w dniu zwrotu (odejmuje się od utargu).
   */
  complaintOf?: string | null;
  complaintKind?: ComplaintKind;
  complaintNote?: string;
}

export type ScopeKind = 'calosc' | 'pokoj' | 'inne';

/** Zakres zabiegu: całe mieszkanie, pokój (który) albo inne (opis). */
export interface VisitScope {
  kind: ScopeKind;
  /** Który pokój albo co dokładnie, np. „sypialnia”, „piwnica i garaż”. */
  note: string;
}

export type TripKind = 'sluzbowy' | 'prywatny';

/** Przejazd do kilometrówki. Licznik w pełnych kilometrach. */
export interface Trip extends BaseRecord {
  ownerId: string | null;
  date: string;
  kind: TripKind;
  timeFrom: string;
  timeTo: string;
  from: string;
  to: string;
  /** Miejscowości po drodze, np. „Kutno, Kłodawa”. Brak w przejazdach sprzed wersji z ewidencją VAT. */
  via?: string;
  purpose: string;
  /** Numer rejestracyjny auta ustawiony w chwili zapisu przejazdu. */
  vehicle?: string;
  /** Imię i nazwisko kierowcy w chwili zapisu przejazdu. */
  driver?: string;
  odometerStart: number;
  odometerEnd: number;
  /** „Dzień w trasie”: ile z kilometrów dnia to prywatny odcinek (do wglądu; do VAT cały dzień jest służbowy). */
  privateKm?: number;
}

export interface Attachment extends BaseRecord {
  jobId: string;
  name: string;
  mime: string;
  /** null: zdjęcie zrobione na innym urządzeniu i jeszcze niepobrane z serwera. */
  blob: Blob | null;
  /** Ścieżka pliku na serwerze; null, dopóki zdjęcie nie zostało wysłane. */
  remotePath?: string | null;
}

/** Tabele, których zmiany trafiają na serwer. Z meta synchronizowane są tylko wybrane klucze. */
export type SyncTable =
  | 'clients'
  | 'sites'
  | 'services'
  | 'jobs'
  | 'preparations'
  | 'stockMovements'
  | 'payments'
  | 'expenses'
  | 'attachments'
  | 'orders'
  | 'visits'
  | 'trips'
  | 'messages'
  | 'meta';

/**
 * create, update, delete i restore zmieniają tylko podane pola. put niesie cały rekord i służy
 * do pierwszego wysłania danych oraz importu kopii. purge usuwa rekord na stałe.
 */
export type ChangeOp = 'create' | 'update' | 'delete' | 'restore' | 'put' | 'purge';

/** Wpis dziennika zmian, a zarazem kolejka wysyłki na serwer. */
export interface ChangeRow {
  seq?: number;
  id: string;
  tbl: SyncTable;
  recordId: string;
  op: ChangeOp;
  patch: Record<string, unknown>;
  at: string;
  /** 0: czeka na wysłanie, 1: przyjęty przez serwer. Liczba, bo IndexedDB nie indeksuje wartości logicznych. */
  pushed: 0 | 1;
}

export interface NumberBlock {
  next: number;
  end: number;
}

/** Stan synchronizacji tego urządzenia. Nigdy nie trafia na serwer ani do kopii zapasowej. */
export interface SyncState {
  orgId: string;
  orgName: string;
  userId: string;
  email: string;
  /** Najwyższy numer wersji rekordu pobrany z serwera. */
  cursor: number;
  lastSyncAt: string | null;
  lastError: string | null;
  /** Rola w firmie: szef widzi wszystkie oddziały, technik swój, księgowa wszystkie (bez panelu admina). */
  role?: Role;
  displayName?: string;
  branchId?: string | null;
  branchName?: string;
  /** Rekordy na urządzeniu mają już znacznik regionu z serwera (jednorazowe pobranie od nowa po aktualizacji). */
  regionsTagged?: boolean;
  /** Pełne pobranie po poprawce synchronizacji (zakładka przy pobieraniu): raz na urządzeniu, potem przyrostowo. */
  fullPullV2?: boolean;
  /** Konto z loginem tymczasowym od admina: przed pracą trzeba ustawić własny e-mail i hasło. */
  temp?: boolean;
}

export interface CompanySettings {
  name: string;
  owner: string;
  nip: string;
  regon: string;
  street: string;
  postalCode: string;
  city: string;
  phone: string;
  email: string;
  bankAccount: string;
  logoDataUrl: string | null;
  vatPayer: boolean;
  defaultVatRate: number;
  offerValidityDays: number;
  protocolFooter: string;
  /** Podatnik w nagłówku kilometrówki, np. „P.H.U. … Imię Nazwisko”. Puste: nazwa firmy. */
  taxpayerName?: string;
  /** Numer telefonu do płatności BLIK na telefon, np. „+48 505 724 090”. */
  blikPhone?: string;
  /** Klucz Google Maps (Places API (New)) do podpowiedzi adresów; ograniczony do strony aplikacji. Pusty: bez podpowiedzi. */
  googlePlacesKey?: string;
}

export interface MetaRow {
  key: string;
  value: unknown;
  updatedAt: string;
}

export interface Snapshot {
  id: string;
  createdAt: string;
  reason: string;
  /** Pełna kopia zapasowa jako tekst JSON. */
  data: string;
}
