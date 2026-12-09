# Pogromcy Insektów: instrukcja dla Claude

Ten plik czyta każda nowa sesja Claude Code. Opisuje projekt, sposób pracy i zasady ustalone z właścicielem.
Szczegóły działania aplikacji: [README.md](README.md) i [docs/ARCHITEKTURA.md](docs/ARCHITEKTURA.md).
Co i dlaczego zostało zrobione: [docs/HISTORIA.md](docs/HISTORIA.md).

## Kim jest użytkownik i jak z nim rozmawiać

- Maurycy, admin firmy DDD „Pogromcy Insektów” (dezynsekcja, deratyzacja). Nie jest programistą.
- **Zawsze odpowiadaj po polsku**, prostym językiem, bez żargonu. Pisze szybko, z literówkami: odczytuj intencję.
- **Przed zmianą wyglądu albo nowym ekranem pokaż podgląd lub prototyp** i poczekaj na „Tak, wprowadź”.
  Użytkownik wielokrotnie o to prosił („przed wprowadzeniem daj mi podgląd”).
- Gdy coś jest zaprojektowane słabo, sam proponuj lepsze rozwiązanie („Lepiej to wymyśl”).
- Po skończonej zmianie: testy, commit, push na `main` (publikacja), krótko po polsku co się zmieniło.

## Zasady bezpieczeństwa (ustalone, obowiązują zawsze)

- Nie wpisuj haseł, kluczy ani danych płatniczych. Nie zakładaj kont bez zgody. Nie akceptuj regulaminów bez wyraźnego „tak”.
- **Nigdy nie podawaj w czacie klucza `service_role`, `secret` ani hasła do bazy.** Klucz Google i klucze API też nie trafiają do czatu.
- Klucze do usług serwera (np. GUS/CEIDG) użytkownik wpisuje sam w Supabase → Edge Functions → Secrets.
- Dane klientów nie mogą być publiczne. Synchronizacja jest szyfrowana end-to-end, RLS na serwerze dzieli dane po regionach.
- **Zmiany w produkcyjnej bazie, migracje i wdrożenia funkcji serwera tylko po wyraźnej zgodzie.**
- Nie wylogowuj sesji użytkownika w przeglądarce.
- Wyszukiwarka NIP wysyła na zewnątrz tylko NIP.

## Technologia

- React 19 + TypeScript + Vite, PWA (HashRouter), dane lokalnie w IndexedDB (Dexie), testy Vitest, FullCalendar, pdfmake.
- Supabase: synchronizacja z szyfrowaniem E2E (jeden klucz danych firmy), RLS po regionach (oddziałach), `record_grants`.
  Migracje w `supabase/migrations`, testy SQL w `supabase/tests`, funkcje serwera `konta` i `mapy` w `supabase/functions`.
- Adres serwera i klucz publiczny: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
  Lokalnie w `.env.local` (nie commitować), na GitHubie w Settings → Variables repozytorium. Workflow sprawdza je przed budową.
- Publikacja: push na `main` → GitHub Actions (testy → build → GitHub Pages).
- Podpowiedzi adresów Google (Places API) są wyłączone od 9.12.2026, w kodzie (`PLACES_ENABLED` w `src/data/places.ts`) i w Google Cloud, żeby nie było kosztów. Nie włączaj ich bez prośby użytkownika.

## Polecenia

```
npx tsc --noEmit -p .     # typy
npx vitest run            # testy (ok. 300)
npm run build             # budowa
```

Podgląd: `.claude/launch.json` ma serwer `ddd-firma-test` (port 5174, tryb `sandbox`, bez połączenia z serwerem firmy).
Testuj w nim na widoku telefonu (preset mobile). W trybie dev można zmieniać dane testowe przez
`await import('/src/data/repo.ts')` w konsoli.

Obserwowanie publikacji: `"/c/Program Files/GitHub CLI/gh.exe" run watch`.

## Sposób pracy i pułapki

- Commit po polsku, opisowy (co użytkownik zobaczy w aplikacji), na końcu
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Skrypty w heredoc/template literal gubią ukośniki wsteczne (`/\D/g` → `/D/g`). Do kodu z regexami używaj narzędzia Edit.
- Nie uruchamiaj prettiera na całych plikach: projekt nie ma jego konfiguracji i przeformatuje cały plik.
- Gdy zmiana jest celowa, a stary test oczekuje starego zachowania, popraw test i napisz to w commicie.
- Przed ryzykowną zmianą zrób znacznik git, żeby dało się wrócić (np. `przed-wyszukiwarka-nip`).

## Ważne decyzje domenowe

- Płatności: gotówka, BLIK, przelew. Gotówka i BLIK mogą być razem (`gotowka_blik` + `blikPart`), raporty dzielą kwotę.
  Pola netto ⇄ brutto są połączone (VAT 23%).
- Faktura imienna z VAT: wystawiamy paragon i fakturę. Paragon można wysłać e-mailem albo SMS-em.
- Zlecenie z fakturą VAT nie zapisze się bez poprawnego NIP-u (`assertNip`).
- Tytuł przelewu = adres lokalu z miejscowością.
- Protokoły i faktury robi centrala (księgowa) w zakładce „Dokumenty”. Raporty wszystkich techników widzi tylko admin i księgowa.
- Trasy: 30 km/h po drodze (×1,3 długości), min. 15 min, +10 min na parkowanie, przy adresie znanym tylko do miejscowości min. 25 min.
  Ustawienie „Mój dzień pracy” (adres i godzina startu i końca) wpływa na propozycje terminów.
- Kilometrówka według wzoru ewidencji VAT.

## Plan rozwoju

Plan wdrożenia dla całej firmy (ok. 23 osoby, callcenter, role, wiele regionów):
https://claude.ai/artifact/37d7t9YmF8z1cv1GPLAa8V. To był wstęp do rozmowy.
Niczego z niego nie wprowadzaj bez wyraźnej decyzji użytkownika.
