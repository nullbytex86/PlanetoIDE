# Design System

Źródło prawdy dla wartości: `src/renderer/styles/tokens.css`. Ten dokument opisuje znaczenie tokenów i specyfikację komponentów; zmiana wartości wymaga zmiany w obu plikach. Kierunek: Premium Dark Cosmic Developer Environment.

## Użycie

```css
@import 'tailwindcss';
@import './tokens.css';
```

- Fonty importuje `main.tsx` (`@fontsource-variable/inter`, `@fontsource/jetbrains-mono`: wagi 400, 500 i 700).
- Layout: klasy Tailwind (`h-titlebar`, `bg-sidebar`, `border-line`). Własny CSS i style inline: surowe tokeny (`var(--bg-sidebar)`).
- Tokeny są w px. Siatka 4 px to domyślny spacing Tailwind (`p-1` = 4 px), zgodny z `--space-*`.
- `border` w Tailwind 4 ma kolor `currentColor`, więc zawsze dodawaj `border-line` albo `border-line-control`.
- **Pułapka:** granica kontrolek to `border-line-control`. Klasa `border-control` też istnieje, ale bierze kolor z `--fill-control` i jest prawie niewidoczna.
- `rounded-xs…xl` nadpisują domyślne wartości Tailwind.
- Monaco i xterm nie czytają CSS Variables: ich motywy pobierają wartości tokenów w czasie działania.

## Kolory

### Powierzchnie

Cztery poziomy: aplikacja `#090e19` < główny `#0d1423` < drugi `#111a2b` < wyniesiony `#172135`. Lewy panel, edytor i terminal mają własne odcienie.

| Token          | Wartość                | Tailwind         | Użycie                                           |
| -------------- | ---------------------- | ---------------- | ------------------------------------------------ |
| --bg-primary   | #090e19                | `bg-canvas`      | tło aplikacji, przerwy między panelami           |
| --bg-title     | #0d1423                | `bg-titlebar`    | Top Bar, ContextBar                              |
| --bg-activity  | #0d1423                | `bg-activitybar` | activity bar                                     |
| --bg-sidebar   | #101827                | `bg-sidebar`     | lewy panel                                       |
| --bg-panel     | #111a2b                | `bg-panel`       | ogólny korpus panelu, pasek zakładek             |
| --bg-editor    | #0e1524                | `bg-editor`      | edytor, aktywna zakładka                         |
| --bg-elevated  | #172135                | `bg-elevated`    | nagłówek panelu, tooltip                         |
| --bg-card      | #111a2b                | `bg-card`        | karty Thought Stream                             |
| --bg-card-warm | #111a2b                | `bg-card-warm`   | karty „Vibe Check & Tuning”                      |
| --bg-rightbar  | #0d1423                | `bg-rightbar`    | prawy panel                                      |
| --bg-preview   | #090e19                | `bg-preview`     | live preview                                     |
| --bg-terminal  | #101522                | `bg-terminal`    | dolny panel                                      |
| --bg-status    | #0d1423                | `bg-statusbar`   | status bar                                       |
| --bg-input     | #172135                | `bg-input`       | pola tekstowe                                    |
| --bg-popover   | #172135                | `bg-popover`     | menu, popover, dialog                            |
| --bg-overlay   | rgba(5, 8, 15, 0.7)    | `bg-overlay`     | tło pod dialogiem; nie pod tekstem nad podglądem |
| --bg-hud       | rgba(13, 20, 35, 0.92) | `bg-hud`         | HUD, chip statusu i inne elementy nad podglądem  |

### Wypełnienia i obramowania

| Token            | Wartość                   | Tailwind              | Użycie                                                                           |
| ---------------- | ------------------------- | --------------------- | -------------------------------------------------------------------------------- |
| --fill-control   | rgba(255, 255, 255, 0.05) | `bg-control`          | przycisk                                                                         |
| --fill-hover     | rgba(255, 255, 255, 0.06) | `bg-hover`            | hover                                                                            |
| --fill-selected  | rgba(255, 255, 255, 0.1)  | `bg-selected`         | zaznaczenie                                                                      |
| --fill-pressed   | rgba(255, 255, 255, 0.13) | `bg-pressed`          | wciśnięcie                                                                       |
| --fill-accent    | rgba(162, 119, 255, 0.16) | `bg-accent-fill`      | badge, aktywny przełącznik                                                       |
| --border-subtle  | rgba(255, 255, 255, 0.07) | `border-line`         | dekoracja: panele, karty, separatory                                             |
| --border-strong  | rgba(255, 255, 255, 0.13) | `border-line-strong`  | hover kart, popover, HUD                                                         |
| --border-active  | rgba(158, 116, 255, 0.45) | `border-line-active`  | aktywny kafelek, obok drugiego sygnału stanu                                     |
| --border-control | #6b7a96                   | `border-line-control` | pola, suwaki, przełączniki: kontrolki rozpoznawalne tylko po obramowaniu (≥ 3:1) |

Przycisk z czytelną etykietą lub ikoną nie potrzebuje `border-line-control`; wystarcza `border-line`.

### Tekst

| Token            | Wartość | Tailwind            | Zasada                                                                                                       |
| ---------------- | ------- | ------------------- | ------------------------------------------------------------------------------------------------------------ |
| --text-primary   | #e6ecf5 | `text-fg`           | wszędzie                                                                                                     |
| --text-secondary | #a6b1c6 | `text-fg-secondary` | wszędzie poza `bg-overlay` nad podglądem                                                                     |
| --text-muted     | #8591a8 | `text-fg-muted`     | etykiety grup, metadane, placeholder; tylko na powierzchniach i `bg-hud` bez wypełnienia (tabela kontrastów) |
| --text-on-accent | #17141f | `text-on-accent`    | tekst i ikony na wypełnieniu akcentem                                                                        |

