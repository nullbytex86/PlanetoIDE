import { SKILL_AGENT_LABELS, type AgentSkill } from '@shared/skills'
import { Copy, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IconButton } from '../../components/ui/IconButton'
import { Modal } from '../../components/ui/Modal'
import { tr } from '../../i18n/tr'
import { planeto } from '../../services/planeto'
import { useSkillsStore } from '../../state/skillsStore'

interface AgentSkillsProps {
  readonly query: string
  readonly onCopy: (skill: AgentSkill) => void
}

/** The skills each AI program has, to copy between them or remove. */
export function AgentSkills({ query, onCopy }: AgentSkillsProps) {
  const agents = useSkillsStore((state) => state.agents)
  const loadAgents = useSkillsStore((state) => state.loadAgents)
  const removeFromAgent = useSkillsStore((state) => state.removeFromAgent)
  const [removing, setRemoving] = useState<AgentSkill | null>(null)

  useEffect(() => {
    void loadAgents()
  }, [loadAgents])

  if (!agents) {
    return (
      <p className="text-label text-fg-secondary py-6 text-center">
        {planeto.skills ? tr('Loading...') : tr('Managing AI skills requires the desktop app.')}
      </p>
    )
  }

  const removeTitle = removing
    ? tr('Remove “{0}” from {1}?', removing.name, SKILL_AGENT_LABELS[removing.agent])
    : ''

  return (
    <div className="flex flex-col gap-3">
      {agents.map((group) => {
        const skills = group.skills.filter(
          (skill) =>
            !query ||
            skill.name.toLowerCase().includes(query) ||
            skill.description.toLowerCase().includes(query),
        )
        return (
          <section key={group.agent} aria-label={SKILL_AGENT_LABELS[group.agent]}>
            <h3 className="text-label text-fg mb-1 flex items-center gap-2 font-semibold">
              {SKILL_AGENT_LABELS[group.agent]} ({group.skills.length})
              {!group.detected && (
                <span className="text-caption text-fg-muted font-normal">{tr('not detected')}</span>
              )}
            </h3>
            {skills.length === 0 ? (
              <p className="text-caption text-fg-muted">{tr('No skills.')}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {skills.map((skill) => (
                  <li
                    key={`${skill.root}/${skill.folder}`}
                    className="border-line bg-card flex items-start gap-1 rounded-sm border p-2"
                  >
                    <div className="min-w-0 flex-1" title={skill.description}>
                      <p className="text-label text-fg truncate">{skill.name}</p>
                      <p className="text-caption text-fg-secondary truncate">
                        {skill.shared ? `${tr('Shared folder')} · ` : ''}
                        {skill.description}
                      </p>
                    </div>
                    <IconButton
                      label={tr('Add {0} to another AI', skill.name)}
                      icon={Copy}
                      onClick={() => onCopy(skill)}
                    />
                    <IconButton
                      label={tr('Remove {0}', skill.name)}
                      icon={Trash2}
                      onClick={() => setRemoving(skill)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}

      {removing && (
        <Modal label={removeTitle} onClose={() => setRemoving(null)} className="w-80 max-w-[90vw]">
          <div className="flex flex-col gap-3 p-4">
            <p className="text-body font-semibold">{removeTitle}</p>
            <p className="text-caption text-fg-secondary">
              {removing.shared
                ? tr(
                    'It is in the shared folder ~/.agents/skills: every AI that reads it loses this skill. The folder goes to the recycle bin.',
                  )
                : tr(
                    'The skill folder goes to the recycle bin. A linked skill loses only the link.',
                  )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                data-autofocus
                onClick={() => setRemoving(null)}
                className="h-control bg-elevated text-fg rounded-xs px-3 text-xs font-medium"
              >
                {tr('Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  void removeFromAgent(removing)
                  setRemoving(null)
                }}
                className="h-control bg-elevated text-error rounded-xs px-3 text-xs font-semibold"
              >
                {tr('Remove')}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
