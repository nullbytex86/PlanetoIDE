# Architektura PlanetoIDE

## Procesy

- **Main** (`src/main`): okno, lifecycle, protokół `app://` (renderer produkcyjny), handlery IPC, CSP, pliki otwartego folderu i narzędzia.
- **Preload** (`src/preload`): `contextBridge` wystawia wyłącznie `window.planeto: PlanetoApi` (typ z `src/shared/types.ts`).
- **Renderer** (`src/renderer`): React, bez Node.js.

## Struktura

```
src/shared/            kontrakty IPC i typy
src/main/              index, window, security, ipc, protocol, core/ i domeny narzędzi
src/preload/           index (składa API), bridge, moduł na narzędzie
src/renderer/
  layout/ workbench/ components/ui/   powłoka
  features/            editor, explorer, terminal, git, ai, ...
  workbench/integration/  składanie features w sloty powłoki
  state/               store'y Zustand
  services/            dostęp do PlanetoApi + adapter przeglądarkowy
  styles/ assets/
tests/{unit,e2e}/  scripts/
```

## Zależności modułów

`shared` ← wszyscy. `features/*` komunikują się przez store'y w `state/`. `workbench` składa features (kompozycja), features nie importują `workbench`. Każdy panel ma własny Error Boundary.

## Przepływ danych

- **Pliki:** `state/workspaceStore` → `services/planeto` → IPC → `src/main/workspace` → dysk; zmiany z zewnątrz: watcher → `workspace:change` → store. Bez otwartego folderu i w przeglądarce store używa danych demonstracyjnych.
- **Narzędzia:** store narzędzia → `planeto.<narzędzie>` → IPC → domena w `src/main/<narzędzie>` → proces potomny lub worker; wyniki strumieniowe wracają zdarzeniami. Domeny dostają otwarty folder od `src/main/workspace` i zwalniają zasoby przy jego zmianie.
- **Polecenia:** menu, paleta i skróty korzystają z jednego rejestru w `workbench/commands/`.
- **Discord:** store'y → `features/discord/presence.ts` (usuwa ukryte dane) → `planeto.discord.update` → walidacja w `src/main/discord` → lokalny pipe Discorda.
- **Aktualizacje:** store → `planeto.updates` → `src/main/updates/service.ts` (stany, preferencje, historia) → port `electron-updater.ts` → GitHub Releases. Repozytorium pochodzi z `app-update.yml` wbudowanego przy pakowaniu. Aktualizuje się tylko zainstalowana aplikacja; przebudowa ze źródeł (`local-build.ts`) istnieje wyłącznie w trybie deweloperskim.
- **Konto i wydania:** store → `planeto.account` → `src/main/account`. `github.ts` loguje przez `git credential` (Git Credential Manager), `publish.ts` tworzy commit wydania w osobnym indeksie i wysyła go z tagiem. Przebudowa lokalna nie wymaga konta. Przed publikacją main pyta GitHuba o konto i porównuje jego numer z `OWNER_ID`; o samym wydaniu decydują uprawnienia do repozytorium i warunek w `release.yml`.
- **Xcode (tylko macOS):** `state/xcodeStore` → `planeto.xcode` → `src/main/xcode` → `xcodebuild` i `xcrun simctl`. Ekran symulatora to kolejne zrzuty z `simctl`. Budowanie uruchamia kod projektu, więc pierwsze w danym folderze wymaga zgody.

## Systemy

Różnice między Windows a macOS są w main, obok kodu dla Windows: `terminal/posix-profiles.ts` (powłoki), `core/login-path.ts` (`PATH` z powłoki logowania, bo aplikacja z Findera go nie ma), `music/macSpotify.ts` i `mac-menu.ts`. Renderer pyta `src/renderer/platform.ts`. Na macOS aktualizacje są ręczne (`manual` w `updates/service.ts`), bo automatyczne wymagają certyfikatu Apple.

## Start i odzyskiwanie

`src/main/bootstrap.ts` to mały punkt wejścia: pilnuje jednej instancji i liczy nieudane uruchomienia po aktualizacji, zanim załaduje resztę aplikacji. Gdy nowa wersja nie dochodzi do startu, proponuje uruchomienie zachowanego instalatora poprzedniej. Niezapisane zmiany są okresowo kopiowane do `userData` (`src/main/workspace/backups.ts`) i przywracane po awarii. Instalator i jego dodatki opisuje `build/installer.nsh`.

## Kontrakty IPC

Kanały są stałymi w `src/shared/`; każdy handler sprawdza `senderFrame` (główna ramka, dozwolony origin) i argumenty. Brak generycznego `invoke(channel)`. Przewidywalne niepowodzenia to `OperationResult` z `ok: false`, nie wyjątki.

## Granice bezpieczeństwa

- Pliki projektu: renderer zna tylko `workspaceId` i ścieżki względne. Main sprawdza każdą ścieżkę leksykalnie i przez `realpath`; linki, `.git` i `userData` są niedostępne. Usuwanie tylko do kosza, po potwierdzeniu.
- Otwarty projekt jest niezaufany. Programy, argumenty i `cwd` ustala main; konfiguracja projektu nie może niczego uruchomić bez zgody w natywnym dialogu.
- Okno: nawigacja i `window.open` zablokowane; uprawnienia (kamera, mikrofon, schowek itd.) odrzucane.
- CSP produkcyjny ogranicza skrypty do `'self'`; `style-src 'unsafe-inline'` jest wyjątkiem dla Monaco i stylów inline.
- Sekrety: tylko w main, `safeStorage`. Token GitHuba trzyma Git Credential Manager; aplikacja go nie zapisuje.
