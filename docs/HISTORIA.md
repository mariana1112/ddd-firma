# Historia aplikacji Pogromcy Insektów

Aplikację budowaliśmy z Claude od 6 listopada 2026. Poniżej krótkie podsumowanie etapów, a niżej pełna lista zmian z gita
(najstarsze na górze). Pełny opis każdej zmiany: `git log`.

## Etapy w skrócie

1. **Start (6–7.11):** lokalna PWA, synchronizacja z szyfrowaniem end-to-end, przebudowa pod Pogromców Insektów:
   zlecenia, zabiegi, wywiad, kilometrówka według wzoru VAT, oddziały.
2. **Konta i regiony (9–17.11):** konta zakładane przez admina z kodem, regiony, zawieszanie kont, zmiana klucza,
   odzyskiwanie admina, rola księgowej.
3. **Praca technika (listopad–grudzień):** kalendarz, pulpit, trasy i propozycje terminów, SMS-y do klientów,
   raporty dzienne i miesięczne, rozliczenie gotówki, czat, zdjęcia, karta klienta, duplikaty.
4. **Dokumenty i płatności (grudzień):** panel księgowej („Dokumenty”: faktury, protokoły PDF), gotówka + BLIK razem,
   faktura imienna z VAT (paragon + faktura), paragon e-mailem lub SMS-em, wymagany poprawny NIP,
   wyszukiwarka firmy po NIP (biała lista MF) i przycisk CEIDG, połączone pola netto/brutto.
5. **Grudzień, ostatnie:** nowy pulpit (Jadę, Teraz, Następne), lista w kalendarzu z kolorami i telefonem,
   poprawione czasy dojazdu, ustawienie „Mój dzień pracy”, szukanie po pełnym numerze telefonu.

## Znaczniki do cofnięcia

- `przed-wyszukiwarka-nip`: wersja sprzed wyszukiwarki NIP.
- `przed-druga-aplikacja`: wersja z dnia, w którym zaczęliśmy drugą aplikację (wersję dla całej firmy).

## Rzeczy odłożone

- Pełne dane firmy z CEIDG/GUS: wymagają klucza od GUS/CEIDG i funkcji serwera. Klucz wpisuje użytkownik w sekretach Supabase.
- Plan rozwoju na całą firmę: tylko wstęp, nic z niego nie jest wprowadzone.

## Wszystkie zmiany


### 2026-11-06
- Aplikacja DDD Firma: lokalna PWA do zarządzania firmą DDD
- Synchronizacja między urządzeniami z szyfrowaniem end-to-end

### 2026-11-07
- Przebudowa pod Pogromców Insektów: zlecenia, zabiegi, kilometrówka, oddziały
- Kilometrówka według wzoru ewidencji VAT i bezpieczne dołączanie do firmy
- Wywiad: jeden opis sytuacji i odpowiedzi tak/nie
- Wywiad: zapisy po kolei i wyraźne zaznaczenie Tak/Nie
- Zabieg bez „co zastałem i problemy”, kod pink z opisem „co i jak”
- Kalendarz: zwarty widok miesiąca na telefonie, kilometry w raporcie w dwóch kafelkach
- Kalendarz: widok miesiąca na telefonie z bloczkami jak w tygodniu
- Kalendarz: godzina i pełna ramka kodu pink w bloczkach miesiąca

### 2026-11-08
- Kalendarz: bloczki w widoku miesiąca także na komputerze, z szkodnikiem i miejscowością
- Kilometrówka: nazwa podatnika w ustawieniach, pusta kolumna kierowcy w ewidencji VAT
- Raporty według wzorów rozliczeń; koszty z własną nazwą
- Lista zleceń: dni z nagłówkami, kafelek daty i sortowanie po dacie
- Lista zleceń: krótsze etykiety sortowania
- Kody zleceń z prefiksem regionu i numery zabiegów I, II, III
- Kalendarz na telefonie: cztery cyfry kodu i numer zabiegu; odmiana w pytaniu o prefiks
- Kolejny zabieg: umówiony, do umówienia albo nieumówiony na zleceniu i liście
- Zakończenie zabiegu: widoczne zaznaczenie zaleceń, „Zapisz i wyjdź” zamiast wysyłki do centrali
- Podsumowanie wykonanego zabiegu, podgląd poprzedniego z edycją, podświetlenie pod kursorem
- Zabieg: pola nie przenoszą wartości między zabiegami; stan kolejnego zabiegu w podsumowaniu
- Kalendarz: podświetlenie bloczka i dnia pod kursorem
- Zlecenie: wyróżniony aktualny zabieg i umawianie kolejnego
- Aktualizacje w tle i wersja aplikacji; co pryskamy i cena przy każdym zabiegu; „Umów kolejny zabieg”
- Szybkie zlecenie na jednej stronie; puste pola tylko z pytaniem, zapis od razu z kreatora
- Panel admina: regiony z prefiksami, raporty firmy i ranking; stałe logowanie technika do regionu
- Telefon klienta w kalendarzu i na listach; szukanie po numerze w każdym zapisie i „Kto dzwoni?” na Pulpicie

