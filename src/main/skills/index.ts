import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { dialog, type BrowserWindow } from 'electron'
import {
  SKILLS_INVOKE,
  SKILLS_INVOKE_ALLOWLIST,
  type InstalledSkill,
  type SkillsInvokeMap,
} from '@shared/skills'
import { failure, success } from '../core/ipc-guard'
import type { ToolDomain } from '../core/tool-domain'
import { localize } from '../core/localize'

const MAX_SKILL_BYTES = 128 * 1024
const MAX_LIBRARY_BYTES = 16 * 1024 * 1024
const isEmpty = (args: readonly unknown[]): args is [] => args.length === 0
const isSkillArray = (args: readonly unknown[]): args is [readonly InstalledSkill[]] =>
  args.length === 1 && Array.isArray(args[0])

function parseSkillMarkdown(fileName: string, content: string): InstalledSkill {
  let name = basename(fileName, '.md')
  let description = localize('Imported local SKILL.md instructions.')
  let body = content
  const fm = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(content)
  if (fm) {
    const header = fm[1] ?? ''
    body = (fm[2] ?? '').trim()
    const nameMatch = /^name:\s*(.+)$/m.exec(header)
    const descMatch = /^description:\s*(.+)$/m.exec(header)
    if (nameMatch?.[1]) name = nameMatch[1].trim().replace(/^["']|["']$/g, '')
    if (descMatch?.[1]) description = descMatch[1].trim().replace(/^["']|["']$/g, '')
  }
  const hasScripts = /```(?:bash|sh|powershell|ps1|cmd|bat)\b/i.test(body)
  return {
    id: `imported-${Date.now().toString(36)}`,
    name,
    description,
    category: 'Architecture',
    scope: 'global',
    enabled: true,
    favorite: false,
    instructions: body,
    source: 'imported',
    hasScripts,
    installedAt: Date.now(),
  }
}

export function createSkillsDomain(
  userDataDir: string,
  getWindow: () => BrowserWindow | null,
): ToolDomain<SkillsInvokeMap> {
  const filePath = join(userDataDir, 'skills.json')

  return {
    allowlist: SKILLS_INVOKE_ALLOWLIST,
    onWorkspaceClosed: () => undefined,
    validators: {
      [SKILLS_INVOKE.list]: isEmpty,
      [SKILLS_INVOKE.saveAll]: isSkillArray,
      [SKILLS_INVOKE.importFile]: isEmpty,
    },
    handlers: {
      [SKILLS_INVOKE.list]: async () => {
        try {
          const parsed = JSON.parse(await readFile(filePath, 'utf8')) as unknown
          return success(Array.isArray(parsed) ? (parsed as InstalledSkill[]) : [])
        } catch {
          return success([])
        }
      },
      [SKILLS_INVOKE.saveAll]: async (skills) => {
        try {
          const json = JSON.stringify(skills, null, 2)
          if (Buffer.byteLength(json) > MAX_LIBRARY_BYTES) {
            return failure('TOO_LARGE', 'Skills exceed the 16 MB limit.')
          }
          await mkdir(userDataDir, { recursive: true })
          const tmp = `${filePath}.tmp`
          await writeFile(tmp, json, 'utf8')
          await rename(tmp, filePath)
          return success()
        } catch {
          return failure('IO_ERROR', 'Skills could not be saved.')
        }
      },
      [SKILLS_INVOKE.importFile]: async () => {
        const win = getWindow()
        const opts = {
          title: localize('Import SKILL.md'),
          properties: ['openFile' as const],
          filters: [{ name: localize('Markdown Skill'), extensions: ['md'] }],
        }
        const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
        const chosen = res.filePaths[0]
        if (res.canceled || !chosen) return failure('CANCELLED', 'No skill file was selected.')
        try {
          const info = await stat(chosen)
          if (info.size > MAX_SKILL_BYTES) {
            return failure('TOO_LARGE', 'The skill file exceeds the 128 KB limit.')
          }
          const text = await readFile(chosen, 'utf8')
          return success(parseSkillMarkdown(basename(chosen), text))
        } catch {
          return failure('IO_ERROR', 'Could not read the selected skill file.')
        }
      },
    },
  }
}
