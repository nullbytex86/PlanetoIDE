<div align="center">

<img src="build/icon.png" alt="Logo PlanetoIDE" width="128" height="128">

# PlanetoIDE

**Minimalistyczny edytor kodu dla Windows z AI, terminalem, Gitem i odtwarzaczem muzyki.**

[![CI](https://github.com/nullbytex86/PlanetoIDE/actions/workflows/ci.yml/badge.svg)](https://github.com/nullbytex86/PlanetoIDE/actions/workflows/ci.yml)
[![Release](https://github.com/nullbytex86/PlanetoIDE/actions/workflows/release.yml/badge.svg)](https://github.com/nullbytex86/PlanetoIDE/actions/workflows/release.yml)
[![Wersja](https://img.shields.io/github/v/release/nullbytex86/PlanetoIDE?label=wersja)](https://github.com/nullbytex86/PlanetoIDE/releases/latest)
[![Pobrania](https://img.shields.io/github/downloads/nullbytex86/PlanetoIDE/total?label=pobrania)](https://github.com/nullbytex86/PlanetoIDE/releases)
[![Licencja: MIT](https://img.shields.io/badge/licencja-MIT-blue.svg)](LICENSE)

[![Pobierz dla Windows](https://img.shields.io/badge/Pobierz_dla_Windows-PlanetoIDE--Setup.exe-7C5CFF?style=for-the-badge)](https://github.com/nullbytex86/PlanetoIDE/releases/latest)

[Funkcje](#funkcje) · [Instalacja](#instalacja) · [Aktualizacje](#aktualizacje) · [Budowanie](#budowanie-ze-źródeł) · [Changelog](CHANGELOG.md) · [Roadmapa](#roadmapa)

<img src="docs/images/editor.png" alt="Okno PlanetoIDE: eksplorator, edytor i panel dostawców AI" width="900">

</div>

## Funkcje

**Edytor**

- Monaco Editor z zakładkami, paletą poleceń i skrótami klawiszowymi.
- Obsługa TypeScript i JavaScript przez serwer językowy (LSP).
- Wyszukiwanie w plikach całego projektu.
- Przywracanie otwartych plików po restarcie i niezapisanych zmian po awarii.
- Historia wydań (nowe funkcje, poprawki, optymalizacje) pod dzwonkiem i w ustawieniach, także bez internetu.

**Projekt**

- Eksplorator z widokami: drzewo, mapa zależności, ostatnie pliki i Git.
- Filtr nazw plików, szybkie filtry i panel struktury otwartego pliku.
- Zintegrowany terminal (`node-pty`, `xterm.js`) i obsługa Gita.
- Otwieranie folderów z menu kontekstowego Windows lub poleceniem `planeto .`.

**AI**

- Osadzone okna Claude Code, OpenAI Codex, Gemini CLI, Ollama i OpenCode. Narzędzia instalujesz osobno.
- Klucze API są opcjonalne i szyfrowane przez `safeStorage`.

**Dodatki**

- Odtwarzacz dla Spotify Desktop z okładką i zsynchronizowanym tekstem z [lrclib.net](https://lrclib.net).
- Discord Rich Presence z przełącznikami prywatności.
- Interfejs po angielsku i po polsku.
- Brak telemetrii.

## Wymagania systemowe

|             |                                                                 |
| ----------- | --------------------------------------------------------------- |
| System      | Windows 10 lub Windows 11, 64-bit (x64)                         |
| Instalator  | ok. 120 MB do pobrania                                          |
| Uprawnienia | zwykłe konto użytkownika; administrator nie jest potrzebny      |
| Opcjonalnie | Git (panel Git), wybrane narzędzia AI, Spotify Desktop, Discord |

## Instalacja

1. Pobierz `PlanetoIDE-Setup-<wersja>.exe` z [najnowszego wydania](https://github.com/nullbytex86/PlanetoIDE/releases/latest).
2. Uruchom instalator i wybierz folder. Domyślnie jest to `%LOCALAPPDATA%\Programs\PlanetoIDE`.
3. Zaznacz dodatki:
   - skrót na pulpicie i w menu Start (domyślnie włączone),
   - „Otwórz w PlanetoIDE” w menu kontekstowym folderów (domyślnie wyłączone; w Windows 11 pozycja jest pod „Pokaż więcej opcji”),
   - polecenie `planeto` w `PATH` (domyślnie wyłączone; działa w terminalach otwartych po instalacji).

Uruchomienie instalatora przy istniejącej instalacji aktualizuje ją, bez tworzenia drugiej kopii.

> [!WARNING]
> Instalator **nie jest jeszcze podpisany cyfrowo**, więc SmartScreen może pokazać ostrzeżenie („Więcej informacji” → „Uruchom mimo to”). Pobieraj pliki tylko z zakładki Releases tego repozytorium i w razie wątpliwości porównaj sumę z `SHA256SUMS.txt`:
>
> ```powershell
> Get-FileHash .\PlanetoIDE-Setup-<wersja>.exe -Algorithm SHA256
> ```

### Odinstalowanie

**Ustawienia Windows → Aplikacje → PlanetoIDE → Odinstaluj.** Deinstalator pyta, czy usunąć też ustawienia, historię, klucze API i logi (domyślnie je zostawia). Twoje projekty nigdy nie są usuwane.

## Aktualizacje

Instalujesz raz, a kolejne wersje pobierasz w aplikacji.

- PlanetoIDE sprawdza [GitHub Releases](https://github.com/nullbytex86/PlanetoIDE/releases) po starcie i co 4 godziny. Możesz też sprawdzić ręcznie.
- Ikona dzwonka pokazuje nową wersję, datę, rozmiar i listę zmian. Pobieranie działa w tle i, gdy to możliwe, ściąga tylko różnice.
- Po pobraniu wybierasz „Uruchom ponownie i zaktualizuj” albo „Zainstaluj przy zamknięciu”. Przed restartem aplikacja pyta o niezapisane pliki.
- Pobrany plik jest weryfikowany sumą kontrolną. Podpis wydawcy jest sprawdzany tylko w wydaniach podpisanych.
- Jeśli nowa wersja nie chce się uruchomić, aplikacja proponuje powrót do poprzedniej.
- Ustawienia, motywy, historia, klucze API i otwarte zakładki zostają.

**Ustawienia → Aktualizacje:** automatyczne sprawdzanie (domyślnie włączone), automatyczne pobieranie (domyślnie wyłączone), instalowanie przy zamknięciu (domyślnie włączone), kanał Stable lub Beta, historia i logi. Logi leżą w `%APPDATA%\PlanetoIDE\logs`.

Źródło aktualizacji jest wbudowane w aplikację i nie da się go zmienić z poziomu interfejsu.

## Przejście z wersji portable

Wersja 0.1.0 była pojedynczym plikiem `portable.exe` i nie potrafi się sama zaktualizować: pokaże tylko powiadomienie o nowym wydaniu.

1. Zamknij wersję portable.
2. Pobierz i uruchom instalator.
3. Uruchom zainstalowaną aplikację. Ustawienia z `%APPDATA%\PlanetoIDE` zostaną odczytane automatycznie.
4. Usuń stary plik `portable.exe` i prowadzące do niego skróty.

## Budowanie ze źródeł

Potrzebujesz Windows 10/11, Node.js 24 i Gita.

```bash
git clone https://github.com/nullbytex86/PlanetoIDE.git
cd PlanetoIDE
npm install
npm run dev
```

Instalator:

```bash
npm run package:win
```

W `dist/` powstaną `PlanetoIDE-Setup-<wersja>.exe`, jego `.blockmap` i `latest.yml`. Folder `dist/win-unpacked/` służy wyłącznie do testów deweloperskich: taka kopia się nie aktualizuje.

W trybie `npm run dev`, po otwarciu źródeł PlanetoIDE, dzwonek pozwala przebudować aplikację i uruchomić ją ponownie. Zainstalowana aplikacja nie ma tej funkcji.

## Publikowanie nowej wersji

1. Ustaw numer w `package.json` i `package-lock.json`: `npm version <wersja> --no-git-tag-version`.
2. Dodaj sekcję `## [<wersja>]` w [CHANGELOG.md](CHANGELOG.md). Trafi do opisu wydania i okna „Co nowego”.
3. Zatwierdź zmiany, otwórz pull request do `main` i poczekaj na zielone CI.
4. Utwórz i wypchnij tag: `git tag v<wersja> && git push origin v<wersja>`.

Workflow [`release.yml`](.github/workflows/release.yml) sprawdza zgodność tagu z `package.json`, uruchamia typecheck, lint i testy, buduje instalator, liczy sumy SHA-256 i publikuje wydanie dopiero po wgraniu wszystkich plików: instalatora, `.blockmap`, `latest.yml` i `SHA256SUMS.txt`. Opublikowanego wydania nie nadpisuje.

**Próba bez publikacji:** w zakładce Actions uruchom workflow Release przyciskiem **Run workflow**. Zbuduje i sprawdzi pliki wydania i zachowa je jako artefakt, ale nie utworzy wydania. Lokalnie te same sprawdzenia wykonuje `node scripts/release-files.mjs` po `npm run package:win`.

**Kanał Beta:** wersja z przyrostkiem, np. `0.3.0-beta.1`, staje się wydaniem prerelease.

### Podpis cyfrowy

Projekt **nie ma obecnie certyfikatu** do podpisywania kodu. Aby go włączyć, dodaj w repozytorium sekrety GitHub Actions:

| Sekret                         | Zawartość                             |
| ------------------------------ | ------------------------------------- |
| `WINDOWS_CERTIFICATE`          | certyfikat `.pfx` zakodowany w Base64 |
| `WINDOWS_CERTIFICATE_PASSWORD` | hasło do certyfikatu                  |

Gdy sekrety istnieją, workflow podpisuje pliki i przerywa publikację, jeśli podpis jest nieprawidłowy. Certyfikatu ani hasła nie dodawaj do repozytorium.

## Roadmapa

Kierunki rozwoju, bez obiecanych terminów:

- [ ] Podpis cyfrowy instalatora i aplikacji.
- [ ] Sprawdzenie instalatora i aktualizacji na Windows 11.
- [ ] Obsługa serwerów językowych innych niż TypeScript.
- [ ] Wersje dla Linuksa i macOS.

## Znane ograniczenia

- Tylko Windows x64.
- Pliki wydania nie są podpisane cyfrowo.

## Dokumentacja i udział

- [Architektura](docs/ARCHITECTURE.md), [testowanie](docs/TESTING.md)
- [Jak zgłaszać błędy i testować](CONTRIBUTING.md)
- [Zgłaszanie podatności](SECURITY.md)

## Licencja

[MIT](LICENSE)