Specyfikacja podawała tekst przygaszony `#78859c`; na `#172135` ma za mały kontrast, stąd `#8591a8`.

### Akcenty i statusy

| Token                | Wartość | Tailwind             |
| -------------------- | ------- | -------------------- |
| --accent-purple      | #a277ff | `accent-purple`      |
| --accent-purple-soft | #c4a5ff | `accent-purple-soft` |
| --accent-pink        | #f080cb | `accent-pink`        |
| --accent-cyan        | #60dff5 | `accent-cyan`        |
| --accent-orange      | #ffaa80 | `accent-orange`      |
| --accent-yellow      | #ffd479 | `accent-yellow`      |
| --accent-green       | #48d5a1 | `accent-green`       |
| --accent-blue        | #659dff | `accent-blue`        |
| --status-success     | #48d5a1 | `success`            |
| --status-warning     | #ffc46b | `warning`            |
| --status-error       | #ff9292 | `error`              |
| --status-info        | #7fb4ff | `info`               |
| --status-live        | #f4645f | `live`               |
| --window-close-hover | #c42b1c | `window-close`       |

Nazwy w kolumnie Tailwind łączy się z prefiksem, np. `text-accent-cyan`, `bg-success`.
`--accent-purple`, `--accent-blue`, `--accent-pink` i `--status-live` służą do ikon, linii i wypełnień (≥ 3:1), nie do małego tekstu. Fioletowy tekst i linki: `--accent-purple-soft`.

### Składnia

| Token                | Wartość |
| -------------------- | ------- |
| --syntax-keyword     | #d79bf0 |
| --syntax-string      | #ffb38a |
| --syntax-number      | #ffaa80 |
| --syntax-function    | #f2d18b |
| --syntax-type        | #7fd7e8 |
| --syntax-variable    | #a9c7ff |
| --syntax-property    | #d5dbe8 |
| --syntax-punctuation | #b4bccd |
| --syntax-comment     | #929bb0 |

## Kontrast

Policzone wzorem WCAG 2.x i zaokrąglone w dół. Wymagane: tekst 4.5, ikony i granice kontrolek 3.0. **Pogrubienie** oznacza wartość poniżej progu, czyli niedozwoloną parę. Po zmianie koloru trzeba przeliczyć tabele.

### Tekst na powierzchniach

Gradienty: końce, które nie są osobną powierzchnią. `bg-hud` i `bg-overlay` policzone nad białym podglądem, czyli w najgorszym przypadku, bez pomocy rozmycia.

| Tło                                                            | fg   | fg-secondary | fg-muted | purple-soft | error   | warning | success, green | info    | cyan | orange  | yellow |
| -------------------------------------------------------------- | ---- | ------------ | -------- | ----------- | ------- | ------- | -------------- | ------- | ---- | ------- | ------ |
| `bg-canvas`, `bg-preview`                                      | 16.2 | 8.9          | 6.0      | 9.3         | 8.9     | 12.2    | 10.3           | 9.0     | 12.2 | 10.3    | 13.7   |
| `bg-titlebar`, `bg-activitybar`, `bg-rightbar`, `bg-statusbar` | 15.4 | 8.5          | 5.7      | 8.9         | 8.5     | 11.7    | 9.9            | 8.6     | 11.7 | 9.9     | 13.0   |
| `bg-sidebar`                                                   | 14.9 | 8.2          | 5.5      | 8.6         | 8.2     | 11.3    | 9.5            | 8.3     | 11.3 | 9.5     | 12.6   |
| `bg-editor`                                                    | 15.3 | 8.4          | 5.7      | 8.8         | 8.4     | 11.6    | 9.8            | 8.5     | 11.6 | 9.8     | 12.9   |
| `bg-terminal`                                                  | 15.3 | 8.4          | 5.7      | 8.8         | 8.4     | 11.5    | 9.8            | 8.5     | 11.6 | 9.8     | 12.9   |
| `bg-panel`, `bg-card`, `bg-card-warm`                          | 14.6 | 8.0          | 5.4      | 8.4         | 8.1     | 11.0    | 9.3            | 8.1     | 11.0 | 9.3     | 12.3   |
| `bg-elevated`, `bg-input`, `bg-popover`                        | 13.5 | 7.4          | 5.0      | 7.7         | 7.4     | 10.2    | 8.6            | 7.5     | 10.2 | 8.6     | 11.4   |
| gradient-app, koniec                                           | 15.9 | 8.7          | 5.9      | 9.1         | 8.8     | 12.0    | 10.1           | 8.9     | 12.0 | 10.1    | 13.4   |
| gradient-rightbar, koniec                                      | 15.5 | 8.5          | 5.8      | 8.9         | 8.6     | 11.7    | 9.9            | 8.6     | 11.7 | 9.9     | 13.1   |
| gradient-panel-header, koniec                                  | 13.7 | 7.5          | 5.1      | 7.9         | 7.6     | 10.4    | 8.8            | 7.7     | 10.4 | 8.8     | 11.6   |
| gradient-preview, środek                                       | 14.4 | 7.9          | 5.4      | 8.3         | 8.0     | 10.9    | 9.2            | 8.0     | 10.9 | 9.2     | 12.2   |
| gradient-prompt-card, początek                                 | 13.3 | 7.3          | 4.9      | 7.6         | 7.3     | 10.0    | 8.5            | 7.4     | 10.1 | 8.5     | 11.2   |
| gradient-prompt-card, koniec                                   | 14.2 | 7.8          | 5.3      | 8.1         | 7.8     | 10.7    | 9.0            | 7.9     | 10.7 | 9.1     | 12.0   |
| `bg-hud` nad bielą                                             | 12.6 | 6.9          | 4.7      | 7.2         | 6.9     | 9.5     | 8.0            | 7.0     | 9.5  | 8.0     | 10.6   |
| `bg-overlay` nad bielą                                         | 6.5  | **3.6**      | **2.4**  | **3.7**     | **3.6** | 4.9     | **4.2**        | **3.6** | 4.9  | **4.2** | 5.5    |

