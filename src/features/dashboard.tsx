import { roman, visitLabel } from '../data/codes';
import { scopeText } from '../data/visit-terms';
import { mainPhone } from '../data/order-search';
import { addressMissing, nextVisitOfDay, paymentMissing } from '../data/order-list';
import { orderCode } from '../data/codes';
import { dropEditDraft, listDrafts } from '../lib/drafts';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { orders, visits } from '../data/repo';
import { getLastBackupAt, getProfile, getSyncState } from '../data/settings';
import { orderAddress, pestName, firstName } from '../data/texts';
import type { Order, Visit } from '../data/types';
import { addDays, formatDate, formatDateLong, formatTime, todayWarsaw, nowWarsaw } from '../lib/dates';
import { Icon } from '../ui/icons';
import { Badge, Collapsible, Empty, Group, Loading, Page, Row } from '../ui/kit';
import { AgendaVisitRow, statusColor, untilText } from './agenda-row';
import { NowNext } from './now-next';
import { SyncNotice, SyncStale } from './account';
import { RegionLine } from './regions';
import { PinkBadge, VisitBadge } from './common';
import { TomorrowReminders } from './reminders';
import { DayCard } from './day-card';
import { DuplicatesGroup } from './duplicates';

const BACKUP_REMINDER_DAYS = 7;

/** Szybkie szukanie zlecenia, np. gdy dzwoni klient: numer telefonu, nazwisko, adres albo kod. */
function QuickSearch() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  return (
    <form
      className="quick-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (query.trim()) navigate(`/zlecenia?q=${encodeURIComponent(query.trim())}`);
      }}
    >
      <Icon name="search" size={18} />
      <input
        type="search"
        inputMode="search"
        value={query}
        placeholder="Kto dzwoni? Telefon, nazwisko, adres, kod"
        aria-label="Szukaj zlecenia"
        onChange={(e) => setQuery(e.target.value)}
      />
      <button type="submit" className="btn btn-sm btn-primary" disabled={!query.trim()}>
        Szukaj
      </button>
    </form>
  );
}

/** Powód, dla którego zabieg jest w „Pilnych”. */
type TodoReason = 'w_trakcie' | 'platnosc' | 'opis' | 'adres' | 'zalegly';
const TODO_SHORT: Record<TodoReason, string> = { w_trakcie: 'niedokończone', platnosc: 'bez płatności', opis: 'do opisania', adres: 'bez adresu', zalegly: 'zaległe' };
const TODO_LABEL: Record<TodoReason, string> = { w_trakcie: 'Niedokończony', platnosc: 'Uzupełnij płatność', opis: 'Do opisania', adres: 'Uzupełnij adres', zalegly: 'Zaległy termin' };

function VisitRow({ visit, order, timeOnly, urgent, reason, next, pos }: { visit: Visit; order: Order; timeOnly?: boolean; urgent?: boolean; reason?: TodoReason; next?: boolean; pos?: { n: number; of: number } }) {
  return (
    <Row
      to={`/zabieg/${visit.id}`}
      className={next ? 'row-next' : undefined}
      title={
        <>
          {pos && <span className="day-pos" title={`Zabieg ${pos.n} z ${pos.of} tego dnia`}>{pos.n}/{pos.of}</span>}
          {visit.start && <span className="row-time">{timeOnly ? formatTime(visit.start) : `${formatDate(visit.start)} ${formatTime(visit.start)}`}</span>}
          <span className="order-number">{visitLabel(order, visit)}</span> {order.clientName}
        </>
      }
      sub={`${visit.assignedName && visit.status === 'zaplanowany' ? `dla: ${visit.assignedName.split(' ')[0]} · ` : ''}${orderAddress(order) || 'brak adresu'} · ${pestName(order)}, zabieg ${roman(visit.seq)}${visit.scope && visit.scope.kind !== 'calosc' ? ` · ${scopeText(visit.scope)}` : ''}${mainPhone(order) ? ` · tel. ${mainPhone(order)}` : ''}`}
      trailing={
        <span className="row-end">
          {order.pink && <PinkBadge />}
          {next && <span className="next-badge">Następny</span>}
          {reason ? (
            <Badge tone={reason === 'w_trakcie' || reason === 'opis' ? 'warn' : 'danger'}>{TODO_LABEL[reason]}</Badge>
          ) : urgent ? (
            <Badge tone="danger">Uzupełnij płatność</Badge>
          ) : (
            <VisitBadge visit={visit} />
          )}
        </span>
      }
    />
  );
}