### 2026-11-09
- Konto admina: zmiana loginu i hasła, odzyskiwanie linkiem z e-maila i pytaniami pomocniczymi
- Migracja odzyskiwania: RLS na tabeli odpowiedzi (tak jak na serwerze), wynik testu w dokumentacji
- Wymagana płatność z Pilnymi, archiwum odwołanych zleceń, wybór mapy do nawigacji i link do miejsca z Google Maps
- Zabieg II tylko po umówieniu; Pulpit: Do dokończenia i usuwanie przypomnień; przycisk wyszukiwania w Google Maps
- Logowanie przed użyciem, regiony: tworzenie z kodem, kilka regionów na konto, przełączanie i usuwanie
- Dokumentacja: regiony na serwerze i wynik testu
- Kolejny zabieg bez terminu: szary i mniejszy, „Nieumówiony” zamiast „Do umówienia”
- Konta od admina: login, hasło i kod regionu, drugi admin, własny e-mail przy pierwszym logowaniu, kod na nowe urządzenie
- Dokumentacja kont od admina, wynik testów serwera
- Telefon po trzy cyfry i kod pocztowy z myślnikiem; panel kont: przyjmowanie, zawieszanie, usuwanie
- Płatność: gotówka, BLIK i przelew w swoich kolorach, wybrana świeci pełnym kolorem
- Wizytówka: dane do przelewu, BLIK i mój numer do skopiowania; numer przy wybranej płatności
- Wizytówka: równy układ wierszy z „Kopiuj”, widoczny link w nagłówku
- Logowanie: „Nie pamiętam hasła” dla każdego konta, ekran nowego hasła wraca do aplikacji
- Logowanie: test połączenia z serwerem i dokładniejszy komunikat, gdy sieć blokuje serwer
- Publikacja: zatrzymanie, gdy adres serwera ma wartości przykładowe
- Admin: zmiana hasła szyfrowania (nowy klucz firmy i ponowne zaszyfrowanie danych)
- Raporty: wspólne nazwy w dniu, tygodniu i miesiącu (Gotówka, Blik, Przelew, Premia); zlecenie: tylko poprzednie i aktualny zabieg
- Logowanie i rejestracja: konto własnym e-mailem i hasłem z kodem weryfikacyjnym od admina
- Migracja kodów: poprawione ograniczniki funkcji dołączania
- Test SQL kodów weryfikacyjnych (cofany)
- Test SQL kodów: array_append
- Nawigacja: bez Waze i bez „Pokaż adres w Google Maps”
- README: nawigacja bez Waze
- Uprawnienia service_role dla funkcji konta (rejestracja z kodem, usuwanie kont)
- Zabieg: Kalendarz Google zamiast pliku dla iPhone'a, „Umów kolejny zabieg” przed rozpoczęciem
- Raporty: admin widzi zabiegi wszystkich techników regionu (przełącznik „Tylko moje”), w panelu cały zakres
- Panel admina: zapamiętanie hasła do panelu i hasła szyfrowania na telefonie, podgląd i kopiowanie
- Zakończenie zabiegu: bez pól „Co pryskamy” i widełek ceny (przechodzą z zabiegu, zmiana przy kolejnym)
- Panel admina: lista regionów, ekran jednego regionu ze wszystkim w jednym miejscu, powrót do wszystkich regionów
- Kody: bez pytania o hasło w zalogowanym panelu (hasło szyfrowania wpisane raz zostaje zapamiętane), pole bez autouzupełniania

### 2026-11-10
- Panel admina: nadawanie i odbieranie admina, podgląd technika (do zrobienia, wykonane, wynik tygodnia)
- Zlecenia: obowiązkowe dane, „Co robimy” z zaleceniami (ULV), poprawianie miejscowości, protokół, pilne na czerwono, filtry i fv23/fv/prot; Pulpit: pilne, dziś, jutro
- Księgowa (w toku): rola w typach i migracja serwera (jeszcze nieuruchomiona)
- Lista zleceń: każdy zabieg osobno (z opcją połączenia w zlecenia), odwołane tylko w archiwum, dodatkowe filtry zwinięte
- Uproszczenia: pola powiązane z nazwami, zwijany wywiad/zdjęcia/protokół, SMS z zaleceniami przyciskiem zamiast okna, kreator bez „Drugi zabieg” i bez „Szybkiego zlecenia”, niższe karty na liście
- Kreator: krok „Co robimy i szkodnik”, wyraźne obowiązkowe pole metody
- Metody: ULV i zamgławianie osobno (oba z obowiązkową uwagą o opuszczeniu lokalu i sprzątaniu)
- Konto księgowej: panel Księgowość (faktury, protokoły, zamykanie), poprawki raportów, kod w panelu admina, stan dokumentów u technika
- Test SQL roli księgowej (cofany)
- Kody dla księgowej: rola ksiegowosc w ograniczeniu tabeli kodów
- README: migracje konta księgowej
- Faktura: NIP i firma tylko przy VAT, imię przy imiennej, e-mail; zmiana w trakcie zabiegu wymaga danych. Pulpit: bez wykonanych, wyraźne nowe zlecenia na dziś. Kalendarz Google w formacie firmy. Zabieg bez zwijanych sekcji.
- Region pod powitaniem z szybkim przełączaniem, kody jako przyciski (technik, admin, księgowa), panel Księgowość dla admina, filtr regionu u księgowej
- SMS: menu z przypomnieniem, spóźnieniem, prośbą o wcześniejszy przyjazd i własną wiadomością; przypomnienia na jutro na Pulpicie
- Panel admina: podsumowanie firmy także jako PDF (suma, formy płatności, koszty, kilometry, ranking regionów)
- Przypomnienia na jutro: wysyłanie jednym dotknięciem z telefonu technika, lista także po ostatnim zabiegu dnia
- Zalecenia bez automatycznego zaznaczania (proponowane na górze), SMS z podsumowaniem i zaleceniami w menu SMS
- SMS po zabiegu w formacie firmy (prace z miejscami, zalecenia, uszczelnienie, obserwacja, podpis), pole „Czy trzeba uszczelnić?”, parowanie gorącą parą, zalecenia z wzoru firmy, blokada nierealnych kwot
- Okna (SMS, szczegóły, potwierdzenia): tło nie przewija się pod spodem, po zamknięciu strona wraca na swoje miejsce
- Ustawienia: edycja wszystkich treści SMS (przypomnienie, spóźnienie, przyjazd wcześniej, części podsumowania) z wstawkami i przywracaniem domyślnych

