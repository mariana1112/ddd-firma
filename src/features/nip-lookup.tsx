import { useState } from 'react';
import { ceidgSearchUrl, lookupNip, NipLookupError, type NipCompany } from '../data/nip-lookup';
import { isValidNip } from '../lib/validators';
import { Icon } from '../ui/icons';

/**
 * „Szukaj firmy po NIP”: biała lista VAT. Znaleziona firma uzupełnia nazwę i adres do faktury (onFill); pokazuje też
 * status VAT, żeby od razu było widać firmę, która nie jest czynnym podatnikiem VAT.
 */
export function NipLookup(props: { nip: string; onFill?: (company: NipCompany) => void; label?: string }) {
  const [busy, setBusy] = useState(false);
  // Po przejściu do wyszukiwarki firm: krótka podpowiedź, jak wkleić dane.
  const [opened, setOpened] = useState(false);
  const [result, setResult] = useState<{ nip: string; company: NipCompany | null } | { nip: string; error: string } | null>(null);
  const digits = props.nip.replace(/\D/g, '');
  const valid = isValidNip(digits);
  // Wynik dotyczy NIP-u, dla którego szukano: po zmianie NIP-u znika.
  const shown = result && result.nip === digits ? result : null;

  const search = async () => {
    setBusy(true);
    try {
      const company = await lookupNip(digits);
      setResult({ nip: digits, company });
      if (company) props.onFill?.(company);
    } catch (error) {
      setResult({ nip: digits, error: error instanceof NipLookupError ? error.message : 'Nie udało się sprawdzić NIP. Spróbuj ponownie.' });
    }
    setBusy(false);
  };

  return (
    <div className="nip-lookup">
      <div className="nip-lookup-actions">
        <button type="button" className="btn btn-sm" disabled={!valid || busy} onClick={() => void search()}>
          <Icon name="search" /> {busy ? 'Szukam…' : (props.label ?? 'Szukaj firmy po NIP')}
        </button>
        {/* Zapas: wyszukiwarka firm (CEIDG i KRS) z pełną nazwą firmy, np. przy jednoosobowej działalności. */}
        <a className="btn btn-sm" href={ceidgSearchUrl(valid ? digits : '')} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)}>
          <Icon name="share" /> CEIDG
        </a>
      </div>
      {opened && <span className="field-hint">Skopiuj pełną nazwę i adres z wyszukiwarki firm, wróć i użyj „Wklej” przy polach.</span>}
      {!valid && digits.length > 0 && <span className="field-hint">Wpisz poprawny NIP, żeby wyszukać firmę.</span>}
      {shown && 'error' in shown && <p className="field-message">{shown.error}</p>}
      {shown && 'company' in shown && !shown.company && (
        <p className="notice notice-warn">
          <Icon name="alert" />
          <span>Tego NIP-u nie ma w wykazie podatników VAT (biała lista). Sprawdź NIP z klientem.</span>
        </p>
      )}
      {shown && 'company' in shown && shown.company && (
        <div className={shown.company.active ? 'notice notice-info nip-found' : 'notice notice-warn nip-found'}>
          <Icon name={shown.company.active ? 'check' : 'alert'} />
          <span>
            <strong>{shown.company.name}</strong>
            {shown.company.address && <span className="nip-found-line">{shown.company.address}</span>}
            <span className="nip-found-line">
              {shown.company.active ? 'Czynny podatnik VAT' : `Status VAT: ${shown.company.statusVat || 'nieznany'}. Zapytaj klienta, czy faktura VAT jest na pewno potrzebna.`}
              {props.onFill ? ' · nazwa i adres uzupełnione' : ''}
            </span>
          </span>
        </div>
      )}
    </div>
  );
}
