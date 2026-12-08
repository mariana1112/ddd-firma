import { useEffect, useRef, useState } from 'react';
import { formatPln } from '../data/reports';
import { VAT_RATE } from '../data/settings';
import type { PayMethod } from '../data/types';
import { moneyToInput, parseMoney } from '../lib/money';
import { Icon } from '../ui/icons';

/** Nierealna kwota (np. wklejony numer telefonu) nie zapisuje się: zepsułaby raporty firmy. */
export const MAX_VISIT_AMOUNT = 3_000_000;

export interface PayValue {
  payMethod: PayMethod | null;
  /** Cała kwota pobrana od klienta (brutto przy fakturze z VAT), w groszach. */
  amount: number | null;
  /** Przy gotówce i BLIK-u razem: ile BLIK-iem; reszta gotówką. */
  blikPart: number | null;
}

type Single = 'gotowka' | 'blik' | 'przelew';
const BUTTONS: Array<[Single, string]> = [
  ['gotowka', 'Gotówka'],
  ['blik', 'BLIK'],
  ['przelew', 'Przelew'],
];

export const toGross = (net: number) => Math.round((net * (100 + VAT_RATE)) / 100);
export const toNet = (gross: number) => Math.round((gross * 100) / (100 + VAT_RATE));
const text = (grosze: number | null) => (grosze === null ? '' : moneyToInput(grosze).replace(/,00$/, ''));
/** Kwota z pola: null przy pustym albo błędnym. */
const num = (raw: string): number | null => (raw.trim() ? parseMoney(raw) : null);
const bad = (raw: string) => raw.trim() !== '' && parseMoney(raw) === null;
const selectedOf = (m: PayMethod | null): Set<Single> => new Set(m === 'gotowka_blik' ? ['gotowka', 'blik'] : m ? [m] : []);
const methodOf = (s: Set<Single>): PayMethod | null =>
  s.has('przelew') ? 'przelew' : s.has('gotowka') && s.has('blik') ? 'gotowka_blik' : s.has('gotowka') ? 'gotowka' : s.has('blik') ? 'blik' : null;
const keyOf = (v: PayValue) => `${v.payMethod}|${v.amount}|${v.blikPart}`;

/** Pola tekstowe z zapisanej płatności. */
function textsOf(v: PayValue) {
  const split = v.payMethod === 'gotowka_blik';
  const blik = split && v.blikPart !== null && v.amount !== null ? Math.min(v.blikPart, v.amount) : null;
  return {
    net: text(v.amount === null ? null : toNet(v.amount)),
    gross: text(v.amount),
    blik: text(blik),
    cash: text(blik !== null && v.amount !== null ? v.amount - blik : null),
  };
}

/**
 * Płatność: forma (gotówkę i BLIK można zaznaczyć razem, wtedy dwa pola i reszta liczy się sama) i kwota. Przy fakturze
 * z VAT netto i brutto to dwa połączone pola: wpisane netto od razu daje brutto (zapisuje się brutto, tyle płaci klient).
 * Każda zmiana idzie do onChange (cała wartość); zapis z opóźnieniem robi rodzic. Pola liczą od tego, co wpisano tutaj,
 * a nie od zapisanej wartości, która przy zapisie z opóźnieniem jest jeszcze stara.
 */
