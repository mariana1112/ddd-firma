import { priceInvoice } from '../data/invoice';
import { useLiveQuery } from 'dexie-react-hooks';
import { nextVisitDays, previousVisitDay } from '../data/geo';
import { NextDates } from './next-dates';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { looksLikePhone, mainPhone, orderMatches, phoneDigits } from '../data/order-search';
import { NEW_ORDER_DRAFT_KEY } from '../lib/drafts';
import { orderCode, roman, visitCode, visitLabel } from '../data/codes';
import { restoreRecord } from '../data/domain';
import { currentVisit, dateTile, dayHeading, groupByDay, isArchived, nextVisitState, orderTerm, sortOrderRows, URGENT_LABEL, urgentReason, visitInFilter, visitUrgent, type ListFilter, type OrderSort } from '../data/order-list';
import { documentTags, orderMethods, tagDone, methodNames } from '../data/methods';
import { accountingNote } from '../data/accounting';
import { googleCalendarUrl } from '../data/calendar';
import { archiveOrder, cancelOrderDeletionRequest, decideOrderDeletion, deleteOrder, nextVisitSeq, orderVisits, requestOrderDeletion, restoreOrder, scheduleNextVisit } from '../data/orders';
import { getUiSyncState } from '../data/settings';
import { orders, visits } from '../data/repo';
import { getAppSettings, getProfile } from '../data/settings';
import { accessDetails, BUILDINGS, invoiceLabel, orderAddress, orderText, pestName, priceRange, bookedBy, firstName } from '../data/texts';
import type { Order, PayBucket, PayMethod, Visit } from '../data/types';
import { payPart } from '../data/pay';
import { formatDate, formatTerm, todayWarsaw } from '../lib/dates';
import { WeekPeek } from './week-preview';
import { normalizeForSearch } from '../lib/validators';
import { useFeedback } from '../ui/feedback';
import { useOnce } from '../ui/once';
import { Icon } from '../ui/icons';
import { AddLink, Badge, Chips, Empty, Field, Group, Info, Loading, NotFound, Page, Row, Search, Sheet, TimeSelect } from '../ui/kit';
import { TermsFields, termsDraft, termsFromDraft, termsText } from './terms';
import { proposeTerms, visitPrice, type VisitTerms } from '../data/visit-terms';
import type { InvoiceType } from '../data/types';
import { ClientRow } from './client';
import { clientKey, groupClients } from '../data/clients-view';
import { ContactBar, NextVisitPill, PayBadge, PinkBadge, VisitBadge, visitWhen, AddressBlock, ClientHeading, copyText } from './common';

type StatusFilter = ListFilter;
type PayFilter = 'wszystkie' | PayBucket;

/** Czy numer z szukania jest w niezapisanym szkicu nowego zlecenia (szkic nie jest jeszcze zleceniem). */
function draftHasPhone(query: string): boolean {
  if (!looksLikePhone(query)) return false;
  try {
    const raw = localStorage.getItem(NEW_ORDER_DRAFT_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw) as Record<string, unknown>;
    const wanted = phoneDigits(query);
    return [d.phone1, d.phone2].some((p) => typeof p === 'string' && p.trim() !== '' && phoneDigits(p).includes(wanted));
  } catch {
    return false;
  }
}

/** Kolejność wynika z filtra: zakończone od ostatniego, reszta od dziś (dziś, jutro, kolejne dni). */
const sortFor = (status: StatusFilter): OrderSort => (status === 'wykonane' || status === 'archiwum' ? 'najpozniej' : 'od_dzis');

/** „1 zlecenie”, „3 zlecenia”, „5 zleceń”. */
const ordersCount = (n: number) => {
  const tens = n % 100;
  const ones = n % 10;
  if (n === 1) return '1 zlecenie';
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return `${n} zlecenia`;
  return `${n} zleceń`;
};

/**
 * Lista zleceń. Z `archive` to Archiwum (w „Więcej”): tylko odwołane zlecenia i foldery usuniętych regionów,
 * jedno zlecenie w wierszu; admin widzi w nim wszystkie regiony.
 */
