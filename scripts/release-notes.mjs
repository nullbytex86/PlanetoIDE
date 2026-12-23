/**
 * Prints the description of the GitHub release for the version in package.json: its section of
 * CHANGELOG.md, or the commit subjects since the previous tag when there is no section. The app
 * shows this text in the update card and in "What's New".
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))

const lines = readFileSync('CHANGELOG.md', 'utf8').split(/\r?\n/)
const start = lines.findIndex((line) => line.startsWith(`## [${version}]`))
let section = ''
if (start >= 0) {
  const rest = lines.slice(start + 1)
  // The next version, or the link definitions at the end of the file.
  const end = rest.findIndex((line) => line.startsWith('## ') || /^\[[^\]]+\]:\s/.test(line))
  section = rest
    .slice(0, end < 0 ? undefined : end)
    .join('\n')
    .trim()
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()

if (section === '') {
  let range = 'HEAD'
  try {
    range = `${git('describe', '--tags', '--abbrev=0', 'HEAD^')}..HEAD`
  } catch {
    // The first tag of the repository.
  }
  section = git('log', '--no-merges', '--pretty=- %s', range)
}

process.stdout.write(`${section}\n`)
