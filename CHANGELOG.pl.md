# Historia zmian

Polska wersja [CHANGELOG.md](CHANGELOG.md), pokazywana w aplikacji z polskim interfejsem.
Nagłówki kategorii zostają po angielsku: aplikacja tłumaczy je sama.

## [Unreleased]

## [0.3.0] - 2026-12-26

PlanetoIDE działa teraz także na macOS. To wydanie zawiera też wszystko, co niżej opisano pod 0.2.1, 0.2.2 i 0.2.3, bo te wersje nie miały własnych plików do pobrania.

**macOS**

Pobierz `PlanetoIDE-0.3.0-arm64.dmg` na Apple Silicon (M1 lub nowszy) albo `PlanetoIDE-0.3.0-x64.dmg` na Intela. Aplikacja nie ma certyfikatu Apple, więc macOS zablokuje pierwsze uruchomienie: wybierz Ustawienia systemowe, Prywatność i ochrona, „Otwórz mimo to”. Wersja na macOS jest nowa: testy automatyczne uruchomiły ją i jej terminal na Apple Silicon, ale nikt nie używał jej jeszcze na prawdziwym Macu, a wersję na Intela tylko zbudowano, bez uruchamiania.

**Windows**

Pobierz `PlanetoIDE-Setup-0.3.0.exe`. Przenośna wersja 0.1.0 nie potrafi się sama zaktualizować: zamknij ją, uruchom raz instalator i usuń stary plik `.exe`. Ustawienia i projekty zostają. Instalator nie jest podpisany cyfrowo, więc SmartScreen może ostrzec („Więcej informacji”, potem „Uruchom mimo to”).

### Added

- „Nowy projekt...” to teraz pełny formularz: nazwa, lokalizacja (domyślnie Dokumenty), typ projektu i ekran potwierdzający, że projekt powstał.
- PlanetoIDE dla macOS, na Apple Silicon i Intela: z terminalem, Gitem, Spotify, skrótami z Cmd i systemowym paskiem menu. O nowych wersjach aplikacja informuje, a instaluje się je ręcznie.
- Xcode na Macu: „Nowy projekt...” tworzy aplikację SwiftUI na iPhone’a, a panel podglądu buduje projekt z otwartego folderu, uruchamia go w symulatorze, pokazuje jego ekran i listę błędów kompilacji.
- Aplikacje mobilne: „Nowy projekt...” tworzy aplikację Expo na Androida i iPhone’a, a panel
  podglądu i menu Run pozwalają testować ją na żywo na telefonie albo ją zbudować.
- Podgląd telefonu: nowa aplikacja mobilna od razu pojawia się w ramce telefonu w panelu podglądu i
  odświeża się po każdym zapisie.
- Instalacja umiejętności pyta, do którego AI ją dodać (Claude Code, OpenAI Codex, Antigravity CLI, OpenCode), a karta „AI” w Umiejętnościach pokazuje, kopiuje i usuwa umiejętności każdego z nich. Zastępuje to „Użyj w AI” i włącznik.
- Implementacja zadań z AI: zaznacz do czterech zadań z To Do i rozwiąż je naraz jednym przyciskiem, z jednym potwierdzeniem.
- Przycisk „Uruchom ponownie” przy zadaniu, gdy AI skończyło, nie dokończyło albo zostało zatrzymane.
- Zadania może realizować także Gemini (Antigravity CLI), obok Claude Code i OpenAI Codex. Przebieg, z którego zrezygnuje, jest zgłaszany jako nieudany.
- Każde zadanie ma własny wybór modelu AI, więc Claude może pracować nad jednym, a Gemini w tym czasie nad innym. Proponowany model zmienia się razem z ostatnio połączonym dostawcą.
- Przełączanie między czatami AI: czaty opuszczone strzałką są na liście „Otwarte czaty”, a „Nowy czat” otwiera kolejny u tego samego dostawcy.
- Logowanie kontem GitHub: „Konto” na pasku aktywności i w ustawieniach.
- Po otwarciu folderu źródeł PlanetoIDE jeden przycisk przebudowuje i aktualizuje aplikację na tym komputerze, bez logowania.
- Właściciel PlanetoIDE może jednym przyciskiem opublikować aktualizację dla wszystkich. Nikt inny nie może wydać aktualizacji.

### Fixed