export function OrdersPage({ archive = false }: { archive?: boolean }) {
  const data = useLiveQuery(async () => {
    const role = (await getUiSyncState())?.role;
    const everywhere = archive && role === 'owner';
    return {
      orders: everywhere ? await orders.allRegions() : await orders.all(),
      visits: everywhere ? await visits.allRegions() : await visits.all(),
      // Szukanie (np. „Kto dzwoni?” z Pulpitu): admin szuka w całej firmie, także w zleceniach z innych regionów
      // i sprzed podziału na regiony, jak na początku, gdy region był jeden. Technik i tak ma tylko swój region.
      firm: !archive && role === 'owner' ? { orders: await orders.allRegions(), visits: await visits.allRegions() } : null,
    };
  }, [archive]);
  // Wyszukiwanie z Pulpitu przychodzi w adresie (?q=…), np. numer osoby, która dzwoni.
  const [params] = useSearchParams();
  const [query, setQuery] = useState(() => params.get('q') ?? '');
  // Kolejne szukanie z Pulpitu, gdy lista jest już otwarta: nowe zapytanie z adresu zastępuje stare.
  const urlQuery = params.get('q');
  useEffect(() => {
    if (urlQuery !== null) setQuery(urlQuery);
  }, [urlQuery]);
  const [status, setStatus] = useState<StatusFilter>(archive ? 'archiwum' : 'wszystkie');
  // Archiwum: całe zlecenia; lista: każdy zabieg osobno.
  const mode: 'zabiegi' | 'zlecenia' = archive ? 'zlecenia' : 'zabiegi';
  const [moreFilters, setMoreFilters] = useState(false);
  const { confirm, run, toast } = useFeedback();
  const role = useLiveQuery(async () => (await getUiSyncState())?.role ?? null);
  // Bez konta firmy (jedno urządzenie) albo admin: może usuwać zlecenia.
  const isOwner = role === null || role === 'owner';
  const removeFolder = async (folder: string, ids: string[]) => {
    const ok = await confirm({
      title: `Usunąć folder „${folder}”?`,
      message: `Do kosza trafi: ${ordersCount(ids.length)} z zabiegami i zdjęciami. Usunięty region zniknie z aplikacji całkowicie.`,
      confirmLabel: 'Usuń folder',
      danger: true,
    });
    if (!ok) return;
    await run(async () => {
      for (const id of ids) await deleteOrder(id);
      toast(`Usunięto: ${ordersCount(ids.length)} (w koszu)`);
    });
  };
  const searching = query.trim().length > 0;
  const today = todayWarsaw();
  // Pilne: niedokończone zabiegi, brak płatności i zaległe terminy, poza archiwum.
  const urgentCount = useMemo(() => {
    if (!data) return 0;
    if (mode === 'zabiegi') {
      const byId = new Map(data.orders.map((o) => [o.id, o]));
      return data.visits.filter((v) => byId.has(v.orderId) && visitUrgent(byId.get(v.orderId)!, v, today)).length;
    }
    return data.orders.filter((o) => urgentReason(o, data.visits.filter((v) => v.orderId === o.id), today)).length;
  }, [data, today, mode]);
  const [pay, setPay] = useState<PayFilter>('wszystkie');
  const [invoicesOnly, setInvoicesOnly] = useState(false);
  const sort = sortFor(status);

  const rows = useMemo(() => {
    if (!data) return [];
    const source = searching && data.firm ? data.firm : data;
    const byOrder = new Map<string, Visit[]>();
    for (const v of source.visits) byOrder.set(v.orderId, [...(byOrder.get(v.orderId) ?? []), v].sort((a, b) => a.seq - b.seq));
    if (mode === 'zabiegi') {
      // Każdy zabieg osobno: wiersz ma tylko ten zabieg (jego status, termin i płatność).
      const perVisit = source.orders.flatMap((order) =>
        (byOrder.get(order.id) ?? [])
          .filter((visit) => {
            if (!orderMatches(order, query)) return false;
            if (invoicesOnly && order.invoice === 'brak') return false;
            if (pay !== 'wszystkie' && payPart(visit, pay) === 0) return false;
            if (searching && !archive) return true;
            // Zlecenie odwołane (także z pustym, nieumówionym zabiegiem) jest w archiwum, a nie na liście.
            return visitInFilter({ ...order, archived: isArchived(order, byOrder.get(order.id) ?? []) }, visit, status, today);
          })
          .map((visit) => ({ order, visits: [visit] })),
      );
      return sortOrderRows(perVisit, sort, today);
    }
    const filtered = source.orders
      .map((order) => ({ order, visits: byOrder.get(order.id) ?? [] }))
      .filter(({ order, visits: list }) => {
        if (!orderMatches(order, query)) return false;
        if (invoicesOnly && order.invoice === 'brak') return false;
        if (pay !== 'wszystkie' && !list.some((v) => payPart(v, pay) !== 0)) return false;
        const active = list.some((v) => v.status === 'zaplanowany' || v.status === 'w_trakcie');
        const archived = isArchived(order, list);
        // Szukanie obejmuje wszystkie zlecenia, także zakończone i z archiwum: klient może pytać o dawny zabieg.
        if (searching && !archive) return true;
        if (status === 'archiwum') return archived;
        if (archived) return false;
        if (status === 'pilne') return urgentReason(order, list, today) !== null;
        if (status === 'aktywne') return active;
        if (status === 'wykonane') return !active;
        return true;
      });
    return sortOrderRows(filtered, sort, today);
  }, [data, query, status, pay, invoicesOnly, sort, searching, today, mode, archive]);
  // Szukanie: klienci pasujących zleceń (dane kontaktowe, umówione i wykonane zabiegi, zalecenia).
  const clients = useMemo(() => {
    if (!data || !searching) return [];
    const source = data.firm ?? data;
    const matched = source.orders.filter((o) => orderMatches(o, query));
    const keys = new Set(matched.map((o) => clientKey(o)));
    return groupClients(source.orders, source.visits, orderAddress).filter((g) => keys.has(g.key));
  }, [data, query, searching]);

  const renderRow = (row: { order: Order; visits: Visit[] }) =>
    mode === 'zabiegi' ? (
      <VisitListRow key={row.visits[0].id} order={row.order} visit={row.visits[0]} today={today} />
    ) : (
      <OrderRow key={row.order.id} order={row.order} visits={row.visits} today={today} />
    );

  return (
    <Page title={archive ? 'Archiwum' : 'Zlecenia'} back={archive ? '/wiecej' : undefined} actions={archive ? undefined : <AddLink to="/zlecenia/nowe" label="Nowe zlecenie" />}>
      {!data ? (
        <Loading />
      ) : archive && rows.length === 0 && !searching ? (
        <Empty icon="clipboard" title="Archiwum jest puste">
          Tu trafiają odwołane zlecenia i zlecenia usuniętych regionów.
        </Empty>
      ) : data.orders.length === 0 ? (
        <Empty icon="clipboard" title="Nie ma jeszcze zleceń">
          <Link className="btn btn-primary" to="/zlecenia/nowe">Nowe zlecenie</Link>
        </Empty>
      ) : (
        <>
          <Search value={query} onChange={setQuery} placeholder={archive ? 'Szukaj w archiwum: telefon, nazwisko, adres, kod' : 'Szukaj: telefon, nazwisko, adres, kod, fv23, fv, prot'} />
          {searching && !archive && draftHasPhone(query) && (
            <Link to="/zlecenia/nowe" className="notice notice-warn">
              <Icon name="alert" />
              <span>Ten numer jest w niezapisanym szkicu nowego zlecenia. Otwórz szkic i zapisz zlecenie, żeby dało się je znaleźć.</span>
            </Link>
          )}
          {searching && !archive && rows.length === 0 && clients.length === 0 && looksLikePhone(query) && (
            <p className="field-hint">Nie ma zlecenia z numerem {query.trim()}. Jeśli zlecenie dodano na innym telefonie, poczekaj na synchronizację (Więcej, Konto) i spróbuj ponownie.</p>
          )}
          {searching && <p className="field-hint">{archive ? 'Szukam w archiwum' : `Szukam we wszystkich zleceniach${data?.firm ? ' całej firmy (wszystkie regiony)' : ''}, także zakończonych i w archiwum`}. Znalezione: {rows.length}.</p>}
          {searching && !archive && clients.length > 0 && (
            <Group title={`Klienci (${clients.length})`}>
              {clients.slice(0, 5).map((c) => (
                <ClientRow key={c.key} client={c} />
              ))}
            </Group>
          )}
          {!archive && (
          <>
          <Chips
            wrap
            value={status}
            onChange={setStatus}
            options={[
              { value: 'wszystkie', label: 'Wszystkie' },
              { value: 'aktywne', label: 'Do zrobienia' },
              { value: 'wykonane', label: 'Zakończone' },
              { value: 'pilne', label: 'Pilne', count: urgentCount },
            ]}
          />
          <button type="button" className="link" onClick={() => setMoreFilters(!moreFilters)}>
            {moreFilters ? 'Ukryj filtry' : `Płatność i faktury${pay !== 'wszystkie' || invoicesOnly ? ' (włączone)' : ''}`}
          </button>
          {moreFilters && (
          <>
          <div className="chips" role="group" aria-label="Forma płatności">
            {(['wszystkie', 'gotowka', 'blik', 'przelew'] as PayFilter[]).map((m) => (
              <button
                key={m}
                type="button"
                className={`chip${pay === m ? ' active' : ''}${m !== 'wszystkie' ? ` chip-${m}` : ''}`}
                aria-pressed={pay === m}
                onClick={() => setPay(m)}
              >
                {m === 'wszystkie' ? 'Każda płatność' : m === 'gotowka' ? 'Gotówka' : m === 'blik' ? 'BLIK' : 'Przelew'}
              </button>
            ))}
            <button type="button" className={invoicesOnly ? 'chip active' : 'chip'} aria-pressed={invoicesOnly} onClick={() => setInvoicesOnly(!invoicesOnly)}>
              Tylko faktury
            </button>
          </div>
          </>
          )}
          </>
          )}
          {rows.length === 0 ? (
            <Group>
              <Empty title="Brak zleceń w tym widoku" />
            </Group>
          ) : archive ? (
            // Archiwum w folderach: „Usunięty region: …” i zwykłe odwołane zlecenia.
            [...new Set(rows.map((r) => r.order.archivedNote ?? 'Odwołane'))].map((folder) => {
              const inFolder = rows.filter((r) => (r.order.archivedNote ?? 'Odwołane') === folder);
              const orderIds = [...new Set(inFolder.map((r) => r.order.id))];
              return (
                <section key={folder} className="group day-group">
                  <h2 className="day-head">
                    <span>
                      <Icon name="clipboard" size={16} /> {folder}
                    </span>
                    <span className="day-head-count">{inFolder.length}</span>
                  </h2>
                  {isOwner && folder.startsWith('Usunięty region') && (
                    <button type="button" className="link link-danger folder-delete" onClick={() => void removeFolder(folder, orderIds)}>
                      Usuń cały folder ({ordersCount(orderIds.length)})
                    </button>
                  )}
                  <div className="group-body">{inFolder.map(renderRow)}</div>
                </section>
              );
            })
          ) : sort === 'numer' ? (
            <Group>{rows.map(renderRow)}</Group>
          ) : (
            groupByDay(rows).map((day) => (
              <section key={day.date ?? 'bez-terminu'} className="group day-group">
                <h2 className={`day-head${day.date === today ? ' day-head-today' : ''}`}>
                  <span>{dayHeading(day.date, today)}</span>
                  <span className="day-head-count">{day.rows.length}</span>
                </h2>
                <div className="group-body">{day.rows.map(renderRow)}</div>
              </section>
            ))
          )}
        </>
      )}
    </Page>
  );
}

