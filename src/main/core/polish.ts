/**
 * Polish wording of the texts the main process shows: failure messages, native dialogs and
 * status lines. The English text is the key, as in the renderer's dictionary.
 */
export const POLISH: Readonly<Record<string, string>> = {
  // Requests
  'The request was rejected.': 'Żądanie zostało odrzucone.',
  'The request has invalid arguments.': 'Żądanie ma nieprawidłowe argumenty.',
  'The operation failed.': 'Operacja się nie powiodła.',
  'Please wait a moment and try again.': 'Poczekaj chwilę i spróbuj ponownie.',
  'There is no window.': 'Nie ma okna.',
  'There is no pending close request.': 'Nie ma oczekującego żądania zamknięcia.',
  'Developer tools are not available in this build.':
    'Narzędzia deweloperskie nie są dostępne w tej kompilacji.',
  'Another dialog is already open.': 'Otwarte jest już inne okno dialogowe.',

  // Clipboard
  'The window is not focused.': 'Okno nie jest aktywne.',
  'Not available in the preview. Use the keyboard shortcut.':
    'Niedostępne w podglądzie. Użyj skrótu klawiaturowego.',
  'Use the keyboard shortcut instead.': 'Użyj skrótu klawiaturowego.',

  // Files and folders
  'The folder is no longer open.': 'Folder nie jest już otwarty.',
  'This folder is no longer open.': 'Ten folder nie jest już otwarty.',
  'That folder is no longer open.': 'Tamten folder nie jest już otwarty.',
  'The folder is no longer available.': 'Folder nie jest już dostępny.',
  'No folder was chosen.': 'Nie wybrano folderu.',
  'No project was created.': 'Nie utworzono projektu.',
  'No file was chosen.': 'Nie wybrano pliku.',
  'Nothing was deleted.': 'Niczego nie usunięto.',
  'The item could not be moved to the Recycle Bin.': 'Nie udało się przenieść elementu do Kosza.',
  'This folder is used by PlanetoIDE and cannot be opened.':
    'Z tego folderu korzysta PlanetoIDE i nie można go otworzyć.',
  'This folder is used by PlanetoIDE and cannot be moved.':
    'Z tego folderu korzysta PlanetoIDE i nie można go przenieść.',
  'This location is used by PlanetoIDE.': 'Z tej lokalizacji korzysta PlanetoIDE.',
  'This location is used by PlanetoIDE and cannot be accessed.':
    'Z tej lokalizacji korzysta PlanetoIDE i nie można uzyskać do niej dostępu.',
  'Choose a location inside the project.': 'Wybierz miejsce wewnątrz projektu.',
  'That name cannot be used in a project.': 'Tej nazwy nie można użyć w projekcie.',
  'Choose a folder on a local drive.': 'Wybierz folder na dysku lokalnym.',
  'Links are not followed.': 'Dowiązania nie są śledzone.',
  'The path is not valid.': 'Ścieżka jest nieprawidłowa.',
  'The name is not valid.': 'Nazwa jest nieprawidłowa.',
  'The new path is too long.': 'Nowa ścieżka jest za długa.',
  'The file is larger than 5 MB.': 'Plik jest większy niż 5 MB.',
  'This is not a regular file.': 'To nie jest zwykły plik.',
  'A file or folder with that name already exists.': 'Plik lub folder o tej nazwie już istnieje.',
  'The file is binary or is not valid UTF-8 text.':
    'Plik jest binarny lub nie jest poprawnym tekstem UTF-8.',
  'The file is read-only.': 'Plik jest tylko do odczytu.',
  'The file or folder no longer exists.': 'Plik lub folder już nie istnieje.',
  'Permission was denied.': 'Odmówiono dostępu.',
  'The file operation failed.': 'Operacja na pliku się nie powiodła.',

  // Names of files and folders
  'Enter a name.': 'Wpisz nazwę.',
  'The name is too long.': 'Nazwa jest za długa.',
  'A name cannot contain < > : " / \\ | ? *': 'Nazwa nie może zawierać znaków < > : " / \\ | ? *',
  'The name contains control characters.': 'Nazwa zawiera znaki sterujące.',
  'A name cannot end with a dot or a space.': 'Nazwa nie może kończyć się kropką ani spacją.',
  'This name is reserved by Windows.': 'Ta nazwa jest zarezerwowana przez system Windows.',
  'The .git folder is managed by Git.': 'Folderem .git zarządza Git.',

  // Names of branches
  'Enter a branch name.': 'Wpisz nazwę gałęzi.',
  'The branch name is too long.': 'Nazwa gałęzi jest za długa.',
  'A branch name cannot contain spaces or control characters.':
    'Nazwa gałęzi nie może zawierać spacji ani znaków sterujących.',
  'A branch name cannot contain ~ ^ : ? * [ \\ .. or @{':
    'Nazwa gałęzi nie może zawierać ~ ^ : ? * [ \\ .. ani @{',
  'This is not a valid branch name.': 'To nie jest poprawna nazwa gałęzi.',

  // Git
  'This repository has to be trusted before Git is run in it.':
    'Zanim Git zostanie uruchomiony w tym repozytorium, trzeba mu zaufać.',
  'The changes are not there any more. Refresh and try again.':
    'Tych zmian już nie ma. Odśwież i spróbuj ponownie.',
  'Git refuses this repository because another user owns it.':
    'Git odrzuca to repozytorium, ponieważ należy do innego użytkownika.',
  'The repository is locked by another Git process. Try again when it has finished.':
    'Repozytorium jest zablokowane przez inny proces Git. Spróbuj ponownie, gdy się zakończy.',
  'Git took too long and was stopped.': 'Git działał zbyt długo i został zatrzymany.',
  'Git returned more data than PlanetoIDE can handle.':
    'Git zwrócił więcej danych, niż PlanetoIDE potrafi obsłużyć.',
  'Git could not be started.': 'Nie udało się uruchomić Git.',
  'Git 2.38 or newer was not found. Install Git for Windows, then refresh.':
    'Nie znaleziono Git w wersji 2.38 lub nowszej. Zainstaluj Git for Windows i odśwież.',
  'This folder is not a Git repository. Run "git init" in a terminal to create one.':
    'Ten folder nie jest repozytorium Git. Aby je utworzyć, uruchom "git init" w terminalu.',
  'This repository is not supported: linked worktrees, submodules, bare repositories, redirected work trees, included configuration files and unreadable configurations have to be used from a terminal.':
    'To repozytorium nie jest obsługiwane: dodatkowych drzew roboczych, submodułów, repozytoriów bare, przekierowanych drzew roboczych, dołączanych plików konfiguracji i nieczytelnych konfiguracji trzeba używać w terminalu.',
  'The status could not be read.': 'Nie udało się odczytać stanu.',
  'The file could not be read from Git.': 'Nie udało się odczytać pliku z Git.',
  'The file could not be read.': 'Nie udało się odczytać pliku.',
  'The changes could not be staged.': 'Nie udało się dodać zmian do poczekalni.',
  'The changes could not be unstaged.': 'Nie udało się usunąć zmian z poczekalni.',
  'The changes could not be discarded.': 'Nie udało się odrzucić zmian.',
  'The history could not be read.': 'Nie udało się odczytać historii.',
  'Git could not create the commit.': 'Git nie mógł utworzyć commita.',
  'The branches could not be read.': 'Nie udało się odczytać gałęzi.',
  'The branch could not be read.': 'Nie udało się odczytać gałęzi.',
  'Git could not create the branch.': 'Git nie mógł utworzyć gałęzi.',
  'Git refused to switch branches, for example because local changes would be overwritten. Commit or discard them first.':
    'Git odmówił przełączenia gałęzi, na przykład dlatego, że nadpisałby lokalne zmiany. Najpierw je zacommituj lub odrzuć.',
  'Submodules have to be staged from a terminal.':
    'Submoduły trzeba dodawać do poczekalni w terminalu.',
  'Conflicts and intended additions: use a terminal.':
    'Konflikty i zapowiedziane dodania obsłuż w terminalu.',
  'A file or folder is in the way of a discarded file. Resolve it in the explorer first.':
    'Plik lub folder blokuje odrzucany plik. Najpierw rozwiąż to w eksploratorze.',
  'Nothing was discarded.': 'Niczego nie odrzucono.',
  'Finish the pending operation in a terminal first.':
    'Najpierw dokończ rozpoczętą operację w terminalu.',
  'Nothing is staged.': 'W poczekalni nic nie ma.',
  'Git does not know who you are. In a terminal run: git config --global user.name "Your Name" and git config --global user.email "you@example.com".':
    'Git nie wie, kim jesteś. Uruchom w terminalu: git config --global user.name "Imię Nazwisko" oraz git config --global user.email "ty@example.com".',
  'The commit was created but could not be read.':
    'Commit został utworzony, ale nie udało się go odczytać.',
  'A branch with that name already exists.': 'Gałąź o tej nazwie już istnieje.',
  'There is no local branch with that name.': 'Nie ma lokalnej gałęzi o tej nazwie.',
  'Switching would change files through a link or junction, possibly outside this folder. Remove the link or switch in a terminal.':
    'Przełączenie zmieniłoby pliki przez dowiązanie lub junction, być może poza tym folderem. Usuń dowiązanie albo przełącz gałąź w terminalu.',
  'The repository was not trusted.': 'Nie zaufano repozytorium.',
  'The configuration changed meanwhile. Nothing was trusted.':
    'Konfiguracja zmieniła się w międzyczasie. Niczemu nie zaufano.',
  'Discard Changes': 'Odrzuć zmiany',
  Cancel: 'Anuluj',
  'Changes in tracked files cannot be recovered.':
    'Zmian w śledzonych plikach nie da się odzyskać.',
  'Untracked files are moved to the Recycle Bin.': 'Nieśledzone pliki trafią do Kosza.',
  'Trust this repository?': 'Zaufać temu repozytorium?',
  'Its local Git configuration has these settings:':
    'Jego lokalna konfiguracja Git zawiera te ustawienia:',
  'They can run programs on your computer. Trust the repository only if you know where it comes from.':
    'Mogą one uruchamiać programy na Twoim komputerze. Zaufaj repozytorium tylko wtedy, gdy wiesz, skąd pochodzi.',
  'Trust Repository': 'Zaufaj repozytorium',

  // Language server
  'The bundled TypeScript language service is missing.':
    'Brakuje dołączonej usługi języka TypeScript.',
  'The language server did not use the bundled TypeScript and was stopped.':
    'Serwer językowy nie użył dołączonego TypeScripta i został zatrzymany.',
  'The language server stopped repeatedly. Restart it to try again.':
    'Serwer językowy wielokrotnie się zatrzymał. Uruchom go ponownie, aby spróbować jeszcze raz.',
  'The language server could not be started.': 'Nie udało się uruchomić serwera językowego.',
  'The document is not open in the language service.':
    'Dokument nie jest otwarty w usłudze języka.',
  'The document has changed since the request.': 'Dokument zmienił się od czasu żądania.',
  'The language server is not running.': 'Serwer językowy nie działa.',
  'The file is too large for language services.': 'Plik jest za duży dla usług języka.',
  'Language services do not support this file type.':
    'Usługi języka nie obsługują tego typu pliku.',
  'Too many documents are open for language services.':
    'Otwartych jest zbyt wiele dokumentów dla usług języka.',
  'The file was not found.': 'Nie znaleziono pliku.',
  'The language server could not complete the request.':
    'Serwer językowy nie mógł wykonać żądania.',
  'The language server did not answer in time.': 'Serwer językowy nie odpowiedział na czas.',
  'Folder not trusted: the language server was not started. The editor offers only its built-in features for open files. Restart the language server to be asked again.':
    'Folder niezaufany: serwer językowy nie został uruchomiony. Edytor oferuje dla otwartych plików tylko funkcje wbudowane. Uruchom serwer językowy ponownie, aby zapytać jeszcze raz.',
  'Trust this folder and start the language server?':
    'Zaufać temu folderowi i uruchomić serwer językowy?',
  'The TypeScript language server reads the files that this folder names, for example in tsconfig.json or in reference comments. Such a name can point to a network computer, and Windows may then send your sign-in data (NTLM hash) to it.':
    'Serwer języka TypeScript czyta pliki wskazywane przez ten folder, na przykład w tsconfig.json lub w komentarzach reference. Taka nazwa może wskazywać komputer w sieci, a Windows może wtedy wysłać do niego Twoje dane logowania (skrót NTLM).',
  'Trust the folder only if you know where it comes from. Without trust the editor offers only its built-in features.':
    'Zaufaj folderowi tylko wtedy, gdy wiesz, skąd pochodzi. Bez zaufania edytor oferuje tylko funkcje wbudowane.',
  'Trust Folder': 'Zaufaj folderowi',

  // Live Preview
  'Only HTML pages can be previewed.': 'Podgląd działa tylko dla stron HTML.',
  'The preview was not started.': 'Nie uruchomiono podglądu.',
  'The page could not be opened.': 'Nie udało się otworzyć strony.',

  // Search
  'The search could not be completed.': 'Nie udało się ukończyć wyszukiwania.',
  'The search took too long and was stopped.':
    'Wyszukiwanie trwało zbyt długo i zostało zatrzymane.',
  'Listing the files took too long.': 'Tworzenie listy plików trwało zbyt długo.',
  'The files could not be listed.': 'Nie udało się utworzyć listy plików.',
  'The search is out of date.': 'Wyszukiwanie jest nieaktualne.',
  'The regular expression is not valid.': 'Wyrażenie regularne jest nieprawidłowe.',
  'That search is no longer running.': 'To wyszukiwanie już nie działa.',
  'The workspace folder cannot be searched.': 'Nie można przeszukać folderu projektu.',

  // Terminal
  'This shell is not available.': 'Ta powłoka nie jest dostępna.',
  'The terminal component could not be loaded.': 'Nie udało się załadować modułu terminala.',
  'The shell could not be started.': 'Nie udało się uruchomić powłoki.',
  'This terminal session does not exist.': 'Ta sesja terminala nie istnieje.',
  'More output was acknowledged than was sent.':
    'Potwierdzono więcej danych wyjściowych, niż wysłano.',
  'Command Prompt': 'Wiersz polecenia',

  // Project map, tasks and skills
  'The opened folder changed before the map scan ran.':
    'Otwarty folder zmienił się przed skanowaniem mapy.',
  'The project could not be analyzed.': 'Nie udało się przeanalizować projektu.',
  'Tasks exceed the 32 MB limit.': 'Zadania przekraczają limit 32 MB.',
  'Tasks could not be saved to disk.': 'Nie udało się zapisać zadań na dysku.',
  'Skills exceed the 16 MB limit.': 'Umiejętności przekraczają limit 16 MB.',
  'Skills could not be saved.': 'Nie udało się zapisać umiejętności.',
  'No skill file was selected.': 'Nie wybrano pliku umiejętności.',
  'The skill file exceeds the 128 KB limit.': 'Plik umiejętności przekracza limit 128 KB.',
  'Could not read the selected skill file.': 'Nie udało się odczytać wybranego pliku umiejętności.',
  'Imported local SKILL.md instructions.': 'Zaimportowane lokalne instrukcje SKILL.md.',
  'Import SKILL.md': 'Importuj SKILL.md',
  'Markdown Skill': 'Umiejętność Markdown',

  // Music
  'Add Audio Files': 'Dodaj pliki audio',
  'Audio Files': 'Pliki audio',
  'No audio files were selected.': 'Nie wybrano plików audio.',
  'Could not open the streaming platform.': 'Nie udało się otworzyć serwisu streamingowego.',
  'Could not send media control command.':
    'Nie udało się wysłać polecenia sterowania odtwarzaniem.',
  'Could not seek playback position.': 'Nie udało się zmienić pozycji odtwarzania.',
  'Could not update Spotify volume.': 'Nie udało się zmienić głośności Spotify.',

  // AI tasks
  'The project was closed.': 'Projekt został zamknięty.',
  'The project is no longer open.': 'Projekt nie jest już otwarty.',
  'AI is already working on another task.': 'AI pracuje już nad innym zadaniem.',
  'The AI agent is not installed.': 'Agent AI nie jest zainstalowany.',
  'The AI agent stopped with an error.': 'Agent AI zakończył pracę błędem.',
  'The AI agent could not be started.': 'Nie udało się uruchomić agenta AI.',
  'Stopped.': 'Zatrzymano.',
  Run: 'Uruchom',
  'The agent reads and changes files in this folder without asking about each one. Run it only in a project you trust.':
    'Agent czyta i zmienia pliki w tym folderze bez pytania o każdy z nich. Uruchamiaj go tylko w projekcie, któremu ufasz.',
  'Let Claude Code work on this task?': 'Pozwolić Claude Code pracować nad tym zadaniem?',
  'Let OpenAI Codex work on this task?': 'Pozwolić OpenAI Codex pracować nad tym zadaniem?',

  // AI
  'Connection failed.': 'Połączenie się nie powiodło.',
  'Streaming failed.': 'Przesyłanie odpowiedzi się nie powiodło.',
  'Could not fetch models.': 'Nie udało się pobrać listy modeli.',
  'Could not start AI CLI session on this system.':
    'Nie udało się uruchomić sesji AI CLI w tym systemie.',
  'CLI session is no longer active.': 'Sesja CLI nie jest już aktywna.',
  'An API key is only sent over HTTPS, or to a server on this computer.':
    'Klucz API jest wysyłany tylko przez HTTPS lub do serwera na tym komputerze.',
  'GitHub Copilot requires official Copilot SDK authorization.':
    'GitHub Copilot wymaga oficjalnej autoryzacji Copilot SDK.',
  'Requires official GitHub Copilot SDK / OAuth authorization.':
    'Wymaga oficjalnej autoryzacji GitHub Copilot SDK / OAuth.',
  'Base URL is not configured.': 'Nie ustawiono bazowego adresu URL.',
  'API key is not configured.': 'Nie ustawiono klucza API.',

  // Updates
  'Open the source folder of this development build to rebuild it.':
    'Otwórz folder źródeł tej wersji deweloperskiej, aby ją przebudować.',
  'No downloaded update is waiting.': 'Nie ma pobranej aktualizacji do zainstalowania.',
  'Nothing to restart for.': 'Nie ma powodu do ponownego uruchomienia.',
  'Build this folder and restart the development app with it?':
    'Zbudować ten folder i uruchomić z niego aplikację deweloperską?',
  Build: 'Zbuduj',

  // Closing and deleting
  'Save All': 'Zapisz wszystko',
  "Don't Save": 'Nie zapisuj',
  'Changes that are not saved will be lost.': 'Niezapisane zmiany zostaną utracone.',
  'New Project': 'Nowy projekt',
  'Create Project': 'Utwórz projekt',
  'Move to Recycle Bin': 'Przenieś do Kosza',
}

const inFiles = (count = ''): string => `${count} ${count === '1' ? 'pliku' : 'plikach'}`

/** Texts with a variable part. */
export const POLISH_PATTERNS: readonly (readonly [RegExp, (...parts: string[]) => string])[] = [
  [
    /^No more than (\d+) terminals can run at once\.$/,
    (count) => `Jednocześnie może działać najwyżej ${count} terminali.`,
  ],
  [/^Connected \((\d+) models discovered\)\.$/, (count) => `Połączono (wykryte modele: ${count}).`],
  [/^(.+) returned HTTP (\d+)\.$/, (name, status) => `${name}: odpowiedź HTTP ${status}.`],
  [/^Discard changes in (\d+) files?\?$/, (count) => `Odrzucić zmiany w ${inFiles(count)}?`],
  [
    /^You have unsaved changes in (\d+) files?\.$/,
    (count) => `Masz niezapisane zmiany w ${inFiles(count)}.`,
  ],
  [/^and (\d+) more$/, (count) => `i jeszcze ${count}`],
  [/^Move "(.*)" to the Recycle Bin\?$/, (name) => `Przenieść „${name}” do Kosza?`],
]