export function PayFields(props: {
  value: PayValue;
  vat: boolean;
  /** Ustalona cena zabiegu (od–do), netto przy fakturze z VAT. */
  agreed: number[];
  /** Podświetlenie braków (np. po „Zakończ zabieg” bez płatności). */
  alert?: boolean;
  onChange: (value: PayValue) => void;
}) {
  const [cur, setCur] = useState<PayValue>(props.value);
  const [selected, setSelected] = useState<Set<Single>>(() => selectedOf(props.value.payMethod));
  const [t, setT] = useState(() => textsOf(props.value));
  // Które z pól gotówka/BLIK wpisano ostatnio: drugie jest resztą.
  const [last, setLast] = useState<'cash' | 'blik'>('blik');
  const split = selected.has('gotowka') && selected.has('blik');

  // Zmiana z zewnątrz (np. synchronizacja z innego urządzenia): pola pokazują zapisane kwoty.
  const incoming = keyOf(props.value);
  const seen = useRef(incoming);
  // Wartości wysłane stąd (ostatnie kilkanaście): ich zapis wracający z opóźnieniem nie cofa dalszego wpisywania.
  const own = useRef<string[]>([incoming]);
  useEffect(() => {
    if (incoming === seen.current) return;
    seen.current = incoming;
    if (own.current.includes(incoming)) return;
    own.current = [incoming];
    setCur(props.value);
    setSelected(selectedOf(props.value.payMethod));
    setT(textsOf(props.value));
  }, [incoming, props.value]);

  const emit = (next: PayValue) => {
    own.current = [...own.current.slice(-15), keyOf(next)];
    setCur(next);
    props.onChange(next);
  };

  /** Nowa kwota razem: przy podziale pole wpisane ostatnio zostaje, drugie to reszta (nigdy poniżej zera). */
  const setTotal = (total: number | null, from: 'net' | 'gross' | 'chip', raw?: string) => {
    const next = { ...t };
    if (from === 'net') next.net = raw ?? '';
    else next.net = text(total === null ? null : toNet(total));
    if (from === 'gross') next.gross = raw ?? '';
    else next.gross = text(total);
    let blik: number | null = null;
    if (split) {
      const typedBlik = num(t.blik);
      const typedCash = num(t.cash);
      if (last === 'blik') blik = typedBlik;
      else blik = typedCash !== null && total !== null ? Math.max(0, total - typedCash) : null;
      if (total !== null && blik !== null) {
        blik = Math.min(blik, total);
        if (last === 'blik') next.cash = text(total - blik);
        else next.blik = text(blik);
      }
    }
    setT(next);
    emit({ payMethod: methodOf(selected), amount: total, blikPart: split ? blik : null });
  };

  const toggle = (m: Single) => {
    const next = new Set(selected);
    if (m === 'przelew') {
      const was = next.has('przelew');
      next.clear();
      if (!was) next.add('przelew');
    } else {
      next.delete('przelew');
      if (next.has(m)) next.delete(m);
      else next.add(m);
    }
    setSelected(next);
    const nowSplit = next.has('gotowka') && next.has('blik');
    if (!nowSplit) setT({ ...t, cash: '', blik: '' });
    emit({ payMethod: methodOf(next), amount: cur.amount, blikPart: nowSplit ? cur.blikPart : null });
  };

  const onPart = (which: 'cash' | 'blik', raw: string) => {
    setLast(which);
    const next = { ...t, [which]: raw };
    const val = num(raw);
    if (bad(raw)) {
      setT(next);
      return;
    }
    let total = cur.amount;
    const other = num(which === 'cash' ? t.blik : t.cash);
    if (total === null && val !== null && other !== null) {
      // Bez kwoty razem: suma obu pól jest kwotą.
      total = val + other;
      next.gross = text(total);
      next.net = text(toNet(total));
    } else if (total !== null && val !== null) {
      next[which === 'cash' ? 'blik' : 'cash'] = text(Math.max(0, total - val));
    }
    setT(next);
    const blik = which === 'blik' ? val : total !== null && val !== null ? Math.max(0, total - val) : null;
    emit({ payMethod: 'gotowka_blik', amount: total, blikPart: blik });
  };

  const gross = num(t.gross);
  const tooBig = gross !== null && gross > MAX_VISIT_AMOUNT;
  const cash = num(t.cash);
  const blik = num(t.blik);
  const over = split && cur.amount !== null && ((cash ?? 0) > cur.amount || (blik ?? 0) > cur.amount);
  const splitOk = !split || (cur.amount !== null && cash !== null && blik !== null && cash > 0 && blik > 0 && cash + blik === cur.amount);
  const amountError = tooBig
    ? 'Kwota wygląda na pomyłkę (np. numer telefonu). Sprawdź.'
    : bad(t.gross) || bad(t.net)
      ? 'Podaj kwotę, np. 350'
      : props.alert && cur.amount === null
        ? 'Wpisz kwotę pobraną od klienta'
        : undefined;
  const chips = [...new Set(props.agreed.filter((x) => x > 0))];

  const amountInput = (which: 'net' | 'gross', label: string) => (
    <input
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      value={which === 'net' ? t.net : t.gross}
      placeholder="0"
      onChange={(e) => {
        const raw = e.target.value;
        if (bad(raw)) {
          setT({ ...t, [which]: raw });
          return;
        }
        const n = num(raw);
        setTotal(n === null ? null : which === 'net' ? toGross(n) : n, which, raw);
      }}
    />
  );

  return (
    <div className="payf">
      <span className="field-label">Forma płatności</span>
      <div className="pay-choice payf-methods">
        {BUTTONS.map(([m, label]) => (
          <button
            key={m}
            type="button"
            className={`pay-option pay-opt-${m}${selected.has(m) ? ' active' : ''}${props.alert && selected.size === 0 ? ' missing' : ''}`}
            aria-pressed={selected.has(m)}
            onClick={() => toggle(m)}
          >
            {selected.has(m) && <Icon name="check" size={16} />} {label}
          </button>
        ))}
      </div>
      <span className={props.alert && selected.size === 0 ? 'field-message' : 'field-hint'}>
        {props.alert && selected.size === 0 ? 'Wybierz formę płatności.' : 'Gotówkę i BLIK możesz zaznaczyć razem.'}
      </span>

      <span className="field-label">{split ? 'Razem' : 'Kwota pobrana'}</span>
      {props.vat ? (
        <div className="payf-pair">
          <label className="payf-field">
            <small>Netto</small>
            <span className="payf-box">
              {amountInput('net', 'Kwota netto')}
              <span>zł</span>
            </span>
          </label>
          <span className="payf-plus">+{VAT_RATE}%</span>
          <label className="payf-field">
            <small>Brutto, klient płaci</small>
            <span className="payf-box payf-main">
              {amountInput('gross', 'Kwota brutto')}
              <span>zł</span>
            </span>
          </label>
        </div>
      ) : (
        <span className="payf-box payf-main">
          {amountInput('gross', 'Kwota pobrana')}
          <span>zł</span>
        </span>
      )}
      {amountError && <span className="field-message">{amountError}</span>}
      {chips.length > 0 && (
        <div className="chips amount-chips" role="group" aria-label="Ustalona cena">
          {chips.map((n) => {
            const g = props.vat ? toGross(n) : n;
            return (
              <button key={n} type="button" className={cur.amount === g ? 'chip active' : 'chip'} onClick={() => setTotal(g, 'chip')}>
                {props.vat ? `${formatPln(n)} netto · ${formatPln(g)}` : formatPln(n)}
              </button>
            );
          })}
        </div>
      )}

      {split && (
        <div className="payf-split">
          <label className="payf-field payf-cash">
            <small>Gotówka{last === 'blik' && t.cash ? ' (reszta)' : ''}</small>
            <span className="payf-box">
              <input inputMode="decimal" autoComplete="off" aria-label="Gotówka" value={t.cash} placeholder="0" onChange={(e) => onPart('cash', e.target.value)} />
              <span>zł</span>
            </span>
          </label>
          <label className="payf-field payf-blik">
            <small>BLIK{last === 'cash' && t.blik ? ' (reszta)' : ''}</small>
            <span className="payf-box">
              <input inputMode="decimal" autoComplete="off" aria-label="BLIK" value={t.blik} placeholder="0" onChange={(e) => onPart('blik', e.target.value)} />
              <span>zł</span>
            </span>
          </label>
        </div>
      )}
      {split && over && <span className="field-message">Gotówka albo BLIK jest większa niż cała kwota. Popraw kwotę razem albo części.</span>}
      {split && !over && !splitOk && (props.alert || (t.cash && t.blik)) && (
        <span className="field-message">Wpisz, ile gotówką i ile BLIK-iem (razem tyle, ile kwota).</span>
      )}
      {cur.amount !== null && (
        <span className="field-hint payf-line">
          {[
            props.vat && `Netto ${formatPln(toNet(cur.amount))}, VAT ${formatPln(cur.amount - toNet(cur.amount))}`,
            split && splitOk && cash !== null && blik !== null && `do raportu: ${formatPln(cash)} gotówka, ${formatPln(blik)} BLIK`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      )}
    </div>
  );
}
