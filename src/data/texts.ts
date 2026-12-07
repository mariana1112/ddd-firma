// Teksty wysyłane klientowi i centrali. Czyste funkcje, więc łatwe do sprawdzenia w testach.
import { methodOf, methodNames } from './methods';
import { withCountryCode } from '../lib/validators';
import { formatAccount } from './card';
import { formatDate, formatTerm, formatTime } from '../lib/dates';
import { complaintText, orderCode, roman, visitCode, visitLabel } from './codes';
import { normalizeInterview } from './interview';
import type { AppSettings } from './settings';
import type { BuildingType, InvoiceType, Order, PayMethod, PestCategory, Visit } from './types';
import { receiptAndInvoice, receiptBySms, withVat } from './invoice';
import { payPart } from './pay';

export const BUILDINGS: Record<BuildingType, string> = {
  dom: 'Dom jednorodzinny',
  blizniak: 'Bliźniak',
  blok: 'Blok',
};

export const PESTS: Record<PestCategory, string> = {
  karaluchy: 'Karaluchy',
  chrzaszczowate: 'Chrząszczowate',
  pluskwy: 'Pluskwy',
  pchly: 'Pchły',
  gryzonie: 'Gryzonie',
  inne: 'Inne',
};

export const INVOICES: Record<InvoiceType, string> = {
  brak: 'Bez faktury',
  paragon: 'Paragon',
  imienna: 'Faktura imienna',
  vat: 'Faktura VAT',
};

export const PAY_NAMES: Record<PayMethod, string> = {
  gotowka: 'Gotówka',
  blik: 'BLIK',
  przelew: 'Przelew',
  gotowka_blik: 'Gotówka + BLIK',
};

/** Forma płatności z podziałem: „Gotówka + BLIK (100 zł gotówką, 50 zł BLIK)”, inne formy samą nazwą. */
export function payText(visit: Pick<Visit, 'payMethod' | 'amount' | 'blikPart'>): string {
  if (!visit.payMethod) return '';
  if (visit.payMethod !== 'gotowka_blik') return PAY_NAMES[visit.payMethod];
  return `${PAY_NAMES.gotowka_blik} (${zl(payPart(visit, 'gotowka'))} zł gotówką, ${zl(payPart(visit, 'blik'))} zł BLIK)`;
}

/** Nazwa dokumentu zlecenia: przy fakturze imiennej z VAT „Faktura imienna z VAT + paragon”. */
export function invoiceLabel(order: Pick<Order, 'invoice'> & { invoiceVat?: boolean }): string {
  return receiptAndInvoice(order) ? 'Faktura imienna z VAT 23% + paragon' : INVOICES[order.invoice];
}

export function pestName(order: Pick<Order, 'pest' | 'pestOther'>): string {
  return order.pest === 'inne' && order.pestOther.trim() ? order.pestOther.trim() : PESTS[order.pest];
}

/** Adres do nawigacji i wiadomości: ulica z numerem i lokalem, miejscowość. */
export function orderAddress(order: Pick<Order, 'street' | 'houseNo' | 'flatNo' | 'building' | 'city'>): string {
  const flat = order.building === 'blok' && order.flatNo.trim() ? `/${order.flatNo.trim()}` : '';
  const street = `${order.street.trim()} ${order.houseNo.trim()}${flat}`.trim();
  return [street, order.city.trim()].filter(Boolean).join(', ');
}

/** Piętro do wyświetlenia: „0” (i „parter”) jako „parter”, inaczej „piętro N”. Puste, gdy nie podano. */
export function floorText(floor: string): string {
  const f = floor.trim();
  if (!f) return '';
  return /^(0|parter)$/i.test(f) ? 'parter' : `piętro ${f}`;
}

/** Szczegóły dojścia w bloku: klatka i piętro. */
export function accessDetails(order: Pick<Order, 'building' | 'staircase' | 'floor'>): string {
  if (order.building !== 'blok') return '';
  return [order.staircase.trim() && `klatka ${order.staircase.trim()}`, floorText(order.floor)]
    .filter(Boolean)
    .join(', ');
}

