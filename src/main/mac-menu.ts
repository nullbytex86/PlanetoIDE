/**
 * The menu bar of macOS. The commands of the IDE stay in the window; this one holds what the system
 * expects there, and the Edit roles make Cmd+C, Cmd+V and the like work in text fields.
 */
import { Menu, type MenuItemConstructorOptions } from 'electron'

export function macMenuTemplate(polish: boolean): MenuItemConstructorOptions[] {
  const label = (english: string, translated: string) => (polish ? translated : english)
  return [
    {
      label: 'PlanetoIDE',
      submenu: [
        { role: 'about', label: label('About PlanetoIDE', 'PlanetoIDE – informacje') },
        { type: 'separator' },
        { role: 'services', label: label('Services', 'Usługi') },
        { type: 'separator' },
        { role: 'hide', label: label('Hide PlanetoIDE', 'Ukryj PlanetoIDE') },
        { role: 'hideOthers', label: label('Hide Others', 'Ukryj pozostałe') },
        { role: 'unhide', label: label('Show All', 'Pokaż wszystkie') },
        { type: 'separator' },
        { role: 'quit', label: label('Quit PlanetoIDE', 'Zakończ PlanetoIDE') },
      ],
    },
    {
      label: label('Edit', 'Edycja'),
      submenu: [
        { role: 'undo', label: label('Undo', 'Cofnij') },
        { role: 'redo', label: label('Redo', 'Ponów') },
        { type: 'separator' },
        { role: 'cut', label: label('Cut', 'Wytnij') },
        { role: 'copy', label: label('Copy', 'Kopiuj') },
        { role: 'paste', label: label('Paste', 'Wklej') },
        { role: 'selectAll', label: label('Select All', 'Zaznacz wszystko') },
      ],
    },
    {
      role: 'window',
      label: label('Window', 'Okno'),
      submenu: [
        { role: 'minimize', label: label('Minimize', 'Minimalizuj') },
        { role: 'zoom', label: label('Zoom', 'Powiększ') },
        { role: 'togglefullscreen', label: label('Full Screen', 'Pełny ekran') },
        { type: 'separator' },
        { role: 'front', label: label('Bring All to Front', 'Umieść wszystko na wierzchu') },
      ],
    },
  ]
}

export function installMacMenu(polish: boolean): void {
  Menu.setApplicationMenu(Menu.buildFromTemplate(macMenuTemplate(polish)))
}