- AI realizujące zadanie widzi teraz dołączone do niego zdjęcia.
- AI realizujące zadanie może teraz uruchamiać komendy, na przykład testy, bez pytania. Nie ogranicza się już do folderu projektu, o czym mówi potwierdzenie przed uruchomieniem.
- Dostawca Gemini otwiera i instaluje Antigravity CLI (`agy`), następcę Gemini CLI od Google, które przestało działać dla kont osobistych.
- Powrót do czatu AI nie uruchamia już nowego, gdy jego CLI zainstalowano przy działającej aplikacji.
- Zadanie realizowane przez Gemini pokazuje na bieżąco zmieniane pliki oraz pytania i odpowiedź Antigravity CLI, a przebieg bez żadnej odpowiedzi jest zgłaszany jako nieudany.

## [0.2.3] - 2026-12-23

### Added

- Implementacja zadania z AI: wybór effortu, od niskiego do maksymalnego dla Claude i do wysokiego dla Codex.
- Tablica zadań (siatka i lista) oraz pasek boczny grupują zadania według statusu i pokazują ich liczbę w każdej grupie.

## [0.2.2] - 2026-12-23

### Added

- Zdjęcia w zadaniach: wybierz pliki albo wklej je lub upuść w formularzu nowego zadania i edycji.
- Implementacja zadania z AI: model wybierasz od razu przy zadaniu, możesz zatwierdzić zmiany albo napisać, co AI ma zrobić dalej.

## [0.2.1] - 2026-12-23

PlanetoIDE jest teraz instalowaną aplikacją Windows, która sama się aktualizuje. To wydanie zastępuje przenośny plik z 0.1.0 instalatorem i dodaje aktualizacje w aplikacji, odzyskiwanie po awarii oraz wzmocnienia bezpieczeństwa.

**Przejście z 0.1.0 (wersja portable)**

Wersja portable nie potrafi się sama zaktualizować, więc ten krok trzeba wykonać ręcznie, tylko raz:

1. Zapisz pracę i zamknij przenośne PlanetoIDE.
2. Pobierz `PlanetoIDE-Setup-0.2.1.exe` z plików tego wydania i uruchom go.
3. Uruchom zainstalowaną aplikację. Ustawienia z `%APPDATA%\PlanetoIDE` zostaną odczytane automatycznie; sprawdź opcje udostępniania w Discordzie, które są teraz wyłączone.
4. Usuń stary przenośny `.exe` i prowadzące do niego skróty. Twoje projekty nie są ruszane.

**Instalator nie jest podpisany cyfrowo**

Windows SmartScreen może ostrzec o nieznanym wydawcy („Więcej informacji”, potem „Uruchom mimo to”). Pobieraj tylko z zakładki Releases tego repozytorium i w razie wątpliwości porównaj plik z `SHA256SUMS.txt` poleceniem `Get-FileHash`. Przeznaczony dla 64-bitowego Windows 10 i 11; sprawdzony na Windows 10, jeszcze nie na Windows 11.

### Added

- Edycja zadań: tytuł, opis, priorytet, kategoria, kolumna i projekt.
- Instalator Windows `PlanetoIDE-Setup-<version>.exe`: domyślnie dla jednego użytkownika, z wyborem
  folderu, skrótami na pulpicie i w menu Start, opcjonalnym poleceniem „Otwórz w PlanetoIDE”
  w menu kontekstowym i poleceniem `planeto` w terminalu oraz czystą deinstalacją, która pyta
  przed usunięciem ustawień.
- Automatyczne aktualizacje z GitHub Releases: sprawdzanie po starcie i co cztery godziny,
  pobieranie w tle i różnicowe z postępem, prędkością i pozostałym czasem, weryfikacja
  integralności.
- Karta aktualizacji w centrum powiadomień z opisem wydania, przyciskami „Uruchom ponownie
  i zaktualizuj”, „Zainstaluj przy zamknięciu” i „Przypomnij później”.
- Historia wydań w centrum powiadomień i w ustawieniach, dostępna bez internetu.
- Okno „Co nowego” po aktualizacji.
- Karty ustawień „Aktualizacje” (kanał Stable lub Beta, historia, logi) i „O PlanetoIDE”.
- Powrót do poprzedniej wersji, gdy aktualizacja się nie uruchamia.
- Odzyskiwanie niezapisanych zmian po awarii lub zaniku zasilania.
- Otwieranie folderu z wiersza poleceń, także w już uruchomionym oknie.
- Rotacja plików logów.
- Znów działa Live Preview: strony otwartego folderu obok edytora, odświeżane po zapisie, lub
  otwierane w zewnętrznej przeglądarce. Skrypty działają dopiero po Twojej zgodzie dla folderu.