### Tekst na wypełnieniach

Wypełnienie nałożone na powierzchnię. Title bar, activity bar, right sidebar, status bar, edytor i terminal są ciemniejsze od sidebara, więc mają wartości nie gorsze niż sidebar.

| Tło                                           | fg   | fg-secondary | fg-muted | purple-soft | error | warning | success, green | info | cyan | orange | yellow |
| --------------------------------------------- | ---- | ------------ | -------- | ----------- | ----- | ------- | -------------- | ---- | ---- | ------ | ------ |
| `bg-control` na: sidebar                      | 13.1 | 7.2          | 4.9      | 7.5         | 7.2   | 9.9     | 8.4            | 7.3  | 9.9  | 8.4    | 11.1   |
| `bg-control` na: panel, karta                 | 12.8 | 7.0          | 4.8      | 7.4         | 7.1   | 9.7     | 8.2            | 7.1  | 9.7  | 8.2    | 10.8   |
| `bg-control` na: elevated, input, popover     | 11.7 | 6.4          | **4.3**  | 6.7         | 6.5   | 8.8     | 7.5            | 6.5  | 8.8  | 7.5    | 9.9    |
| `bg-control` na: karta promptu                | 11.6 | 6.3          | **4.3**  | 6.6         | 6.4   | 8.7     | 7.4            | 6.4  | 8.7  | 7.4    | 9.8    |
| `bg-control` na: HUD nad bielą                | 10.8 | 5.9          | **4.0**  | 6.2         | 6.0   | 8.2     | 6.9            | 6.0  | 8.2  | 6.9    | 9.1    |
| `bg-hover` na: sidebar                        | 12.8 | 7.0          | 4.7      | 7.3         | 7.0   | 9.6     | 8.1            | 7.1  | 9.6  | 8.1    | 10.8   |
| `bg-hover` na: panel, karta                   | 12.4 | 6.8          | 4.6      | 7.1         | 6.9   | 9.4     | 7.9            | 6.9  | 9.4  | 7.9    | 10.5   |
| `bg-hover` na: elevated, input, popover       | 11.4 | 6.2          | **4.2**  | 6.5         | 6.3   | 8.6     | 7.2            | 6.3  | 8.6  | 7.2    | 9.6    |
| `bg-hover` na: karta promptu                  | 11.2 | 6.1          | **4.2**  | 6.4         | 6.2   | 8.5     | 7.2            | 6.2  | 8.5  | 7.2    | 9.5    |
| `bg-hover` na: HUD nad bielą                  | 10.5 | 5.7          | **3.9**  | 6.0         | 5.8   | 7.9     | 6.7            | 5.8  | 7.9  | 6.7    | 8.9    |
| `bg-selected` na: sidebar                     | 11.3 | 6.2          | **4.2**  | 6.5         | 6.2   | 8.5     | 7.2            | 6.3  | 8.5  | 7.2    | 9.5    |
| `bg-selected` na: panel, karta                | 11.0 | 6.0          | **4.1**  | 6.3         | 6.0   | 8.3     | 7.0            | 6.1  | 8.3  | 7.0    | 9.3    |
| `bg-selected` na: elevated, input, popover    | 10.0 | 5.5          | **3.7**  | 5.7         | 5.5   | 7.5     | 6.4            | 5.5  | 7.5  | 6.4    | 8.4    |
| `bg-selected` na: karta promptu               | 9.9  | 5.4          | **3.7**  | 5.7         | 5.4   | 7.4     | 6.3            | 5.5  | 7.4  | 6.3    | 8.3    |
| `bg-selected` na: HUD nad bielą               | 9.2  | 5.0          | **3.4**  | 5.3         | 5.1   | 6.9     | 5.9            | 5.1  | 6.9  | 5.9    | 7.8    |
| `bg-pressed` na: sidebar                      | 10.2 | 5.6          | **3.8**  | 5.8         | 5.6   | 7.7     | 6.5            | 5.7  | 7.7  | 6.5    | 8.6    |
| `bg-pressed` na: panel, karta                 | 9.9  | 5.4          | **3.7**  | 5.7         | 5.5   | 7.5     | 6.3            | 5.5  | 7.5  | 6.3    | 8.4    |
| `bg-pressed` na: elevated, input, popover     | 9.0  | 4.9          | **3.3**  | 5.2         | 5.0   | 6.8     | 5.7            | 5.0  | 6.8  | 5.7    | 7.6    |
| `bg-pressed` na: karta promptu                | 8.9  | 4.9          | **3.3**  | 5.1         | 4.9   | 6.7     | 5.7            | 5.0  | 6.7  | 5.7    | 7.5    |
| `bg-pressed` na: HUD nad bielą                | 8.3  | 4.6          | **3.1**  | 4.8         | 4.6   | 6.3     | 5.3            | 4.6  | 6.3  | 5.3    | 7.0    |
| `bg-accent-fill` na: sidebar                  | 11.9 | 6.5          | **4.4**  | 6.8         | 6.6   | 9.0     | 7.6            | 6.6  | 9.0  | 7.6    | 10.1   |
| `bg-accent-fill` na: panel, karta             | 11.6 | 6.4          | **4.3**  | 6.7         | 6.4   | 8.8     | 7.4            | 6.5  | 8.8  | 7.4    | 9.8    |
| `bg-accent-fill` na: elevated, input, popover | 10.7 | 5.9          | **4.0**  | 6.1         | 5.9   | 8.1     | 6.8            | 5.9  | 8.1  | 6.8    | 9.0    |
| `bg-accent-fill` na: karta promptu            | 10.6 | 5.8          | **3.9**  | 6.1         | 5.8   | 8.0     | 6.7            | 5.9  | 8.0  | 6.8    | 8.9    |
| `bg-accent-fill` na: HUD nad bielą            | 10.0 | 5.5          | **3.7**  | 5.7         | 5.5   | 7.5     | 6.3            | 5.5  | 7.5  | 6.4    | 8.4    |

