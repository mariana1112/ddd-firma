import { useState } from 'react';
import { cashMonth, confirmHandover, monthName, nextMonth, recordHandover, removeHandover, type CashMonth } from '../data/cash';
import { formatPln } from '../data/reports';
import type { Expense, Order, Payment, Trip, Visit } from '../data/types';
import { formatDate, monthOf, todayWarsaw } from '../lib/dates';
import { moneyToInput, parseMoney } from '../lib/money';
import { useFeedback } from '../ui/feedback';
import { Icon } from '../ui/icons';
import { useOnce } from '../ui/once';
import { Collapsible, Field, Sheet } from '../ui/kit';

type ReportData = { visits: Visit[]; orders: Order[]; expenses: Expense[]; trips: Trip[]; allVisits?: Visit[]; bonusTo?: string | null };

/** Tekst rozliczenia gotówki do raportu miesięcznego (do skopiowania i wysłania). */
export function cashText(c: CashMonth): string {
  const lines = ['Rozliczenie gotówki:'];
  if (c.carryIn) lines.push(`Z poprzedniego miesiąca (nieodebrane): ${formatPln(c.carryIn)}`);
  lines.push(`Gotówka z tego miesiąca: ${formatPln(c.earned)}`);
  for (const p of c.handovers) {
    lines.push(`Odbiór ${formatDate(p.date)}: ${formatPln(p.amount)}${p.receivedBy ? `, odebrał ${p.receivedBy}` : ''} (${p.confirmedAt ? 'potwierdzone' : 'czeka na potwierdzenie'})`);
  }
  lines.push(`Zostaje do odebrania: ${formatPln(c.remaining)}${c.remaining > 0 ? ` (przechodzi na ${monthName(nextMonth(c.month))})` : ''}`);
  return lines.join('\n');
}

/**
 * Rozliczenie gotówki w raporcie miesięcznym technika: gotówka z poprzedniego miesiąca, gotówka z tego miesiąca, każdy
 * odbiór (zapisuje technik, potwierdza szef) i reszta do odebrania, która przechodzi na następny miesiąc.
 */
