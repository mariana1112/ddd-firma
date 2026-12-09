import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { visitLabel } from '../data/codes';
import { driveMinutes, locatePlace } from '../data/geo';
import { mainPhone } from '../data/order-search';
import { clockInWarsaw, pestName, telUrl } from '../data/texts';
import type { Order, Visit } from '../data/types';
import { getWorkday, parseAddress } from '../data/workday';
import { nowWarsaw } from '../lib/dates';
import { Icon } from '../ui/icons';
import { untilText } from './agenda-row';
import { NavigateSheet } from './common';

type Item = { visit: Visit; order: Order };

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const street = (o: Order) => [o.street, o.houseNo].filter(Boolean).join(' ') + (o.building === 'blok' && o.flatNo.trim() ? `/${o.flatNo.trim()}` : '');

/**
 * Pulpit: na jakim zabiegu teraz jestem (rozpoczęty) i jaki jest następny: za ile, ile dojazdu i o której wyjechać
 * (z poprzedniego zabiegu albo z miejsca startu dnia). Dojazd liczy się z położenia ulic, bez internetu go nie ma.
 */
export function NowNext(props: { today: Item[]; nextId: string | null }) {
  const now = props.today.find(({ visit }) => visit.status === 'w_trakcie') ?? null;
  const next = props.today.find(({ visit }) => visit.id === props.nextId) ?? null;
  const [navOpen, setNavOpen] = useState(false);
  const [drive, setDrive] = useState<number | null>(null);
  const clock = nowWarsaw();
  const nowMin = toMin(clock.slice(11, 16));

  // Skąd się jedzie na następny: z zabiegu w trakcie, z ostatniego zabiegu dnia przed nim albo ze startu dnia.
  const from =
    now?.order ??
    [...props.today]
      .filter(({ visit }) => next && visit.id !== next.visit.id && visit.start! < next.visit.start! && visit.status !== 'zaplanowany')
      .sort((a, b) => b.visit.start!.localeCompare(a.visit.start!))[0]?.order ??
    null;
  const nextId = next?.visit.id ?? null;
  const fromId = from?.id ?? null;
  useEffect(() => {
    let cancelled = false;
    setDrive(null);
    if (!next) return;
    void (async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const target = await locatePlace(next.order);
      let origin = from ? await locatePlace(from) : null;
      if (!from) {
        const day = await getWorkday();
        if (day.start.trim()) origin = await locatePlace(parseAddress(day.start));
      }
      if (!cancelled && target && origin) setDrive(driveMinutes(origin, target));
    })();
    return () => {
      cancelled = true;
    };
    // Liczy od nowa, gdy zmieni się następny zabieg albo miejsce, z którego się jedzie.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextId, fromId]);

  if (!now && !next) return null;
  const nextStart = next ? next.visit.start!.slice(11, 16) : '';
  const leaveAt = next && drive !== null ? toMhhmm(toMin(nextStart) - drive) : null;
  const late = next && drive !== null && toMin(nextStart) - drive < nowMin;

  return (
    <div className="now-next">
      {now && (
        <div className="now-card">
          <span className="now-label">
            Teraz · od {now.visit.startedAt ? clockInWarsaw(now.visit.startedAt) : now.visit.start!.slice(11, 16)}
            {now.visit.startedAt ? `, trwa ${Math.max(0, Math.round((Date.now() - Date.parse(now.visit.startedAt)) / 60000))} min` : ''}
          </span>
          <Link to={`/zabieg/${now.visit.id}`} className="now-title">
            <b>{visitLabel(now.order, now.visit)}</b> · {street(now.order) || now.order.city}
          </Link>
          <span className="now-sub">
            {[now.order.city, pestName(now.order).toLowerCase(), now.visit.start ? `do ${toHhmm(toMin(now.visit.start.slice(11, 16)) + (now.visit.durationMin || 60))}` : ''].filter(Boolean).join(' · ')}
          </span>
          <div className="now-actions">
            <Link to={`/zabieg/${now.visit.id}`} className="btn btn-sm btn-primary">
              <Icon name="play" size={16} /> Dokończ
            </Link>
            {mainPhone(now.order) && (
              <a className="btn btn-sm" href={telUrl(mainPhone(now.order))}>
                <Icon name="phone" size={16} /> {mainPhone(now.order)}
              </a>
            )}
          </div>
        </div>
      )}
      {next && (
        <div className="next-card">
          <span className="next-label">
            Następne · {nextStart}, {untilText(nextStart, nowMin)}
          </span>
          <Link to={`/zabieg/${next.visit.id}`} className="now-title">
            <b>{visitLabel(next.order, next.visit)}</b> · {street(next.order) || next.order.city}
          </Link>
          <span className="now-sub">
            {[next.order.city, pestName(next.order).toLowerCase(), drive !== null ? `dojazd ok. ${drive} min` : ''].filter(Boolean).join(' · ')}
            {leaveAt && (late ? <strong className="next-late"> · wyjedź teraz, możesz się spóźnić</strong> : <strong> · wyjedź o {leaveAt}</strong>)}
          </span>
          <div className="now-actions">
            <button type="button" className={now ? 'btn btn-sm' : 'btn btn-sm btn-primary'} onClick={() => setNavOpen(true)}>
              <Icon name="nav" size={16} /> Nawiguj
            </button>
            {mainPhone(next.order) && (
              <a className="btn btn-sm" href={telUrl(mainPhone(next.order))}>
                <Icon name="phone" size={16} /> {mainPhone(next.order)}
              </a>
            )}
          </div>
          <NavigateSheet order={next.order} open={navOpen} onClose={() => setNavOpen(false)} />
        </div>
      )}
    </div>
  );
}

const toMhhmm = (min: number) => toHhmm(Math.max(0, min));
