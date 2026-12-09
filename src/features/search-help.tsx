import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getUiSyncState } from '../data/settings';
import { syncInBackground } from '../data/sync/runner';
import { formatInstant } from '../lib/dates';
import { Icon } from '../ui/icons';

/**
 * Szukanie nic nie znalazło (np. numer klienta, którego zlecenie dodano na innym telefonie): aplikacja raz sama
 * pobiera zmiany z serwera, pokazuje, kiedy była ostatnia synchronizacja i czy był błąd, a technikowi mówi, że widzi
 * tylko swój region. Bez konta firmy (jedno urządzenie) zleceń z innych telefonów tu nie ma.
 */
export function SearchHelp(props: { query: string }) {
  const state = useLiveQuery(async () => (await getUiSyncState()) ?? null);
  const [checking, setChecking] = useState(false);
  const tried = useRef<string | null>(null);
  const online = typeof navigator === 'undefined' || navigator.onLine !== false;

  const pull = () => {
    setChecking(true);
    void syncInBackground()
      .catch(() => undefined)
      .finally(() => setChecking(false));
  };

  // Raz na zapytanie: pobranie zmian z serwera, bo zlecenie mogło dojść przed chwilą.
  useEffect(() => {
    if (!state || !online || tried.current === props.query) return;
    tried.current = props.query;
    pull();
  }, [state, online, props.query]);

  if (state === undefined) return null;
  return (
    <div className="search-help">
      <p>
        <strong>Nie ma zlecenia „{props.query.trim()}” na tym telefonie.</strong>
      </p>
      {!state ? (
        <p className="field-hint">Ten telefon nie jest połączony z kontem firmy, więc zleceń dodanych na innych telefonach tu nie ma.</p>
      ) : (
        <>
          <p className="field-hint">
            {checking
              ? 'Sprawdzam na serwerze, czy doszły nowe zlecenia…'
              : `Ostatnia synchronizacja: ${state.lastSyncAt ? formatInstant(state.lastSyncAt) : 'jeszcze nie było'}${online ? '' : ' (brak internetu)'}.`}
          </p>
          {state.lastError && (
            <Link to="/konto" className="notice notice-warn">
              <Icon name="alert" />
              <span>Synchronizacja zgłasza błąd: {state.lastError} Sprawdź w Koncie.</span>
            </Link>
          )}
          {state.role === 'technik' && (
            <p className="field-hint">Widzisz zlecenia swojego regionu{state.branchName ? ` (${state.branchName})` : ''}. Zlecenie z innego regionu znajdzie admin.</p>
          )}
          <p className="field-hint">
            Jeśli zlecenie dodano na innym telefonie, sprawdź na tamtym telefonie w Więcej, Konto, czy synchronizacja przeszła (z internetem i bez błędu).
          </p>
          <button type="button" className="btn btn-sm" disabled={checking || !online} onClick={pull}>
            <Icon name="refresh" size={16} /> {checking ? 'Pobieram…' : 'Pobierz teraz z serwera'}
          </button>
        </>
      )}
    </div>
  );
}
