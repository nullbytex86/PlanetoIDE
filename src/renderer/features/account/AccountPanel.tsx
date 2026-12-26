import { nextVersion, RELEASE_BUMPS, type ReleaseBump } from '@shared/account'
import {
  AlertCircle,
  CircleCheck,
  ExternalLink,
  FolderGit2,
  Hammer,
  LoaderCircle,
  LogIn,
  LogOut,
  Rocket,
  ShieldCheck,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { cx } from '../../components/ui/cx'
import { tr } from '../../i18n/tr'
import { useAccountStore } from '../../state/accountStore'
import { AccountAvatar } from './AccountAvatar'

const CARD = 'border-line bg-card flex flex-col gap-3 rounded-[10px] border p-3.5'
const NOTE = 'text-label text-fg-secondary leading-relaxed'

function PanelButton(props: {
  readonly icon: LucideIcon
  readonly label: string
  readonly primary?: boolean
  readonly spin?: boolean
  readonly disabled?: boolean
  readonly fullWidth?: boolean
  readonly onClick: () => void
}) {
  const Icon = props.icon
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      className={cx(
        'focus-visible:shadow-focus-inset inline-flex h-8 items-center justify-center gap-1.5 rounded-[7px] px-3 text-[12px] transition-colors outline-none disabled:opacity-50',
        props.fullWidth && 'w-full',
        props.primary
          ? 'bg-accent-purple text-on-accent font-semibold hover:opacity-90'
          : 'border-line-control bg-elevated text-fg hover:bg-hover border font-medium',
      )}
    >
      <Icon
        aria-hidden="true"
        className={cx('size-3.5 shrink-0', props.spin && 'animate-spin motion-reduce:animate-none')}
      />
      <span className="truncate">{props.label}</span>
    </button>
  )
}

function SectionHeader(props: {
  readonly icon: LucideIcon
  readonly iconClass: string
  readonly title: string
  readonly badge?: string
}) {
  const Icon = props.icon
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden="true"
          className={cx(
            'border-line bg-elevated flex size-7 shrink-0 items-center justify-center rounded-[7px] border',
            props.iconClass,
          )}
        >
          <Icon className="size-3.5" />
        </span>
        <h3 className="text-body text-fg truncate font-semibold">{props.title}</h3>
      </div>
      {props.badge !== undefined && (
        <span className="border-line bg-elevated text-caption text-fg-secondary shrink-0 rounded-[5px] border px-1.5 py-0.5 font-mono">
          {props.badge}
        </span>
      )}
    </div>
  )
}

/** Rebuilding stays on this computer and needs no account; publishing is for the owner. */
function ReleaseSection() {
  const { owner, project, job, restarting, published } = useAccountStore((store) => store.state)
  const { rebuildAndUpdate, publish, openReleaseProgress } = useAccountStore.getState()
  const [bump, setBump] = useState<ReleaseBump>('patch')

  if (project === null) {
    if (!owner) return null
    return (
      <div className="border-line-strong bg-card/50 flex items-start gap-2.5 rounded-[10px] border border-dashed p-3">
        <FolderGit2 aria-hidden="true" className="text-fg-muted mt-0.5 size-4 shrink-0" />
        <p className={NOTE}>
          {tr('Open the source folder of PlanetoIDE to rebuild it or to publish an update.')}
        </p>
      </div>
    )
  }

  const status =
    job === 'rebuild'
      ? tr('Building the new version. This takes a few minutes…')
      : job === 'checks'
        ? tr('Running the checks before publishing…')
        : job === 'publish'
          ? tr('Preparing the release…')
          : null
  const bumpNames: Record<ReleaseBump, string> = {
    patch: tr('Small update'),
    minor: tr('Larger update'),
    major: tr('Major version'),
  }
  const targetVersion = nextVersion(project.version, bump)

  return (
    <>
      <section className={CARD}>
        <SectionHeader
          icon={Hammer}
          iconClass="text-accent-orange"
          title={tr('This computer')}
          badge={`v${project.version}`}
        />
        <p className={NOTE}>
          {tr('Builds the opened folder, installs the result and restarts PlanetoIDE.')}
        </p>
        <PanelButton
          icon={job === 'rebuild' ? LoaderCircle : Hammer}
          spin={job === 'rebuild'}
          label={tr('Rebuild and update')}
          primary
          fullWidth
          disabled={job !== null}
          onClick={() => void rebuildAndUpdate()}
        />
      </section>

      {owner && (
        <section className={CARD}>
          <SectionHeader
            icon={Rocket}
            iconClass="text-[#BC93FF]"
            title={tr('Update for everyone')}
            badge={targetVersion ? `→ v${targetVersion}` : undefined}
          />
          <p className={NOTE}>
            {tr(
              'Current version: {0}. GitHub builds the installer after publishing.',
              project.version,
            )}
          </p>
          <select
            aria-label={tr('Kind of update')}
            value={bump}
            disabled={job !== null}
            onChange={(event) => setBump(event.target.value as ReleaseBump)}
            className="border-line-control bg-input text-label text-fg focus-visible:shadow-focus-inset h-8 w-full rounded-[7px] border px-2.5 outline-none disabled:opacity-50"
          >
            {RELEASE_BUMPS.map((kind) => (
              <option key={kind} value={kind}>
                {bumpNames[kind]} ({nextVersion(project.version, kind) ?? '?'})
              </option>
            ))}
          </select>
          <PanelButton
            icon={job === 'checks' || job === 'publish' ? LoaderCircle : Rocket}
            spin={job === 'checks' || job === 'publish'}
            label={tr('Publish update')}
            fullWidth
            disabled={job !== null}
            onClick={() => void publish(bump)}
          />
          {published !== null && (
            <div className="border-success/30 bg-success/10 flex flex-col gap-2 rounded-[8px] border p-2.5">
              <p role="status" className="text-label text-fg flex items-start gap-2">
                <CircleCheck aria-hidden="true" className="text-success mt-0.5 size-3.5 shrink-0" />
                <span>
                  {tr('Version {0} was sent to GitHub, which is building it now.', published)}
                </span>
              </p>
              <PanelButton
                icon={ExternalLink}
                label={tr('Show progress on GitHub')}
                fullWidth
                onClick={() => void openReleaseProgress()}
              />
            </div>
          )}
        </section>
      )}

      {status !== null && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-[8px] border border-[#BC93FF]/30 bg-[#BC93FF]/10 px-3 py-2.5 text-[12px] text-[#F4F4F6]"
        >
          <LoaderCircle
            aria-hidden="true"
            className="size-3.5 shrink-0 animate-spin text-[#BC93FF] motion-reduce:animate-none"
          />
          <span>{status}</span>
        </div>
      )}
      {restarting && (
        <div
          role="status"
          className="border-success/30 bg-success/10 text-label text-fg flex items-center gap-2 rounded-[8px] border px-3 py-2.5"
        >
          <CircleCheck aria-hidden="true" className="text-success size-3.5 shrink-0" />
          <span>{tr('The new version is ready. PlanetoIDE will restart in a moment.')}</span>
        </div>
      )}
    </>
  )
}

