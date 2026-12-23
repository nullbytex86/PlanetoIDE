import type { AppLocale } from '@shared/types'
import type { UpdateErrorCode } from '@shared/updates'
import { tr } from '../../i18n/tr'

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(0, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** `null` while the speed is not known. */
export function remainingSeconds(
  total: number,
  transferred: number,
  bytesPerSecond: number,
): number | null {
  return bytesPerSecond > 0 ? Math.ceil(Math.max(0, total - transferred) / bytesPerSecond) : null
}

export function formatDuration(seconds: number): string {
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`
}

export function formatDate(iso: string, locale: AppLocale, withTime = false): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    // A date without a time is midnight UTC, which local time would show as the day before.
    ...(/^\d{4}-\d{2}-\d{2}$/.test(iso) && { timeZone: 'UTC' }),
    ...(withTime && { timeStyle: 'short' }),
  }).format(date)
}

export function updateErrorMessage(code: UpdateErrorCode): string {
  switch (code) {
    case 'offline':
      return tr('No internet connection. Check the network and try again.')
    case 'github-unavailable':
      return tr('GitHub cannot be reached right now. Try again later.')
    case 'download-interrupted':
      return tr('The download was interrupted. Try again to continue.')
    case 'corrupted':
      return tr('The downloaded file is damaged and was rejected. Download it again.')
    case 'signature':
      return tr('The update is not signed by the expected publisher and was rejected.')
    case 'not-published':
      return tr('No release is available on this channel yet.')
    case 'install-failed':
      return tr('The update was not installed. The previous version is still in place.')
    case 'unknown':
      return tr('The update failed. The updater log has the details.')
  }
}
