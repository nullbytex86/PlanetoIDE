<div align="center">

<img src="build/icon.png" alt="Logo PlanetoIDE" width="128" height="128">

# PlanetoIDE

**Minimalistyczny edytor kodu z AI, terminalem, Gitem i odtwarzaczem muzyki.**

[![CI](https://github.com/nullbytex86/PlanetoIDE/actions/workflows/ci.yml/badge.svg)](https://github.com/nullbytex86/PlanetoIDE/actions/workflows/ci.yml)
[![Wersja](https://img.shields.io/github/v/release/nullbytex86/PlanetoIDE?label=wersja)](https://github.com/nullbytex86/PlanetoIDE/releases/latest)
[![Pobrania](https://img.shields.io/github/downloads/nullbytex86/PlanetoIDE/total?label=pobrania)](https://github.com/nullbytex86/PlanetoIDE/releases)
[![Licencja: MIT](https://img.shields.io/badge/licencja-MIT-blue.svg)](LICENSE)

[![Windows: pobierz](https://img.shields.io/badge/Windows_10%2F11-Pobierz-7C5CFF?style=for-the-badge)](https://github.com/nullbytex86/PlanetoIDE/releases/latest)
[![macOS: jak pobrać](https://img.shields.io/badge/macOS-Jak_pobrać-555555?style=for-the-badge&logo=apple&logoColor=white)](#macos)

[Pobieranie](#pobieranie) · [Windows](#windows) · [macOS](#macos) · [Funkcje](#funkcje) · [Aktualizacje](#aktualizacje) · [Changelog](CHANGELOG.md) · [Roadmapa](#roadmapa)

<img src="docs/images/editor.png" alt="Okno PlanetoIDE: eksplorator, edytor i panel dostawców AI" width="900">

</div>

## Pobieranie

| System                            | Co pobrać                                                                                      | Stan                                   |
| --------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------- |
| **Windows 10/11** (x64)           | plik `.exe` z [najnowszego wydania](https://github.com/nullbytex86/PlanetoIDE/releases/latest) | wspierany                              |
| **macOS** (Apple Silicon i Intel) | plik `.dmg` od następnego wydania, [instrukcja niżej](#macos)                                  | nowy, jeszcze bez testów na żywym Macu |

### Windows

1. Otwórz [najnowsze wydanie](https://github.com/nullbytex86/PlanetoIDE/releases/latest) i przewiń do sekcji **Assets**.
2. Kliknij plik `.exe`:
   - `PlanetoIDE-Setup-<wersja>.exe` to instalator,
   - `PlanetoIDE-<wersja>-portable.exe` to wersja bez instalacji (tak wydano 0.1.0).

   Plików „Source code” nie potrzebujesz.

3. Uruchom pobrany plik. Jeśli SmartScreen pokaże ostrzeżenie, wybierz **Więcej informacji → Uruchom mimo to**. Pojawia się, bo pliki nie są jeszcze podpisane cyfrowo.
4. Wersja portable uruchamia się od razu. W instalatorze wybierz folder (domyślnie `%LOCALAPPDATA%\Programs\PlanetoIDE`) i dodatki:
   - skrót na pulpicie i w menu Start (domyślnie włączone),
   - „Otwórz w PlanetoIDE” w menu kontekstowym folderów (domyślnie wyłączone; w Windows 11 pozycja jest pod „Pokaż więcej opcji”),
   - polecenie `planeto` w `PATH` (domyślnie wyłączone; działa w terminalach otwartych po instalacji).

Uruchomienie instalatora przy istniejącej instalacji aktualizuje ją, bez tworzenia drugiej kopii. Administrator nie jest potrzebny.

> [!WARNING]
> Pobieraj pliki tylko z zakładki Releases tego repozytorium. Jeśli wydanie zawiera `SHA256SUMS.txt`, możesz porównać z nim sumę pobranego pliku:
>
> ```powershell
> Get-FileHash .\PlanetoIDE-Setup-<wersja>.exe -Algorithm SHA256
> ```

**Odinstalowanie:** Ustawienia Windows → Aplikacje → PlanetoIDE → Odinstaluj. Deinstalator pyta, czy usunąć też ustawienia, historię, klucze API i logi (domyślnie je zostawia). Twoje projekty nigdy nie są usuwane. Wersję portable wystarczy skasować.

### macOS

> [!IMPORTANT]
> Pliki `.dmg` pojawią się w wydaniach nowszych niż 0.2.3. Jeśli najnowsze wydanie ich nie ma, [uruchom PlanetoIDE ze źródeł](#macos-ze-źródeł). Wersja na macOS jest nowa i nie była jeszcze sprawdzana na prawdziwym Macu.

1. Sprawdź procesor: menu z logo Apple w lewym górnym rogu → **Ten Mac**.
2. Otwórz [najnowsze wydanie](https://github.com/nullbytex86/PlanetoIDE/releases/latest), przewiń do sekcji **Assets** i pobierz:

   | Procesor                      | Plik                            |
   | ----------------------------- | ------------------------------- |
   | Apple Silicon (M1 lub nowszy) | `PlanetoIDE-<wersja>-arm64.dmg` |
   | Intel                         | `PlanetoIDE-<wersja>-x64.dmg`   |

   Plików `.zip` i „Source code” nie potrzebujesz.

3. Otwórz pobrany plik i przeciągnij **PlanetoIDE** do folderu **Aplikacje**.
4. Uruchom aplikację. Za pierwszym razem macOS ją zablokuje, bo nie ma płatnego certyfikatu Apple. Zamknij komunikat, a potem wybierz **Ustawienia systemowe → Prywatność i ochrona → Otwórz mimo to** i potwierdź. Robi się to raz na każdą pobraną wersję.

<details>
<summary><b>macOS pisze, że aplikacja jest uszkodzona, albo nie ma przycisku „Otwórz mimo to”</b></summary>

Najpierw porównaj sumę pliku z `SHA256SUMS.txt` z tego samego wydania:

```bash
shasum -a 256 ~/Downloads/PlanetoIDE-*.dmg
```

Jeśli się zgadza, zdejmij z aplikacji znacznik „pobrane z internetu”:

```bash
xattr -dr com.apple.quarantine /Applications/PlanetoIDE.app
```

</details>

**Terminal, Git i Xcode:** Git jest w narzędziach Apple (`xcode-select --install`). Podgląd aplikacji na iPhone’a wymaga pełnego Xcode z App Store.

**Odinstalowanie:** przenieś PlanetoIDE z folderu Aplikacje do Kosza. Ustawienia, historia, klucze API i logi zostają w `~/Library/Application Support/PlanetoIDE`; usuń ten folder, jeśli ich nie chcesz.

#### macOS ze źródeł

1. Zainstaluj [Node.js 24](https://nodejs.org/en/download) i narzędzia Apple z Gitem:

   ```bash
   xcode-select --install
   ```

2. W aplikacji Terminal pobierz kod i zależności:

   ```bash
   git clone https://github.com/nullbytex86/PlanetoIDE.git
   cd PlanetoIDE
   npm install
   ```

3. Zbuduj i uruchom PlanetoIDE:

   ```bash
   npm run build
   npm start
   ```

Kolejnym razem wystarczy `npm start` w tym folderze. Zamiast tego możesz zbudować własne pliki `.dmg` poleceniem `npm run package:mac`; znajdziesz je w `dist/`.

Coś nie działa na Macu? [Zgłoś to](https://github.com/nullbytex86/PlanetoIDE/issues), podając wersję macOS i typ procesora.

## Funkcje

Lista opisuje bieżący kod. Najnowsze wydanie może nie mieć jeszcze wszystkich funkcji.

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
- Otwieranie folderów z menu kontekstowego Windows lub poleceniem `planeto .`, a na Macu przez upuszczenie folderu na ikonę.

**Tylko na Macu: Xcode**

- „Nowy projekt...” tworzy aplikację SwiftUI na iPhone’a jako gotowy projekt Xcode.
- Panel podglądu buduje aplikację przez Xcode, uruchamia ją w symulatorze i pokazuje jego ekran w ramce telefonu.
- Błędy kompilacji są na liście nad podglądem; kliknięcie otwiera plik w danym wierszu.
- Panel przełącza jasny i ciemny wygląd symulatora i może przebudować aplikację po każdym zapisie.
- Projekt otworzysz jednym przyciskiem w Xcode, a aplikację klikasz w oknie symulatora.

**AI**

- Osadzone okna Claude Code, OpenAI Codex, Antigravity CLI (Gemini), Ollama i OpenCode. Narzędzia instalujesz osobno.
- Klucze API są opcjonalne i szyfrowane przez `safeStorage`.

**Dodatki**

- Odtwarzacz dla Spotify Desktop z okładką i zsynchronizowanym tekstem z [lrclib.net](https://lrclib.net).
- Discord Rich Presence z przełącznikami prywatności.
- Logowanie kontem GitHub przez Git Credential Manager (część Git for Windows). PlanetoIDE nie zapisuje tokenu.
- Interfejs po angielsku i po polsku.
- Brak telemetrii.

## Wymagania systemowe

|             | Windows                             | macOS                                                |
| ----------- | ----------------------------------- | ---------------------------------------------------- |
| System      | Windows 10 lub 11, 64-bit (x64)     | macOS 13 Ventura lub nowszy, Apple Silicon lub Intel |
| Potrzebne   | nic więcej                          | nic więcej (ze źródeł: Node.js 24 i Git)             |
| Opcjonalnie | Git, narzędzia AI, Spotify, Discord | Git, narzędzia AI, Spotify, Discord, Xcode 16+       |

## Aktualizacje

**macOS:** dzwonek pokazuje nową wersję i listę zmian, a przycisk otwiera stronę wydania. Pobierz z niej nowy `.dmg` i zastąp aplikację w folderze Aplikacje; ustawienia zostają. Samodzielna instalacja aktualizacji wymaga certyfikatu Apple.

**Windows:** instalujesz raz, a kolejne wersje pobierasz w aplikacji.

- PlanetoIDE sprawdza [GitHub Releases](https://github.com/nullbytex86/PlanetoIDE/releases) po starcie i co 4 godziny. Możesz też sprawdzić ręcznie.
- Ikona dzwonka pokazuje nową wersję, datę, rozmiar i listę zmian. Pobieranie działa w tle i, gdy to możliwe, ściąga tylko różnice.
- Po pobraniu wybierasz „Uruchom ponownie i zaktualizuj” albo „Zainstaluj przy zamknięciu”. Przed restartem aplikacja pyta o niezapisane pliki.
- Pobrany plik jest weryfikowany sumą kontrolną. Podpis wydawcy jest sprawdzany tylko w wydaniach podpisanych.
- Jeśli nowa wersja nie chce się uruchomić, aplikacja proponuje powrót do poprzedniej.
- Ustawienia, motywy, historia, klucze API i otwarte zakładki zostają.

**Ustawienia → Aktualizacje:** automatyczne sprawdzanie (domyślnie włączone), automatyczne pobieranie (domyślnie wyłączone), instalowanie przy zamknięciu (domyślnie włączone), kanał Stable lub Beta, historia i logi. Logi leżą w `%APPDATA%\PlanetoIDE\logs`.

Źródło aktualizacji jest wbudowane w aplikację i nie da się go zmienić z poziomu interfejsu.

<details>
<summary><b>Przejście z wersji portable</b></summary>

Wersja 0.1.0 była pojedynczym plikiem `portable.exe` i nie potrafi się sama zaktualizować: pokaże tylko powiadomienie o nowym wydaniu.

1. Zamknij wersję portable.
2. Pobierz i uruchom instalator.
3. Uruchom zainstalowaną aplikację. Ustawienia z `%APPDATA%\PlanetoIDE` zostaną odczytane automatycznie.
4. Usuń stary plik `portable.exe` i prowadzące do niego skróty.

</details>

## Budowanie ze źródeł

Potrzebujesz Node.js 24 i Gita. Instalator dla Windows buduje się w Windows 10/11, a pliki `.dmg` tylko na Macu.

```bash
git clone https://github.com/nullbytex86/PlanetoIDE.git
cd PlanetoIDE
npm install
npm run dev
```

Instalator dla Windows:

```bash
npm run package:win
```

W `dist/` powstaną `PlanetoIDE-Setup-<wersja>.exe`, jego `.blockmap` i `latest.yml`. Folder `dist/win-unpacked/` służy wyłącznie do testów deweloperskich: taka kopia się nie aktualizuje.

Aplikacja dla macOS (na Macu):

```bash
npm run package:mac
```

W `dist/` powstaną pliki `.dmg` i `.zip` dla Apple Silicon i Intela oraz `latest-mac.yml`.

W trybie `npm run dev`, po otwarciu źródeł PlanetoIDE, dzwonek pozwala przebudować aplikację i uruchomić ją ponownie. W aplikacji zainstalowanej w Windows służy do tego przycisk **Przebuduj i zaktualizuj** w panelu **Konto**, widoczny po otwarciu folderu źródeł; nie wymaga logowania. Buduje instalator z otwartego folderu, instaluje go na tym komputerze i uruchamia PlanetoIDE ponownie. Działające w nim terminale i agenci kończą pracę.

## Publikowanie nowej wersji

<details>
<summary>Instrukcja dla właściciela repozytorium</summary>

Wydania publikuje tylko właściciel repozytorium. Po zalogowaniu przez GitHuba i otwarciu folderu źródeł panel **Konto** pokazuje mu dodatkowo publikowanie:

- **Opublikuj aktualizację** pokazuje listę plików, uruchamia typecheck, lint i testy, podbija wersję, zamienia `[Unreleased]` w obu changelogach w sekcję wersji, a potem wysyła commit do `main` razem z tagiem. Do czasu przyjęcia zmian przez GitHuba folder zostaje bez zmian.

Workflow wydania pomija uruchomienia innych osób. Jak trzymać kod w prywatnym repozytorium i nadal wydawać aktualizacje, opisuje [docs/RELEASING.md](docs/RELEASING.md). To samo ręcznie:

1. Ustaw numer w `package.json` i `package-lock.json`: `npm version <wersja> --no-git-tag-version`.
2. Dodaj sekcję `## [<wersja>]` w [CHANGELOG.md](CHANGELOG.md). Trafi do opisu wydania i okna „Co nowego”.
3. Zatwierdź zmiany, otwórz pull request do `main` i poczekaj na zielone CI.
4. Utwórz i wypchnij tag: `git tag v<wersja> && git push origin v<wersja>`.

Workflow [`release.yml`](.github/workflows/release.yml) sprawdza zgodność tagu z `package.json`, uruchamia typecheck, lint i testy, buduje instalator dla Windows i pliki dla macOS (sprawdza też, czy zbudowana aplikacja uruchamia się na Macu), liczy sumy SHA-256 i publikuje wydanie dopiero po wgraniu wszystkich plików: instalatora z `.blockmap`, `.dmg` i `.zip` dla obu procesorów, `latest.yml`, `latest-mac.yml` i `SHA256SUMS.txt`. Opublikowanego wydania nie nadpisuje.

**Próba bez publikacji:** w zakładce Actions uruchom workflow Release przyciskiem **Run workflow**. Zbuduje i sprawdzi pliki wydania i zachowa je jako artefakt, ale nie utworzy wydania. Lokalnie te same sprawdzenia wykonuje `node scripts/release-files.mjs` po `npm run package:win`, a na Macu z opcją `--mac` po `npm run package:mac`.

**Kanał Beta:** wersja z przyrostkiem, np. `0.3.0-beta.1`, staje się wydaniem prerelease.

### Podpis cyfrowy

Projekt **nie ma obecnie certyfikatu** do podpisywania kodu. Aby go włączyć, dodaj w repozytorium sekrety GitHub Actions:

| Sekret                         | Zawartość                             |
| ------------------------------ | ------------------------------------- |
| `WINDOWS_CERTIFICATE`          | certyfikat `.pfx` zakodowany w Base64 |
| `WINDOWS_CERTIFICATE_PASSWORD` | hasło do certyfikatu                  |

Gdy sekrety istnieją, workflow podpisuje pliki i przerywa publikację, jeśli podpis jest nieprawidłowy. Certyfikatu ani hasła nie dodawaj do repozytorium.

Aplikacja dla macOS ma podpis lokalny (ad hoc), bez certyfikatu Apple. Podpis i notaryzacja wymagają płatnego konta Apple Developer oraz zmiany sekcji `mac` w `electron-builder.yml`.

</details>

## Roadmapa

Kierunki rozwoju, bez obiecanych terminów:

- [ ] Podpis cyfrowy instalatora i aplikacji.
- [ ] Sprawdzenie instalatora i aktualizacji na Windows 11.
- [ ] Obsługa serwerów językowych innych niż TypeScript.
- [ ] Sprawdzenie wersji dla macOS na Apple Silicon i Intelu.
- [ ] Certyfikat Apple, a z nim start bez ostrzeżenia i automatyczne aktualizacje na macOS.
- [ ] Wersja dla Linuksa.

## Znane ograniczenia

- Pliki wydania nie są podpisane certyfikatem, więc Windows i macOS ostrzegają przy pierwszym uruchomieniu.
- macOS: aktualizacje instaluje się ręcznie, nie ma polecenia `planeto`, a całość nie była jeszcze sprawdzana na prawdziwym Macu.
- Podgląd z Xcode pokazuje ekran symulatora; aplikację klika się w oknie symulatora.

## Dokumentacja i udział

- [Architektura](docs/ARCHITECTURE.md), [testowanie](docs/TESTING.md)
- [Jak zgłaszać błędy i testować](CONTRIBUTING.md)
- [Zgłaszanie podatności](SECURITY.md)

## Licencja

[MIT](LICENSE)