Wniosek: `text-fg-muted` nie może leżeć na wypełnieniu, z wyjątkiem `bg-control` i `bg-hover` w sidebarze i panelach oraz na ciemniejszych powierzchniach. W wierszu, który może być zaznaczony, metadane mają `text-fg-secondary`.

### Ikony i granice kontrolek (próg 3.0)

| Tło                                                            | accent-purple | accent-blue | accent-pink | live    | line-control | focus ring |
| -------------------------------------------------------------- | ------------- | ----------- | ----------- | ------- | ------------ | ---------- |
| `bg-canvas`, `bg-preview`                                      | 6.0           | 7.1         | 7.9         | 6.2     | 4.4          | 9.3        |
| `bg-titlebar`, `bg-activitybar`, `bg-rightbar`, `bg-statusbar` | 5.7           | 6.8         | 7.5         | 5.9     | 4.2          | 8.9        |
| `bg-sidebar`                                                   | 5.5           | 6.6         | 7.3         | 5.7     | 4.1          | 8.6        |
| `bg-editor`                                                    | 5.7           | 6.7         | 7.5         | 5.9     | 4.2          | 8.8        |
| `bg-terminal`                                                  | 5.7           | 6.7         | 7.5         | 5.9     | 4.2          | 8.8        |
| `bg-panel`, `bg-card`, `bg-card-warm`                          | 5.4           | 6.4         | 7.1         | 5.6     | 4.0          | 8.4        |
| `bg-elevated`, `bg-input`, `bg-popover`                        | 5.0           | 5.9         | 6.6         | 5.2     | 3.7          | 7.7        |
| gradient-app, koniec                                           | 5.9           | 7.0         | 7.8         | 6.1     | 4.3          | 9.1        |
| gradient-rightbar, koniec                                      | 5.8           | 6.8         | 7.6         | 6.0     | 4.2          | 8.9        |
| gradient-panel-header, koniec                                  | 5.1           | 6.0         | 6.7         | 5.3     | 3.7          | 7.9        |
| gradient-preview, środek                                       | 5.4           | 6.4         | 7.0         | 5.5     | 3.9          | 8.3        |
| gradient-prompt-card, początek                                 | 5.0           | 5.9         | 6.5         | 5.1     | 3.6          | 7.6        |
| gradient-prompt-card, koniec                                   | 5.3           | 6.2         | 6.9         | 5.4     | 3.9          | 8.1        |
| `bg-hud` nad bielą                                             | 4.7           | 5.5         | 6.1         | 4.8     | 3.4          | 7.2        |
| `bg-overlay` nad bielą                                         | **2.4**       | **2.9**     | 3.2         | **2.5** | **1.8**      | 3.7        |
| `bg-control` na: sidebar                                       | 4.9           | 5.8         | 6.4         | 5.0     | 3.6          | 7.5        |
| `bg-control` na: panel, karta                                  | 4.8           | 5.6         | 6.2         | 4.9     | 3.5          | 7.4        |
| `bg-control` na: elevated, input, popover                      | 4.4           | 5.2         | 5.7         | 4.5     | 3.2          | 6.7        |
| `bg-control` na: karta promptu                                 | 4.3           | 5.1         | 5.6         | 4.4     | 3.1          | 6.6        |
| `bg-control` na: HUD nad bielą                                 | 4.0           | 4.8         | 5.3         | 4.2     | **2.9**      | 6.2        |
| `bg-hover` na: sidebar                                         | 4.7           | 5.6         | 6.2         | 4.9     | 3.5          | 7.3        |
| `bg-hover` na: panel, karta                                    | 4.6           | 5.5         | 6.1         | 4.8     | 3.4          | 7.1        |
| `bg-hover` na: elevated, input, popover                        | 4.2           | 5.0         | 5.5         | 4.4     | 3.1          | 6.5        |
| `bg-hover` na: karta promptu                                   | 4.2           | 4.9         | 5.5         | 4.3     | 3.0          | 6.4        |
| `bg-hover` na: HUD nad bielą                                   | 3.9           | 4.6         | 5.1         | 4.0     | **2.8**      | 6.0        |
| `bg-selected` na: sidebar                                      | 4.2           | 4.9         | 5.5         | 4.3     | 3.0          | 6.5        |
| `bg-selected` na: panel, karta                                 | 4.1           | 4.8         | 5.3         | 4.2     | 3.0          | 6.3        |
| `bg-selected` na: elevated, input, popover                     | 3.7           | 4.4         | 4.9         | 3.8     | **2.7**      | 5.7        |
| `bg-selected` na: karta promptu                                | 3.7           | 4.3         | 4.8         | 3.8     | **2.7**      | 5.7        |
| `bg-selected` na: HUD nad bielą                                | 3.4           | 4.0         | 4.5         | 3.5     | **2.5**      | 5.3        |
| `bg-pressed` na: sidebar                                       | 3.8           | 4.5         | 5.0         | 3.9     | **2.8**      | 5.8        |
| `bg-pressed` na: panel, karta                                  | 3.7           | 4.4         | 4.8         | 3.8     | **2.7**      | 5.7        |
| `bg-pressed` na: elevated, input, popover                      | 3.3           | 4.0         | 4.4         | 3.5     | **2.4**      | 5.2        |
| `bg-pressed` na: karta promptu                                 | 3.3           | 3.9         | 4.3         | 3.4     | **2.4**      | 5.1        |
| `bg-pressed` na: HUD nad bielą                                 | 3.1           | 3.6         | 4.0         | 3.2     | **2.2**      | 4.8        |
| `bg-accent-fill` na: sidebar                                   | 4.4           | 5.2         | 5.8         | 4.6     | 3.2          | 6.8        |
| `bg-accent-fill` na: panel, karta                              | 4.3           | 5.1         | 5.7         | 4.5     | 3.2          | 6.7        |
| `bg-accent-fill` na: elevated, input, popover                  | 4.0           | 4.7         | 5.2         | 4.1     | **2.9**      | 6.1        |
| `bg-accent-fill` na: karta promptu                             | 3.9           | 4.7         | 5.2         | 4.1     | **2.9**      | 6.1        |
| `bg-accent-fill` na: HUD nad bielą                             | 3.7           | 4.4         | 4.8         | 3.8     | **2.7**      | 5.7        |