export function mapsUrl(order: Pick<Order, 'street' | 'houseNo' | 'flatNo' | 'building' | 'city' | 'postalCode'>): string {
  const destination = [`${order.street} ${order.houseNo}`.trim(), `${order.postalCode} ${order.city}`.trim()].filter(Boolean).join(', ');
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`;
}

/** Link do aplikacji Wiadomości z gotową treścią. */
export function smsUrl(phone: string, body: string): string {
  return `sms:${withCountryCode(phone).replace(/[^\d+]/g, '')}&body=${encodeURIComponent(body)}`;
}

export function telUrl(phone: string): string {
  return `tel:${withCountryCode(phone).replace(/[^\d+]/g, '')}`;
}

const zl = (grosze: number) =>
  new Intl.NumberFormat('pl-PL', { useGrouping: 'always', minimumFractionDigits: grosze % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(grosze / 100).replace(/ /g, ' ');

/** Widełki: "100–150 zł", a przy fakturze VAT dodatkowo kwoty brutto. */
export function priceRange(order: Pick<Order, 'priceMin' | 'priceMax' | 'invoice'> & { invoiceVat?: boolean }, vatRate: number): { net: string; gross: string | null } | null {
  const { priceMin, priceMax } = order;
  if (priceMin === null && priceMax === null) return null;
  const range = (a: number | null, b: number | null) =>
    a !== null && b !== null && a !== b ? `${zl(a)}–${zl(b)} zł` : `${zl((a ?? b)!)} zł`;
  const gross = (v: number | null) => (v === null ? null : Math.round((v * (100 + vatRate)) / 100));
  return {
    net: `${range(priceMin, priceMax)}${withVat(order) ? ' netto' : ''}`,
    gross: withVat(order) ? `${range(gross(priceMin), gross(priceMax))} brutto` : null,
  };
}

/** "Oprysk ciśnieniowy (listwy, kratka, łóżka), Żel" */
export function workSummary(visit: Pick<Visit, 'treatments' | 'places'>): string {
  if (visit.treatments.length === 0) return visit.places.join(', ');
  const places = visit.places.length ? ` (${visit.places.join(', ')})` : '';
  return `${visit.treatments[0]}${places}${visit.treatments.length > 1 ? `, ${visit.treatments.slice(1).join(', ')}` : ''}`;
}

const warsawClock = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' });
const warsawDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Dzień (RRRR-MM-DD) chwili zapisu w czasie polskim. */
export const dayInWarsaw = (iso: string) => warsawDay.format(new Date(iso));

/** Godzina chwili zapisu w czasie polskim, „14:05”. */
export const clockInWarsaw = (iso: string) => warsawClock.format(new Date(iso));

/**
 * Godziny pracy przy zabiegu: „10:05–11:20”, a gdy zabieg przeszedł przez północ, z datami obu dni
 * („10.11.2026 22:41 – 11.11.2026 11:52”), żeby koniec nie wyglądał na wcześniejszy niż początek.
 */
export function workHours(visit: Pick<Visit, 'startedAt' | 'finishedAt'>): { text: string; multiDay: boolean } {
  const { startedAt, finishedAt } = visit;
  if (startedAt && finishedAt && dayInWarsaw(startedAt) !== dayInWarsaw(finishedAt)) {
    return {
      text: `${formatDate(dayInWarsaw(startedAt))} ${clockInWarsaw(startedAt)} – ${formatDate(dayInWarsaw(finishedAt))} ${clockInWarsaw(finishedAt)}`,
      multiDay: true,
    };
  }
  return { text: [startedAt, finishedAt].filter((t): t is string => Boolean(t)).map(clockInWarsaw).join('–'), multiDay: false };
}

/** Najdłuższy wiarygodny zabieg. Dłużej znaczy, że „Rozpocznij” kliknięto dużo wcześniej (zapomniany zabieg). */
export const MAX_VISIT_HOURS = 8;

/** Początek zabiegu do zapisu przy zakończeniu: zapomniane „Rozpocznij” sprzed ponad 8 godzin nie fałszuje godzin. */
export function startToSave(startedAt: string | null, finishedAt: string): string {
  if (!startedAt) return finishedAt;
  const hours = (new Date(finishedAt).getTime() - new Date(startedAt).getTime()) / 3_600_000;
  return hours > MAX_VISIT_HOURS || hours < 0 ? finishedAt : startedAt;
}

/**
 * Kto umówił zabieg: zapisany przy umawianiu, a w starszych zabiegach pierwszy zabieg umówił ten, kto przyjął zlecenie.
 * Pusty, gdy nie wiadomo (stary zabieg II, III bez tej informacji) albo termin nie jest jeszcze umówiony.
 */
export function bookedBy(visit: Pick<Visit, 'bookedByName' | 'seq' | 'start'>, order: Pick<Order, 'ownerName'>): string {
  if (visit.bookedByName) return visit.bookedByName;
  return visit.seq === 1 && visit.start ? order.ownerName || '' : '';
}

/**
 * Samo imię („Maciej” z „Maciej Kowalski”): w SMS-ach, na wizytówce, w czacie i na ekranach. Pełne imię i nazwisko
 * zostaje w raportach i kilometrówce.
 */
export function firstName(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? '';
}

export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

export function reminderSms(order: Order, visit: Visit, settings: AppSettings): string {
  const text = fill(settings.reminderTemplate, {
    data: formatDate(visit.start),
    godzina: visit.start ? formatTime(visit.start) : '',
    adres: orderAddress(order),
    numer: visitCode(order, visit.seq),
  });
  return text;
}

/**
 * Wiadomość po zabiegu: wykonane czynności, zalecenia i termin kolejnego zabiegu.
 * Termin dopisujemy, gdy kolejny zabieg jest umówiony na konkretny dzień.
 */
/** „a, b oraz c”. */
export function joinPl(items: string[]): string {
  const list = items.map((x) => x.trim()).filter(Boolean);
  return list.length <= 1 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} oraz ${list[list.length - 1]}`;
}

