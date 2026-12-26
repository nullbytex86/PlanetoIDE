# Changelog

All notable changes to PlanetoIDE are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/). The section of a version becomes the description of
its GitHub release and is what the app shows in "What's New".

## [Unreleased]

## [0.3.0] - 2026-12-26

PlanetoIDE now also runs on macOS. This release also brings everything listed below under 0.2.1, 0.2.2 and 0.2.3, which had no downloads of their own.

**macOS**

Download `PlanetoIDE-0.3.0-arm64.dmg` for Apple silicon (M1 or newer) or `PlanetoIDE-0.3.0-x64.dmg` for Intel. The app has no Apple certificate, so macOS blocks the first start: choose System Settings, Privacy & Security, "Open Anyway". The macOS version is new: automated tests started it and its terminal on Apple silicon, but nobody has used it on a real Mac yet, and the Intel version was built without being started.

**Windows**

Download `PlanetoIDE-Setup-0.3.0.exe`. The portable 0.1.0 cannot update itself: close it, run the installer once and delete the old `.exe`. Your settings and projects stay. The installer is not digitally signed, so SmartScreen may warn about it ("More info", then "Run anyway").

### Added

- "New Project..." is now a full form: name, location (Documents by default), project type, and a screen confirming that the project was created.
- PlanetoIDE for macOS, for Apple silicon and Intel: with the terminal, Git, Spotify, Cmd shortcuts and the menu bar of the system. New versions are announced in the app and installed by hand.
- Xcode on a Mac: "New Project..." can create a SwiftUI app for iPhone, and the preview panel builds the project of the open folder, runs it in the simulator, shows its screen and lists build errors.
- Mobile apps: "New Project..." can create an Expo app for Android and iPhone, and the preview panel
  and the Run menu test it live on a phone or build it.
- Phone preview: a new mobile app appears right away inside a phone frame in the preview panel and
  refreshes on every save.
- Installing a skill asks which AI should get it (Claude Code, OpenAI Codex, Antigravity CLI, OpenCode), and the "AI" tab in Skills shows, copies and removes the skills of each one. This replaces "Use in AI" and the enabled switch.
- Implementing tasks with AI: check up to four To Do tasks and solve them at once with one button and one confirmation.
- A "Run again" button on a task after the AI finished, failed or was stopped.
- Tasks can be carried out by Gemini (Antigravity CLI), next to Claude Code and OpenAI Codex. A run it gives up is reported as failed.
- Each task has its own AI model, so Claude can work on one task while Gemini works on another. The suggested model follows the provider you connected last.
- Switching between AI chats: the chats left with the back arrow are listed under "Open chats", and "New chat" opens another one with the same provider.
- Signing in with a GitHub account, under Account in the activity bar and in the settings.
- With the source folder of PlanetoIDE open, one button rebuilds and updates the app on this computer, without signing in.
- The owner of PlanetoIDE can publish an update for everyone with one button. Nobody else can release an update.

### Fixed

- The AI that implements a task now sees the photos attached to it.
- The AI that implements a task may now run commands, such as tests, without asking. It is no longer limited to the project folder, and the confirmation before the run says so.
- The Gemini provider opens and installs Antigravity CLI (`agy`), Google's replacement for Gemini CLI, which stopped working for personal accounts.
- Returning to an AI chat no longer starts a new one when its CLI was installed while the app was running.
- A task implemented with Gemini shows the files that change while it works, then the questions and the answer of Antigravity CLI, and a run without any answer is reported as failed.

## [0.2.3] - 2026-12-23

### Added

- Implementing a task with AI: choose the effort, from low to maximum for Claude and up to high for Codex.
- The task board (grid and list) and the tasks sidebar group tasks by status, with a count for each group.

## [0.2.2] - 2026-12-23

### Added

- Tasks can have photos: pick files, or paste or drop them into the new task and edit forms.
- Implementing a task with AI: pick the model right on the task, approve the changes, or write what the AI should do next.

## [0.2.1] - 2026-12-23

PlanetoIDE is now an installed Windows application that updates itself. This release replaces the portable executable of 0.1.0 with an installer and adds in-app updates, crash recovery and a round of security hardening.

**Upgrading from 0.1.0 (portable)**

The portable version cannot update itself, so this step is manual and needed only once:

1. Save your work and close the portable PlanetoIDE.
2. Download `PlanetoIDE-Setup-0.2.1.exe` from the assets of this release and run it.
3. Start the installed app. Your settings in `%APPDATA%\PlanetoIDE` are picked up automatically; check the Discord sharing options, which are now off.
4. Delete the old portable `.exe` and any shortcuts that point to it. Your projects are not touched.

**The installer is not digitally signed**

Windows SmartScreen may warn about an unknown publisher ("More info", then "Run anyway"). Download only from the Releases page of this repository and, if in doubt, compare the file with `SHA256SUMS.txt` using `Get-FileHash`. Built for 64-bit Windows 10 and 11; tested on Windows 10, not yet on Windows 11.

### Added

- Tasks can be edited: title, description, priority, category, column and project.
- Windows installer `PlanetoIDE-Setup-<version>.exe`: per-user by default, choice of folder,
  Desktop and Start menu shortcuts, optional "Open in PlanetoIDE" context menu and `planeto`
  terminal command, clean uninstall that asks before removing settings.
- Automatic updates from GitHub Releases: checks after start and every four hours, background and
  differential download with progress, speed and time left, integrity verification.
- Update card in the notification centre with release notes, "Restart and update",
  "Install on quit" and "Remind me later".
- Release history in the notification centre and in the settings, available offline.
- "What's New" window after an update.
- Settings tabs "Updates" (channel Stable or Beta, history, logs) and "About PlanetoIDE".
- Return to the previous version when an update does not start.
- Recovery of unsaved changes after a crash or power loss.
- Opening a folder from the command line, also in an already running window.
- Rotating log files.
- Live Preview again: the pages of the opened folder beside the editor, reloaded after saving,
  or opened in the external browser. Scripts run only after you allow it for the folder.
- Mini Player and the choice of the AI work mode are reachable from the interface again.
- To Do: the AI button on a task now lets Claude Code or OpenAI Codex carry it out in the open folder, after you confirm. The task moves to "in-progress" while the agent works and to "review" when it finishes; after a failure or Stop it goes back. Without an installed agent the task is handed to the AI chat as before.
- Skills: every template and installed skill now has an icon that matches its category or subject.

### Performance

- The installed app starts directly; the former portable `.exe` unpacked itself at every start.
- Less memory at idle: the built-in TypeScript service starts when an editor is first used, and
  not at all while the language server answers.
- Translations of compiler messages that the interface cannot show, and build leftovers of the
  terminal library, are no longer shipped.

### Security

- An API key is only sent over HTTPS or to a server on this computer, never follows a redirect,
  is no longer part of a web address, and is removed when the provider's server changes.
- Programs of Windows are started by their full path, so that a file placed in an opened folder
  cannot take their place.
- The executable ignores `NODE_OPTIONS` and `--inspect` and runs only the packaged, verified code.
- A previous version is restored only when its kept installer is unchanged and matches the one of
  the official release.
- The search worker has a memory limit, and writing to a terminal that has just ended no longer
  fails.
- Advisories in the packaging tools are resolved.

### Changed

- Discord Rich Presence no longer shares the project name, the file name or the repository link
  unless you turn each of them on. This also applies to settings saved by 0.1.0.
- The application code is packed into an ASAR archive and starts from fewer files.
- The "Restore session" setting now also controls which tabs are reopened.
- Building the app from its own sources is offered only in development runs.

### Fixed

- Uninstalling and updating remove only the files PlanetoIDE installed; anything else in the
  installation folder stays. A silent installation with `/D=` no longer installs into a folder that
  holds other files.
- A prompt restored from the history is shown in the AI composer again, as is the reason why
  a request failed.
- Some labels of the Explorer and the AI panel were shown in Polish in the English interface.
- The process could stay in the background after the window was closed when Discord was not
  running.
- Error messages, system dialogs and release notes stayed in English in the Polish interface.
- A failed installation of an update stays reported, and a failed return to the previous
  version no longer closes the app without a word.

### Removed

- The portable `.exe`. Settings made with it are picked up by the installed app.
- The configurable release repository: updates come only from the official one.

## [0.1.0]

First public release.

### Added

- Monaco editor with tabs and a command palette.
- TypeScript language support and search in files.
- Integrated terminal and Git.
- Embedded AI tools.
- Spotify Desktop player and Discord Rich Presence.
- English and Polish interface.
