# Testowanie

| Komenda               | Co robi                            |
| --------------------- | ---------------------------------- |
| `npm run typecheck`   | TypeScript (main i renderer)       |
| `npm run lint`        | ESLint bez ostrzeżeń               |
| `npm test`            | testy jednostkowe (Vitest)         |
| `npm run build`       | kompilacja do `out/`               |
| `npm run test:e2e`    | kompilacja i Playwright + Electron |
| `npm run screenshots` | zrzuty ekranu do `artifacts/`      |

- `tests/unit/`: `main/`, `renderer/`, `shared/`.
- `tests/e2e/`: scenariusze w prawdziwym oknie Electrona, uruchamiane też w CI.
- Te same scenariusze na spakowanej aplikacji, w PowerShellu. Wydawany `.exe` nie przyjmuje `--inspect`, którego potrzebuje Playwright, więc do testów buduje się wariant z tym jednym bezpiecznikiem włączonym (nie wydawaj go):

  ```powershell
  npm run build
  npx electron-builder --win --config electron-builder.yml --publish never `
    --config.electronFuses.enableNodeCliInspectArguments=true
  $env:PLANETO_E2E_EXE = "$PWD\dist\win-unpacked\PlanetoIDE.exe"
  npx playwright test
  Remove-Item Env:PLANETO_E2E_EXE
  ```

## Ręczne sprawdzenie instalatora

Instalator działa na prawdziwym profilu użytkownika, więc najlepiej użyć maszyny wirtualnej albo osobnego konta.

1. `npm run package:win` i uruchomienie `dist/PlanetoIDE-Setup-<wersja>.exe`.
2. Sprawdź skróty, menu kontekstowe, `planeto .` w nowym terminalu i ponowną instalację.
3. Otwórz folder, edytuj i zapisz plik, sprawdź terminal, Git i dzwonek powiadomień.
4. Odinstaluj, raz zostawiając ustawienia, a raz je usuwając.

## Sprawdzenie aktualizacji bez publikowania wydań

1. Zbuduj dwie wersje z kopią `electron-builder.yml`, w której `publish` wskazuje `provider: generic` i `url: http://127.0.0.1:8123`.
2. Zainstaluj starszą, a `latest.yml`, instalator i `.blockmap` nowszej wystaw dowolnym statycznym serwerem HTTP obsługującym zakresy (`Range`).
3. Sprawdź pobieranie, restart z niezapisanym plikiem, instalację przy zamknięciu, wyłączony serwer i uszkodzony plik.

Nie wydawaj plików zbudowanych z taką konfiguracją.