### 2026-11-11
- Księgowość: faktura osobno dla każdego zabiegu, zapis z podsumowaniem i powrotem do listy, zlecenie wraca przy nowym zabiegu bez faktury
- Zalecenia wysłane/niewysłane przy zabiegu, częstsze odświeżanie, usunięcie regionu: archiwum „Usunięty region” poza raportami, kilometrówka z jednym licznikiem
- Bez uwagi ULV/zamgławianie na ekranach; „Wyślij teraz” otwiera tylko SMS z zaleceniami
- Przypomnienie SMS bez doklejanej uwagi ULV/zamgławianie
- Bez pytań pomocniczych (reset hasła linkiem), ustawienia SMS i zaleceń osobne dla każdej osoby, panel admina bez „Ustawienia firmy”
- README: nazwa migracji bez pytań pomocniczych
- Dzwoneczek z powiadomieniami, czat (księgowość, cała firma, region), usuwanie zleceń tylko przez admina (technik prosi), Kalendarz Google po zapisaniu zlecenia
- Test SQL czatu i usuwania (cofany)
- Usunięte regiony znikają całkowicie: lista regionów jak na serwerze, admin usuwa folder „Usunięty region” z archiwum
- Archiwum w „Więcej”, czat jako ikona w nagłówku (poza powiadomieniami), pole wiadomości powiększane na cały ekran
- Czat: oznaczanie osób (@) z powiadomieniem, pole wiadomości rośnie z tekstem zamiast pełnego ekranu. Usunięte konto: wylogowanie i usunięcie danych firmy z telefonu, blokada aplikacji po utracie sesji
- Usprawnienia: zalecenia bez sprzeczności, telefon klienta na początku nowego zlecenia (stały klient uzupełnia dane i adres), panel admina bez ponownego hasła, filtry zleceń w siatce, bez ostrzeżenia o kopii przy koncie firmy, godziny zabiegu przez północ
- Dodawanie technika w ekranie regionu (kod na górze), w widoku firmy kody tylko dla admina i księgowej, błąd generowania kodu widoczny pod przyciskiem
- Jasne komunikaty błędów: generowanie kodu (brak klucza, nieaktualne hasło szyfrowania, wygasła sesja, usunięty region), zamiast ogólnego „Operacja się nie powiodła” przyczyna w komunikacie
- Panel admina: raport dzienny i raport PDF (dzień, tydzień, miesiąc) dla regionu i całej firmy
- Ekran regionu (osoby, szef, podsumowanie dnia/tygodnia/miesiąca), rozliczenie technika bez premii, ukryte opcje bez uprawnień, autozapis ustawień, wyjście z nowego zlecenia (dokończ potem / usuń), czat: lista rozmów i „przeczytane”, haptyka, pociągnij aby odświeżyć, kto umówił zabieg, prywatne km w ewidencji VAT jako służbowe
- Zlecenie bez faktury i protokołu: e-mail oraz imię lub nazwa firmy nieobowiązkowe; przy protokole wymagane; stały klient nie przenosi rodzaju faktury
- Telefon zawsze z +48 (także w Kalendarzu Google, SMS i dzwonieniu), blokada za długich numerów, po usunięciu zlecenia z archiwum powrót do archiwum
- Admin zmienia imię i nazwisko konta (panel admina, poprawka starych wpisów, telefon technika przejmuje nowe imię); migracja set_member_name
- Haptyka przy dotknięciu przycisków, opcji, wierszy zleceń i wyborze z listy
- Samo imię w SMS-ach, na wizytówce, w czacie, powitaniu i na kartach zabiegów; pełne imię i nazwisko w raportach i kilometrówce

### 2026-11-12
- Pole SMS zawija się w dół, dzwonienie bez dodatkowego pytania, Zamgławianie ULV jako jedna metoda i parowanie gorącą parą, bez faktury bez pola e-mail, godzina co 10 minut (także przeciąganie w kalendarzu), podpowiedzi tras w przejazdach, rozpoczęty zabieg bez „Inne uwagi” z umówieniem kolejnego, wyraźny adres w zleceniu i zabiegu
- Adres w zleceniu i zabiegu z opisanymi polami: Ulica, Miejscowość, Budynek, Mieszkanie, Klatka, Piętro, Jak dotrzeć
- Odwołanie zabiegu: pusty, nieumówiony zabieg nie trzyma zlecenia poza archiwum (także zlecenia odwołane wcześniej)
- Podsumowanie zlecenia do PDF, Księgowość: BLIK i przelewy do sprawdzenia („Wpłynęło”), przejazd służbowy bez godzin ze „Skąd” = ostatnie miejsce
- Test: kilometrówka „Dzień w trasie” (start dnia, trasa i cel z zabiegów, jeden licznik wieczorem, prywatny odcinek, luki w liczniku). Gałąź lokalna, bez publikacji.
- Wdrożenie kilometrówki „Dzień w trasie”: rano „Jadę”, wieczorem jeden licznik, trasa i cel z zabiegów, luki w liczniku na ekranie Kilometry
- Kopiowanie opisu zlecenia do schowka (karta zlecenia i zabieg): klient, telefon, adres, co robimy, opis, cena, faktura, zabiegi
- Adres jako poziomy prostokąt (ulica i miejscowość, rząd szczegółów, jak dotrzeć), edycja umówionego zabiegu w jednym oknie (termin, czas, zakres, cena, dane zlecenia)
- Nagłówek zlecenia i zabiegu: telefon z +48 zamiast imienia, PDF zlecenia ze wszystkimi danymi (szczegóły każdego zabiegu, wywiad) i „Kopiuj dane” na górze, „Opis sytuacji” → „Opis” z kopiowaniem
- Nowe zlecenie: „Jestem na miejscu: użyj mojej pozycji” (adres z GPS przez OpenStreetMap i dokładny punkt Google Maps do nawigacji)
- Nowe zlecenie: wklejony link albo adres z Google Maps sam uzupełnia ulicę, numer, lokal, kod i miejscowość (z tekstu, z linku albo ze współrzędnych)
- Skrócone linki Google Maps (maps.app.goo.gl) rozwijane przez funkcję serwera „mapy”: adres i dokładny punkt z samego linku
- Numeracja zleceń osobno dla każdego regionu, wyjście z rozpoczętego zabiegu (dokończ później / usuń wpisane), data wykonania zabiegu (raport z właściwego dnia), synchronizacja z zakładką i jednorazowym pełnym pobraniem, raport z kilometrami albo bez
- Raport technika: „Mój raport” albo „Cały region” z podziałem na techników po imieniu (ekran, tekst, PDF); panel admina: „Dodaj stare zlecenie” do raportów (telefon, dzień, kwota, płatność, który zabieg, kto wykonał)
- Nowe zlecenie: domyślnie dzisiejsza data, trasa dnia i wolne godziny z dojazdem, ostrzeżenie o kolizji, propozycje blisko innych zleceń także na dziś; adres w zleceniu bez „Nawiguj”