const SEEN_KEY = 'ddd:widziane-nowe';

function readSeen(): string[] {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

export function DashboardPage() {
  const navigate = useNavigate();
  // Szkice są w pamięci przeglądarki, której baza nie obserwuje: po porzuceniu szkicu odświeżamy ręcznie.
  const [, refresh] = useState(0);
  // Nowe zlecenia od innych, które technik już zobaczył (tylko na tym urządzeniu).
  const [seen, setSeen] = useState<string[]>(readSeen);
  const markSeen = (ids: string[]) => {
    const next = [...new Set([...seen, ...ids])].slice(-500);
    setSeen(next);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    } catch {
      // Bez pamięci przeglądarki komunikat wróci po ponownym otwarciu.
    }
  };
  const data = useLiveQuery(async () => ({
    visits: await visits.all(),
    orders: await orders.all(),
    profile: await getProfile(),
    lastBackup: await getLastBackupAt(),
    synced: Boolean(await getSyncState()),
  }));

  if (!data) {
    return (
      <Page title="Pulpit">
        <Loading />
      </Page>
    );
  }

  const today = todayWarsaw();
  const orderById = new Map(data.orders.map((o) => [o.id, o]));
  const withOrder = data.visits
    .filter((v) => orderById.has(v.orderId))
    .map((visit) => ({ visit, order: orderById.get(visit.orderId)! }));
  const planned = withOrder
    .filter(({ visit }) => (visit.status === 'zaplanowany' || visit.status === 'w_trakcie') && visit.start)
    .sort((a, b) => a.visit.start!.localeCompare(b.visit.start!));
  // Dzisiaj: tylko to, co jest jeszcze do zrobienia (wykonane znikają z Pulpitu).
  const todayList = planned.filter(({ visit }) => visit.start!.slice(0, 10) === today);
  // Następny zabieg w kolejce dnia: wyróżniony, żeby nie szukać, gdzie jechać dalej.
  const nextId = nextVisitOfDay(todayList.map((x) => x.visit), nowWarsaw());
  // Nowe zlecenia na dziś i jutro dodane przez kogoś innego (np. szefa), jeszcze nieoznaczone jako widziane.
  const fresh = planned.filter(
    ({ visit, order }) =>
      visit.status === 'zaplanowany' &&
      [today, addDays(today, 1)].includes(visit.start!.slice(0, 10)) &&
      Boolean(order.ownerId) &&
      order.ownerId !== data.profile.userId &&
      !seen.includes(visit.id),
  );
  const overdue = planned.filter(({ visit }) => visit.status === 'zaplanowany' && visit.start!.slice(0, 10) < today);
  const tomorrow = addDays(today, 1);
  const tomorrowList = planned.filter(({ visit }) => visit.start!.slice(0, 10) === tomorrow);
  // Pilne: rozpoczęte i niedokończone, bez płatności („później”), do opisania i zaległe terminy, od najnowszych.
  const todo = [
    ...withOrder.filter(({ visit }) => visit.status === 'w_trakcie').map((x) => ({ ...x, reason: 'w_trakcie' as TodoReason, at: x.visit.startedAt ?? x.visit.start ?? '' })),
    ...withOrder
      .filter(({ visit, order }) => paymentMissing(visit) && !order.archived)
      .map((x) => ({ ...x, reason: 'platnosc' as TodoReason, at: x.visit.finishedAt ?? x.visit.doneOn ?? '' })),
    // Zlecenia przyjęte bez adresu: przypomnienie o uzupełnieniu przed zabiegiem.
    ...withOrder
      .filter(({ visit, order }) => visit.status === 'zaplanowany' && !order.archived && addressMissing(order))
      .map((x) => ({ ...x, reason: 'adres' as TodoReason, at: x.visit.start ?? x.visit.createdAt })),
    ...overdue.filter(({ order }) => !addressMissing(order)).map((x) => ({ ...x, reason: 'zalegly' as TodoReason, at: x.visit.start ?? '' })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  // Zakończone na szybko („opiszę później”): osobna grupa, czekają na dopisanie wywiadu, prac i zdjęć.
  const toDescribe = withOrder
    .filter(({ visit, order }) => visit.status === 'wykonany' && visit.detailsLater && !paymentMissing(visit) && !order.archived)
    .sort((a, b) => (b.visit.finishedAt ?? '').localeCompare(a.visit.finishedAt ?? ''));
  const drafts = listDrafts();
  const draftEdits = drafts.edits.flatMap((d) => {
    const o = orderById.get(d.orderId);
    return o ? [{ order: o, visitId: d.visitId }] : [];
  });
  const todoCount = todo.length + (drafts.newOrder ? 1 : 0) + draftEdits.length;
  // Zwinięte „Pilne”: w nagłówku krótko, czego dotyczą (np. „2 niedokończone, 3 bez płatności”).
  const todoSummary = [
    drafts.newOrder || draftEdits.length ? `${(drafts.newOrder ? 1 : 0) + draftEdits.length} niezapisane` : '',
    ...(['w_trakcie', 'platnosc', 'adres', 'zalegly'] as TodoReason[]).map((r) => {
      const n = todo.filter((t) => t.reason === r).length;
      return n ? `${n} ${TODO_SHORT[r]}` : '';
    }),
  ]
    .filter(Boolean)
    .join(', ');
  // Dzisiaj w wyglądzie listy z kalendarza: także wykonane (przygaszone), bez odwołanych.
  const todayAll = withOrder
    .filter(({ visit }) => visit.start && visit.status !== 'odwolany' && (visit.status === 'wykonany' ? (visit.doneOn ?? visit.start.slice(0, 10)) : visit.start.slice(0, 10)) === today)
    .sort((a, b) => a.visit.start!.localeCompare(b.visit.start!));
  const todayDone = todayAll.filter(({ visit }) => visit.status === 'wykonany').length;
  const clock = nowWarsaw();
  const nowMin = Number(clock.slice(11, 13)) * 60 + Number(clock.slice(14, 16));

  const hasData = data.orders.length > 0;
  // Z kontem firmy dane są w zaszyfrowanej kopii na serwerze, więc Pulpit nie straszy kopią zapasową.
  const backupDue = hasData && !data.synced && (!data.lastBackup || data.lastBackup.slice(0, 10) < addDays(today, -BACKUP_REMINDER_DAYS));

  return (
    <Page title={data.profile.name ? `Cześć, ${firstName(data.profile.name)}` : 'Pulpit'}>
      <div className="page-meta">
        <p className="page-date">{formatDateLong(today)}</p>
        <RegionLine />
      </div>

      <SyncNotice />
      <SyncStale />

      {fresh.length > 0 && (
        <section className="new-orders" role="alert">
          <div className="new-orders-head">
            <Icon name="alert" />
            <strong>
              {fresh.length === 1 ? 'Nowe zlecenie' : `Nowe zlecenia (${fresh.length})`} na {fresh.every(({ visit }) => visit.start!.slice(0, 10) === today) ? 'dziś' : 'dziś i jutro'}
            </strong>
          </div>
          {fresh.map(({ visit, order }) => (
            <Link key={visit.id} to={`/zabieg/${visit.id}`} className="new-order" onClick={() => markSeen([visit.id])}>
              <span className="new-order-when">
                {visit.start!.slice(0, 10) === today ? 'Dziś' : 'Jutro'} {formatTime(visit.start!)}
              </span>
              <span>
                <strong>{visitLabel(order, visit)}</strong> {order.clientName} · {orderAddress(order)}
                {order.ownerName ? ` · dodał: ${order.ownerName}` : ''}
              </span>
            </Link>
          ))}
          <button type="button" className="btn btn-block" onClick={() => markSeen(fresh.map(({ visit }) => visit.id))}>
            Widzę, OK
          </button>
        </section>
      )}

      <QuickSearch />

      {/* Start dnia („Jadę”) i kilometrówka dnia: na górze, rano to pierwsza rzecz do zrobienia. */}
      <DayCard />

      {/* Na jakim zabiegu jestem teraz i co jest następne (za ile, dojazd, o której wyjechać). */}
      <NowNext today={todayAll} nextId={nextId} />

      <section className="today-agenda">
        <div className="agenda-day today">
          <span>Dzisiaj</span>
          <span>{todayAll.length ? `${todayAll.length} ${todayAll.length === 1 ? 'zabieg' : todayAll.length < 5 ? 'zabiegi' : 'zabiegów'}${todayDone ? ` · ${todayDone} ${todayDone === 1 ? 'zrobiony' : 'zrobione'}` : ''}` : ''}</span>
        </div>
        {todayAll.length === 0 && <Empty title="Brak zabiegów na dziś" />}
        {todayAll.map(({ visit, order }, index) => (
          <AgendaVisitRow
            key={visit.id}
            time={visit.start!.slice(11, 16)}
            durationMin={visit.durationMin || 60}
            pos={`${index + 1}/${todayAll.length}`}
            color={statusColor(visit)}
            number={visitLabel(order, visit)}
            street={[order.street, order.houseNo].filter(Boolean).join(' ') + (order.building === 'blok' && order.flatNo.trim() ? `/${order.flatNo.trim()}` : '') || order.city}
            phone={mainPhone(order)}
            status={visit.status}
            next={visit.id === nextId}
            until={visit.id === nextId ? untilText(visit.start!.slice(11, 16), nowMin) : null}
            onOpen={() => navigate(`/zabieg/${visit.id}`)}
            tags={
              order.pink || visit.complaintOf || (visit.assignedName && visit.status === 'zaplanowany') ? (
                <>
                  {visit.assignedName && visit.status === 'zaplanowany' && <span className="agenda-assigned">{visit.assignedName.split(' ')[0]}</span>}
                  {visit.complaintOf && <span className="agenda-tag agenda-complaint">Reklamacja</span>}
                  {order.pink && <span className="agenda-pink">PINK</span>}
                </>
              ) : undefined
            }
            sub={[order.city, pestName(order).toLowerCase(), `zabieg ${roman(visit.seq)}`].filter(Boolean).join(' · ')}
          />
        ))}
      </section>

      {!data.profile.name && (
        <Link to="/ustawienia" className="notice notice-info">
          <Icon name="users" />
          <span>Wpisz swoje imię w ustawieniach. Trafi do raportów i danych dla centrali.</span>
        </Link>
      )}

      {backupDue && (
        <Link to="/kopie" className="notice notice-warn">
          <Icon name="alert" />
          <span>
            <strong>Zrób kopię zapasową.</strong> {data.lastBackup ? `Ostatnia: ${formatDate(data.lastBackup)}.` : ''}
          </span>
        </Link>
      )}

      {todoCount > 0 && (
        <Collapsible title={`Pilne (${todoCount})`} summary={todoSummary}>
          {drafts.newOrder && (
            <Row to="/zlecenia/nowe" icon="clipboard" title="Niedokończone nowe zlecenie" sub={drafts.newOrder} trailing={<Badge tone="warn">Szkic</Badge>} />
          )}
          {draftEdits.map(({ order: o, visitId }) => (
            <div key={o.id + (visitId ?? '')} className="row-with-action">
              <Row
                to={`/zlecenia/${o.id}/edycja${visitId ? `?zabieg=${visitId}` : ''}`}
                icon="edit"
                title={`Niezapisane zmiany: ${orderCode(o)}`}
                sub={o.clientName || orderAddress(o)}
                trailing={<Badge tone="warn">Edycja</Badge>}
              />
              <button type="button" className="icon-btn" aria-label={`Porzuć zmiany: ${orderCode(o)}`} onClick={() => {
                  dropEditDraft(o.id, visitId);
                  refresh((n) => n + 1);
                }}>
                <Icon name="close" size={18} />
              </button>
            </div>
          ))}
          {todo.map(({ visit, order, reason }) => (
            <VisitRow key={`${reason}-${visit.id}`} visit={visit} order={order} reason={reason} />
          ))}
        </Collapsible>
      )}

      {toDescribe.length > 0 && (
        <Group title={`Do opisania (${toDescribe.length})`}>
          {toDescribe.map(({ visit, order }) => (
            <VisitRow key={visit.id} visit={visit} order={order} reason="opis" />
          ))}
        </Group>
      )}

      <DuplicatesGroup />

      <TomorrowReminders />

      <Collapsible title={`Jutro${tomorrowList.length ? ` (${tomorrowList.length})` : ''}`} summary={tomorrowList.length ? tomorrowList.slice(0, 3).map(({ visit, order }) => `${formatTime(visit.start!)} ${order.city || order.street}`).join(', ') : 'brak zabiegów'}>
        {tomorrowList.length === 0 && <Empty title="Brak zabiegów na jutro" />}
        {tomorrowList.map(({ visit, order }) => (
          <VisitRow key={visit.id} visit={visit} order={order} timeOnly />
        ))}
      </Collapsible>

      <div className="tiles tiles-small">
        <Link to="/zlecenia/nowe" className="tile tile-primary">
          <Icon name="plus" size={22} />
          <span>Nowe zlecenie</span>
        </Link>
        <Link to="/koszty" className="tile">
          <Icon name="receipt" size={22} />
          <span>Dodaj koszt</span>
        </Link>
        <Link to="/wizytowka" className="tile">
          <Icon name="wallet" size={22} />
          <span>Wizytówka</span>
        </Link>
      </div>
    </Page>
  );
}
