import type { LanguageId } from '@shared/types'

const LANGUAGES: ReadonlyMap<string, LanguageId> = new Map([
  ['js', 'javascript'],
  ['cjs', 'javascript'],
  ['mjs', 'javascript'],
  ['jsx', 'javascript'],
  ['ts', 'typescript'],
  ['cts', 'typescript'],
  ['mts', 'typescript'],
  ['tsx', 'typescript'],
  ['json', 'json'],
  ['jsonc', 'json'],
  ['css', 'css'],
  ['html', 'html'],
  ['htm', 'html'],
  ['md', 'markdown'],
  ['markdown', 'markdown'],
])

const BINARY = new Set(
  (
    '7z avi avif bin bmp class dat db dll doc docx dylib eot exe flac gif gz ico iso jar jpeg jpg ' +
    'lib m4a mkv mov mp3 mp4 node o obj ogg otf pdb pdf png ppt pptx pyc rar so sqlite tar tgz ' +
    'ttf wasm wav webm webp woff woff2 xls xlsx zip'
  ).split(' '),
)

/** `null` for known binary files; unknown extensions are plain text. */
export function languageForName(name: string): LanguageId | null {
  const dot = name.lastIndexOf('.')
  if (dot < 0) return 'plaintext'
  const extension = name.slice(dot + 1).toLowerCase()
  if (BINARY.has(extension)) return null
  return LANGUAGES.get(extension) ?? 'plaintext'
}