### 2026-11-14
- Zlecenie otwiera kartę zabiegu z opisem od szefa i wszystkimi danymi; metoda „Inna” z wpisaną nazwą; pakiety zaleceń dla metod (same się zaznaczają, edycja w Ustawieniach); płatność i faktura na dole zabiegu; bez ugryzień przy karaluchach; kopiowanie opisu i wszystkich danych po zakończeniu; drugi telefon i „do kogo” na pierwszym kroku; lista zleceń od dziś rosnąco; kalendarz: umówione na niebiesko, najwyżej 3 w dniu i „…+N” otwiera dzień; zmiana numeru zlecenia z ostrzeżeniem o duplikacie

### 2026-11-16
- Kilometrówka: start i koniec trasy w Gdańsku (do zmiany), puste „Dokąd” = jazda lokalna, trasa tylko po zleceniach dnia, „Jadę prywatnie” w trakcie dnia, karta zawsze na Pulpicie; kolejne zabiegi proponowane 8–12 dni po poprzednim; rozpoczęty zabieg jako osobny ekran krokowy z samym opisem; „Wklej” zamiast podpowiedzi przeglądarki; raporty dzienne i tygodniowe do odhaczenia (Pulpit i dzwoneczek); kreator: czytelny krok telefonu, dane do faktury/protokołu rozwijane przy wyborze (bez kroku „Klient”); kalendarz: miejsce, co i numer; „Powiel zlecenie” na inny termin; rzadsze opcje zabiegu pod „Więcej opcji”