/**
 * Wykonane prace do podsumowania: oprysk i żel z miejscami („Oprysk ciśnieniowy (listwy, łóżka oraz szafki).”),
 * zamgławianie z zakresem („Zamgławianie ULV całego lokalu.”), pozostałe zabiegi po nazwie.
 */
export function workLines(visit: Pick<Visit, 'treatments' | 'places' | 'scope'>): string[] {
  const places = joinPl(visit.places);
  const scope = visit.scope ?? { kind: 'calosc', note: '' };
  const where = scope.kind === 'calosc' ? 'całego lokalu' : `(${scope.note.trim() || (scope.kind === 'pokoj' ? 'pokój' : 'wybrane miejsca')})`;
  let placesUsed = false;
  const lines = visit.treatments.map((name) => {
    const method = methodOf(name);
    if (method === 'oprysk' || method === 'zelowanie') {
      placesUsed = true;
      const label = method === 'oprysk' ? 'Oprysk ciśnieniowy' : 'Żelowanie';
      return places ? `${label} (${places}).` : `${label}.`;
    }
    if (method === 'ulv' || method === 'zamglawianie') return `Zamgławianie ULV ${where}.`;
    if (method === 'parowanie') return 'Parowanie gorącą parą.';
    if (method === 'odplywy') return 'Zalanie odpływów.';
    return `${name.trim()}.`;
  });
  // Miejsca bez oprysku i żelu dopisujemy do pierwszej pracy.
  if (places && !placesUsed && lines.length) lines[0] = `${lines[0].slice(0, -1)} (${places}).`;
  return lines;
}

/**
 * SMS po zabiegu w formacie firmy: wstęp, wykonane prace, zalecenia (z uszczelnieniem i obserwacją), termin
 * kolejnego zabiegu, kontakt i podpis technika ze stroną firmy.
 */
/**
 * Dokumenty dla klienta w SMS-ie z zaleceniami: „Faktura i protokół z zabiegu zostaną przesłane przez nasze biuro
 * na adres e-mail: …”. Pusto, gdy klient nie chce żadnego dokumentu.
 */
export function documentsNote(order: Pick<Order, 'invoice' | 'protocol' | 'email'> & { invoiceVat?: boolean; receiptBy?: 'email' | 'sms' }): string {
  // Paragon SMS-em: osobne zdanie, reszta dokumentów e-mailem.
  const sms = receiptBySms(order) ? 'Paragon zostanie przesłany SMS-em na Twój numer telefonu.' : '';
  const docs = [
    (order.invoice === 'paragon' && !sms) || receiptAndInvoice(order) ? 'paragon' : '',
    order.invoice === 'vat' || order.invoice === 'imienna' ? 'faktura' : '',
    order.protocol ? 'protokół z zabiegu' : '',
  ].filter(Boolean);
  if (docs.length === 0) return sms;
  const what = docs.length > 2 ? `${docs.slice(0, -1).join(', ')} i ${docs.at(-1)}` : docs.join(' i ');
  const verb = docs.length > 1 ? 'zostaną przesłane' : docs[0] === 'faktura' ? 'zostanie przesłana' : 'zostanie przesłany';
  const email = order.email.trim();
  const mail = `${what.charAt(0).toUpperCase()}${what.slice(1)} ${verb} przez nasze biuro${email ? ` na adres e-mail: ${email}` : ' mailem'}.`;
  return sms ? `${sms} ${mail}` : mail;
}