/** Jeden zabieg na liście: tylko jego termin, status i płatność (bez danych innych zabiegów zlecenia). */
export function VisitListRow({ order, visit, today }: { order: Order; visit: Visit; today: string }) {
  const date = visit.status === 'wykonany' ? (visit.doneOn ?? visit.start?.slice(0, 10) ?? null) : (visit.start?.slice(0, 10) ?? null);
  const open = visit.status === 'zaplanowany' || visit.status === 'w_trakcie';
  const tile = date ? dateTile(date) : null;
  const tone = !date ? ' date-tile-none' : date === today ? ' date-tile-today' : open && date < today ? ' date-tile-late' : !open ? ' date-tile-done' : '';
  const urgent = visitUrgent(order, visit, today);
  return (
    <Row
      to={`/zabieg/${visit.id}`}
      className={urgent ? 'row-urgent' : undefined}
      lead={
        <span className={`date-tile${tone}`} aria-hidden="true">
          {tile ? (
            <>
              <span className="date-tile-weekday">{tile.weekday}</span>
              <span className="date-tile-day">{tile.day}</span>
              <span className="date-tile-month">{tile.month}</span>
            </>
          ) : (
            <span className="date-tile-weekday">bez<br />terminu</span>
          )}
        </span>
      }
      title={
        <>
          <span className="order-number">{visitLabel(order, visit)}</span> {order.clientName}
        </>
      }
      sub={[orderAddress(order), pestName(order)].filter(Boolean).join(' · ')}
      meta={
        <>
          {date ? <strong className="row-when">{formatDate(date)}{visit.start && visit.status !== 'wykonany' ? `, godz. ${visit.start.slice(11, 16)}` : ''}</strong> : 'termin do umówienia'}
          {visit.assignedName && visit.status === 'zaplanowany' ? ` · dla: ${visit.assignedName.split(' ')[0]}` : ''}
          <span className="row-tags">
            {urgent && urgent !== 'w_trakcie' && <Badge tone="danger">{URGENT_LABEL[urgent]}</Badge>}
            {visit.payMethod && <PayBadge method={visit.payMethod} />}
            {documentTags(order).map((tag) => (
              <Badge key={tag} tone={tagDone(order, tag, [visit]) ? 'ok' : 'info'}>
                {tag}
                {tagDone(order, tag, [visit]) ? ' ✓' : ''}
              </Badge>
            ))}
          </span>
        </>
      }
      trailing={
        <span className="row-end">
          {order.pink && <PinkBadge />}
          <VisitBadge visit={visit} />
        </span>
      }
    />
  );
}

