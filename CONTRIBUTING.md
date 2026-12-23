# Jak pomóc w rozwoju PlanetoIDE

## Testowanie

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

Szczegóły: [docs/TESTING.md](docs/TESTING.md).

## Zgłaszanie błędów

Otwórz [issue](https://github.com/nullbytex86/PlanetoIDE/issues/new/choose) i podaj:

- wersję PlanetoIDE i rodzaj paczki (instalator, win-unpacked, `npm run dev`),
- wersję Windows,
- kroki do odtworzenia, wynik oczekiwany i faktyczny.

Przed wysłaniem usuń z logów i zrzutów ekranu klucze API, ścieżki z nazwą użytkownika i inne dane prywatne. Podatności zgłaszaj zgodnie z [SECURITY.md](SECURITY.md), nie w publicznym issue.

## Pull requesty

- Jeden temat na PR.
- Przed wysłaniem muszą przejść: typecheck, lint, testy i build.
- Zmiana zachowania wymaga testu.
- Renderer nie ma dostępu do Node.js; nowe możliwości dodawaj przez walidowany kanał IPC.