/**
 * Przelew w SMS-ie z zaleceniami: kwota wpisana przy zakończeniu zabiegu, numer konta firmy i tytuł: adres lokalu
 * z miejscowością (po nim biuro rozpoznaje wpłatę). Pusto przy innej formie płatności albo bez numeru konta.
 */
export function transferNote(
  visit: Pick<Visit, 'payMethod' | 'amount' | 'seq'>,
  order: Pick<Order, 'street' | 'houseNo' | 'flatNo' | 'building' | 'city'>,
  company: { name: string; bankAccount: string },
): string[] {
  if (visit.payMethod !== 'przelew' || !company.bankAccount.trim()) return [];
  return [
    'Dane do przelewu:',
    ...(visit.amount ? [`Kwota: ${zl(visit.amount)} zł`] : []),
    `Numer konta: ${formatAccount(company.bankAccount)}`,
    ...(company.name.trim() ? [`Odbiorca: ${company.name.trim()}`] : []),
    `Tytuł: ${orderAddress(order)}`,
  ];
}

export function finishSms(
  visit: Visit,
  next: Visit | null,
  settings: AppSettings,
  technician = '',
  extra?: { order: Pick<Order, 'invoice' | 'invoiceVat' | 'receiptBy' | 'protocol' | 'email' | 'number' | 'prefix' | 'street' | 'houseNo' | 'flatNo' | 'building' | 'city'>; company: { name: string; bankAccount: string } },
): string {
  const bullet = (text: string) => ` * ${text}`;
  const lines = [settings.summaryIntro, ''];
  const work = workLines(visit);
  if (work.length) lines.push('Wykonane prace:', ...work.map(bullet), '');
  const recs = [...visit.recommendations];
  if (visit.sealing?.length) recs.push(`Uszczelnienie: ${joinPl(visit.sealing)} w celu zablokowania drogi potencjalnej migracji ze szczelin lub podłogi.`);
  if (settings.observationTemplate.trim()) recs.push(fill(settings.observationTemplate.trim(), { numer: settings.reportPhone }));
  lines.push('Zalecenia po zabiegu:', ...recs.map(bullet), '');
  if (next?.start) {
    const ordinal = next.seq === 2 ? 'Drugi' : next.seq === 3 ? 'Trzeci' : `Kolejny (${next.seq})`;
    lines.push(`${ordinal} zabieg: ${formatTerm(next.start).replace(', ', ' o ')}.`, '');
  } else if (next) {
    lines.push('Termin kolejnego zabiegu ustalimy telefonicznie.', '');
  }
  if (extra) {
    const docs = documentsNote(extra.order);
    if (docs) lines.push(docs, '');
    const transfer = transferNote(visit, extra.order, extra.company);
    if (transfer.length) lines.push(...transfer, '');
  }
  if (settings.contactTemplate.trim()) lines.push(fill(settings.contactTemplate.trim(), { numer: settings.reportPhone }), '');
  lines.push(settings.closing.trim() || 'Pozdrawiam,', firstName(technician) || 'Pogromcy Insektów');
  if (settings.website.trim()) lines.push(settings.website.trim());
  return lines.join('\n');
}

/** Wywiad jako wiersze „etykieta: wartość”, tylko z odpowiedziami, które technik zapisał. */
export function interviewLines(raw: Visit['interview']): string[] {
  const i = normalizeInterview(raw);
  const lines: string[] = [];
  if (i.situation) lines.push(`Opis: ${i.situation.replace(/\n+/g, '; ')}`);
  if (i.seenCount) lines.push(`Skala populacji: ${i.seenCount}`);
  else if (i.seen) lines.push(`Widziane owady: ${i.seen}`);
  if (i.sealed) lines.push(`Mieszkanie uszczelnione: ${i.sealed}`);
  if (i.sealedNote) lines.push(`Nie jest uszczelnione: ${i.sealedNote}`);
  if (i.selfTreatment) lines.push(`Środki na własną rękę: ${i.selfTreatment}`);
  if (i.other.trim()) lines.push(`Inne uwagi: ${i.other.trim()}`);
  return lines;
}

