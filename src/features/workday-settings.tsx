import { useEffect, useState } from 'react';
import { getWorkday, saveWorkday, type Workday } from '../data/workday';
import { useFeedback } from '../ui/feedback';
import { Icon } from '../ui/icons';
import { Field } from '../ui/kit';

/**
 * Ustawienia „Mój dzień pracy”: adres i godzina startu, koniec w tym samym miejscu albo w innym. Propozycje terminów
 * liczą z tego dojazd do pierwszego zabiegu i powrót po ostatnim.
 */
export function WorkdaySection() {
  const { run, toast } = useFeedback();
  const [w, setW] = useState<Workday | null>(null);
  useEffect(() => {
    void getWorkday().then(setW);
  }, []);
  if (!w) return null;
  const set = (patch: Partial<Workday>) => setW({ ...w, ...patch });
  const badTime = (t: string) => !/^\d{2}:\d{2}$/.test(t);
  const order = !badTime(w.startTime) && !badTime(w.endTime) && w.endTime <= w.startTime;
  return (
    <details className="settings-section">
      <summary>
        <strong>Mój dzień pracy</strong>
        <span>{w.start.trim() ? `Start: ${w.start.trim()}, ${w.startTime}–${w.endTime}` : 'Skąd i o której zaczynasz i kończysz dzień'}</span>
      </summary>
      <fieldset>
        <div className="form-row workday-row">
          <Field label="Zaczynam dzień z (adres)">
            <input value={w.start} placeholder="Np. Kartuska 120, Gdańsk" autoComplete="off" onChange={(e) => set({ start: e.target.value })} />
          </Field>
          <Field label="Od" error={badTime(w.startTime) ? 'Np. 07:30' : undefined}>
            <input type="time" value={w.startTime} onChange={(e) => set({ startTime: e.target.value })} />
          </Field>
        </div>
        <label className="check">
          <input type="checkbox" checked={w.endSame} onChange={(e) => set({ endSame: e.target.checked })} />
          Kończę w tym samym miejscu
        </label>
        <div className="form-row workday-row">
          {w.endSame ? (
            <Field label="Kończę dzień">
              <input value={w.start.trim() ? `jak start (${w.start.trim()})` : 'jak start'} disabled />
            </Field>
          ) : (
            <Field label="Kończę dzień w (adres)">
              <input value={w.end} placeholder="Np. Morska 5, Gdynia" autoComplete="off" onChange={(e) => set({ end: e.target.value })} />
            </Field>
          )}
          <Field label="Do" error={badTime(w.endTime) ? 'Np. 18:00' : order ? 'Później niż start' : undefined}>
            <input type="time" value={w.endTime} onChange={(e) => set({ endTime: e.target.value })} />
          </Field>
        </div>
        <p className="field-hint">
          Adres zostaje tylko na tym telefonie i służy do liczenia dojazdów: pierwszy zabieg nie wcześniej niż start i dojazd z tego miejsca, ostatni tak, żeby zdążyć wrócić. Do map idzie sama ulica bez numeru i miejscowość.
        </p>
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={badTime(w.startTime) || badTime(w.endTime) || order}
          onClick={() =>
            void run(async () => {
              await saveWorkday({ ...w, start: w.start.trim(), end: w.end.trim() });
              toast('Zapisano dzień pracy');
            })
          }
        >
          <Icon name="check" /> Zapisz dzień pracy
        </button>
      </fieldset>
    </details>
  );
}
