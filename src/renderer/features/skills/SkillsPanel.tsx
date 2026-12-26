import {
  SKILL_CATEGORIES,
  type SkillAgent,
  type SkillCategory,
  type SkillContent,
} from '@shared/skills'
import {
  AlertTriangle,
  BadgeCheck,
  BotMessageSquare,
  Download,
  ExternalLink,
  FileUp,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { cx } from '../../components/ui/cx'
import { IconButton } from '../../components/ui/IconButton'
import { useT } from '../../i18n'
import { BUILTIN_SKILL_TEMPLATES, useSkillsStore } from '../../state/skillsStore'
import { tr } from '../../i18n/tr'
import { planeto } from '../../services/planeto'
import { AgentPicker } from './AgentPicker'
import { AgentSkills } from './AgentSkills'
import { SkillIcon } from './SkillIcon'

const SKILLS_SH_URL = 'https://skills.sh'

function formatInstalls(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}k`
  return String(count)
}

export function SkillsPanel() {
  const t = useT()
  const installed = useSkillsStore((state) => state.installed)
  const errorMessage = useSkillsStore((state) => state.errorMessage)
  const remoteSkills = useSkillsStore((state) => state.remoteSkills)
  const remoteTotal = useSkillsStore((state) => state.remoteTotal)
  const remoteHasMore = useSkillsStore((state) => state.remoteHasMore)
  const remoteLoading = useSkillsStore((state) => state.remoteLoading)
  const remoteError = useSkillsStore((state) => state.remoteError)
  const installingIds = useSkillsStore((state) => state.installingIds)
  const load = useSkillsStore((state) => state.load)
  const loadRemoteCatalog = useSkillsStore((state) => state.loadRemoteCatalog)
  const searchRemoteCatalog = useSkillsStore((state) => state.searchRemoteCatalog)
  const installRemoteSkill = useSkillsStore((state) => state.installRemoteSkill)
  const openSkillUrl = useSkillsStore((state) => state.openSkillUrl)
  const installTemplate = useSkillsStore((state) => state.installTemplate)
  const createLocalSkill = useSkillsStore((state) => state.createLocalSkill)
  const importFromFile = useSkillsStore((state) => state.importFromFile)
  const toggleFavorite = useSkillsStore((state) => state.toggleFavorite)
  const uninstall = useSkillsStore((state) => state.uninstall)
  const addToAgents = useSkillsStore((state) => state.addToAgents)
  const copyToAgents = useSkillsStore((state) => state.copyToAgents)
  const notice = useSkillsStore((state) => state.notice)

  const [tab, setTab] = useState<'discover' | 'installed' | 'favorites' | 'agents'>('discover')
  const [picking, setPicking] = useState<{
    name: string
    run: (agents: readonly SkillAgent[]) => Promise<void>
  } | null>(null)
  const [discoverSource, setDiscoverSource] = useState<'registry' | 'builtin'>('registry')
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<SkillCategory>('Frontend')
  const [instructions, setInstructions] = useState('')

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (tab !== 'discover' || discoverSource !== 'registry') return
    const trimmed = query.trim()
    const timer = window.setTimeout(
      () => {
        if (trimmed.length >= 2) {
          void searchRemoteCatalog(trimmed)
        } else {
          void loadRemoteCatalog(true)
        }
      },
      trimmed.length >= 2 ? 300 : 0,
    )
    return () => window.clearTimeout(timer)
  }, [tab, discoverSource, query, loadRemoteCatalog, searchRemoteCatalog])

  const q = query.trim().toLowerCase()
  const installedIds = new Set(installed.map((s) => s.id))
  const installingSet = new Set(installingIds)

  const askFor = (skill: SkillContent) => {
    if (planeto.skills) {
      setPicking({ name: skill.name, run: (agents) => addToAgents(skill, agents) })
    }
  }

  /** Asks which AI first; cancelling installs nothing. */
  const installFor = (skillName: string, install: () => Promise<SkillContent | null>) => {
    if (!planeto.skills) {
      void install()
      return
    }
    setPicking({
      name: skillName,
      run: async (agents) => {
        const skill = await install()
        if (skill) await addToAgents(skill, agents)
      },
    })
  }

  const submitCustom = () => {
    if (!name.trim() || !instructions.trim()) return
    askFor(createLocalSkill({ name, description, category, instructions }))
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
        <div role="tablist" aria-label={tr('Skills views')} className="flex flex-wrap gap-1">
          {(
            [
              ['discover', t('skills.discover')],
              ['installed', `${t('skills.installed')} (${installed.length})`],
              ['favorites', t('skills.favorites')],
              ['agents', 'AI'],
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
            onClick={() => void importFromFile().then((skill) => skill && askFor(skill))}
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
        {notice && !errorMessage && (
          <p role="status" className="text-caption text-fg-secondary mt-1">
            {notice}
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
        {tab === 'agents' ? (
          <AgentSkills
            query={q}
            onCopy={(skill) =>
              setPicking({ name: skill.folder, run: (agents) => copyToAgents(skill, agents) })
            }
          />
        ) : tab === 'discover' ? (
          <div className="flex flex-col gap-2">
            <div className="border-line bg-card flex items-center justify-between gap-2 rounded-sm border px-2 py-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setDiscoverSource('registry')}
                  className={cx(
                    'text-caption flex items-center gap-1 rounded-xs px-2 py-0.5 font-medium',
                    discoverSource === 'registry'
                      ? 'bg-selected text-fg'
                      : 'text-fg-secondary hover:text-fg',
                  )}
                >
                  <Globe aria-hidden="true" className="size-3" />
                  skills.sh
                </button>
                <button
                  type="button"
                  onClick={() => setDiscoverSource('builtin')}
                  className={cx(
                    'text-caption rounded-xs px-2 py-0.5 font-medium',
                    discoverSource === 'builtin'
                      ? 'bg-selected text-fg'
                      : 'text-fg-secondary hover:text-fg',
                  )}
                >
                  {tr('Built-in')}
                </button>
              </div>
              {discoverSource === 'registry' && (
                <div className="flex items-center gap-1">
                  {remoteTotal > 0 && (
                    <span className="text-caption text-fg-muted">
                      {remoteTotal.toLocaleString()}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={tr('Refresh skills.sh catalog')}
                    onClick={() =>
                      q.length >= 2 ? void searchRemoteCatalog(query) : void loadRemoteCatalog(true)
                    }
                    className="text-fg-muted hover:text-fg flex size-6 items-center justify-center rounded-sm"
                  >
                    <RefreshCw
                      aria-hidden="true"
                      className={cx('size-3.5', remoteLoading && 'animate-spin')}
                    />
                  </button>
                  <button
                    type="button"
                    aria-label={tr('Open skills.sh')}
                    onClick={() => void openSkillUrl(SKILLS_SH_URL)}
                    className="text-fg-muted hover:text-fg flex size-6 items-center justify-center rounded-sm"
                  >
                    <ExternalLink aria-hidden="true" className="size-3.5" />
                  </button>
                </div>
              )}
            </div>

            {discoverSource === 'registry' ? (
              remoteError ? (
                <div className="border-line bg-card flex flex-col items-center gap-2 rounded-sm border p-4 text-center">
                  <p className="text-caption text-error">{remoteError}</p>
                  <button
                    type="button"
                    onClick={() =>
                      q.length >= 2 ? void searchRemoteCatalog(query) : void loadRemoteCatalog(true)
                    }
                    className="h-control bg-elevated text-fg rounded-xs px-3 text-xs font-medium"
                  >
                    {tr('Retry')}
                  </button>
                </div>
              ) : remoteLoading && remoteSkills.length === 0 ? (
                <div className="text-label text-fg-secondary flex items-center justify-center gap-2 py-6">
                  <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                  <span>{tr('Loading skills from skills.sh...')}</span>
                </div>
              ) : remoteSkills.length === 0 ? (
                <p className="text-label text-fg-secondary py-6 text-center">
                  {tr('No matching skills found on skills.sh.')}
                </p>
              ) : (
                <>
                  <ul className="flex flex-col gap-2">
                    {remoteSkills.map((remote) => {
                      const isInstalled = installedIds.has(remote.id)
                      const isInstalling = installingSet.has(remote.id)
                      return (
                        <li
                          key={remote.id}
                          className="border-line bg-card flex flex-col gap-1.5 rounded-sm border p-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <SkillIcon skillId={remote.id} category="Architecture" />
                            <div className="min-w-0 flex-1">
                              <p className="text-body text-fg flex items-center gap-1 truncate font-semibold">
                                <span className="truncate">{remote.name}</span>
                                {remote.isOfficial && (
                                  <BadgeCheck
                                    aria-label={tr('Official skill')}
                                    className="text-accent-cyan size-3.5 shrink-0"
                                  />
                                )}
                              </p>
                              <p className="text-caption text-fg-secondary truncate">
                                {remote.source}
                                {remote.installs > 0
                                  ? ` · ${tr('{0} installs', formatInstalls(remote.installs))}`
                                  : ''}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                aria-label={tr('Open {0} on skills.sh', remote.name)}
                                onClick={() => void openSkillUrl(remote.url)}
                                className="text-fg-muted hover:text-fg flex size-6 items-center justify-center rounded-sm"
                              >
                                <ExternalLink aria-hidden="true" className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isInstalled || isInstalling}
                                onClick={() =>
                                  installFor(remote.name, () => installRemoteSkill(remote))
                                }
                                className={cx(
                                  'h-6 shrink-0 rounded-xs px-2 text-xs font-medium',
                                  isInstalled
                                    ? 'bg-elevated text-fg-muted'
                                    : 'bg-accent-purple text-on-accent flex items-center gap-1 disabled:opacity-70',
                                )}
                              >
                                {isInstalling ? (
                                  <>
                                    <Loader2 aria-hidden="true" className="size-3 animate-spin" />
                                    {tr('Installing...')}
                                  </>
                                ) : isInstalled ? (
                                  tr('Installed')
                                ) : (
                                  <>
                                    <Download aria-hidden="true" className="size-3" />
                                    {tr('Install')}
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                  {remoteHasMore && (
                    <button
                      type="button"
                      disabled={remoteLoading}
                      onClick={() => void loadRemoteCatalog(false)}
                      className="h-control border-line bg-elevated text-fg hover:bg-selected flex items-center justify-center gap-1.5 rounded-sm border text-xs font-medium disabled:opacity-60"
                    >
                      {remoteLoading && (
                        <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                      )}
                      {tr('Load more')}
                    </button>
                  )}
                </>
              )
            ) : (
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
                          onClick={() => installFor(tpl.name, async () => installTemplate(tpl))}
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
            )}
          </div>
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
                    <p className="text-caption text-fg-secondary truncate">
                      {skill.category} · {skill.sourceRepo ?? skill.scope}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center">
                    {skill.sourceUrl ? (
                      <button
                        type="button"
                        aria-label={tr('Open {0} on skills.sh', skill.name)}
                        onClick={() => {
                          if (skill.sourceUrl) void openSkillUrl(skill.sourceUrl)
                        }}
                        className="text-fg-muted hover:text-fg flex size-6 items-center justify-center rounded-sm"
                      >
                        <ExternalLink aria-hidden="true" className="size-3.5" />
                      </button>
                    ) : null}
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
                <div className="flex pt-1">
                  <button
                    type="button"
                    onClick={() => askFor(skill)}
                    className="bg-accent-fill text-accent-purple-soft ml-auto flex h-6 items-center gap-1 rounded-xs px-2 text-xs font-medium"
                  >
                    <BotMessageSquare aria-hidden="true" className="size-3" />
                    {tr('Add to AI')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {picking && (
        <AgentPicker
          skillName={picking.name}
          onClose={() => setPicking(null)}
          onConfirm={(agents) => {
            setPicking(null)
            void picking.run(agents)
          }}
        />
      )}
    </div>
  )
}
