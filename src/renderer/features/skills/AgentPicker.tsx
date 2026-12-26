import { SKILL_AGENT_LABELS, SKILL_AGENTS, skillFolderName, type SkillAgent } from '@shared/skills'
import { useEffect, useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { tr } from '../../i18n/tr'
import { useSkillsStore } from '../../state/skillsStore'

interface AgentPickerProps {
  readonly skillName: string
  readonly onConfirm: (agents: readonly SkillAgent[]) => void
  readonly onClose: () => void
}

/** Asks which AI programs a skill is for. */
export function AgentPicker({ skillName, onConfirm, onClose }: AgentPickerProps) {
  const agents = useSkillsStore((state) => state.agents)
  const loadAgents = useSkillsStore((state) => state.loadAgents)
  const [chosen, setChosen] = useState<readonly SkillAgent[]>([])

  useEffect(() => {
    void loadAgents()
  }, [loadAgents])

  const folder = skillFolderName(skillName)
  const title = tr('Which AI should get “{0}”?', skillName)

  return (
    <Modal label={title} onClose={onClose} className="w-80 max-w-[90vw]">
      <div className="flex flex-col gap-3 p-4">
        <p className="text-body font-semibold">{title}</p>
        <div className="flex flex-col gap-1.5">
          {SKILL_AGENTS.map((agent) => {
            const group = agents?.find((candidate) => candidate.agent === agent)
            const has = group?.skills.some((skill) => skill.folder === folder) ?? false
            return (
              <label key={agent} className="text-label flex items-center gap-2">
                <input
                  type="checkbox"
                  disabled={has}
                  checked={has || chosen.includes(agent)}
                  onChange={(event) =>
                    setChosen((current) =>
                      event.target.checked
                        ? [...current, agent]
                        : current.filter((id) => id !== agent),
                    )
                  }
                />
                <span>{SKILL_AGENT_LABELS[agent]}</span>
                <span className="text-caption text-fg-muted ml-auto">
                  {has ? tr('has it') : group && !group.detected ? tr('not detected') : ''}
                </span>
              </label>
            )
          })}
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-control bg-elevated text-fg rounded-xs px-3 text-xs font-medium"
          >
            {tr('Cancel')}
          </button>
          <button
            type="button"
            disabled={chosen.length === 0}
            onClick={() => onConfirm(chosen)}
            className="h-control bg-accent-purple text-on-accent disabled:opacity-disabled rounded-xs px-3 text-xs font-semibold"
          >
            {tr('Add')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