`border-line-control` spełnia próg na każdej powierzchni oprócz `bg-overlay` nad jasnym podglądem. Nie używaj go jako jedynej granicy na `bg-selected`, `bg-pressed` i `bg-accent-fill` ani na żadnym wypełnieniu w HUD.

### Składnia w edytorze

| Tło                                 | keyword | string | number | function | type | variable | property | punctuation | comment |
| ----------------------------------- | ------- | ------ | ------ | -------- | ---- | -------- | -------- | ----------- | ------- |
| `bg-editor`                         | 8.5     | 10.4   | 9.8    | 12.3     | 11.1 | 10.6     | 13.1     | 9.5         | 6.5     |
| bieżący wiersz (`--fill-control`)   | 7.5     | 9.2    | 8.7    | 10.9     | 9.8  | 9.4      | 11.6     | 8.4         | 5.8     |
| zaznaczenie (`--accent-purple` 32%) | 5.1     | 6.3    | 5.9    | 7.4      | 6.7  | 6.4      | 7.9      | 5.7         | **3.9** |

### Pozostałe pary

| Para                                                          | Kontrast | Próg |
| ------------------------------------------------------------- | -------- | ---- |
| `text-on-accent` na `accent-purple`                           | 5.7      | 4.5  |
| biały na `window-close`                                       | 5.6      | 4.5  |
| numer wiersza (`--text-muted` 70%) na `bg-editor`             | **3.4**  | 4.5  |
| uchwyt suwaka na torze                                        | 3.6      | 3.0  |
| obramowanie karty promptu, cyan, na `bg-rightbar`             | 11.7     | 3.0  |
| obramowanie karty promptu, fiolet, na końcu gradient-rightbar | 5.8      | 3.0  |
| znacznik gałki na jej najjaśniejszym punkcie                  | 7.9      | 3.0  |

Znane braki, oba w `features/editor/theme.ts` (właściciel: editor-engineer, W1): numery wierszy powinny mieć `--text-muted` bez obniżonego krycia, a zaznaczenie mniejsze krycie, żeby komentarz pozostał czytelny.

## Gradienty, cienie, glow

| Token                                         | Tailwind                                            | Użycie                                                              |
| --------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------- |
| --gradient-app                                | `bg-gradient-app`                                   | tło okna                                                            |
| --gradient-sidebar                            | `bg-gradient-sidebar`                               | lewy panel                                                          |
| --gradient-rightbar                           | `bg-gradient-rightbar`                              | prawy panel                                                         |
| --gradient-panel-header                       | `bg-gradient-panel-header`                          | nagłówki paneli                                                     |
| --gradient-terminal                           | `bg-gradient-terminal`                              | dolny panel; jednolity `#101522`, żeby nie odcinał się od tła xterm |
| --gradient-preview                            | `bg-gradient-preview`                               | tło preview przed załadowaniem                                      |
| --gradient-prompt-card                        | `bg-gradient-prompt-card`                           | wnętrze karty promptu: #10233a → #1e1838                            |
| --gradient-prompt-card-border                 | `bg-gradient-prompt-card-border`                    | obramowanie karty promptu: cyan #60dff5 → fiolet #a277ff            |
| --gradient-composer, --gradient-prompt-border | `bg-gradient-composer`, `bg-gradient-prompt-border` | stary composer; wskazują na dwa tokeny powyżej, do usunięcia w W2   |
| --gradient-brand                              | `bg-gradient-brand`                                 | akcent marki                                                        |
| --gradient-slider                             | `bg-gradient-slider`                                | wypełnienie suwaka                                                  |
| --gradient-knob                               | `bg-gradient-knob`                                  | gałka                                                               |
| --elevation-card, --elevation-panel           | `shadow-card`, `shadow-panel`                       | przezroczyste: karty i panele nie mają cienia                       |
| --elevation-popover                           | `shadow-popover`                                    | menu, popovery, dialogi                                             |
| --glow-prompt                                 | `shadow-glow-prompt`                                | karta promptu                                                       |
| --glow-prompt-focus                           | `shadow-glow-prompt-focus`                          | karta promptu z fokusem                                             |
| --glow-accent                                 | `shadow-glow-accent`                                | aktywny element                                                     |
| --glow-planet                                 | `shadow-glow-planet`                                | planety                                                             |
| --glass-blur (16px)                           | `backdrop-blur-glass`                               | popover, dialog                                                     |
| --hud-blur (12px)                             | `backdrop-blur-hud`                                 | HUD nad podglądem; 0px, jeśli obniża FPS                            |

