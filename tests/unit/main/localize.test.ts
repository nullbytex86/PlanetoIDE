import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { afterEach, describe, expect, it } from 'vitest'
import { failure } from '../../../src/main/core/ipc-guard'
import { setUiLanguage } from '../../../src/main/core/language'
import { localize } from '../../../src/main/core/localize'
import { releaseHistory, translatedHistory } from '../../../src/main/updates/support'

const sources = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? sources(path) : path.endsWith('.ts') ? [path] : []
  })

/** Every literal text passed to `failure()` or `localize()`, and every name problem. */
function mainTexts(): string[] {
  const texts = new Set<string>()
  const literals = (node: ts.Node): void => {
    if (ts.isStringLiteral(node)) texts.add(node.text)
    else if (ts.isConditionalExpression(node)) {
      literals(node.whenTrue)
      literals(node.whenFalse)
    }
  }
  for (const file of [...sources('src/main'), ...sources('src/shared')]) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    )
    const isValidator = /(git|workspace-protocol)\.ts$/.test(file) && file.includes('shared')
    const visit = (node: ts.Node, inProblem: boolean): void => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const name = node.expression.text
        const text = name === 'failure' ? node.arguments[1] : node.arguments[0]
        if ((name === 'failure' || name === 'localize') && text) literals(text)
      }
      if (inProblem && ts.isReturnStatement(node) && node.expression) literals(node.expression)
      const starts = ts.isFunctionDeclaration(node) && /Problem$/.test(node.name?.text ?? '')
      ts.forEachChild(node, (child) => visit(child, inProblem || (isValidator && starts)))
    }
    visit(source, false)
  }
  return [...texts]
}

/** Words that are the same in both languages. */
const SAME = new Set<string>([])

afterEach(() => setUiLanguage('en'))

describe('texts of the main process', () => {
  it('keeps English texts in the English interface', () => {
    expect(failure('NOT_FOUND', 'The file was not found.').error.message).toBe(
      'The file was not found.',
    )
  })

  it('translates failures and texts with a variable part', () => {
    setUiLanguage('pl')
    expect(failure('NOT_FOUND', 'The file was not found.').error.message).toBe(
      'Nie znaleziono pliku.',
    )
    expect(localize('No more than 8 terminals can run at once.')).toContain('najwyżej 8')
    expect(localize('Ollama returned HTTP 500.')).toBe('Ollama: odpowiedź HTTP 500.')
    expect(localize('Discard changes in 1 file?')).toBe('Odrzucić zmiany w 1 pliku?')
    expect(localize('toString')).toBe('toString')
  })

  it('has a Polish wording for every fixed text', () => {
    setUiLanguage('pl')
    const texts = mainTexts()
    expect(texts.length).toBeGreaterThan(130)
    expect(texts.filter((text) => !SAME.has(text) && localize(text) === text)).toEqual([])
  })
})

describe('the Polish changelog', () => {
  const english = readFileSync('CHANGELOG.md', 'utf8')
  const polish = readFileSync('CHANGELOG.pl.md', 'utf8')

  it('describes every release of the English one, item by item', () => {
    const shape = (changelog: string) =>
      releaseHistory(changelog).map(({ version, notes }) => ({
        version,
        items: notes.filter((line) => line.kind === 'item').length,
        headings: notes.filter((line) => line.kind === 'heading').map((line) => line.text),
      }))
    expect(shape(polish)).toEqual(shape(english))
  })

  it('falls back to English for a release it does not describe', () => {
    const history = translatedHistory(
      '## [0.3.0]\n- new\n## [0.2.0]\n- old\n',
      '## [0.2.0]\n- stare\n',
    )
    expect(history.map((entry) => entry.notes[0]?.text)).toEqual(['new', 'stare'])
  })
})
