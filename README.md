# PlanetoIDE

[![CI](https://github.com/nullbytex86/PlanetoIDE/actions/workflows/ci.yml/badge.svg)](https://github.com/nullbytex86/PlanetoIDE/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/nullbytex86/PlanetoIDE)](https://github.com/nullbytex86/PlanetoIDE/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Minimalistyczny edytor kodu dla Windows z osadzonymi narzędziami AI, terminalem, Gitem i odtwarzaczem muzyki. Zbudowany na Electron, React, TypeScript i Monaco Editor.

[**Pobierz najnowszą wersję**](https://github.com/nullbytex86/PlanetoIDE/releases/latest)

## Eksplorator

<!-- Zrzut ekranu lub GIF: zapisz jako docs/images/explorer.png i odkomentuj linię poniżej. -->
<!-- ![Eksplorator PlanetoIDE](docs/images/explorer.png) -->

Lewy panel to inspektor projektu:

- **Zakładki** w formie segmentów: Drzewo, Zależności (mapa projektu), Ostatnie, Git.
- **Filtr plików po nazwie** i szybkie filtry `*.tsx`, `src/`, `git`.
- **Metadane przy plikach**, w tym status Git.
- **Karta Outline** dokowana pod drzewem, pokazująca strukturę otwartego pliku.

## Funkcje

- **Edytor Monaco** z zakładkami, paletą poleceń, obsługą TypeScript przez LSP i wyszukiwaniem w plikach.
- **Terminal i Git** w oknie IDE (`node-pty` i `xterm.js`).
- **AI (CLI i API):** osadzone okna Claude Code, OpenAI Codex, Gemini CLI, Ollama i OpenCode (narzędzia instalujesz osobno). Klucze API są opcjonalne i przechowywane przez `safeStorage`.
- **Muzyka:** zadokowany odtwarzacz dla Spotify Desktop z okładką, głośnością, osią czasu i zsynchronizowanym tekstem (z [lrclib.net](https://lrclib.net)).
- **Discord Rich Presence** z przełącznikami prywatności.
- **Centrum powiadomień** z informacją o nowych wydaniach i lokalną aktualizacją.

## Szybki start

Gotowa aplikacja: pobierz `PlanetoIDE-<wersja>-portable.exe` z [Releases](https://github.com/nullbytex86/PlanetoIDE/releases) i uruchom.

Ze źródeł (Windows 10/11, Node.js 24, Git):

```bash
git clone https://github.com/nullbytex86/PlanetoIDE.git
cd PlanetoIDE
npm install
npm run dev
```

Interfejs domyślnie jest po angielsku; język polski włączysz w ustawieniach.

## Budowanie paczek .exe

```bash
npm run package:win
```

Wynik w `dist/`:

| Plik | Do czego |
|---|---|
| `PlanetoIDE-<wersja>-portable.exe` | jeden plik, bez instalacji |
| `win-unpacked/PlanetoIDE.exe` | wersja rozpakowana, obsługuje lokalną aktualizację |

## Aktualizacje

Ikona dzwonka w górnym pasku („Powiadomienia i aktualizacje”).

### Nowe wydania z GitHub Releases (obie wersje)

Po starcie IDE pyta publiczne API GitHuba o najnowsze wydanie (można to też zrobić przyciskiem „Sprawdź aktualizacje”). Jeśli tag jest nowszy niż uruchomiona wersja, w dzwonku pojawia się powiadomienie z opisem zmian i przyciskiem „Otwórz wydanie na GitHub”.

To jest **powiadomienie, a nie automatyczna instalacja**: nową wersję pobierasz i uruchamiasz samodzielnie. Repozytorium sprawdzane przez IDE można zmienić w dzwonku („Konfiguruj GitHub Releases”); zapisanie pustego pola wyłącza sprawdzanie.

### Lokalna aktualizacja ze źródeł (tylko `win-unpacked`)

1. Otwórz w IDE folder ze źródłami PlanetoIDE (po `npm install`).
2. Kliknij dzwonek, potem „Zbuduj i zaktualizuj” i potwierdź.
3. IDE uruchomi `npm run build` i przygotuje nową kompilację obok działającej.
4. Kliknij „Uruchom ponownie teraz”. Pliki zostaną podmienione przy zamknięciu, poprzednie trafią do `out.backup`.

Wersja **portable** nie może aktualizować samej siebie, bo rozpakowuje się do folderu tymczasowego, który znika po zamknięciu.

## Znane ograniczenia

- Tylko Windows.
- Pliki `.exe` **nie są podpisane cyfrowo**, więc SmartScreen może pokazać ostrzeżenie („Więcej informacji” → „Uruchom mimo to”). Uruchamiaj tylko pliki pobrane z zakładki Releases tego repozytorium.
- Aktualizacje z GitHub Releases nie pobierają ani nie instalują plików.
- Część napisów interfejsu jest dostępna tylko po polsku.
- Testy end-to-end nie nadążają za obecnym układem interfejsu i nie są uruchamiane w CI.

## Dokumentacja i udział

- [Architektura](docs/ARCHITECTURE.md), [system projektowy](docs/DESIGN_SYSTEM.md), [testowanie](docs/TESTING.md)
- [Jak zgłaszać błędy i testować](CONTRIBUTING.md)
- [Zgłaszanie podatności](SECURITY.md)

## Licencja

[MIT](LICENSE)