Glow tylko przy prompcie, planetach i aktywnych elementach, bez neonowego efektu. Wyniesienie pokazują kolor powierzchni i obramowanie. W `--elevation-*` nie wpisuj `none`: unieważnia całą listę cieni składaną przez Tailwind, razem z fokusem.

## Kształt i odstępy

| Token         | Wartość | Tailwind       | Użycie                                        |
| ------------- | ------- | -------------- | --------------------------------------------- |
| --corner-xs   | 4px     | `rounded-xs`   | chipy, próbki                                 |
| --corner-sm   | 6px     | `rounded-sm`   | przyciski, pola, wiersze listy                |
| --corner-md   | 8px     | `rounded-md`   | karty, karta promptu, HUD, ikona activity bar |
| --corner-lg   | 10px    | `rounded-lg`   | panele                                        |
| --corner-xl   | 10px    | `rounded-xl`   | dialog; nazwa zostaje, wartość jak `lg`       |
| --corner-full | 9999px  | `rounded-full` | kółka, suwaki                                 |

`--space-0-5` 2px, `--space-1` 4px, `--space-1-5` 6px, `--space-2` 8px, `--space-3` 12px, `--space-4` 16px, `--space-5` 20px, `--space-6` 24px, `--space-8` 32px.

## Typografia

`--family-ui` (`font-sans`): Inter Variable. `--family-code` (`font-mono`): JetBrains Mono.

| Rozmiar / interlinia        | Wartość     | Tailwind       | Użycie                                             |
| --------------------------- | ----------- | -------------- | -------------------------------------------------- |
| --fs-caption / --lh-caption | 11px / 16px | `text-caption` | badge, status bar                                  |
| --fs-label / --lh-label     | 12px / 16px | `text-label`   | menu, etykiety grup, breadcrumbs, etykieta metryki |
| --fs-body / --lh-body       | 13px / 20px | `text-body`    | domyślny tekst UI, nagłówki paneli (600)           |
| --fs-code / --lh-code       | 14px / 22px | `text-code`    | edytor                                             |
| --fs-heading / --lh-heading | 15px / 20px | `text-heading` | marka w ContextBar (700)                           |
| --fs-prompt / --lh-prompt   | 16px / 24px | `text-prompt`  | stary composer                                     |
| --fs-brand / --lh-brand     | 20px / 24px | `text-brand`   | stary nagłówek marki                               |

Wagi: `--fw-regular` 400, `--fw-medium` 500, `--fw-semibold` 600, `--fw-bold` 700 (`font-normal`, `font-medium`, `font-semibold`, `font-bold`).

## Wymiary

Szerokości i wysokości paneli liczy `layout/autoSize.ts`, a granice są w `PANEL_SIZE_LIMITS`. Tokeny paneli mają wartości automatyczne dla okna 1920×1080.

| Token                                            | Wartość                                                      | Tailwind (`h-`, `w-`, `size-`, `p-`, `gap-`) |
| ------------------------------------------------ | ------------------------------------------------------------ | -------------------------------------------- |
| --size-titlebar                                  | 36px                                                         | `titlebar`                                   |
| --size-contextbar                                | 44px                                                         | `contextbar`                                 |
| --size-window-control                            | 46px                                                         | `window-control`                             |
| --size-brand-header                              | 60px (do usunięcia razem z nagłówkiem marki)                 | `brand-header`                               |
| --size-activitybar                               | 48px                                                         | `activitybar`                                |
| --size-sidebar                                   | 240px                                                        | `sidebar`                                    |
| --size-sidebar-min / --size-sidebar-max          | 200px / 480px                                                | —                                            |
| --size-rightbar                                  | 340px                                                        | `rightbar`                                   |
| --size-rightbar-min / --size-rightbar-max        | 280px / 640px                                                | —                                            |
| --size-bottom-panel                              | 240px                                                        | `bottom-panel`                               |
| --size-bottom-panel-min                          | 96px                                                         | —                                            |
| --size-statusbar                                 | 26px                                                         | `statusbar`                                  |
| --size-center-padding                            | 8px                                                          | `center`                                     |
| --size-panel-gap                                 | 8px                                                          | `panel-gap`                                  |
| --size-panel-header                              | 32px                                                         | `panel-header`                               |
| --size-tab                                       | 32px                                                         | `tab`                                        |
| --size-breadcrumbs                               | 26px                                                         | `breadcrumbs`                                |
| --size-row                                       | 32px                                                         | `row`                                        |
| --size-row-compact                               | 24px                                                         | `row-compact`                                |
| --size-prompt-card-border                        | 2px                                                          | —                                            |
| --size-control                                   | 28px                                                         | `control`                                    |
| --size-activity-item                             | 36px                                                         | `activity-item`                              |
| --size-composer-max                              | clamp(760px, 46vw, 1040px) (`global.css`; do usunięcia w W2) | `composer`                                   |
| --size-composer-min-height                       | 128px (do usunięcia w W2)                                    | `composer-height`                            |
| --size-composer-border                           | 2px (do usunięcia w W2)                                      | —                                            |
| --size-stream-card                               | 300px (do usunięcia w W2)                                    | `stream-card`                                |
| --size-stream-card-height                        | 72px (do usunięcia w W2)                                     | `stream-card-height`                         |
| --size-metric-card-height                        | 52px                                                         | `metric-card`                                |
| --size-slider-track / --size-slider-thumb        | 4px / 14px                                                   | —                                            |
| --size-knob                                      | 28px                                                         | `knob`                                       |
| --size-minimap                                   | 72px                                                         | `minimap`                                    |
| --size-resize-handle                             | 6px                                                          | `resize-handle`                              |
| --size-scrollbar                                 | 10px                                                         | —                                            |
| --size-icon-sm / --size-icon-md / --size-icon-lg | 14px / 16px / 18px                                           | `icon-sm`, `icon-md`, `icon-lg`              |

