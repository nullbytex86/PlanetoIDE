# Testowanie

| Komenda | Co robi |
|---|---|
| `npm run typecheck` | TypeScript (main i renderer) |
| `npm run lint` | ESLint bez ostrzeżeń |
| `npm test` | testy jednostkowe (Vitest) |
| `npm run build` | kompilacja do `out/` |
| `npm run test:e2e` | Playwright + Electron |
| `npm run screenshots` | zrzuty ekranu do `artifacts/` |

- `tests/unit/`: `main/`, `renderer/`, `shared/`.
- `tests/e2e/`: scenariusze w prawdziwym oknie Electrona. **Obecnie nieaktualne** względem przeprojektowanego układu (m.in. szukają usuniętego projektu demo), dlatego nie są częścią CI.

## Ręczne sprawdzenie paczki

1. `npm run package:win`.
2. Uruchom `dist/win-unpacked/PlanetoIDE.exe` oraz plik portable.
3. Otwórz folder, edytuj i zapisz plik, sprawdź terminal, Git i dzwonek powiadomień.
