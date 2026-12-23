import { SKILL_CATEGORIES, type SkillCategory } from '@shared/skills'
import { AlertTriangle, Download, FileUp, Plus, Search, Sparkles, Star, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cx } from '../../components/ui/cx'
import { IconButton } from '../../components/ui/IconButton'
import { useT } from '../../i18n'
import { BUILTIN_SKILL_TEMPLATES, useSkillsStore } from '../../state/skillsStore'
import { tr } from '../../i18n/tr'
import { SkillIcon } from './SkillIcon'

export function SkillsPanel() {
  const t = useT()
  const installed = useSkillsStore((state) => state.installed)
  const errorMessage = useSkillsStore((state) => state.errorMessage)
  const load = useSkillsStore((state) => state.load)
  const installTemplate = useSkillsStore((state) => state.installTemplate)
  const createLocalSkill = useSkillsStore((state) => state.createLocalSkill)
  const importFromFile = useSkillsStore((state) => state.importFromFile)
  const toggleEnabled = useSkillsStore((state) => state.toggleEnabled)
  const toggleFavorite = useSkillsStore((state) => state.toggleFavorite)
  const uninstall = useSkillsStore((state) => state.uninstall)
  const attachToAi = useSkillsStore((state) => state.attachToAi)

  const [tab, setTab] = useState<'discover' | 'installed' | 'favorites'>('discover')
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<SkillCategory>('Frontend')
  const [instructions, setInstructions] = useState('')

  useEffect(() => {
    void load()
  }, [load])

  const q = query.trim().toLowerCase()
  const installedIds = new Set(installed.map((s) => s.id))

  const submitCustom = () => {
    if (!name.trim() || !instructions.trim()) return
    createLocalSkill({ name, description, category, instructions })
    setName('')
    setDescription('')
    setInstructions('')
    setCreating(false)
    setTab('installed')
  }

  const filteredInstalled = installed.filter((s) => {
    if (tab === 'favorites' && !s.favorite) return false
    if (!q) return true
    return (
      s.name.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q)
    )
  })

  const filteredTemplates = BUILTIN_SKILL_TEMPLATES.filter(
    (tpl) =>
      !q ||
      tpl.name.toLowerCase().includes(q) ||
      tpl.description.toLowerCase().includes(q) ||
      tpl.category.toLowerCase().includes(q),
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-line flex shrink-0 items-center justify-between gap-1 border-b px-2 py-1.5">
        <div role="tablist" aria-label={tr('Skills views')} className="flex gap-1">
          {(
            [
              ['discover', t('skills.discover')],
              ['installed', `${t('skills.installed')} (${installed.length})`],
              ['favorites', t('skills.favorites')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cx(
                'text-caption rounded-xs px-2 py-1 outline-none',
                tab === id ? 'bg-selected text-fg font-medium' : 'text-fg-secondary hover:text-fg',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center">
          <IconButton
            label={t('skills.import')}
            icon={FileUp}
            onClick={() => void importFromFile()}
          />
          <IconButton
            label={t('skills.create')}
            icon={Plus}
            onClick={() => setCreating((v) => !v)}
          />
        </div>
      </div>

      <div className="shrink-0 px-2 pt-2 pb-1">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="size-icon-sm text-fg-muted pointer-events-none absolute top-1/2 left-2 -translate-y-1/2"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tr('Search skills...')}
            aria-label={tr('Search skills')}
            className="h-control border-line-control bg-input text-label text-fg placeholder:text-fg-muted w-full rounded-sm border pr-2 pl-7 outline-none"
          />
        </div>
        {errorMessage && (
          <p role="alert" className="text-caption text-error mt-1">
            {errorMessage}
          </p>
        )}
      </div>

      {creating && (
        <div className="border-line bg-card m-2 flex shrink-0 flex-col gap-1.5 rounded-sm border p-2">
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={tr('Skill name...')}
            aria-label={tr('Skill name')}
            className="h-control border-line-control bg-input text-label text-fg rounded-sm border px-2"
          />
          <input
            type="text"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={tr('Short description...')}
            aria-label={tr('Skill description')}
            className="h-control border-line-control bg-input text-label text-fg rounded-sm border px-2"
          />
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value as SkillCategory)}
            aria-label={tr('Skill category')}
            className="h-control border-line-control bg-input text-label text-fg rounded-sm border px-2"
          >
            {SKILL_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <textarea
            rows={3}
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            placeholder={tr('AI instructions (Markdown)...')}
            aria-label={tr('Skill instructions')}
            className="border-line-control bg-input text-label text-fg resize-none rounded-sm border p-2"
          />
          <button
            type="button"
            onClick={submitCustom}
            className="h-control bg-accent-purple text-on-accent rounded-sm text-xs font-semibold"
          >
            {tr('Save Skill')}
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto p-2">
        {tab === 'discover' ? (
          <ul className="flex flex-col gap-2">
            {filteredTemplates.map((tpl) => {
              const isInstalled = installedIds.has(tpl.id)
              return (
                <li
                  key={tpl.id}
                  className="border-line bg-card flex flex-col gap-1.5 rounded-sm border p-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <SkillIcon skillId={tpl.id} category={tpl.category} />
                    <div className="min-w-0 flex-1">
                      <p className="text-body text-fg font-semibold">{tpl.name}</p>
                      <p className="text-caption text-accent-cyan">
                        {tpl.category} {tr('· Built-in template')}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isInstalled}
                      onClick={() => installTemplate(tpl)}
                      className={cx(
                        'h-6 shrink-0 rounded-xs px-2 text-xs font-medium',
                        isInstalled
                          ? 'bg-elevated text-fg-muted'
                          : 'bg-accent-purple text-on-accent flex items-center gap-1',
                      )}
                    >
                      {!isInstalled && <Download aria-hidden="true" className="size-3" />}
                      {isInstalled ? tr('Installed') : tr('Install')}
                    </button>
                  </div>
                  <p className="text-caption text-fg-secondary">{tpl.description}</p>
                </li>
              )
            })}
          </ul>
        ) : filteredInstalled.length === 0 ? (
          <p className="text-label text-fg-secondary py-6 text-center">
            {tr('No skills here yet. Install a template, import SKILL.md, or create one.')}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {filteredInstalled.map((skill) => (
              <li
                key={skill.id}
                className="border-line bg-card flex flex-col gap-1.5 rounded-sm border p-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <SkillIcon skillId={skill.id} category={skill.category} />
                  <div className="min-w-0 flex-1">
                    <p className="text-body text-fg font-semibold">{skill.name}</p>
                    <p className="text-caption text-fg-secondary">
                      {skill.category} · {skill.scope}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center">
                    <button
                      type="button"
                      aria-label={tr('Favorite {0}', skill.name)}
                      onClick={() => toggleFavorite(skill.id)}
                      className={cx(
                        'flex size-6 items-center justify-center rounded-sm',
                        skill.favorite ? 'text-accent-yellow' : 'text-fg-muted hover:text-fg',
                      )}
                    >
                      <Star aria-hidden="true" className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={tr('Uninstall {0}', skill.name)}
                      onClick={() => uninstall(skill.id)}
                      className="text-fg-muted hover:text-error flex size-6 items-center justify-center rounded-sm"
                    >
                      <Trash2 aria-hidden="true" className="size-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-caption text-fg-secondary">{skill.description}</p>
                {skill.hasScripts && (
                  <p className="text-caption text-warning flex items-center gap-1">
                    <AlertTriangle aria-hidden="true" className="size-3 shrink-0" />
                    {tr('Contains shell code blocks (never auto-executed).')}
                  </p>
                )}
                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => toggleEnabled(skill.id)}
                    className={cx(
                      'text-caption h-6 rounded-xs border px-2',
                      skill.enabled
                        ? 'border-line-active bg-accent-fill text-fg'
                        : 'border-line bg-elevated text-fg-muted',
                    )}
                  >
                    {skill.enabled ? tr('Enabled') : tr('Disabled')}
                  </button>
                  <button
                    type="button"
                    disabled={!skill.enabled}
                    onClick={() => attachToAi(skill)}
                    className="bg-accent-fill text-accent-purple-soft disabled:opacity-disabled ml-auto flex h-6 items-center gap-1 rounded-xs px-2 text-xs font-medium"
                  >
                    <Sparkles aria-hidden="true" className="size-3" />
                    {tr('Use in AI')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