export function CashSettlement(props: {
  month: string;
  data: ReportData;
  handovers: Payment[];
  /** Szef (admin, księgowa): potwierdza odbiory; zapisany przez niego odbiór jest od razu potwierdzony. */
  boss: boolean;
  /** Technik, którego gotówki dotyczy (raport szefa z listy techników: inny niż zalogowany). */
  owner: { id: string | null; name: string };
}) {
  const { run, toast, confirm } = useFeedback();
  const { once, pending } = useOnce();
  const c = cashMonth(props.month, props.data, props.handovers);
  const [adding, setAdding] = useState<null | { amount: string; note: string }>(null);
  const [date, setDate] = useState(todayWarsaw());
  const [receivedBy, setReceivedBy] = useState('');
  const current = props.month === monthOf(todayWarsaw());
  const open = (amount: number, note = '') => {
    setDate(current ? todayWarsaw() : `${props.month}-${new Date(Date.UTC(Number(props.month.slice(0, 4)), Number(props.month.slice(5, 7)), 0)).getUTCDate()}`);
    setAdding({ amount: amount > 0 ? moneyToInput(amount).replace(/,00$/, '') : '', note });
  };
  const amountValue = adding ? parseMoney(adding.amount) : null;
  const save = () =>
    run(async () => {
      if (!adding || !amountValue) return;
      await recordHandover({ date, amount: amountValue, receivedBy, note: adding.note, owner: props.owner, confirm: props.boss });
      setAdding(null);
      toast(props.boss ? `Zapisano odbiór ${formatPln(amountValue)}` : `Zapisano odbiór ${formatPln(amountValue)}. Czeka na potwierdzenie szefa.`);
    });

  // Zwinięte: w nagłówku tylko reszta do odebrania i odbiory czekające na potwierdzenie.
  const summary = [
    c.remaining > 0 ? `do odebrania ${formatPln(c.remaining)}` : 'wszystko odebrane',
    c.unconfirmed > 0 ? `${c.unconfirmed} do potwierdzenia` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Collapsible title="Rozliczenie gotówki" summary={summary}>
      <div className="cash-rows">
        {c.carryIn !== 0 && (
          <div className="cash-row">
            <span>
              <strong>Z poprzedniego miesiąca</strong>
              <small>{c.carryIn > 0 ? 'nieodebrana gotówka, do odebrania' : 'odebrano więcej niż było'}</small>
            </span>
            <span className="cash-amount">{formatPln(c.carryIn)}</span>
            {c.carryIn > 0 && (
              <button type="button" className="btn btn-sm" onClick={() => open(c.carryIn, 'z poprzedniego miesiąca')}>
                Odebrane
              </button>
            )}
          </div>
        )}
        <div className="cash-row">
          <span>
            <strong>Gotówka z tego miesiąca</strong>
            <small>gotówka z zabiegów minus koszty i premia</small>
          </span>
          <span className="cash-amount">{formatPln(c.earned)}</span>
        </div>
        {c.handovers.map((p) => (
          <div key={p.id} className={p.confirmedAt ? 'cash-row cash-row-done' : 'cash-row cash-row-todo'}>
            <label className="check cash-check">
              <input
                type="checkbox"
                checked={Boolean(p.confirmedAt)}
                disabled={!props.boss}
                aria-label={props.boss ? 'Potwierdzam odbiór' : 'Potwierdza szef'}
                onChange={(e) => void run(() => confirmHandover(p.id, e.target.checked))}
              />
              <span>
                <strong>
                  Odbiór {formatDate(p.date)}
                  {p.receivedBy ? `, ${p.receivedBy}` : ''}
                </strong>
                <small>
                  {p.confirmedAt ? `potwierdzone${p.confirmedBy ? ` (${p.confirmedBy})` : ''}` : props.boss ? 'zaznacz, gdy masz gotówkę' : 'czeka na potwierdzenie szefa'}
                  {p.note ? ` · ${p.note}` : ''}
                </small>
              </span>
            </label>
            <span className="cash-amount">{formatPln(p.amount)}</span>
            {!p.confirmedAt && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Usuń odbiór"
                onClick={async () => {
                  const ok = await confirm({ title: 'Usunąć ten odbiór?', message: `${formatDate(p.date)}, ${formatPln(p.amount)}.`, confirmLabel: 'Usuń', danger: true });
                  if (ok) await run(() => removeHandover(p.id));
                }}
              >
                <Icon name="trash" size={18} />
              </button>
            )}
          </div>
        ))}
        <div className={c.remaining > 0 ? 'cash-row cash-row-remaining' : 'cash-row'}>
          <span>
            <strong>Zostaje do odebrania</strong>
            <small>{c.remaining > 0 ? `przechodzi na ${monthName(nextMonth(props.month))}` : 'wszystko odebrane'}</small>
          </span>
          <span className="cash-amount">{formatPln(c.remaining)}</span>
          {c.remaining > 0 && (
            <button type="button" className="btn btn-sm" onClick={() => open(c.remaining, 'reszta z miesiąca')}>
              Odebrane
            </button>
          )}
        </div>
        {c.unconfirmed > 0 && !props.boss && <p className="field-hint">Odbiory czekające na potwierdzenie szef zaznacza w raporcie technika.</p>}
      </div>
      <button type="button" className="btn btn-block" onClick={() => open(c.remaining)}>
        <Icon name="wallet" /> Zapisz odbiór gotówki
      </button>
      <Sheet open={Boolean(adding)} title="Odbiór gotówki" onClose={() => setAdding(null)}>
        {adding && (
          <div className="form">
            <Field label="Kwota (zł)">
              <input inputMode="decimal" value={adding.amount} placeholder="Np. 3200" onChange={(e) => setAdding({ ...adding, amount: e.target.value })} />
            </Field>
            <Field label="Dzień odbioru">
              <input type="date" value={date} max={todayWarsaw()} onChange={(e) => setDate(e.target.value || todayWarsaw())} />
            </Field>
            <Field label="Kto odebrał">
              <input value={receivedBy} placeholder="Np. Piotrek" onChange={(e) => setReceivedBy(e.target.value)} />
            </Field>
            <Field label="Uwagi (opcjonalnie)">
              <input value={adding.note} onChange={(e) => setAdding({ ...adding, note: e.target.value })} />
            </Field>
            <button type="button" className="btn btn-primary btn-block" disabled={!amountValue || amountValue <= 0 || pending} onClick={() => void once(save)}>
              <Icon name="check" /> Zapisz odbiór
            </button>
            {!props.boss && <p className="field-hint">Szef zobaczy odbiór w Twoim raporcie i zaznaczy, że dostał gotówkę.</p>}
          </div>
        )}
      </Sheet>
    </Collapsible>
  );
}