Ikony: Lucide, `--icon-stroke` 1.75. Bez emoji.

## Komponenty

### Top Bar

`h-titlebar bg-titlebar`, dolna linia `border-line`. Po lewej logo 18 px i menu `text-label text-fg-secondary` (hover `bg-hover text-fg`, otwarte `bg-selected text-fg`). W środku wstecz/dalej i przycisk szukania: `bg-input border border-line rounded-sm text-label`. Po prawej przełączniki paneli, LayoutPicker i przyciski okna: 46×36, bez promienia, hover `bg-hover`; close hover `bg-window-close` z białą ikoną. Całość to obszar przeciągania, kontrolki są z niego wyłączone.

### Menu, popover, paleta

`bg-popover border border-line-strong rounded-md shadow-popover`. Pozycja `h-row-compact rounded-sm px-2 text-label`; aktywna `bg-selected text-fg`. Skrót po prawej: `text-fg-secondary`, bo leży też na `bg-selected`. Pozycja wyłączona pokazuje powód tym samym kolorem, bez przygaszania powodu.

### ContextBar

`h-contextbar bg-titlebar`, dolna linia. Logo 24 px, „PlanetoIDE” `text-heading font-bold`. Chipy: wysokość 24 px, `rounded-sm bg-control border border-line text-label`, ikona statusu 14 px i tekst; sam kolor nie wystarcza.

### Activity bar

`w-activitybar bg-activitybar`, prawa linia. Przycisk 36×36, `rounded-md`, ikona 18 px, odstęp 6 px, górny padding 8 px. Domyślnie `text-fg-secondary`; hover `bg-hover text-fg`; aktywny `bg-selected` z ikoną `accent-orange`. Settings i konto na dole.

### Lewy panel

`bg-sidebar` lub gradient, padding 8 px. Nagłówek „Explorer” `text-body font-semibold`, pod nim nazwa projektu i `Demo`, narzędzia i filtr. Wiersz drzewa: `h-row-compact rounded-sm text-body`, ikona 14–16 px, wcięcie 12 px na poziom; hover `bg-hover`; aktywny `bg-selected`. Typy plików: js `accent-yellow`, json `accent-orange`, css `accent-blue`, html `accent-cyan`, audio `accent-pink`.

### Panele i zakładki

Panel: `rounded-lg border border-line overflow-hidden`, bez cienia. Nagłówek: `h-panel-header bg-gradient-panel-header`, padding poziomy 12 px, ikona 14 px, tytuł `text-body font-semibold`, akcje po prawej.
Zakładka: `h-tab`, padding poziomy 12 px, `text-body`. Nieaktywna `text-fg-secondary`, hover `bg-hover`; aktywna `bg-editor text-fg` z linią 2 px `accent-purple` u góry. Zamknięcie 18×18, widoczne na hover, przy fokusie i w aktywnej zakładce. Niezapisany plik: kropka 8 px i informacja w `aria-label`. Breadcrumbs: `h-breadcrumbs text-label text-fg-muted`.

### Karty

`rounded-md border border-line`, padding 10–12 px, bez cienia. Klikalna: hover `border-line-strong` i `bg-hover` nad tłem; pressed skala `--motion-press-scale`.

### Pola tekstowe

`h-control rounded-sm bg-input border border-line-control`, placeholder `text-fg-muted`. Fokus: focus ring. Błąd: `border-error`, ikona i tekst.

### Karta promptu

Klasa `.prompt-card` z `styles/global.css` daje obramowanie z gradientem 2 px, wnętrze, promień 8 px, glow i focus ring, gdy fokus ma `textarea` w środku. Samo pole ma wtedy `outline-none bg-transparent`. Padding 12 px. Etykieta „What are we vibing on today?” `text-body font-semibold`, pole `text-body`, placeholder `text-fg-secondary`. Na dole Prompt History i Context: `h-control rounded-sm bg-control border border-line text-label text-fg`. Send: pusty prompt `bg-control text-fg-secondary`, gotowy `bg-accent-purple text-on-accent`.

### Prawy panel (AI)

`bg-gradient-rightbar`, lewa linia, padding 8 px, odstęp między sekcjami 8 px. Nagłówki sekcji `text-label font-semibold`. Aktywny provider: `border-line-active bg-accent-fill`; lista niepołączonych jest zwykłym tekstem `text-fg-secondary`, bez hover. Thought Stream: karty jedna pod drugą na całą szerokość, `bg-card border-line rounded-md`, tytuł `text-label font-semibold`, treść `text-label text-fg-secondary`, akcje pod treścią. Dane mockowe mają badge „Demo”.

### HUD nad podglądem

`bg-hud backdrop-blur-hud border border-line-strong rounded-md`, padding 8 px, bez cienia, poza iframe. Przyciski `size-control` jak IconButton. Etykiety `text-label text-fg`; `text-fg-muted` tylko poza wypełnieniami. Wykres: linia 1.5 px `accent-purple`, wypełnienie `accent-fill`. Chip „Live Vibe Render” i dolne przyciski: to samo szkło, `rounded-sm h-control`, kropka 8 px `bg-live` obok tekstu statusu.