### 2026-11-17
- Uproszczenie: na umówionym zabiegu „Rozpocznij” i „Edytuj” od razu pod kontaktem, wejście i kod pink nad nimi; karta zlecenia bez dublujących się przycisków (zakres i cena w informacjach, PDF, edycja danych i wszystkie zabiegi pod „Więcej opcji”); po zabiegu na wierzchu kopiowanie i kolejny zabieg; lista zleceń bez przełącznika widoku i sortowania (kolejność wynika z filtra), wiersz bez telefonu i powtórzonego numeru zabiegu; Ustawienia w zwijanych sekcjach; aktualizacje bez długiego opisu
- Tryb admina „po służbie”: w „Więcej” admin wyłącza i włącza funkcje admina na tym telefonie (panel admina, wszystkie regiony, prośby o usunięcie, ustawienia firmy), na Pulpicie przypomnienie z „Włącz”; rola konta, synchronizacja i szyfrowanie bez zmian. Usunięte raporty do odhaczenia (Pulpit i dzwoneczek)
- Krok „Telefon klienta”: zwykłe pola jak w pozostałych krokach (etykieta, „Wklej” przy etykiecie, „Do kogo?” jako osobne pole), także drugi telefon
- Kalendarz: duże strzałki po bokach tytułu, dotknięcie tytułu otwiera wybór dnia, przesunięcie palcem zmienia dzień/tydzień/miesiąc, „Dziś” wyróżnione tylko poza dzisiejszym okresem; kalendarz pamięta oglądany dzień po wejściu w zabieg i powrocie; w miesiącu dotknięcie dnia otwiera ten dzień zamiast nowego zlecenia
- Rozpoczęty zabieg: karta „Klient płaci od razu?” na każdym kroku (kwota z ustaloną ceną, gotówka/BLIK/przelew, protokół, faktura); „Zakończ teraz, opiszę później” zamyka zabieg z płatnością, a zabieg czeka w Pilnych jako „Do opisania” z przyciskiem „Dopisz teraz” (zapis „Gotowe, opisane” zdejmuje oznaczenie)
- Wywiad bez pytań o ugryzienia, środki na własną rękę i liczbę owadów (zostaje opis i „Czy widziano owady?”)
- Jedna edycja z karty zabiegu: „Edytuj” otwiera stronę z terminem, czasem i zakresem zabiegu oraz telefonem, adresem, opisem, ceną i fakturą (cena II/III zostaje przy zabiegu); „Więcej opcji” zaraz pod „Edytuj”; „Powiel zlecenie” otwiera formularz nowego zlecenia wypełniony danymi powielanego (pusty numer mieszkania, termin zaraz po zabiegu)
- Ustawienia: bez pola VAT, stawka zawsze 23% (także gdy wcześniej wpisano inną)
- Tryb admina tylko w Ustawieniach (zwijana sekcja na górze), bez pozycji w „Więcej” i bez przypomnienia na Pulpicie; po przełączeniu ustawienia wczytują się od nowa
- Panel księgowej: przy zleceniu sekcja „O zleceniu” (adres, szkodnik, metody, opis od przyjmującego, kto przyjął), przy każdym zabiegu opis sytuacji od technika i rozwijane „Szczegóły zabiegu”
- Kalendarz jak w Kalendarzu Google: tydzień z nagłówkiem dni (dziś w kółku) i bloczkami z numerem i ulicą, miesiąc z wyśrodkowanymi numerami dni, kolorowymi paskami (numer i ulica) i „+N”; Lista jako agenda tygodnia po dniach (godzina, czas, numer, ulica, miejscowość, szkodnik, metoda; wolne dni w jednej linii); tytuł tygodnia „9–15 listopada”
- Kalendarz: kod pink jako różowa ramka (tydzień i dzień z różowym narożnikiem, miesiąc z kropką, lista z plakietką i opisem); znaczniki „!” dla pilnych i niedokończonych oraz „K” dla problemu zgłoszonego przez księgową, w liście plakietki z powodem; legenda pod kalendarzem. Panel księgowej: pole „Problem do wyjaśnienia z technikiem”, widoczne na karcie zabiegu
- Kalendarz: po wejściu w dzień z miesiąca (dotknięcie dnia albo „+N”) przycisk „Wróć do miesiąca”, zapamiętany także po wejściu w zabieg i powrocie
- Tryb admina z powrotem w „Więcej” (na górze), już nie w Ustawieniach
- Przegląd aplikacji i poprawki: odwołanie kolejnego zabiegu nie przenosi do archiwum zlecenia z wykonanym zabiegiem; przy fakturze VAT podpowiedzi płatności w kwotach brutto; kwoty z groszami z dwoma miejscami (430,50 zł); „BLIK” wielkimi literami na karcie płatności; podsumowanie kreatora z opisem, nazwą innej metody i bez pustej linii klienta; powielenie pyta przed nadpisaniem rozpoczętego nowego zlecenia; osobny szkic edycji dla zabiegu; podpowiedzi kosztów się zawijają. Test przeglądowy: 10 przebiegów zlecenia na różnych ustawieniach
- Usprawnienia z przeglądu: kreator proponuje najbliższą pełną godzinę (wieczorem jutro 10:00); przy widełkach płatność od razu z górną kwotą; „Napisz do księgowej” przy zgłoszonym problemie (czat z początkiem wiadomości); w miesiącu czerwona kropka przy dniu z pilnym zabiegiem albo problemem; na Pulpicie osobna grupa „Do opisania”; w raporcie lista zabiegów bez płatności; przypomnienie, gdy dane długo czekają na wysłanie na serwer; szkice edycji z karty zabiegu widoczne na Pulpicie
- Kalendarz: wydarzenia jak w Kalendarzu Google (wolne, urlop, serwis auta, szkolenie, inne; cały dzień albo godziny, kilka dni, notatka; edycja i usuwanie do kosza). „+” i dotknięcie godziny pytają: nowe zlecenie czy wydarzenie. Wydarzenia w wierszu „cały dzień”, w siatce, w miesiącu i w liście; wydarzenia innych osób z regionu z imieniem. Zapis w dawnej tabeli services (oznaczenie kind: wydarzenie): szyfrowana synchronizacja i kopia bez zmian na serwerze. Wykonany zabieg w kalendarzu w dniu wykonania
- Wolne i urlop blokują terminy: przy nowym zleceniu dzień z moim wolnym/urlopem nie ma wolnych godzin (z ostrzeżeniem), propozycje blisko innych zleceń i terminy kolejnego zabiegu (8–12 dni) pomijają te dni; moje wydarzenia z godzinami (np. serwis auta) zajmują te godziny w planie dnia; wydarzenia innych osób nie blokują
- Mniejsze pule numerów zleceń na urządzenie (5 zamiast 20, dobieranie przy mniej niż 2): mniejsze przeskoki numerów między telefonami
- Kalendarz, tydzień na telefonie: kod pink jako grubsza różowa ramka bez narożnika, który zasłaniał numer zabiegu (np. „0166 I”); znaczniki „!” i „K” rysowane raz

### 2026-11-18
- Uprawnienia techników: admin w panelu (przycisk „Uprawnienia” obok „Zmień imię” i „Daj admina”) decyduje, co osoba może: dodawanie zleceń (też powielanie), edycja zleceń i zabiegów (też przesuwanie w kalendarzu), odwoływanie, raport całego regionu, koszty i kilometrówka. Domyślnie wszystko jak dotąd; rozpoczynanie i kończenie zabiegów zawsze. Ustawienie wspólne dla firmy (meta „permissions”, zmienia tylko admin); bez uprawnienia przyciski znikają, a ekran pokazuje „Nie masz tego uprawnienia”
- Cofnięte uprawnienia techników (na prośbę): bez przycisku „Uprawnienia” w panelu admina i bez ograniczeń w aplikacji
- Numery zleceń po kolei: przy zapisie zlecenia numer pochodzi z serwera (jeden licznik regionu), więc zlecenia szefa i technika mają kolejne numery; bez zapasów numerów na telefonach. Bez internetu numer nadaje telefon, z ostrzeżeniem, że może się powtórzyć. Edycja terminu: propozycje 8–12 dni nie liczą edytowanego zabiegu jako zajętego
- Podgląd wydruku przed każdym PDF-em (raporty, zlecenie, kilometrówka, podsumowanie firmy, raport w panelu admina): strony jak kartki (pdf.js, ładowany dopiero przy podglądzie, działa też offline), „Powiększ”; na telefonie „Udostępnij, zapisz lub drukuj”, na komputerze „Drukuj” i „Pobierz plik”
- Pulpit: region jako plakietka z ikoną i wyborem („Region Pomorskie”) w jednej linii z datą; na komputerze trzy kafelki na całą szerokość