- Miniodtwarzacz i wybór trybu pracy AI są znów dostępne z interfejsu.
- To Do: przycisk AI przy zadaniu pozwala teraz Claude Code albo OpenAI Codex zrealizować je w otwartym folderze, po Twoim potwierdzeniu. Zadanie przechodzi do "in-progress", gdy agent pracuje, i do "review", gdy skończy; po błędzie albo zatrzymaniu wraca na poprzedni status. Bez zainstalowanego agenta zadanie trafia do czatu AI, jak wcześniej.
- Skills: każdy szablon i zainstalowany skill ma teraz ikonę dopasowaną do kategorii lub tematu.

### Performance

- Zainstalowana aplikacja uruchamia się bezpośrednio; dawny przenośny `.exe` rozpakowywał się przy
  każdym starcie.
- Mniejsze zużycie pamięci w bezczynności: wbudowana usługa TypeScript uruchamia się przy
  pierwszym użyciu edytora, a gdy odpowiada serwer językowy, wcale.
- Nie są już dołączane tłumaczenia komunikatów kompilatora, których interfejs nie może pokazać,
  ani pozostałości po budowaniu biblioteki terminala.

### Security

- Klucz API jest wysyłany tylko przez HTTPS lub do serwera na tym komputerze, nigdy nie podąża za
  przekierowaniem, nie jest już częścią adresu i jest usuwany po zmianie serwera dostawcy.
- Programy systemu Windows są uruchamiane przez pełną ścieżkę, więc plik podłożony w otwartym
  folderze nie może zająć ich miejsca.
- Plik wykonywalny ignoruje `NODE_OPTIONS` i `--inspect` i uruchamia tylko spakowany,
  zweryfikowany kod.
- Poprzednia wersja jest przywracana tylko wtedy, gdy zachowany instalator nie zmienił się i jest
  zgodny z instalatorem z oficjalnego wydania.
- Proces wyszukiwania ma limit pamięci, a pisanie do właśnie zakończonego terminala nie kończy się
  już błędem.
- Usunięto podatności zgłoszone w narzędziach do pakowania.

### Changed

- Discord Rich Presence nie udostępnia już nazwy projektu, nazwy pliku ani linku do repozytorium,
  dopóki każdej z tych rzeczy nie włączysz. Dotyczy to też ustawień zapisanych przez 0.1.0.
- Kod aplikacji jest spakowany w archiwum ASAR i startuje z mniejszej liczby plików.
- Ustawienie „Przywracaj sesję” decyduje teraz także o tym, które karty są ponownie otwierane.
- Budowanie aplikacji z jej własnych źródeł jest dostępne tylko w wersji deweloperskiej.

### Fixed

- Deinstalacja i aktualizacja usuwają tylko pliki zainstalowane przez PlanetoIDE; wszystko inne w
  katalogu instalacji zostaje. Cicha instalacja z `/D=` nie instaluje już do katalogu, w którym są
  inne pliki.
- Prompt przywrócony z historii znów pojawia się w polu AI, podobnie jak powód nieudanego żądania.
- Część etykiet Eksploratora i panelu AI była po polsku w angielskim interfejsie.
- Proces mógł zostać w tle po zamknięciu okna, gdy Discord nie był uruchomiony.
- Komunikaty błędów, okna systemowe i opisy wydań były po angielsku w polskim interfejsie.
- Nieudana instalacja aktualizacji pozostaje zgłoszona, a nieudany powrót do poprzedniej wersji
  nie zamyka już aplikacji bez słowa.

### Removed

- Przenośny `.exe`. Zapisane przez niego ustawienia przejmuje zainstalowana aplikacja.
- Możliwość ustawienia repozytorium wydań: aktualizacje pochodzą tylko z oficjalnego.

## [0.1.0]

Pierwsze publiczne wydanie.

### Added

- Edytor Monaco z kartami i paletą poleceń.
- Obsługa języka TypeScript i wyszukiwanie w plikach.
- Wbudowany terminal i Git.
- Wbudowane narzędzia AI.
- Odtwarzacz Spotify Desktop i Discord Rich Presence.
- Interfejs po angielsku i po polsku.
