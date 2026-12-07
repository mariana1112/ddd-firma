import { NipLookup } from './nip-lookup';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { orderCode, roman, visitLabel } from '../data/codes';
import { accountingDocs, docsIssued, docsToIssue, protocolVisits, setInvoiceIssued, setProtocolDone, waitingDays, type AccountingDoc, type DocKind } from '../data/doc-queue';
import { documentWord, receiptAndInvoice, receiptBySms, withVat } from '../data/invoice';
import { orderMatches } from '../data/order-search';
import { formatPln } from '../data/reports';
import { orders, visits } from '../data/repo';
import { getCompany, getRegions, VAT_RATE } from '../data/settings';
import { INVOICES, invoiceCopy, invoiceLabel, orderAddress, payText, pestName, serviceName, workSummary } from '../data/texts';
import { formatDate, todayWarsaw } from '../lib/dates';
import { protocolDocument } from '../pdf/documents';
import { renderPdf } from '../pdf/render';
import { useFeedback } from '../ui/feedback';
import { Icon } from '../ui/icons';
import { Badge, Chips, Empty, Field, Group, Info, Loading, NotFound, Page, Row, Search } from '../ui/kit';
import { useOnce } from '../ui/once';
import { SavedText } from './accounting';
import { CopyRow } from './card';
import { useContactActions } from './common';
import { VisitSummary } from './visit-summary';

type View = 'do' | 'wystawione';
type KindFilter = 'wszystkie' | DocKind;

/** Nazwa dokumentu na liście: rodzaj faktury, paragon, protokół; zwrot pieniędzy to korekta. */
function docName(d: AccountingDoc): string {
  if (d.kind === 'protokol') return 'Protokół';
  if (d.correction) return 'Korekta faktury';
  return invoiceLabel(d.order);
}

const docLink = (d: AccountingDoc): string =>
  !d.ready ? `/ksiegowosc/${d.order.id}` : d.kind === 'protokol' ? `/ksiegowosc/protokol/${d.order.id}` : `/ksiegowosc/faktura/${d.visit?.id}`;

/**
 * Panel księgowej: dokumenty do wystawienia, każdy osobno (faktura albo paragon za każdy wykonany zabieg, protokół za
 * zlecenie). Dotknięcie otwiera dane do przepisania (faktura) albo gotowy protokół PDF.
 */
export function AccountingPage() {
  const data = useLiveQuery(async () => ({ orders: await orders.all(), visits: await visits.all(), regions: await getRegions() }));
  const [view, setView] = useState<View>('do');
  const [kind, setKind] = useState<KindFilter>('wszystkie');
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');
  const [limit, setLimit] = useState(40);

  const docs = useMemo(
    () => (data ? accountingDocs(data.orders.filter((o) => orderMatches(o, query) && (!region || o.branchId === region)), data.visits) : []),
    [data, query, region],
  );
  if (!data) return <Loading />;
  const todo = docsToIssue(docs);
  const issued = docsIssued(docs);
  const pool = view === 'do' ? todo : issued;
  const count = (k: DocKind) => pool.filter((d) => d.kind === k && (view === 'wystawione' || d.ready)).length;
  const shown = pool.filter((d) => kind === 'wszystkie' || d.kind === kind);
  const today = todayWarsaw();

  return (
    <Page title="Dokumenty">
      {Object.keys(data.regions).length > 1 && (
        <label className="region-line region-switch">
          <span>region</span>
          <select value={region} aria-label="Region" onChange={(e) => setRegion(e.target.value)}>
            <option value="">wszystkie</option>
            {Object.entries(data.regions)
              .sort((a, b) => a[1].name.localeCompare(b[1].name, 'pl'))
              .map(([id, info]) => (
                <option key={id} value={id}>
                  {info.name.toLowerCase()}
                </option>
              ))}
          </select>
        </label>
      )}
      <Chips
        value={view}
        onChange={(v) => {
          setView(v);
          setLimit(40);
        }}
        options={[
          { value: 'do', label: 'Do wystawienia', count: todo.filter((d) => d.ready).length },
          { value: 'wystawione', label: 'Wystawione' },
        ]}
      />
      <Chips
        value={kind}
        onChange={setKind}
        options={[
          { value: 'wszystkie', label: 'Wszystkie' },
          { value: 'faktura', label: 'Faktury', count: count('faktura') || undefined },
          { value: 'paragon', label: 'Paragony', count: count('paragon') || undefined },
          { value: 'protokol', label: 'Protokoły', count: count('protokol') || undefined },
        ]}
      />
      <Search value={query} onChange={setQuery} placeholder="Szukaj: nazwisko, firma, adres, kod" />
      <Group>
        {shown.length === 0 && <Empty title={view === 'do' ? 'Wszystko wystawione' : 'Nic jeszcze nie wystawiono'} />}
        {shown.slice(0, limit).map((d) => {
          const days = waitingDays(d.since, today);
          const code = d.visit ? visitLabel(d.order, d.visit) : orderCode(d.order);
          const amount = d.visit?.amount;
          return (
            <Row
              key={d.key}
              to={docLink(d)}
              className={d.ready ? undefined : 'doc-row-later'}
              title={
                <>
                  <strong>{docName(d)}</strong> <span className="order-number">{code}</span>
                </>
              }
              sub={d.kind !== 'protokol' && d.order.invoice === 'vat' ? (d.order.invoiceName ?? '').trim() || d.order.clientName : d.order.clientName}
              meta={
                <>
                  {!d.ready
                    ? 'Zabieg jeszcze niewykonany'
                    : d.kind === 'protokol'
                      ? `Zabiegi ${d.done.map((v) => roman(v.seq)).join(', ')} · ${orderAddress(d.order)}`
                      : `${formatDate(d.since)} · ${pestName(d.order).toLowerCase()}${amount !== null && amount !== undefined ? ` · ${formatPln(amount)}` : ''}`}
                  {d.order.accountingProblem && (
                    <span className="row-tags">
                      <Badge tone="danger">Problem z technikiem</Badge>
                    </span>
                  )}
                </>
              }
              trailing={
                d.issued ? (
                  <Badge tone="ok">{d.number ? `nr ${d.number}` : 'gotowe'}</Badge>
                ) : !d.ready ? (
                  <Badge>po zabiegu</Badge>
                ) : (
                  <Badge tone={days !== null && days >= 3 ? 'warn' : 'muted'}>{days === null || days === 0 ? 'dziś' : days === 1 ? '1 dzień' : `${days} dni`}</Badge>
                )
              }
            />
          );
        })}
      </Group>
      {shown.length > limit && (
        <button type="button" className="btn btn-block" onClick={() => setLimit(limit + 40)}>
          Pokaż więcej ({shown.length - limit})
        </button>
      )}
    </Page>
  );
}