### 2026-11-21
- Dwa telefony klienta (oba na górze karty, wybór numeru przy „Zadzwoń”), następny zabieg dnia wyróżniony („Następny”, pomarańczowo) na Pulpicie i w kalendarzu, „Klient poda adres później” z przypomnieniem w Pilnych i na karcie, godzina przy przeciąganiu zabiegu w kalendarzu, podgląd tygodnia przy umawianiu terminu (dotknięcie zabiegu: podgląd i powrót; dotknięcie wolnego miejsca: termin), „Edytuj opis” po zakończeniu, wykrywanie zleceń zapisanych dwa razy (wybór, które zostaje), przydział technika z powiadomieniem (dzwoneczek, WhatsApp, SMS) i zastępstwa z innego regionu w panelu admina
- Numer zabiegu w dniu („2 z 5”), wyszukiwanie z kartą klienta (dane, umówione i wykonane zabiegi z opisem i zaleceniami), wywiad: ugryzienia przy pluskwach, pchłach i innych, skala populacji zamiast „czy widziano owady”, przy II/III „czy widać poprawę” i „co jest”; pchły jako szkodnik; pluskwy od razu zaznaczają oprysk ciśnieniowy, ULV i parowanie; faktura VAT bez wymaganej nazwy firmy; „Kopiuj opis” w formacie „Opis: kwota forma - opis” i „Kopiuj do faktury”; kilometrówka: przejazd z dawnego dnia z licznikiem z tamtego dnia i „w tym prywatnie” w ręcznym przejeździe służbowym
- Protokół: pole e-mail pod zaznaczonym protokołem (wpisanie albo sprawdzenie adresu); po zapisie płatności z „Zakończ teraz” powrót do zakończenia zabiegu; podgląd zabiegu w zakończeniu wraca do „Zakończenia zabiegu” (okno w oknie nie zamyka już okna pod spodem)
- „Umów od razu kolejny zabieg” przeniesione do okna płatności (nad „Zapisz płatność”); po umówieniu w tym miejscu termin kolejnego zabiegu
- Podgląd tygodnia: przytrzymaj pomarańczowy termin i przeciągnij na inny dzień lub godzinę; zlecenie: po zmianie pluskiew na inny szkodnik odznaczają się metody zaznaczone automatycznie (ręcznie zaznaczone zostają)
- Przydział technika: w zleceniu tylko do tego jednego zlecenia (także technik z innego regionu, bez zmiany jego regionu; dostaje wiadomość z kompletem danych). Zastępstwo w całym regionie tylko w panelu admina
- Jedno zlecenie dla technika z innego regionu: migracja (udostępnienie zlecenia i zabiegu, bez zmiany regionu; raport zostaje w regionie zlecenia) z testem SQL; aplikacja udostępnia przy przydziale, odbiera przy zmianie lub zdjęciu przydziału, telefon technika pobiera listę udostępnień przy synchronizacji. Bez migracji na serwerze: jak dotąd wiadomość z kompletem danych
- Migracja udostępniania: technik może czytać własne udostępnienia (uprawnienie SELECT), zapis nadal tylko przez funkcję admina
- Szybkie zaznaczanie (co uszczelnić, wykonane, miejsca): zaznaczenie zmienia się od razu, a zapis w tle, więc kolejne stuknięcia nie cofają poprzednich; przyciski wyboru bez opóźnienia podwójnego stuknięcia na telefonie
- Propozycje terminów i trasa dnia przy umawianiu: położenie po ulicy (bez numeru domu) albo z pinezki Google Maps zamiast środka miejscowości; zapytania do map w kolejce (1 na sekundę) i z opóźnieniem po wpisaniu adresu; w opisie trasy miejscowość z ulicą
- Dojazd przy umawianiu: drogi o 45% dłuższe niż linia prosta (było 30%)
- Zabieg II i kolejne: „Czy widać poprawę?” wymagane do zakończenia zabiegu i do „Gotowe, opisane” (przy „Zakończ teraz, opiszę później” przy opisie); bez odpowiedzi powrót do wywiadu z zaznaczonym polem
- Zabieg II i kolejne: „Czy mieszkanie zostało uszczelnione?” (wymagane; przy „Nie” pole „Co nie jest uszczelnione?”). Gdy uszczelnienie potwierdzono przy wcześniejszym zabiegu, przy kolejnych już nie pytamy. Odpowiedź w podsumowaniu, karcie klienta i tekstach wywiadu
- Szukaj adresu: podpowiedzi Google Maps (Places API (New)) przy zleceniu: od 3 znaków, po chwili przerwy, najpierw w okolicy bazy; wybór wpisuje ulicę, numer, lokal, kod, miejscowość i dokładny punkt. Podpowiedzi i wybór w jednej sesji (najtaniej), szczegóły tylko pola Essentials. Klucz admin wpisuje w Ustawieniach (dane firmy); bez klucza pola nie ma
- Podpowiedzi Google: dokładny powód błędu z odpowiedzi Google (zły klucz, blokada strony, API wyłączone, rozliczenia, limit, brak połączenia) z kodem w komunikacie
- Podpowiedzi adresów: wbudowany klucz Google firmy (ograniczony do strony aplikacji i Places API (New)); klucz z Ustawień ma pierwszeństwo
- Adres w zleceniu: „Jestem na miejscu” i „Miejsce w Google Maps” zwinięte w „Więcej” na dole kroku (rozwija się samo przy błędnym linku); na górze tylko „Szukaj adresu”
- Szukaj adresu: zapytanie do Google 1 s po przerwie w pisaniu (było 0,45 s), mniej zapytań
- Adres: zwinięta sekcja podpisana po prostu „Więcej”
- Proponowanie terminów: drogi o 30% dłuższe niż linia prosta (było 45%)
- Zlecenie w bloku: numer lokalu i piętro obowiązkowe (parter: 0); dom i bliźniak bez zmian, „Klient poda adres później” dalej pomija adres
- Nowe zlecenie, krok „Termin”: zwinięty „Podgląd kalendarza” (tydzień wybranego dnia, wczytuje się dopiero po rozwinięciu; dotknięcie lub przeciągnięcie ustawia termin)
- Telefon: dolny pasek chowa się przy pisaniu; podgląd tygodnia: biała linia godziny przy przeciąganiu i wyróżniony dzisiejszy dzień; „Umów kolejny zabieg”: zwinięty „Podgląd kalendarza”; baner „Zlecenie zapisane”: przyciski pod tekstem (nie wychodzą poza ekran)
- Płatność na ostatnim kroku: kwoty z widełek jednym stuknięciem (przy fakturze VAT brutto, +23%); „Co trzeba uszczelnić”: szybkie stukanie nie cofa świeżych zaznaczeń (stan z bazy dopiero po chwili bez stuknięć); dłuższy limit czasu testów szyfrowania
- Przegląd aplikacji: „Dalej” działa przy otwartej klawiaturze (pasek wraca z opóźnieniem); ponowne stuknięcie szkodnika nie psuje automatycznych metod; propozycje tras geokodują tylko zabiegi z najbliższych 2 tygodni; piętro 0 jako „parter”; poprawione teksty stałego klienta bez imienia i danych do faktury w podsumowaniu