export function OrderRow({ order, visits: list, today }: { order: Order; visits: Visit[]; today: string }) {
  const current = currentVisit(list);
  const term = orderTerm(list);
  const open = current?.status === 'zaplanowany' || current?.status === 'w_trakcie';
  const tile = term.date ? dateTile(term.date) : null;
  const tone = !term.date ? ' date-tile-none' : term.date === today ? ' date-tile-today' : open && term.date < today ? ' date-tile-late' : !open ? ' date-tile-done' : '';
  const paid = [...new Set(list.map((v) => v.payMethod).filter((m): m is PayMethod => m !== null))];
  const urgent = urgentReason(order, list, today);
  return (
    <Row
      to={`/zlecenia/${order.id}`}
      className={urgent ? 'row-urgent' : undefined}
      lead={
        <span className={`date-tile${tone}`} aria-hidden="true">
          {tile ? (
            <>
              <span className="date-tile-weekday">{tile.weekday}</span>
              <span className="date-tile-day">{tile.day}</span>
              <span className="date-tile-month">{tile.month}</span>
            </>
          ) : (
            <span className="date-tile-weekday">bez<br />terminu</span>
          )}
        </span>
      }
      title={
        <>
          <span className="order-number">{orderCode(order)}</span> {order.clientName}
        </>
      }
      sub={[orderAddress(order), pestName(order), mainPhone(order) && `tel. ${mainPhone(order)}`].filter(Boolean).join(' · ')}
      meta={
        current ? (
          <>
            {term.date ? <strong className="row-when">{formatDate(term.date)}{term.time ? `, godz. ${term.time}` : ''}</strong> : visitWhen(current)}
            {` · zabieg ${roman(current.seq)}`}
            <span className="row-next">
              <NextVisitPill state={nextVisitState(list)} />
            </span>
            <span className="row-tags">
              {urgent && <Badge tone="danger">{URGENT_LABEL[urgent]}</Badge>}
              {isArchived(order, list) && <Badge tone="muted">Archiwum</Badge>}
              {paid.map((m) => (
                <PayBadge key={m} method={m} />
              ))}
              {documentTags(order).map((tag) => (
                <Badge key={tag} tone={tagDone(order, tag, list) ? 'ok' : 'info'}>
                  {tag}
                  {tagDone(order, tag, list) ? ' ✓' : ''}
                </Badge>
              ))}
            </span>
          </>
        ) : undefined
      }
      trailing={
        <span className="row-end">
          {order.pink && <PinkBadge />}
          {current && <VisitBadge visit={current} />}
        </span>
      }
    />
  );
}