/** Faktura albo paragon za zabieg: dane do przepisania jednym dotknięciem, numer i „Wystawiona”. */
export function InvoiceDocPage() {
  const { visitId = '' } = useParams();
  const navigate = useNavigate();
  const { run, toast } = useFeedback();
  const { copy } = useContactActions();
  const { once, pending } = useOnce();
  const [number, setNumber] = useState('');
  const data = useLiveQuery(async () => {
    const visit = await visits.get(visitId);
    if (!visit || visit.deletedAt) return null;
    const order = await orders.get(visit.orderId);
    if (!order || order.deletedAt) return null;
    return { visit, order };
  }, [visitId]);

  if (data === undefined) return <Loading />;
  if (data === null) return <NotFound back="/ksiegowosc" />;
  const { visit, order } = data;
  const doc = documentWord(order.invoice);
  const code = visitLabel(order, visit);
  const vat = order.invoice === 'vat';
  const gross23 = withVat(order);
  const paragon = order.invoice === 'paragon';
  const gross = visit.amount ?? 0;
  const net = Math.round((gross * 100) / (100 + VAT_RATE));
  const issued = visit.invoicedAt === undefined ? Boolean(order.invoiceDone) : Boolean(visit.invoicedAt);
  const holder = vat ? (order.invoiceName ?? '').trim() || order.clientName : order.clientName;
  const address = order.invoiceAddress.trim() || [orderAddress(order), order.postalCode].filter(Boolean).join(', ');
  const money = (grosze: number) => formatPln(grosze).replace(/\s?zł$/, '');
  const title = (visit.amount ?? 0) < 0 ? 'Korekta faktury' : receiptAndInvoice(order) ? 'Faktura imienna z VAT' : INVOICES[order.invoice];

  const issue = () =>
    run(async () => {
      await setInvoiceIssued(visit.id, true, number);
      toast(`${title} ${code}: ${doc.issued}`);
      navigate('/ksiegowosc', { replace: true });
    });

  return (
    <Page title={`${title} · ${code}`} back="/ksiegowosc">
      {vat && !order.nip.trim() && (
        <div className="notice notice-warn">
          <Icon name="alert" />
          <span>Faktura VAT bez NIP. Zapytaj technika albo uzupełnij NIP w zleceniu.</span>
        </div>
      )}
      {paragon && !receiptBySms(order) && !order.email.trim() && (
        <div className="notice notice-warn">
          <Icon name="alert" />
          <span>Brak e-maila do paragonu. Zapytaj technika.</span>
        </div>
      )}
      {receiptAndInvoice(order) && (
        <div className="notice notice-info">
          <Icon name="receipt" />
          <span>
            Klient chce fakturę imienną z VAT 23%: wystaw <strong>paragon i fakturę imienną do paragonu</strong>.
          </span>
        </div>
      )}
      {(visit.amount ?? 0) < 0 && (
        <div className="notice notice-info">
          <Icon name="alert" />
          <span>Zwrot pieniędzy w reklamacji. Wystaw korektę do {doc.of} za ten zabieg.</span>
        </div>
      )}
      {order.accountingProblem && (
        <div className="notice notice-warn">
          <Icon name="alert" />
          <span>Problem do wyjaśnienia z technikiem{order.accountingNote?.trim() ? `: ${order.accountingNote.trim()}` : ''}.</span>
        </div>
      )}
      {issued && (
        <div className="notice notice-info">
          <Icon name="check" />
          <span>
            {doc.name} {doc.issued}
            {visit.invoicedAt ? ` ${formatDate(visit.invoicedAt)}` : ''}
            {visit.invoiceNumber ? `, nr ${visit.invoiceNumber}` : ''}.
          </span>
        </div>
      )}

      <Group title={`Dane do ${doc.of}`}>
        {!paragon && <CopyRow label={vat ? 'Nabywca (firma)' : 'Nabywca'} value={holder || '—'} />}
        {vat && order.nip.trim() && <CopyRow label="NIP" value={order.nip.trim()} copyValue={order.nip.replace(/\D/g, '')} />}
        {vat && order.nip.trim() && (
          <div className="group-pad">
            <NipLookup nip={order.nip} label="Sprawdź NIP w białej liście" />
          </div>
        )}
        {!paragon && <CopyRow label="Adres" value={address || '—'} />}
        {paragon && receiptBySms(order) ? (
          <CopyRow label="Paragon SMS-em na telefon" value={order.phones[0]?.number ?? '—'} copyValue={(order.phones[0]?.number ?? '').replace(/\s/g, '')} />
        ) : (
          order.email.trim() && <CopyRow label="E-mail" value={order.email.trim()} />
        )}
        <CopyRow label="Usługa" value={serviceName(order, visit, code).replace(/^\p{L}/u, (c) => c.toUpperCase())} />
        {visit.doneOn && <CopyRow label="Data wykonania" value={formatDate(visit.doneOn)} />}
        {gross23 ? (
          <>
            <CopyRow label="Brutto" value={formatPln(gross)} copyValue={money(gross)} />
            <CopyRow label="Netto" value={formatPln(net)} copyValue={money(net)} />
            <CopyRow label={`VAT ${VAT_RATE}%`} value={formatPln(gross - net)} copyValue={money(gross - net)} />
          </>
        ) : (
          <CopyRow label="Kwota" value={formatPln(gross)} copyValue={money(gross)} />
        )}
        <Info label="Płatność">{visit.payMethod ? `${payText(visit)}, zapłacono` : 'nie wpisano'}</Info>
      </Group>
      <button type="button" className="btn btn-block" onClick={() => void copy(invoiceCopy(order, visit, VAT_RATE, code))}>
        <Icon name="copy" /> Kopiuj wszystkie dane
      </button>

      {issued ? (
        <>
          <SavedText label={`Numer ${doc.of}`} value={visit.invoiceNumber ?? ''} onSave={(invoiceNumber) => run(() => visits.update(visit.id, { invoiceNumber }))} />
          <button type="button" className="btn btn-block" onClick={() => void run(() => setInvoiceIssued(visit.id, false))}>
            Cofnij: {doc.name.toLowerCase()} jeszcze nie {doc.issued}
          </button>
        </>
      ) : (
        <div className="form">
          <Field label={`Numer ${doc.of} (opcjonalnie)`}>
            <input value={number} placeholder={paragon ? 'Np. 0123/2026' : 'Np. FV 12/11/2026'} onChange={(e) => setNumber(e.target.value)} />
          </Field>
          <button type="button" className="btn btn-primary btn-block" disabled={pending} onClick={() => void once(issue)}>
            <Icon name="check" /> {doc.name} {doc.issued}
          </button>
        </div>
      )}

      <details className="accounting-details">
        <summary>Szczegóły zabiegu</summary>
        <VisitSummary order={order} visit={visit} vatRate={VAT_RATE} short />
      </details>
      <Link className="btn btn-block" to={`/ksiegowosc/${order.id}`}>
        Zlecenie: uwagi i problem z technikiem
      </Link>
    </Page>
  );
}

