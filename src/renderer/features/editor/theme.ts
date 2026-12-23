/**
 * Monaco cannot read CSS Variables, so the theme is built from the design tokens at run time.
 */
import { monaco } from './monacoSetup'

export const THEME_NAME = 'planeto-dark'

export function readToken(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

const hexByte = (value: number): string => Math.round(value).toString(16).padStart(2, '0')

/** Accepts `#rgb`, `#rrggbb[aa]` and `rgb()/rgba()`; `alpha` replaces the opacity. */
function toHex(value: string, alpha?: number): string {
  let channels: number[]
  if (value.startsWith('#')) {
    const digits = value.slice(1)
    const full = digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits
    channels = [0, 2, 4].map((start) => parseInt(full.slice(start, start + 2), 16))
    if (full.length === 8) channels.push(parseInt(full.slice(6), 16) / 255)
  } else {
    channels = (value.match(/[\d.]+/g) ?? []).map(Number)
  }
  const [red = 0, green = 0, blue = 0, opacity = 1] = channels
  const rgb = `#${hexByte(red)}${hexByte(green)}${hexByte(blue)}`
  const applied = alpha ?? opacity
  return applied >= 1 ? rgb : `${rgb}${hexByte(applied * 255)}`
}

const color = (token: string, alpha?: number): string => toHex(readToken(token), alpha)

export function defineEditorTheme(): void {
  const rule = (token: string, variable: string): monaco.editor.ITokenThemeRule => ({
    token,
    foreground: color(variable).slice(1),
  })

  monaco.editor.defineTheme(THEME_NAME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      rule('', '--text-primary'),
      rule('comment', '--syntax-comment'),
      rule('keyword', '--syntax-keyword'),
      rule('string', '--syntax-string'),
      rule('regexp', '--syntax-string'),
      rule('number', '--syntax-number'),
      rule('type', '--syntax-type'),
      rule('identifier', '--syntax-variable'),
      rule('delimiter', '--syntax-punctuation'),
      rule('tag', '--syntax-keyword'),
      rule('metatag', '--syntax-keyword'),
      rule('attribute.name', '--syntax-function'),
      rule('attribute.value', '--syntax-string'),
      rule('attribute.value.number', '--syntax-number'),
      rule('attribute.value.unit', '--syntax-number'),
      rule('string.key.json', '--syntax-property'),
      rule('string.value.json', '--syntax-string'),
      rule('keyword.json', '--syntax-keyword'),
      rule('variable', '--syntax-variable'),
    ],
    colors: {
      'editor.background': color('--bg-editor'),
      'editor.foreground': color('--text-primary'),
      'editorLineNumber.foreground': color('--text-muted'),
      'editorLineNumber.activeForeground': color('--text-primary'),
      'editor.lineHighlightBackground': color('--fill-control'),
      'editor.lineHighlightBorder': '#00000000',
      'editorCursor.foreground': color('--accent-purple-soft'),
      // Comments, the faintest text, keep 4.5:1 on a selection, also on the current line.
      'editor.selectionBackground': color('--accent-purple', 0.17),
      'editor.inactiveSelectionBackground': color('--accent-purple', 0.12),
      // Cards and panels cast no shadow; a border separates the pinned lines instead.
      'editorStickyScroll.shadow': '#00000000',
      'editorStickyScroll.border': color('--border-strong'),
      'editor.findMatchBackground': color('--accent-orange', 0.4),
      'editor.findMatchHighlightBackground': color('--accent-orange', 0.2),
      'diffEditor.insertedTextBackground': color('--accent-green', 0.2),
      'diffEditor.insertedLineBackground': color('--accent-green', 0.1),
      'diffEditor.removedTextBackground': color('--status-error', 0.2),
      'diffEditor.removedLineBackground': color('--status-error', 0.1),
      'editorIndentGuide.background1': color('--border-subtle'),
      'editorIndentGuide.activeBackground1': color('--border-strong'),
      'editorWidget.background': color('--bg-popover'),
      'editorWidget.border': color('--border-strong'),
      'editorSuggestWidget.background': color('--bg-popover'),
      'editorSuggestWidget.selectedBackground': color('--fill-selected'),
      'editorHoverWidget.background': color('--bg-popover'),
      'input.background': color('--bg-input'),
      focusBorder: color('--focus-ring-color'),
      'minimap.background': color('--bg-editor'),
      'scrollbarSlider.background': color('--scrollbar-thumb'),
      'scrollbarSlider.hoverBackground': color('--scrollbar-thumb-hover'),
      'scrollbarSlider.activeBackground': color('--scrollbar-thumb-hover'),
      'editorOverviewRuler.border': '#00000000',
    },
  })
}
