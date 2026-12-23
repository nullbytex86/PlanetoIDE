import {
  Atom,
  Braces,
  CodeXml,
  File,
  FileCode,
  FileText,
  Folder,
  FolderOpen,
  Hash,
  Music,
  type LucideIcon,
} from 'lucide-react'
import { cx } from '../../components/ui/cx'

interface IconStyle {
  readonly icon: LucideIcon
  readonly className: string
}

const BY_EXTENSION: Readonly<Record<string, IconStyle>> = {
  tsx: { icon: Atom, className: 'text-[#38BDF8]' },
  jsx: { icon: Atom, className: 'text-[#38BDF8]' },
  ts: { icon: FileCode, className: 'text-[#A78BFA]' },
  js: { icon: FileCode, className: 'text-[#FACC15]' },
  json: { icon: Braces, className: 'text-[#FB923C]' },
  css: { icon: Hash, className: 'text-[#60A5FA]' },
  html: { icon: CodeXml, className: 'text-[#38BDF8]' },
  md: { icon: FileText, className: 'text-[#94A3B8]' },
  mp3: { icon: Music, className: 'text-[#F472B6]' },
  wav: { icon: Music, className: 'text-[#F472B6]' },
}

const FOLDER_TONE: Readonly<Record<string, string>> = {
  src: 'text-[#38BDF8]',
  components: 'text-[#A78BFA]',
  styles: 'text-[#F59E0B]',
  assets: 'text-[#F472B6]',
  tests: 'text-[#4ADE80]',
}

const UNKNOWN: IconStyle = { icon: File, className: 'text-fg-secondary' }

interface FileTypeIconProps {
  readonly name: string
  /** `undefined` for files. */
  readonly folder?: 'open' | 'closed'
}

/** Decorative: the file name next to it carries the information. */
export function FileTypeIcon({ name, folder }: FileTypeIconProps) {
  const lower = name.toLowerCase()
  const extension = lower.slice(lower.lastIndexOf('.') + 1)
  const folderClass = FOLDER_TONE[lower] ?? 'text-[#F59E0B]'
  const { icon: Icon, className } = folder
    ? { icon: folder === 'open' ? FolderOpen : Folder, className: folderClass }
    : (BY_EXTENSION[extension] ?? UNKNOWN)

  return (
    <Icon
      aria-hidden="true"
      className={cx('size-icon-md shrink-0', className)}
      strokeWidth={1.75}
    />
  )
}