/** Protokół zlecenia: dane z zabiegów, uwagi księgowej, PDF do wysłania klientowi i „Protokół gotowy”. */
export function ProtocolDocPage() {
  const { orderId = '' } = useParams();
  const navigate = useNavigate();
  const { run, toast, deliverFile } = useFeedback();
  const { once, pending } = useOnce();
  const [busy, setBusy] = useState(false);
  const data = useLiveQuery(async () => {
    const order = await orders.get(orderId);
    if (!order || order.deletedAt) return null;
    return { order, list: await visits.where('orderId', orderId), company: await getCompany() };
  }, [orderId]);

  if (data === undefined) return <Loading />;
  if (data === null) return <NotFound back="/ksiegowosc" />;
  const { order, list, company } = data;
  const done = protocolVisits(list);
  const code = orderCode(order);
  const holder = order.invoice === 'vat' ? (order.invoiceName ?? '').trim() || order.clientName : order.clientName;

  const pdf = async () => {
    setBusy(true);
    await run(async () => deliverFile(await renderPdf(protocolDocument(order, done, company)), `protokol-${code.replace(/[^\w-]+/g, '-')}.pdf`));
    setBusy(false);
  };
  const finish = () =>
    run(async () => {
      await setProtocolDone(order.id, true);
      toast(`Protokół ${code}: gotowy`);
      navigate('/ksiegowosc', { replace: true });
    });

  return (
    <Page title={`Protokół · ${code}`} back="/ksiegowosc">
      {order.protocolDone && (
        <div className="notice notice-info">
          <Icon name="check" />
          <span>Protokół gotowy{order.protocolDoneAt ? ` ${formatDate(order.protocolDoneAt)}` : ''}.</span>
        </div>
      )}
      {order.accountingProblem && (
        <div className="notice notice-warn">
          <Icon name="alert" />
          <span>Problem do wyjaśnienia z technikiem{order.accountingNote?.trim() ? `: ${order.accountingNote.trim()}` : ''}.</span>
        </div>
      )}
      <Group title="Na protokole">
        <Info label="Zleceniodawca">{holder || '—'}</Info>
        {order.invoice === 'vat' && order.nip.trim() && <Info label="NIP">{order.nip.trim()}</Info>}
        <Info label="Miejsce">{[orderAddress(order), order.postalCode].filter(Boolean).join(', ')}</Info>
        <Info label="Szkodnik">{pestName(order)}</Info>
        {done.length === 0 && <Info label="Zabiegi">jeszcze żaden nie jest wykonany</Info>}
        {done.map((v) => (
          <Info key={v.id} label={`Zabieg ${roman(v.seq)}${v.complaintOf ? ' (reklamacja)' : ''}`}>
            {[formatDate(v.doneOn), v.technicianName, workSummary(v)].filter(Boolean).join(' · ')}
          </Info>
        ))}
        {order.email.trim() && <CopyRow label="E-mail klienta" value={order.email.trim()} />}
      </Group>
      <SavedText
        label="Uwagi na protokole (opcjonalnie)"
        value={order.protocolNote ?? ''}
        placeholder="Np. dodatkowe zalecenia, ponowna kontrola za 14 dni"
        multiline
        onSave={(protocolNote) => run(() => orders.update(order.id, { protocolNote }))}
      />
      {!company.nip.trim() && <p className="field-hint">Dane firmy (NIP, adres) na protokole ustawia admin w Ustawieniach.</p>}
      <button type="button" className={order.protocolDone ? 'btn btn-block' : 'btn btn-primary btn-block'} disabled={busy || done.length === 0} onClick={() => void pdf()}>
        <Icon name="file" /> {busy ? 'Tworzę PDF…' : 'Utwórz PDF protokołu'}
      </button>
      <p className="field-hint">W podglądzie „Udostępnij” wyśle protokół klientowi e-mailem albo SMS-em, zapisze go albo wydrukuje.</p>
      {order.protocolDone ? (
        <button type="button" className="btn btn-block" onClick={() => void run(() => setProtocolDone(order.id, false))}>
          Cofnij: protokół jeszcze niegotowy
        </button>
      ) : (
        <button type="button" className="btn btn-block" disabled={pending || done.length === 0} onClick={() => void once(finish)}>
          <Icon name="check" /> Protokół gotowy
        </button>
      )}
      <Link className="btn btn-block" to={`/ksiegowosc/${order.id}`}>
        Zlecenie: uwagi i problem z technikiem
      </Link>
    </Page>
  );
}