/**
 * „Kopiuj opis” (do wklejenia szefowi albo do centrali): „Opis: 300 zł gotówka - Pluskwy w sypialni…”, a pod spodem zaznaczone dokumenty z danymi klienta: faktura VAT
 * (firma, NIP, adres, e-mail), faktura imienna (imię i nazwisko, adres, e-mail), paragon (e-mail), protokół
 * (imię i nazwisko, e-mail).
 */
export function descriptionCopy(
  visit: Pick<Visit, 'amount' | 'payMethod' | 'interview'> & Partial<Pick<Visit, 'complaintOf' | 'complaintKind' | 'complaintNote' | 'blikPart'>>,
  order?: Pick<Order, 'invoice' | 'invoiceVat' | 'receiptBy' | 'phones' | 'invoiceName' | 'nip' | 'invoiceAddress' | 'clientName' | 'email' | 'protocol' | 'street' | 'houseNo' | 'flatNo' | 'building' | 'city' | 'postalCode'>,
): string {
  const i = normalizeInterview(visit.interview);
  const pay = visit.amount
    ? visit.payMethod === 'gotowka_blik'
      ? `${zl(visit.amount)} zł (${zl(payPart(visit, 'gotowka'))} zł gotówka, ${zl(payPart(visit, 'blik'))} zł BLIK)`
      : `${zl(visit.amount)} zł${visit.payMethod ? ` ${visit.payMethod === 'blik' ? 'BLIK' : PAY_NAMES[visit.payMethod].toLowerCase()}` : ''}`
    : 'bez płatności';
  const lines = [`Opis: ${pay} - ${i.situation.trim().replace(/\n+/g, '; ')}`];
  // Reklamacja: co zostało wybrane (zabieg gratis, zwrot, rabat, inne) i opis.
  if (complaintText(visit)) lines.push(complaintText(visit).replace(/^r/, 'R'));
  if (!order) return lines.join('\n');
  const email = order.email.trim();
  const address = order.invoiceAddress.trim() || [orderAddress(order), order.postalCode.trim()].filter(Boolean).join(', ');
  const join = (parts: Array<string | false | undefined>) => parts.filter(Boolean).join(', ');
  if (order.invoice === 'vat') lines.push(`Faktura VAT: ${join([(order.invoiceName ?? '').trim(), order.nip.trim() && `NIP ${order.nip.trim()}`, address, email])}`);
  if (order.invoice === 'imienna') lines.push(`${receiptAndInvoice(order) ? 'Faktura imienna z VAT 23% + paragon' : 'Faktura imienna'}: ${join([order.clientName.trim(), address, email])}`);
  if (order.invoice === 'paragon') lines.push(receiptBySms(order) ? `Paragon SMS-em na telefon: ${order.phones?.[0]?.number ?? '—'}` : `Paragon na e-mail: ${email || '—'}`);
  if (order.protocol) lines.push(`Protokół: ${join([order.clientName.trim(), email]) || 'tak'}`);
  return lines.join('\n');
}

/** Nazwa usługi na fakturze, np. „dezynsekcja – karaluchy (żel), zabieg GDA-0014/I”; przy gryzoniach deratyzacja. */
export function serviceName(order: Pick<Order, 'pest' | 'pestOther'>, visit: Pick<Visit, 'treatments'>, code: string): string {
  const methods = [...new Set(visit.treatments)].join(', ');
  return `${order.pest === 'gryzonie' ? 'deratyzacja' : 'dezynsekcja'} – ${pestName(order).toLowerCase()}${methods ? ` (${methods})` : ''}, zabieg ${code}`;
}

