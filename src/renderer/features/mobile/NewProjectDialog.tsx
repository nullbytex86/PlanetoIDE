/**
 * File > New Project: name, location and type (an empty folder, a mobile app or, on a Mac, an Xcode
 * project), then a confirmation of what was created.
 */
import { MOBILE_PLATFORMS, type MobilePlatform, type ProjectContent } from '@shared/mobile'
import { entryNameProblem } from '@shared/workspace-protocol'
import { CircleCheck, Folder, Hammer, LoaderCircle, Smartphone } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Modal } from '../../components/ui/Modal'
import { useT } from '../../i18n'
import { tr } from '../../i18n/tr'
import { isMac } from '../../platform'
import { planeto } from '../../services/planeto'
import { useLayoutStore } from '../../state/layoutStore'
import { useMobileStore } from '../../state/mobileStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { useShellStore } from '../../workbench/commands/shellStore'
import { openActivity } from '../../workbench/integration/navigation'

const LABELS: Readonly<Record<MobilePlatform, string>> = {
  android: 'Android',
  ios: 'iPhone (iOS)',
}

const TYPES = [
  { id: 'empty', icon: Folder, title: 'Empty project', hint: 'An empty folder' },
  {
    id: 'mobile',
    icon: Smartphone,
    title: 'Mobile app',
    hint: 'Expo / React Native, ready to run',
  },
  { id: 'swiftui', icon: Hammer, title: 'iPhone app (Xcode)', hint: 'SwiftUI, needs Xcode 16' },
] as const
type ProjectType = (typeof TYPES)[number]['id']

/** Xcode exists only on a Mac. */
const OFFERED = TYPES.filter((type) => type.id !== 'swiftui' || isMac)

const SECONDARY =
  'border-line h-control text-label hover:bg-hover active:bg-pressed focus-visible:shadow-focus rounded-sm border px-3 font-medium outline-none disabled:opacity-50'
const PRIMARY =
  'bg-accent-purple text-on-accent h-control text-label focus-visible:shadow-focus rounded-sm px-3 font-medium outline-none disabled:opacity-50'

interface Created {
  readonly name: string
  readonly path: string
  readonly content: ProjectContent
}

const joined = (location: string, name: string): string =>
  isMac ? `${location.replace(/\/+$/, '')}/${name}` : `${location.replace(/[\\/]+$/, '')}\\${name}`