/** Kolejny zabieg: termin, czas trwania, co pryskamy i cena (propozycja z poprzedniego zabiegu). */
export function ScheduleNext(props: {
  durationMin: number;
  initial: VisitTerms;
  invoice: InvoiceType;
  /** Dzień poprzedniego zabiegu: propozycje terminów 8–12 dni później. */
  after?: string | null;
  onSave: (start: string, durationMin: number, terms: VisitTerms) => unknown;
}) {
  // Podwójne stuknięcie „Umów zabieg” umawiało od razu dwa kolejne zabiegi (II i III).
  const { once, pending } = useOnce();
  const [date, setDate] = useState(() => (props.after ? (nextVisitDays(props.after).find((d) => d >= todayWarsaw()) ?? todayWarsaw()) : ''));
  const [time, setTime] = useState('10:00');
  const [duration, setDuration] = useState(String(props.durationMin));
  const [terms, setTerms] = useState(() => termsDraft(props.initial));
  const minutes = Number(duration);
  const parsed = termsFromDraft(terms);
  const valid = Boolean(date && time) && Number.isInteger(minutes) && minutes > 0 && parsed !== null;
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) void once(async () => props.onSave(`${date}T${time}`, minutes, parsed!));
      }}
    >
      {props.after && (
        <NextDates
          after={props.after}
          durationMin={minutes || 60}
          date={date}
          time={time}
          stay
          backLabel="Wróć do umawiania zabiegu"
          onPick={(d, t) => {
            setDate(d);
            setTime(t);
          }}
        />
      )}
      <div className="form-row">
        <Field label="Data">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label="Godzina">
          <TimeSelect value={time} onChange={setTime} />
        </Field>
      </div>
      {!props.after && (
        <WeekPeek
          date={date || todayWarsaw()}
          time={date ? time : ''}
          durationMin={minutes || 60}
          stay
          backLabel="Wróć do umawiania zabiegu"
          onPick={(d, t) => {
            setDate(d);
            setTime(t);
          }}
        />
      )}
      <Field label="Czas trwania (min)">
        <input inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value.replace(/\D/g, ''))} />
      </Field>
      <TermsFields value={terms} onChange={setTerms} invoice={props.invoice} proposedFrom="Podpowiedź: zakres i cena z poprzedniego zabiegu. Zmień, jeśli klient chce inaczej." />
      <button type="submit" className="btn btn-primary btn-block" disabled={!valid || pending}>
        Umów zabieg
      </button>
    </form>
  );
}