/** Dane do wystawienia faktury za zabieg: nabywca, NIP, adres, e-mail, usługa, data, kwota i płatność. */
export function invoiceCopy(order: Order, visit: Visit, vatRate: number, code: string): string {
  const vat = order.invoice === 'vat';
  const gross23 = withVat(order);
  const gross = visit.amount ?? 0;
  const net = Math.round((gross * 100) / (100 + vatRate));
  const address = order.invoiceAddress.trim() || [orderAddress(order), order.postalCode].filter(Boolean).join(', ');
  // Paragon: bez nabywcy i adresu, wystarczy e-mail, na który idzie.
  if (order.invoice === 'paragon') {
    return [
      receiptBySms(order) ? 'Paragon (SMS na telefon)' : 'Paragon (na e-mail)',
      receiptBySms(order) ? `Telefon: ${order.phones[0]?.number ?? '—'}` : `E-mail: ${order.email.trim() || '—'}`,
      `Usługa: ${serviceName(order, visit, code)}`,
      visit.doneOn && `Data wykonania: ${visit.doneOn.split('-').reverse().join('.')}`,
      `Kwota: ${zl(gross)} zł`,
      visit.payMethod && `Płatność: ${payText(visit)}`,
    ]
      .filter(Boolean)
      .join('\n');
  }
  return [
    vat ? 'Faktura VAT' : receiptAndInvoice(order) ? 'Faktura imienna z VAT 23% (do paragonu: wystaw też paragon)' : 'Faktura imienna',
    `Nabywca: ${(vat ? order.invoiceName?.trim() : '') || order.clientName.trim() || '—'}`,
    vat && `NIP: ${order.nip.trim() || '—'}`,
    `Adres: ${address || '—'}`,
    order.email.trim() && `E-mail: ${order.email.trim()}`,
    `Usługa: ${serviceName(order, visit, code)}`,
    visit.doneOn && `Data wykonania: ${visit.doneOn.split('-').reverse().join('.')}`,
    gross23 ? `Kwota: ${zl(gross)} zł brutto (netto ${zl(net)} zł, VAT ${vatRate}%)` : `Kwota: ${zl(gross)} zł`,
    visit.payMethod && `Płatność: ${payText(visit)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** Podpowiedź w opisie kodu pink. */
export const PINK_PLACEHOLDER = 'Opisz, co się dzieje i jak postępować, np. agresywny pies, klient nie otwiera bez telefonu';

/** Dane zabiegu dla centrali, która przygotowuje protokół. */
export function centralExport(order: Order, visit: Visit, all: Visit[]): string {
  const total = Math.max(all.length, visit.seq);
  const access = accessDetails(order);
  const lines = [
    `Zlecenie ${visitLabel(order, visit)}, zabieg ${roman(visit.seq)} z ${total}`,
    complaintText(visit) && complaintText(visit).replace(/^r/, 'R'),
    `Data: ${workHours(visit).multiDay ? workHours(visit).text : [formatDate(visit.doneOn ?? visit.start), workHours(visit).text].filter(Boolean).join(', ')}`,
    visit.technicianName && `Technik: ${visit.technicianName}`,
    `Adres: ${orderAddress(order)}${order.postalCode ? ` (${order.postalCode})` : ''}, ${BUILDINGS[order.building].toLowerCase()}${access ? `, ${access}` : ''}`,
    `Klient: ${order.clientName}${order.phones[0] ? `, tel. ${order.phones[0].number}` : ''}${order.email ? `, ${order.email}` : ''}`,
    order.areaM2 ? `Metraż: ${order.areaM2} m²` : '',
    `Szkodnik: ${pestName(order)}`,
    `Wykonano: ${workSummary(visit) || '—'}`,
    // Zabiegi sprzed usunięcia tych pól mogą je mieć wypełnione.
    visit.findings.trim() && `Co zastałem: ${visit.findings.trim()}`,
    visit.problems.trim() && `Problemy: ${visit.problems.trim()}`,
  ];
  const interview = interviewLines(visit.interview);
  if (interview.length) lines.push('Wywiad:', ...interview.map((l) => `- ${l}`));
  if (visit.sealing?.length) lines.push(`Do uszczelnienia: ${visit.sealing.join(', ')}`);
  if (visit.recommendations.length) lines.push('Zalecenia:', ...visit.recommendations.map((r) => `- ${r}`));
  const pay = visit.amount ? `${zl(visit.amount)} zł, ${visit.payMethod ? payText(visit) : 'forma nieznana'}` : 'brak';
  lines.push(`Płatność: ${pay}, ${invoiceLabel(order).replace(/^\S/, (c) => c.toLowerCase())}${order.invoice === 'vat' && order.nip ? ` (NIP ${order.nip})` : ''}`);
  // Dane do faktury, gdy klient jej chce: nazwa albo imię i nazwisko, NIP, adres i e-mail. Paragon: sam e-mail.
  if (order.invoice === 'paragon') {
    if (receiptBySms(order)) lines.push(`Paragon SMS-em na telefon: ${order.phones[0]?.number ?? '—'}`);
    else if (order.email.trim()) lines.push(`Paragon na e-mail: ${order.email.trim()}`);
  } else if (order.invoice !== 'brak') {
    const invoice = [order.invoiceName, order.invoice === 'vat' && order.nip && `NIP ${order.nip}`, order.invoiceAddress, order.email].filter(Boolean).join(', ');
    if (invoice) lines.push(`Dane do faktury: ${invoice}`);
  }
  const next = all.find((v) => v.seq === visit.seq + 1 && v.status !== 'odwolany' && !v.complaintOf);
  if (next) lines.push(`Kolejny zabieg: ${next.start ? formatTerm(next.start) : 'technik umówi z klientem'}`);
  if (order.pink) lines.push(`KOD PINK${order.pinkNote ? `: ${order.pinkNote}` : ''}`);
  return lines.filter(Boolean).join('\n');
}

const VISIT_STATE: Record<Visit['status'], string> = {
  zaplanowany: 'umówiony',
  w_trakcie: 'w trakcie',
  wykonany: 'wykonany',
  odwolany: 'odwołany',
};

/**
 * Opis zlecenia do skopiowania (np. do wysłania szefowi, księgowej albo w czacie): klient, telefon, adres z klatką
 * i piętrem, szkodnik, co robimy, opis, cena, faktura i zabiegi z terminami. Puste pola są pomijane.
 */
export function orderText(order: Order, visits: Visit[], vatRate: number): string {
  const flat = order.building === 'blok'
    ? [order.staircase.trim() && `klatka ${order.staircase.trim()}`, floorText(order.floor)].filter(Boolean).join(', ')
    : '';
  const price = priceRange({ priceMin: order.priceMin, priceMax: order.priceMax, invoice: order.invoice, invoiceVat: order.invoiceVat }, vatRate);
  const methods = methodNames(order).join(', ');
  const invoiceData = order.invoice === 'vat' ? [order.invoiceName, order.nip && `NIP ${order.nip}`].filter(Boolean).join(', ') : '';
  const invoice = order.invoice === 'brak' ? '' : `${invoiceLabel(order)}${invoiceData ? ` (${invoiceData})` : ''}`;
  const lines = [
    `Zlecenie ${orderCode(order)}${order.clientName ? ` · ${order.clientName}` : ''}`,
    order.phones.length ? `Tel.: ${order.phones.map((p) => `${withCountryCode(p.number)}${p.label ? ` (${p.label})` : ''}`).join(', ')}` : '',
    `Adres: ${orderAddress(order)}${order.postalCode ? ` (${order.postalCode})` : ''}, ${BUILDINGS[order.building].toLowerCase()}${flat ? `, ${flat}` : ''}`,
    order.access.trim() ? `Jak dotrzeć: ${order.access.trim()}` : '',
    `Szkodnik: ${pestName(order)}`,
    methods ? `Co robimy: ${methods}` : '',
    order.description.trim() ? `Opis: ${order.description.trim()}` : '',
    order.areaM2 ? `Metraż: ${order.areaM2} m²` : '',
    price ? `Cena: ${[price.net, price.gross].filter(Boolean).join(' / ')}` : '',
    invoice ? `Faktura: ${invoice}` : '',
    order.protocol ? 'Protokół: tak' : '',
    order.email ? `E-mail: ${order.email}` : '',
  ];
  const list = [...visits].filter((v) => !v.deletedAt).sort((a, b) => a.seq - b.seq);
  if (list.length) {
    lines.push('Zabiegi:');
    for (const v of list) {
      if (v.status === 'zaplanowany' && !v.start) {
        lines.push(`- ${visitCode(order, v.seq)}: do umówienia`);
        continue;
      }
      const when = v.status === 'wykonany' ? formatDate(v.doneOn ?? v.start) : formatTerm(v.start!);
      lines.push(`- ${visitCode(order, v.seq)}: ${when} (${VISIT_STATE[v.status]})`);
    }
  }
  if (order.pink) lines.push(`KOD PINK${order.pinkNote ? `: ${order.pinkNote}` : ''}`);
  return lines.filter(Boolean).join('\n');
}