function Success({ created, onClose }: { created: Created; onClose: () => void }) {
  const tree = useWorkspaceStore((state) => state.tree)
  return (
    <div className="flex flex-col gap-3 p-4">
      <div role="status" className="flex flex-col items-center gap-2 text-center">
        <CircleCheck aria-hidden className="text-accent-purple size-10" />
        <h2 className="text-heading font-semibold">{tr('Project created')}</h2>
        <p className="text-body font-medium break-all">{created.name}</p>
        <p className="text-label text-fg-secondary break-all">{created.path}</p>
        <p className="text-body text-fg-secondary">{tr('It is open in the editor.')}</p>
      </div>
      {created.content.length > 0 && tree.length > 0 && (
        <div className="border-line rounded-sm border p-2">
          <p className="text-label text-fg-secondary mb-1">{tr('Created files')}</p>
          <ul className="text-label grid grid-cols-2 gap-x-3">
            {tree.map((node) => (
              <li key={node.path} className="truncate">
                {node.name}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex justify-end gap-2">
        {created.content !== 'swiftui' && created.content.length > 0 && (
          <button
            type="button"
            className={SECONDARY}
            onClick={() => {
              onClose()
              void useMobileStore.getState().run('phone')
            }}
          >
            {tr('Test on Phone (QR Code)')}
          </button>
        )}
        {/* Mounted after the dialog opened, so `data-autofocus` would not be seen. */}
        <button type="button" autoFocus className={PRIMARY} onClick={onClose}>
          {tr('Start Working')}
        </button>
      </div>
    </div>
  )
}

export function NewProjectDialog() {
  useT()
  const close = useShellStore((state) => state.closeDialog)
  const [name, setName] = useState('')
  const [location, setLocation] = useState<string | null>(null)
  const [type, setType] = useState<ProjectType>('empty')
  const [platforms, setPlatforms] = useState<readonly MobilePlatform[]>(MOBILE_PLATFORMS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<Created | null>(null)

  useEffect(() => {
    void planeto.workspace.projectLocation(false).then((result) => {
      if (result.ok) setLocation(result.value)
      else setError(result.error.message)
    })
  }, [])

  const projectName = name.trim()
  // Nothing typed yet is not an error to shout about.
  const nameProblem = projectName === '' ? null : entryNameProblem(projectName)
  const noPhone = type === 'mobile' && platforms.length === 0
  const ready = projectName !== '' && nameProblem === null && !noPhone && location !== null

  const toggle = (platform: MobilePlatform) =>
    setPlatforms((chosen) =>
      MOBILE_PLATFORMS.filter((entry) => chosen.includes(entry) !== (entry === platform)),
    )

  const changeLocation = async () => {
    const result = await planeto.workspace.projectLocation(true)
    if (result.ok) {
      setLocation(result.value)
      setError(null)
    } else if (result.error.code !== 'CANCELLED') setError(result.error.message)
  }

  const create = async (event: FormEvent) => {
    event.preventDefault()
    if (!ready || busy) return
    const content = type === 'swiftui' ? type : type === 'mobile' ? platforms : []
    setBusy(true)
    setError(null)
    const result = await useWorkspaceStore.getState().createProject(projectName, content)
    setBusy(false)
    if (!result.ok) {
      // A cancelled question about unsaved files leaves the form as it is.
      if (result.error.code !== 'CANCELLED') setError(result.error.message)
      return
    }
    openActivity('explorer')
    setCreated({ name: projectName, path: joined(location, projectName), content })
    if (content.length === 0) return
    useLayoutStore.getState().showPanel('preview')
    // The new app appears on a phone there right away; its files come from our template. An Xcode
    // project waits for its button, because the first build takes minutes.
    if (type === 'mobile') await useMobileStore.getState().startPreview()
  }

  return (
    <Modal
      label={tr('New Project')}
      // The folder is being written: nothing to cancel any more.
      onClose={busy ? () => undefined : close}
      className="m-auto w-[min(32rem,calc(100vw-2rem))]"
    >
      {created !== null ? (
        <Success created={created} onClose={close} />
      ) : (
        <form className="flex flex-col gap-4 p-4" onSubmit={(event) => void create(event)}>
          <h2 className="text-heading font-semibold">{tr('New Project')}</h2>

          <label className="text-label flex flex-col gap-1 font-medium">
            {tr('Project name')}
            <input
              data-autofocus
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setError(null)
              }}
              placeholder={tr('my-app')}
              spellCheck={false}
              autoComplete="off"
              disabled={busy}
              aria-invalid={nameProblem !== null}
              className="border-line h-control text-body focus-visible:shadow-focus rounded-sm border bg-transparent px-2 font-normal outline-none"
            />
          </label>
          {nameProblem !== null && (
            <p role="alert" className="text-label text-error -mt-3">
              {tr(nameProblem)}
            </p>
          )}

          <div className="flex flex-col gap-1">
            <span className="text-label font-medium">{tr('Location')}</span>
            <div className="flex items-center gap-2">
              <span className="text-body text-fg-secondary min-w-0 flex-1 truncate">
                {location}
              </span>
              <button
                type="button"
                className={SECONDARY}
                disabled={busy}
                onClick={() => void changeLocation()}
              >
                {tr('Change...')}
              </button>
            </div>
          </div>

          <fieldset disabled={busy} className="flex flex-col gap-1">
            <legend className="text-label mb-1 font-medium">{tr('Project type')}</legend>
            <div className={`grid gap-2 ${OFFERED.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
              {OFFERED.map((offered) => (
                <label
                  key={offered.id}
                  className="border-line has-checked:border-accent-purple hover:bg-hover has-focus-visible:shadow-focus flex cursor-pointer flex-col gap-1 rounded-md border p-3"
                >
                  <input
                    type="radio"
                    name="project-type"
                    className="sr-only"
                    checked={type === offered.id}
                    onChange={() => setType(offered.id)}
                  />
                  <offered.icon aria-hidden className="size-5" />
                  <span className="text-body font-medium">{tr(offered.title)}</span>
                  <span className="text-label text-fg-secondary">{tr(offered.hint)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {type === 'mobile' && (
            <fieldset disabled={busy} className="flex flex-wrap gap-4">
              <legend className="text-label mb-1 font-medium">{tr('Target phones')}</legend>
              {MOBILE_PLATFORMS.map((platform) => (
                <label key={platform} className="text-body flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={platforms.includes(platform)}
                    onChange={() => toggle(platform)}
                  />
                  {LABELS[platform]}
                </label>
              ))}
              {noPhone && (
                <p role="alert" className="text-label text-error w-full">
                  {tr('Choose at least one phone.')}
                </p>
              )}
            </fieldset>
          )}

          {ready && (
            <p className="text-label text-fg-secondary break-all">
              {tr('The project will be created in:')} {joined(location, projectName)}
            </p>
          )}
          {error !== null && (
            <p role="alert" className="text-label text-error">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" className={SECONDARY} disabled={busy} onClick={close}>
              {tr('Cancel')}
            </button>
            <button type="submit" className={PRIMARY} disabled={!ready || busy}>
              {busy ? (
                <span className="flex items-center gap-2">
                  <LoaderCircle aria-hidden className="size-4 animate-spin" />
                  {tr('Creating project...')}
                </span>
              ) : (
                tr('Create Project')
              )}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