### 2026-11-23
- Odwołany zabieg: „Cofnij odwołanie” na karcie zabiegu; kolejny zabieg po odwołanym dostaje jego numer (II zostaje II). Propozycje tras: godzina mieści się w całym planie dnia (czas zabiegów i dojazdy). SMS: przypomnienie wysłane nie jest proponowane ponownie (przesunięcie go nie kasuje); własna wiadomość nie znika przy odświeżeniu ani zamknięciu okna. Wywiad bez ugryzień, „Czy widać poprawę?” i „Co jest”
- Paragon: nowa opcja dokumentu (obok bez faktury, imiennej i VAT); wymagany tylko e-mail; trafia do panelu księgowej do wystawienia i odznaczenia („Paragon za zabieg I wystawiony”, numer paragonu); kopiowanie danych do paragonu, wpis w kalendarzu i eksporcie; NIP tylko przy fakturze VAT
- Wyszukiwarka i „Kto dzwoni?”: admin szuka w całej firmie (wszystkie regiony, także wykonane i zakończone zlecenia) i przechodzi do nich; karta klienta adminowi pokazuje zlecenia ze wszystkich regionów; „par” w szukaniu znajduje paragony

### 2026-11-24
- Kalendarz i listy: zabieg widoczny w regionie swojego zlecenia, nawet gdy serwer zapisał go w regionie osoby, która go umówiła (wcześniej taki zabieg znikał z kalendarza)
- Region zabiegu ze zlecenia: aplikacja wysyła przy zabiegu identyfikator zlecenia (przy zdjęciu: zabiegu), a serwer zapisuje go w regionie zlecenia (migracja 20261124000000, wgrana i przetestowana: 13 sprawdzeń); zastępca z udostępnionym zleceniem dostaje dostęp do umówionego przez siebie zabiegu; telefon admina raz przenosi zabiegi zapisane w złym regionie (ze zdjęciami)
- Zakończenie zabiegu: gdy kolejny zabieg jest już umówiony, tylko informacja z terminem (bez umawiania, termin i „kto umówił” bez zmian). „Kopiuj opis”: pod opisem zaznaczone dokumenty z danymi (faktura VAT, imienna, paragon, protokół). Protokół w kroku „Płatność i zakończenie” obok faktury (krok 3 to „Zdjęcia”). Propozycje kolejnego zabiegu bez dni sprzed dzisiaj
- Przegląd i testy nietypowe: podwójne stuknięcie nie tworzy już duplikatów (nowe zlecenie, „Umów kolejny zabieg”, koszt, przejazd, wydarzenie, wiadomość, dawne zlecenie); podgląd tygodnia pokazuje zabiegi spoza 7–20 przy krawędzi z godziną; NIP z „PL” przyjęty, same zera odrzucone; „Do paragonu brakuje: …” przy kończeniu; szkic SMS tylko dla własnej wiadomości; testy nietypowych danych

### 2026-11-25
- SMS z zaleceniami: informacja, że paragon/faktura/protokół prześle biuro na e-mail, a przy przelewie dane do przelewu (kwota z zakończenia, konto, odbiorca, tytuł). Kilka aut: lista aut na telefonie, „Dodaj kolejne auto”, przełącznik „Auto” w Więcej i Kilometrach (jak region), wybrane auto zostaje do zmiany, każde ma własną kartę przebiegu. Rozpoczęty niedokończony zabieg otwiera się jak karta zlecenia z „Dokończ zabieg”
- Szybkie przejście do innych zabiegów zlecenia: kafelki I, II, III u góry karty zabiegu i w trakcie zabiegu (bieżący z ikonką „tu jesteś”, wykonane przyciemnione, nieumówione bez kafelka), skrót „Na zabiegu I” (prace, miejsca, uszczelnienie) i okienko z podsumowaniem wcześniejszego zabiegu bez wychodzenia z bieżącego

### 2026-11-26
- Reklamacja w zleceniu: zabieg gratis, zwrot pieniędzy (odejmuje się od utargu), zabieg z rabatem albo inne; zabieg reklamacyjny ma numer reklamowanego z dopiskiem „reklamacja”, termin i fioletowy kolor w kalendarzu. Zmiana numeru zabiegu (I, II, III…) z zamianą. „Więcej opcji” jako ikonka „⋯” w nagłówku zabiegu. Pasek zabiegów: stałe ikonki stanu (wykonany, umówiony, w trakcie), bieżący tylko podświetlony, dotknięcie przenosi prosto do zabiegu, strzałki do poprzedniego i następnego
- „Więcej opcji”: wybór PDF zamyka okienko, a podgląd wydruku otwiera się nad wszystkimi okienkami (okno systemowe); długi powód reklamacji zawija się w granicach ekranu

