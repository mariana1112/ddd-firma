import type { ReactNode } from 'react';
import { telUrl } from '../data/texts';
import type { VisitStatus } from '../data/types';
import { Icon } from '../ui/icons';

/** „za 25 min”, „za 2 h 10 min”, „teraz” dla godziny „HH:MM” dzisiaj względem teraz (minuty od północy). */
export function untilText(startHhmm: string, nowMin: number): string {
  const diff = Number(startHhmm.slice(0, 2)) * 60 + Number(startHhmm.slice(3, 5)) - nowMin;
  if (diff <= 0) return 'teraz';
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  return `za ${h ? `${h} h` : ''}${h && m ? ' ' : ''}${m || !h ? `${m} min` : ''}`;
}

/** Kolor statusu zabiegu jak w kalendarzu: umówiony niebieski, w trakcie żółty, wykonany zielony, reklamacja fioletowa. */
export function statusColor(visit: { status: VisitStatus; complaintOf?: string | null }): string {
  if (visit.complaintOf && visit.status !== 'wykonany') return 'var(--complaint)';
  return { zaplanowany: 'var(--planned)', w_trakcie: 'var(--warn)', wykonany: 'var(--ok)', odwolany: 'var(--muted)' }[visit.status];
}

export const durationText = (min: number) => (min >= 60 ? `${String(min / 60).replace('.', ',')} h` : `${min} min`);

/**
 * Zabieg w liście dnia (kalendarz, Pulpit): godzina i czas trwania, kolor statusu, numer i ulica, znaczek stanu
 * (wykonany, teraz, następny), pod spodem miejscowość i szkodnik oraz numer telefonu do dotknięcia.
 */
export function AgendaVisitRow(props: {
  time: string;
  durationMin: number;
  /** „2/5”: który to zabieg dnia. */
  pos?: string;
  color: string;
  number: string;
  street: string;
  sub: ReactNode;
  phone: string;
  status: VisitStatus;
  next?: boolean;
  /** Przy następnym dzisiaj: „za 2 h 10 min”. */
  until?: string | null;
  /** Dodatkowe znaczki (reklamacja, pink, pilne, księgowa). */
  tags?: ReactNode;
  notes?: ReactNode;
  onOpen: () => void;
}) {
  const done = props.status === 'wykonany';
  const now = props.status === 'w_trakcie';
  const cls = ['agenda-row', props.next ? 'agenda-next' : '', now ? 'agenda-now' : ''].filter(Boolean).join(' ');
  return (
    <div className={`agenda-item${done ? ' agenda-done' : ''}${props.phone ? ' agenda-has-phone' : ''}`}>
      <button type="button" className={cls} onClick={props.onOpen}>
        <span className="agenda-time">
          {props.pos && <span className="day-pos">{props.pos}</span>}
          {props.time}
          <small>{durationText(props.durationMin)}</small>
        </span>
        <span className="agenda-bar" style={{ background: props.color }} />
        <span className="agenda-text">
          <span className="agenda-line">
            <span className="agenda-title">
              <b>{props.number}</b> · {props.street || 'brak adresu'}
            </span>
            {done && <span className="agenda-state agenda-state-done">✓ Wykonany</span>}
            {now && <span className="agenda-state agenda-state-now">Teraz</span>}
            {props.next && !now && <span className="next-badge">Następny</span>}
          </span>
          {props.tags && <span className="agenda-tags">{props.tags}</span>}
          {props.notes}
          <small>
            {props.until && <strong className="agenda-until">{props.until} · </strong>}
            {props.sub}
          </small>
        </span>
      </button>
      {props.phone && (
        <a className="agenda-phone" href={telUrl(props.phone)} aria-label={`Zadzwoń: ${props.phone}`}>
          <Icon name="phone" size={14} /> {props.phone}
        </a>
      )}
    </div>
  );
}