export function OrderDetailPage() {
  const { id = '' } = useParams();
  const [scheduling, setScheduling] = useState(false);
  const [askingDelete, setAskingDelete] = useState(false);
  const [params, setParams] = useSearchParams();
  const [deleteReason, setDeleteReason] = useState('');
  const navigate = useNavigate();
  const { confirm, deliverFile, run, toast } = useFeedback();
  const data = useLiveQuery(async () => {
    const order = await orders.get(id);
    if (!order || order.deletedAt) return null;
    const list = await orderVisits(id);
    // Historia klienta: inne zlecenia z tym samym numerem telefonu lub adresem.
    const phones = new Set(order.phones.map((p) => p.number.replace(/\D/g, '')).filter(Boolean));
    const address = normalizeForSearch(orderAddress(order));
    const others = (await orders.all()).filter(
      (o) =>
        o.id !== id &&
        (o.phones.some((p) => phones.has(p.number.replace(/\D/g, ''))) || normalizeForSearch(orderAddress(o)) === address),
    );
    const state = await getUiSyncState();
    return { order, visits: list, others, settings: await getAppSettings(), role: state?.role ?? null, me: (await getProfile()).userId };
  }, [id]);

  if (data === undefined) return <Loading />;
  if (data === null) return <NotFound back="/zlecenia" />;
  const { order, settings } = data;
  const price = priceRange(order, settings.vatRate);
  const nextPlanned = data.visits.find((v) => v.status === 'zaplanowany' && v.start);
  const next = nextVisitState(data.visits);
  // Aktualny: w trakcie albo najbliższy do zrobienia; gdy wszystko zrobione, ostatni wykonany.
  const current = currentVisit(data.visits.filter((v) => v.status !== 'odwolany'));
  const currentOpen = current?.status === 'zaplanowany' || current?.status === 'w_trakcie';
  const waiting = data.visits.find((v) => v.status === 'zaplanowany' && !v.start);
  const nextSeq = waiting?.seq ?? nextVisitSeq(data.visits);

  const remove = async () => {
    const ok = await confirm({
      title: `Usunąć zlecenie ${orderCode(order)}?`,
      message: 'Zlecenie z zabiegami i zdjęciami trafi do kosza.',
      confirmLabel: 'Usuń',
      danger: true,
    });
    if (!ok) return;
    await run(async () => {
      await deleteOrder(id);
      // Zlecenie z archiwum: powrót do archiwum, a nie do listy zleceń.
      navigate(isArchived(order, data.visits) ? '/archiwum' : '/zlecenia', { replace: true });
      toast('Zlecenie jest w koszu', { action: { label: 'Cofnij', onClick: () => void run(() => restoreRecord('orders', id)) } });
    });
  };

  const archived = isArchived(order, data.visits);
  // Zwykła karta zlecenia nie jest potrzebna: wejście w zlecenie otwiera kartę aktualnego zabiegu, gdzie są też
  // wszystkie informacje i opcje zlecenia. Karta zlecenia zostaje dla archiwum i „Pełnej karty” (?pelna=1).
  if (!archived && current && !params.has('pelna')) {
    return <Navigate to={`/zabieg/${current.id}${params.has('nowe') ? '?nowe=1' : ''}`} replace />;
  }
  // Usuwa tylko admin (i aplikacja bez konta firmy); technik prosi o usunięcie, admin zatwierdza.
  const canDelete = !data.role || data.role === 'owner';
  const pendingDelete = order.deleteRequest?.status === 'czeka' ? order.deleteRequest : null;
  const askDeletion = () => {
    setDeleteReason('');
    setAskingDelete(true);
  };
  const decide = async (approve: boolean) => {
    if (approve) {
      const ok = await confirm({ title: `Usunąć zlecenie ${orderCode(order)}?`, message: 'Zlecenie z zabiegami i zdjęciami trafi do kosza. Technik dostanie informację.', confirmLabel: 'Usuń', danger: true });
      if (!ok) return;
    }
    await run(async () => {
      await decideOrderDeletion(id, approve);
      if (approve) navigate(isArchived(order, data.visits) ? '/archiwum' : '/zlecenia', { replace: true });
      toast(approve ? 'Zlecenie usunięte (w koszu)' : 'Prośba o usunięcie odrzucona');
    });
  };
  const toArchive = async () => {
    const ok = await confirm({
      title: `Odwołać zlecenie ${orderCode(order)}?`,
      message: 'Zabiegi do zrobienia zostaną odwołane i znikną z kalendarza, a zlecenie trafi do archiwum. Wykonane zabiegi zostają w raportach.',
      confirmLabel: 'Odwołaj, do archiwum',
      danger: true,
    });
    if (!ok) return;
    await run(async () => {
      await archiveOrder(id);
      toast('Zlecenie w archiwum');
    });
  };


  return (
    <Page
      title={orderCode(order)}
      back="/zlecenia"
      actions={
        <Link className="icon-btn" to={`/zlecenia/${id}/edycja`} aria-label="Edytuj zlecenie">
          <Icon name="edit" />
        </Link>
      }
    >
      <div className="job-hero">
        <div className="hero-badges">
          {order.pink && <PinkBadge />}
          {order.closed && <Badge tone="ok">Zakończone</Badge>}
        </div>
        <ClientHeading order={order} />
        <AddressBlock order={order} />
      </div>

      <ContactBar order={order} visit={nextPlanned ?? current} />
      <div className="doc-actions">
        <button
          type="button"
          className="btn"
          onClick={() =>
            void run(async () => {
              const [{ orderDocument }, { renderPdf }] = await Promise.all([import('../pdf/documents'), import('../pdf/render')]);
              deliverFile(await renderPdf(orderDocument(order, data.visits, { vatRate: settings.vatRate })), `zlecenie-${orderCode(order).replace(/[^\w-]+/g, '-')}.pdf`);
            })
          }
        >
          <Icon name="file" /> PDF zlecenia
        </button>
        <button
          type="button"
          className="btn"
          onClick={() =>
            void copyText(orderText(order, data.visits, settings.vatRate)).then((ok) =>
              toast(ok ? 'Skopiowano dane zlecenia' : 'Nie udało się skopiować', ok ? undefined : { tone: 'error' }),
            )
          }
        >
          <Icon name="copy" /> Kopiuj dane
        </button>
      </div>
      {params.has('nowe') && nextPlanned && (
        <div className="notice notice-info calendar-offer">
          <Icon name="calendar" />
          <span>
            <strong>Zlecenie zapisane.</strong> Dodać termin {formatTerm(nextPlanned.start!)} do Kalendarza Google?
          </span>
          <span className="notice-actions">
            <a className="btn btn-sm btn-primary" href={googleCalendarUrl(order, nextPlanned)!} target="_blank" rel="noreferrer" onClick={() => setParams({}, { replace: true })}>
              Dodaj do kalendarza
            </a>
            <button type="button" className="btn btn-sm" onClick={() => setParams({}, { replace: true })}>
              Nie teraz
            </button>
          </span>
        </div>
      )}

      {order.pink && order.pinkNote && (
        <div className="notice notice-pink">
          <Icon name="alert" />
          <span>{order.pinkNote}</span>
        </div>
      )}

      <Group title="Zabiegi" action={<NextVisitPill state={next} />}>
        {/* Tylko zabiegi poprzednie i aktualny; nieumówione kolejne pokazuje skrót przy nagłówku. */}
        {data.visits
          .filter((v) => v.id === current?.id || !(v.status === 'zaplanowany' && !v.start && v.seq > 1))
          .map((v) => (
          <Row
            key={v.id}
            to={`/zabieg/${v.id}`}
            className={v.id === current?.id ? 'row-current' : v.status === 'zaplanowany' && !v.start && v.seq > 1 ? 'row-pending' : undefined}
            title={
              <>
                {v.id === current?.id && <span className="current-label">{currentOpen ? 'Aktualny zabieg' : 'Ostatni zabieg'}</span>}
                {`Zabieg ${roman(v.seq)} · ${visitLabel(order, v)}`}
              </>
            }
            sub={`${v.status === 'wykonany' ? `Wykonany ${formatDate(v.doneOn ?? v.start)}` : visitWhen(v)} · ${termsText({ scope: v.scope ?? { kind: 'calosc', note: '' }, ...visitPrice(v, order) }, order.invoice, settings.vatRate)}`}
            meta={[bookedBy(v, order) && `umówione przez: ${firstName(bookedBy(v, order))}`, v.status !== 'zaplanowany' && v.technicianName ? `technik: ${firstName(v.technicianName)}` : ''].filter(Boolean).join(' · ') || undefined}
            trailing={
              <span className="row-end">
                <VisitBadge visit={v} />
                {v.payMethod && <PayBadge method={v.payMethod} />}
              </span>
            }
          />
        ))}
      </Group>
      {current?.status === 'zaplanowany' && current.start && (
        <a className="btn btn-block" href={googleCalendarUrl(order, current)!} target="_blank" rel="noreferrer">
          <Icon name="calendar" /> Dodaj {visitCode(order, current.seq)} do Kalendarza Google
        </a>
      )}
      <button type="button" className="btn btn-block" onClick={() => setScheduling(true)}>
        <Icon name="calendar" /> Umów kolejny zabieg
      </button>
      <Sheet open={scheduling} title={`Umów kolejny zabieg · ${visitCode(order, nextSeq)}`} onClose={() => setScheduling(false)}>
        {scheduling && (
          <ScheduleNext
            durationMin={current?.durationMin ?? 60}
            after={previousVisitDay(data.visits, nextSeq)}
            initial={proposeTerms(data.visits, order)}
            invoice={priceInvoice(order)}
            onSave={(start, durationMin, terms) =>
              run(async () => {
                await scheduleNextVisit(order.id, { start, durationMin, terms });
                setScheduling(false);
                toast(`Zabieg ${roman(nextSeq)} umówiony: ${formatTerm(start)}`);
              })
            }
          />
        )}
      </Sheet>

      <Group title="Adres">
        <Info label="Budynek">{BUILDINGS[order.building]}</Info>
        <Info label="Adres">{`${orderAddress(order)}${order.postalCode ? `, ${order.postalCode}` : ''}`}</Info>
        {accessDetails(order) && <Info label="W bloku">{accessDetails(order)}</Info>}
        {order.access && <Info label="Dojazd">{order.access}</Info>}
      </Group>

      <Group
        title="Problem"
        action={
          order.description.trim() ? (
            <button
              type="button"
              className="link"
              onClick={() =>
                void copyText(order.description.trim()).then((ok) => toast(ok ? 'Skopiowano opis' : 'Nie udało się skopiować', ok ? undefined : { tone: 'error' }))
              }
            >
              <Icon name="copy" /> Kopiuj opis
            </button>
          ) : undefined
        }
      >
        {orderMethods(order).length > 0 && <Info label="Co robimy">{methodNames(order).join(', ')}</Info>}
        <Info label="Szkodnik">{pestName(order)}</Info>
        {order.description && <Info label="Opis">{order.description}</Info>}
        {order.areaM2 && <Info label="Metraż">{order.areaM2} m²</Info>}
        {price && (
          <Info label="Widełki">
            {price.net}
            {price.gross && (
              <>
                <br />
                {price.gross}
              </>
            )}
          </Info>
        )}
      </Group>

      <Group title="Klient">
        <Info label="Imię / firma">{order.clientName}</Info>
        {order.phones.map((p, i) => (
          <Info key={i} label={i === 0 ? 'Telefon' : `Telefon ${i + 1}`}>
            {p.number}
            {p.label ? ` (${p.label})` : ''}
          </Info>
        ))}
        {order.email && <Info label="E-mail">{order.email}</Info>}
        <Info label="Dokument">{invoiceLabel(order)}</Info>
        {order.invoice === 'vat' && order.invoiceName && <Info label="Firma do faktury">{order.invoiceName}</Info>}
        <Info label="Protokół">{order.protocol ? 'Tak, klient chce protokół' : 'Nie'}</Info>
        {accountingNote(order, data.visits) && <Info label="Księgowość">{accountingNote(order, data.visits)}</Info>}
        {data.visits.some((v) => v.invoiceNumber) && (
          <Info label="Numery faktur">
            {data.visits
              .filter((v) => v.invoiceNumber)
              .map((v) => `${roman(v.seq)}: ${v.invoiceNumber}`)
              .join('\n')}
          </Info>
        )}
        {order.accountingNote && <Info label="Uwagi księgowej">{order.accountingNote}</Info>}
        {order.invoice === 'vat' && order.nip && <Info label="NIP">{order.nip}</Info>}
        {order.invoiceAddress && <Info label="Adres do FV">{order.invoiceAddress}</Info>}
      </Group>

      {data.others.length > 0 && (
        <Group title="Wcześniejsze zlecenia tego klienta">
          {data.others.map((o) => (
            <Row key={o.id} to={`/zlecenia/${o.id}`} title={`${orderCode(o)} ${o.clientName}`} sub={`${orderAddress(o)} · ${pestName(o)}`} />
          ))}
        </Group>
      )}

      {pendingDelete && (
        <div className="notice notice-warn">
          <Icon name="alert" />
          <span>
            <strong>Prośba o usunięcie</strong> od {pendingDelete.byName || 'technika'}: {pendingDelete.reason || 'bez powodu'}.{' '}
            {canDelete ? 'Zdecyduj:' : 'Czeka na decyzję admina.'}
          </span>
          {canDelete ? (
            <span className="notice-actions">
              <button type="button" className="btn btn-sm btn-danger" onClick={() => void decide(true)}>
                Zatwierdź usunięcie
              </button>
              <button type="button" className="btn btn-sm" onClick={() => void decide(false)}>
                Odrzuć
              </button>
            </span>
          ) : (
            pendingDelete.byId === data.me && (
              <button type="button" className="btn btn-sm" onClick={() => void run(async () => { await cancelOrderDeletionRequest(id); toast('Wycofano prośbę'); })}>
                Wycofaj prośbę
              </button>
            )
          )}
        </div>
      )}
      {order.deleteRequest?.status === 'odrzucone' && order.deleteRequest.byId === data.me && (
        <p className="notice notice-info">Admin odrzucił prośbę o usunięcie tego zlecenia.</p>
      )}

      {archived ? (
        <>
          <p className="notice notice-info">Zlecenie jest w archiwum{order.archivedNote ? ` (${order.archivedNote})` : ' (odwołane)'}.</p>
          <button type="button" className="btn btn-block" onClick={() => void run(async () => { await restoreOrder(id); toast('Przywrócono z archiwum'); })}>
            Przywróć z archiwum
          </button>
          {canDelete && (
            <button type="button" className="btn btn-danger-quiet btn-block" onClick={() => void remove()}>
              <Icon name="trash" /> Usuń zlecenie (kosz)
            </button>
          )}
        </>
      ) : (
        <button type="button" className="btn btn-danger-quiet btn-block" onClick={() => void toArchive()}>
          <Icon name="close" /> Odwołaj zlecenie (do archiwum)
        </button>
      )}
      {!canDelete && !pendingDelete && (
        <button type="button" className="btn btn-danger-quiet btn-block" onClick={askDeletion}>
          <Icon name="trash" /> Poproś admina o usunięcie
        </button>
      )}
      <Sheet open={askingDelete} title={`Prośba o usunięcie ${orderCode(order)}`} onClose={() => setAskingDelete(false)}>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await requestOrderDeletion(id, deleteReason);
              setAskingDelete(false);
              toast('Prośba wysłana do admina');
            });
          }}
        >
          <p className="sheet-text">Zlecenie usuwa admin. Napisz, dlaczego ma zniknąć (np. pomyłka, duplikat). Zamiast usuwać możesz też odwołać zlecenie do archiwum.</p>
          <Field label="Powód">
            <textarea rows={3} value={deleteReason} placeholder="Np. zlecenie dodane dwa razy" onChange={(e) => setDeleteReason(e.target.value)} />
          </Field>
          <button type="submit" className="btn btn-primary btn-block" disabled={!deleteReason.trim()}>
            Wyślij prośbę
          </button>
        </form>
      </Sheet>
    </Page>
  );
}
