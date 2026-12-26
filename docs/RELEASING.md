# Prywatny kod, publiczne aktualizacje

Zainstalowana aplikacja pobiera aktualizacje bez logowania z `nullbytex86/PlanetoIDE` (wpis `publish` w `electron-builder.yml`). Samo przełączenie tego repozytorium na prywatne **odcięłoby aktualizacje** wszystkim. Dlatego kod przenosi się do prywatnego repozytorium, a pod dotychczasową nazwą powstaje publiczne, w którym są tylko wydania. Zainstalowane kopie nie wymagają żadnej zmiany.

## Czego to nie zapewnia

- Kod opublikowany dotąd na licencji MIT zostaje na tej licencji. Kto go pobrał lub sforkował, nadal go ma; publiczne forki nie znikają.
- Instalator zawiera zbudowaną aplikację. Kod jest zminifikowany i bez source map, ale `app.asar` można rozpakować i analizować.

## Przejście

Między krokiem 1 a 4 sprawdzanie aktualizacji może kończyć się błędem, więc wykonaj je jedno po drugim.

1. **Zmień nazwę** obecnego repozytorium na `PlanetoIDE-source` (Settings → General).
2. **Od razu przestaw adres w każdym klonie.** Po kroku 4 stary adres prowadzi do publicznego repozytorium, więc `git push` wysłałby kod właśnie tam:

   ```bash
   git remote set-url origin https://github.com/nullbytex86/PlanetoIDE-source.git
   ```

3. Ustaw `PlanetoIDE-source` jako **Private** (Settings → Danger Zone).
4. Utwórz publiczne `nullbytex86/PlanetoIDE` z samym `README.md` (bez kodu) i przenieś co najmniej najnowsze wydanie (tu `v0.2.3`):

   ```bash
   gh repo create nullbytex86/PlanetoIDE --public --add-readme
   gh release download v0.2.3 -R nullbytex86/PlanetoIDE-source -D ../planetoide-0.2.3
   gh release create v0.2.3 -R nullbytex86/PlanetoIDE --title "PlanetoIDE 0.2.3" --notes "PlanetoIDE 0.2.3" ../planetoide-0.2.3/PlanetoIDE-Setup-0.2.3.exe ../planetoide-0.2.3/PlanetoIDE-Setup-0.2.3.exe.blockmap ../planetoide-0.2.3/latest.yml ../planetoide-0.2.3/SHA256SUMS.txt
   ```

5. Utwórz [fine-grained token](https://github.com/settings/personal-access-tokens/new): dostęp **tylko** do `nullbytex86/PlanetoIDE`, uprawnienie **Contents: Read and write**.
6. W `PlanetoIDE-source` (Settings → Secrets and variables → Actions) dodaj:
   - zmienną `RELEASES_REPO` o wartości `nullbytex86/PlanetoIDE`,
   - sekret `RELEASES_TOKEN` z tokenem z kroku 5.

Dalej wydajesz tak jak dotąd: tag w `PlanetoIDE-source`. Token wygasa; po wygaśnięciu utwórz nowy i podmień sekret.

## Żeby tylko właściciel mógł wydawać

- Workflow publikuje wyłącznie, gdy tag wypchnął i uruchomił właściciel repozytorium.
- Nie dodawaj współpracowników z prawem zapisu do żadnego z dwóch repozytoriów.
- Włącz na koncie GitHub passkey lub 2FA. Instalator nie jest podpisany, więc kto przejmie konto, ten może wydać aktualizację.
- Tokenu i haseł nie zapisuj w plikach projektu.

## Skutki uboczne

- Prywatne repozytorium ma limit darmowych minut GitHub Actions, a minuty na Windows i zwłaszcza na macOS zużywają go szybciej. Wydanie buduje się na obu.
- Issues, gwiazdki i licznik pobrań zostają przy repozytorium z kodem. W nowym włącz Issues i prywatne zgłaszanie podatności, bo prowadzą tam linki z dokumentacji.