/** The GitHub account; shown in the sidebar and in the settings. */
export function AccountPanel() {
  const { account, owner, job, error } = useAccountStore((store) => store.state)
  const actionError = useAccountStore((store) => store.actionError)
  const { load, signIn, cancelSignIn, signOut } = useAccountStore.getState()
  const problem = actionError ?? error

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="flex flex-col gap-3">
      {account === null ? (
        <section className={CARD}>
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="border-line-strong bg-elevated flex size-11 shrink-0 items-center justify-center rounded-full border"
            >
              <AccountAvatar account={null} size="lg" ringSurface="card" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-body text-fg truncate font-semibold">{tr('GitHub Account')}</p>
              <p className="text-caption text-fg-muted mt-0.5 truncate">{tr('Not signed in')}</p>
            </div>
          </div>

          <p className={NOTE}>
            {tr(
              'Sign in with your GitHub account. The sign-in opens in the browser, and Git keeps it safe in Windows.',
            )}
          </p>

          <div className="flex flex-col gap-2">
            <PanelButton
              icon={job === 'sign-in' ? LoaderCircle : LogIn}
              spin={job === 'sign-in'}
              label={job === 'sign-in' ? tr('Waiting for GitHub…') : tr('Sign in with GitHub')}
              primary
              fullWidth
              disabled={job !== null}
              onClick={() => void signIn()}
            />
            {job === 'sign-in' && (
              <PanelButton
                icon={X}
                label={tr('Cancel')}
                fullWidth
                onClick={() => void cancelSignIn()}
              />
            )}
          </div>
        </section>
      ) : (
        <section className={CARD}>
          <div className="flex items-center gap-3">
            <AccountAvatar account={account} size="lg" ringSurface="card" />
            <div className="min-w-0 flex-1">
              <p className="text-fg truncate text-[14px] leading-5 font-semibold">
                {account.name ?? account.login}
              </p>
              <p className="text-label text-fg-secondary truncate">@{account.login}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="border-success/25 bg-success/10 text-success inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium">
                  <span aria-hidden="true" className="bg-success size-1.5 rounded-full" />
                  GitHub
                </span>
                {owner && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#BC93FF]/30 bg-[#BC93FF]/10 px-2 py-0.5 text-[10.5px] font-medium text-[#BC93FF]">
                    <ShieldCheck aria-hidden="true" className="size-3 shrink-0" />
                    {tr('PlanetoIDE owner')}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="border-line border-t pt-2.5">
            <PanelButton
              icon={LogOut}
              label={tr('Sign out')}
              fullWidth
              disabled={job !== null}
              onClick={() => void signOut()}
            />
          </div>
        </section>
      )}

      <ReleaseSection />

      {problem !== null && (
        <div
          role="alert"
          className="border-error/35 bg-error/10 text-label text-fg flex items-start gap-2 rounded-[8px] border p-2.5"
        >
          <AlertCircle aria-hidden="true" className="text-error mt-0.5 size-4 shrink-0" />
          <p className="max-h-56 min-w-0 flex-1 overflow-auto break-words whitespace-pre-wrap">
            {problem}
          </p>
        </div>
      )}
    </div>
  )
}