### Edytor

Kod `font-mono text-code`. Widgety w kodzie: `bg-control border-line rounded-sm`, próbka koloru 26×26 `rounded-xs`. Podział z podglądem 50% / 50%, gap 8 px.

### Vibe Check & Tuning

Zwijana sekcja pod AI. Karta metryki: `min-h-metric-card bg-card-warm`, ikona 18 px, etykieta `text-label text-fg-secondary`, wartość `text-body font-semibold`. Wartości niebędące pomiarem mają badge „Demo”.

### Badge Demo / Preview

Wysokość 16 px, padding poziomy 6 px, `rounded-xs bg-accent-fill text-accent-purple-soft text-caption font-medium`.

### Suwaki i gałki

Tor 4 px `rounded-full` w kolorze `--slider-track` (= `--border-control`), wypełnienie `--gradient-slider`, uchwyt 14 px `--slider-thumb` (#e6ecf5), obszar trafienia min. 24 px. Wartość jest zawsze podana także liczbą, bo wypełnienie i tor różnią się głównie barwą. Hover: uchwyt w skali 1.1; fokus: focus ring wokół uchwytu. Natywny `input type="range"` z etykietą i wartością. Gałka 28 px `--gradient-knob`, znacznik 2×8 px `--text-primary`, zakres −135°…135°; jest dekoracyjnym odbiciem suwaka (`aria-hidden`).

### Dolny panel

`bg-gradient-terminal`, szerokość edytora i podglądu. Nagłówek `h-panel-header` z zakładkami; aktywna `text-fg` z linią 2 px `accent-purple` na dole. Treść `font-mono text-body`, padding 8–12 px.

### Status bar

`h-statusbar bg-statusbar`, górna linia, `text-caption text-fg-secondary`. Elementy o pełnej wysokości, padding poziomy 8 px, ikona 14 px, hover `bg-hover`. Błąd i ostrzeżenie: ikona w kolorze statusu i liczba.

### Scrollbar i uchwyty

Scrollbar `--size-scrollbar`, uchwyt `--scrollbar-thumb` (rgba(255, 255, 255, 0.16)), hover `--scrollbar-thumb-hover` (rgba(255, 255, 255, 0.28)). Uchwyt zmiany rozmiaru: strefa 6 px, linia 2 px `accent-purple` na hover, przy fokusie i przeciąganiu.

## Ruch

| Token                  | Wartość                        | Tailwind                                      |
| ---------------------- | ------------------------------ | --------------------------------------------- |
| --duration-fast        | 120ms                          | `duration-fast` (domyślne dla `transition-*`) |
| --duration-base        | 180ms                          | `duration-base`                               |
| --duration-slow        | 280ms                          | `duration-slow`                               |
| --duration-ambient     | 6s                             | —                                             |
| --easing-standard      | cubic-bezier(0.2, 0.8, 0.2, 1) | `ease-standard` (domyślne)                    |
| --easing-exit          | cubic-bezier(0.4, 0, 1, 1)     | `ease-exit`                                   |
| --easing-ambient       | cubic-bezier(0.45, 0, 0.55, 1) | `ease-ambient`                                |
| --motion-shift         | 6px                            | —                                             |
| --motion-press-scale   | 0.97                           | —                                             |
| --motion-ambient-state | running                        | —                                             |

Ruch: tylko transform i opacity; zmiana koloru na hover jest dozwolona. Animacje ozdobne ustawiają `animation-play-state: var(--motion-ambient-state)`. Przy `prefers-reduced-motion: reduce` czasy spadają do 1ms, przesunięcie do 0px, skala do 1, a animacje ozdobne są wstrzymane. Biblioteka Motion nie czyta tych tokenów i musi obsłużyć tę preferencję sama.

## Warstwy

`--layer-base` 0, `--layer-sticky` 10, `--layer-resize` 20, `--layer-titlebar` 30, `--layer-popover` 40, `--layer-overlay` 50, `--layer-dialog` 60, `--layer-toast` 70, `--layer-tooltip` 80. Tailwind: `z-sticky` … `z-tooltip`.

## Stany i dostępność

- Każda kontrolka: default, hover, active, pressed, focus-visible, disabled, loading, error.
- Fokus: `outline: var(--focus-ring-width) solid var(--focus-ring-color); outline-offset: var(--focus-ring-offset)` (2px, #c4a5ff, 2px). W kontenerach z `overflow: hidden` użyj `shadow-focus-inset` (`--focus-ring-shadow`).
- Disabled: `--disabled-opacity` 0.45 (`opacity-disabled`), bez reakcji na hover.
- Kontrast tekstu ≥ 4.5:1, grafiki i granic kontrolek ≥ 3:1. Stan nigdy nie jest komunikowany samym kolorem.
- Przyciski ikonowe mają `aria-label` i tooltip.

## Logo

- `src/renderer/assets/brand/logo.svg`: od 24 px wzwyż. `logo-small.svg`: grubszy pierścień i większa planeta, poniżej 24 px (favicon, Top Bar).
- Używaj przez `<img>`; obok słowa „PlanetoIDE” z `alt=""`. Przy wklejaniu inline wielu kopii identyfikatory gradientów i masek powtórzą się w dokumencie.
- Tło przezroczyste, przerwa między pierścieniem a planetą jest wycięta maską, więc działa na każdej powierzchni. Nie zmieniaj kolorów, nie obracaj, nie dodawaj cienia.
