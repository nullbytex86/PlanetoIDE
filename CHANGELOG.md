# Changelog

All notable changes to PlanetoIDE are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/). The section of a version becomes the description of
its GitHub release and is what the app shows in "What's New".

## [0.2.0]

### Added

- Windows installer `PlanetoIDE-Setup-<version>.exe`: per-user by default, choice of folder,
  Desktop and Start menu shortcuts, optional "Open with PlanetoIDE" context menu and `planeto`
  terminal command, clean uninstall that asks before removing settings.
- Automatic updates from GitHub Releases: checks after start and every four hours, background and
  differential download with progress, speed and time left, integrity verification.
- Update card in the notification centre with release notes, "Restart and update",
  "Install on close" and "Remind me later".
- "What's New" window after an update.
- Settings tabs "Updates" (channel Stable or Beta, history, logs) and "About PlanetoIDE".
- Return to the previous version when an update does not start.
- Recovery of unsaved changes after a crash or power loss.
- Opening a folder from the command line, also in an already running window.
- Rotating log files.

### Changed

- The application code is packed into an ASAR archive and starts from fewer files.
- The "Restore session" setting now also controls which tabs are reopened.
- Building the app from its own sources is offered only in development runs.

### Fixed

- Some labels of the Explorer and the AI panel were shown in Polish in the English interface.
- The process could stay in the background after the window was closed when Discord was not
  running.

### Removed

- The portable `.exe`. Settings made with it are picked up by the installed app.
- The configurable release repository: updates come only from the official one.

## [0.1.0]

First public release: Monaco editor with tabs and command palette, TypeScript language support,
search in files, integrated terminal and Git, embedded AI tools, Spotify Desktop player, Discord
Rich Presence, English and Polish interface.
