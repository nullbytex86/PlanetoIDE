/** Shown once after an update, with the change list of the version now running. */
import logo from '../../assets/brand/logo-small.svg'
import { Modal } from '../../components/ui/Modal'
import { useT } from '../../i18n'
import { tr } from '../../i18n/tr'
import { useUpdatesStore } from '../../state/updatesStore'
import { ReleaseNotes } from './ReleaseNotes'

export function WhatsNewDialog() {
  useT()
  const whatsNew = useUpdatesStore((store) => store.state.whatsNew)
  if (whatsNew === null) return null
  const close = () => void useUpdatesStore.getState().dismissWhatsNew()

  return (
    <Modal
      label={tr("What's new in PlanetoIDE")}
      onClose={close}
      className="m-auto w-[min(32rem,calc(100vw-2rem))]"
    >
      <div className="flex max-h-[80vh] flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          <img src={logo} alt="" className="size-10" />
          <div>
            <h2 className="text-heading font-semibold">{tr("What's new in PlanetoIDE")}</h2>
            <p className="text-label text-fg-secondary">{tr('Version {0}', whatsNew.version)}</p>
          </div>
        </div>
        <div tabIndex={0} className="min-h-0 overflow-y-auto pr-2">
          <ReleaseNotes notes={whatsNew.notes} />
        </div>
        <button
          type="button"
          data-autofocus
          onClick={close}
          className="bg-accent-purple text-on-accent h-control text-label shrink-0 self-end rounded-sm px-3 font-semibold hover:opacity-90"
        >
          {tr('Continue')}
        </button>
      </div>
    </Modal>
  )
}