### 2026-11-29
- Zabieg gratis bez wymaganej płatności (okienko płatności i krok zakończenia); pasek zabiegów: strzałki przewijają kafelki, bieżący zawsze na widoku; reklamacja w raportach (PDF, tekst) i w tekstach do skopiowania z rodzajem i opisem; znaczek „R” reklamacji w kalendarzu także po wykonaniu; archiwum i usunięcie zlecenia (także wykonanego) w menu „⋯”; kalendarz rozszerza godziny, gdy w oglądanym okresie jest zabieg wieczorem albo wcześnie rano
- Nowe urządzenie: konto w firmie łączy się samym hasłem szyfrowania (kod od admina tylko jako zapas „nie znam hasła” i przy zakładaniu konta). Kalendarz do 21:00. Zakończenie zabiegu: wybór, co z kolejnym zabiegiem, jest wymagany (nic nie jest zaznaczone z góry). Premia za 3. zabieg wyłączona; premia dla wybranego technika przy zleceniu (krok „Cena”), liczona w jego raporcie w dniu wykonania zabiegu I
- Premia przy zleceniu usunięta z formularza (niepotrzebna); premia za 3. zabieg pozostaje wyłączona
- Rozliczenie gotówki z szefem w raporcie miesięcznym technika: gotówka z poprzedniego miesiąca (nieodebrana), gotówka z tego miesiąca, każdy odbiór (zapisuje technik, szef zaznacza potwierdzenie) i reszta do odebrania przechodząca na następny miesiąc; rozliczenie także w tekście raportu do wysłania
- Rozliczenie gotówki w raporcie zwijane: domyślnie schowane, w nagłówku reszta do odebrania i liczba odbiorów do potwierdzenia
- Raporty wszystkich techników tylko dla admina (i księgowej): technik nie ma już przełącznika „Cały region”, link do raportu innego technika pokazuje mu jego własny, na liście techników nie widzi raportów ani utargu kolegów, a podsumowanie regionu jest schowane
- Panel księgowej: lista dokumentów do wystawienia zamiast zleceń (faktura albo paragon za każdy wykonany zabieg, protokół za zlecenie, ile dni czeka), ekran faktury z danymi do skopiowania (nabywca, NIP, adres, usługa, data, netto/VAT/brutto), numer i „Wystawiona”, protokół PDF tworzony w aplikacji z uwagami księgowej; zlecenie zamyka się samo, gdy wszystko wystawione. BLIK i przelewy oraz poprawki raportów przeniesione do „Więcej”

### 2026-12-07
- Zakończenie zabiegu: z góry „Bez zabiegu”, a gdy kolejny zabieg już jest (umówiony albo czeka na termin, także III) tylko informacja; „Umawiam teraz” i podgląd kalendarza w osobnych okienkach. Płatność „Gotówka + BLIK” z kwotą BLIK: w raportach dziennym, tygodniowym i miesięcznym każda część do swojej formy, BLIK do sprawdzenia u księgowej. Faktura imienna z VAT 23% (cena + VAT, paragon i faktura). Tytuł przelewu: adres lokalu z miejscowością
- Protokół bez wymaganego imienia i nazwiska; paragon e-mailem albo SMS-em na telefon klienta (formularz, zabieg, SMS, księgowa); faktura VAT nigdy bez poprawnego NIP: nowe, edytowane i powielone zlecenie się nie zapisze
- Wyszukiwarka firmy po NIP (biała lista VAT Ministerstwa Finansów): w formularzu zlecenia i na zabiegu uzupełnia nazwę i adres do faktury i pokazuje status VAT; u księgowej „Sprawdź NIP w białej liście”. Wysyłany jest tylko NIP. Wersja sprzed zmiany: znacznik przed-wyszukiwarka-nip
- Przy NIP-ie przycisk „CEIDG”: wyszukiwarka firm na biznes.gov.pl z wpisanym NIP-em (pełna nazwa jednoosobowej firmy) i podpowiedź, jak wkleić dane

### 2026-12-08
- Płatność: gotówkę i BLIK zaznacza się razem (dwa pola, reszta liczy się sama), przy fakturze z VAT netto i brutto jako dwa połączone pola (wpisane netto od razu daje brutto), podpowiedzi ceny z netto i brutto; wspólne pola w okienku płatności i na ostatnim kroku zabiegu

### 2026-12-09
- Pulpit od nowa: Start dnia (Jadę) na górze, karty Teraz i Następne (za ile, dojazd, o której wyjechać), dzisiejsze zabiegi jak w liście kalendarza, Pilne i Jutro zwinięte. Lista w kalendarzu: wykonane przygaszone z ✓, Teraz, Następny z czasem, telefon do dotknięcia, licznik dnia. Przycisk Dzisiaj w osobnym kolorze. Trasy: dojazd 30 km/h, min. 15 min + 10 min na parkowanie, przy samej miejscowości min. 25 min; ustawienie Mój dzień pracy (adres i godzina startu i końca) w propozycjach terminów. Szukanie po telefonie: szkic z tym numerem i podpowiedź, nowe zapytanie z Pulpitu na otwartej liście
- Szukanie po numerze telefonu: cały numer (7+ cyfr) w dowolnym zapisie szuka tylko po telefonie, bez wyników z „333” w innych numerach i adresach; przy braku wyników aplikacja sama pobiera zmiany z serwera i pokazuje ostatnią synchronizację, błąd synchronizacji i region technika
